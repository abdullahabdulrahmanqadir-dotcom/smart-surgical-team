import { canAnswerQuestions, resolveAdminIdentity } from "../../../lib/admin-server";
import { config } from "../../../lib/inbox-server";
import { authorizeApplicant, guestApplicationsEnabled } from "../../../lib/observership-access";
import { CV_LIMIT, CV_TYPES, validId } from "../../../lib/observership";
import { checkCv } from "../../../lib/observership-cv";
import {
  acceptingApplications, CV_BUCKET, databaseFailure, failure, PRIVATE_HEADERS, result, supervisor,
} from "../../../lib/observership-server";

async function readFile(request: Request) {
  const size = Number(request.headers.get("content-length"));
  if (size > CV_LIMIT || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.length;
      if (bytes > CV_LIMIT) {
        await reader.cancel();
        return null;
      }
      chunks.push(next.value);
    }
  } catch {
    return null;
  }
  const output = new Uint8Array(bytes);
  let position = 0;
  for (const chunk of chunks) {
    output.set(chunk, position);
    position += chunk.length;
  }
  return output;
}

/**
 * Optional antivirus. With SST_OBSERVERSHIP_SCANNER_URL unset (the pilot runs
 * without one, owner's choice 2026-12-05) uploads rely on the PDF-only
 * structural check and staff open CVs in the browser's sandboxed viewer.
 * Once a URL is set, every upload must pass the scanner again.
 */
async function scan(bytes: Uint8Array<ArrayBuffer>, type: string) {
  if (!config("SST_OBSERVERSHIP_SCANNER_URL")) return "clean";
  try {
    const endpoint = new URL(config("SST_OBSERVERSHIP_SCANNER_URL"));
    const token = config("SST_OBSERVERSHIP_SCANNER_TOKEN");
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
    if (!token || (endpoint.protocol !== "https:" && !(loopback && config("SST_OBSERVERSHIP_PREVIEW") === "1"))) return "unavailable";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": type, authorization: `Bearer ${token}` },
      body: bytes, redirect: "manual", signal: AbortSignal.timeout(8000),
    });
    const verdict = response.ok ? await response.json() as { clean?: boolean } : null;
    if (verdict?.clean === true) return "clean";
    if (verdict?.clean === false) return "rejected";
    return "unavailable";
  } catch (error) {
    if (config("SST_OBSERVERSHIP_PREVIEW") === "1") console.warn("[observership preview] Scanner request failed", error instanceof Error ? error.message : "unknown error");
    return "unavailable";
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if ((origin && origin !== new URL(request.url).origin) || (fetchSite && !["same-origin", "none"].includes(fetchSite))) {
    return failure("invalid_request", 403);
  }
  const auth = await authorizeApplicant(request);
  if (auth instanceof Response) return auth;
  if ((auth.kind === "guest" && !guestApplicationsEnabled()) || !await acceptingApplications()) return failure("admissions_paused", 409);
  const type = request.headers.get("content-type");
  if (type !== CV_TYPES.pdf) return failure("cv_invalid", 415);
  const { client, id: ownerId, kind } = auth;
  const bytes = await readFile(request);
  const verdict = bytes ? checkCv(bytes, type) : "invalid";
  if (!bytes || verdict !== "ok") return failure(verdict === "unsafe" ? "cv_unsafe" : "cv_invalid", verdict === "unsafe" ? 422 : 400);

  const id = crypto.randomUUID();
  const key = `${kind === "guest" ? "guest/" : ""}${ownerId}/${id}.pdf`;
  const fields = { document_id: id, storage_key: key, content_type: type };
  const reserved = kind === "guest"
    ? await client.rpc("observership_reserve_guest_cv", { ...fields, owner_id: ownerId })
    : await client.rpc("observership_reserve_cv", { ...fields, actor_id: ownerId });
  if (reserved.error) return databaseFailure(reserved.error);

  const clean = await scan(bytes, type);
  if (clean !== "clean") return failure(clean === "rejected" ? "cv_rejected" : "scan_unavailable", clean === "rejected" ? 422 : 503);
  const storage = client.storage.from(CV_BUCKET);
  const uploaded = await storage.upload(key, bytes.buffer, { contentType: type, upsert: false, cacheControl: "0" });
  if (uploaded.error) return failure("unavailable", 503);
  const { error } = await client.from("observership_documents").update({ ready: true }).eq("id", id);
  if (error) {
    await storage.remove([key]);
    return failure("unavailable", 503);
  }
  return result({ id }, 201);
}

async function adminReader(request: Request) {
  const { identity } = await resolveAdminIdentity(request);
  return Boolean(identity && canAnswerQuestions(identity.role));
}

export async function GET(request: Request) {
  const auth = await authorizeApplicant(request, true);
  if (auth instanceof Response) return auth;
  const id = new URL(request.url).searchParams.get("application");
  if (!validId(id)) return failure("not_found", 404);
  const { client, id: ownerId, kind } = auth;
  // Staff may open any CV: the program supervisor, plus the Owner and Contributors,
  // who read every application in Admin → Inbox as they do MDT inquiries.
  const staff = kind === "account" && (!(await supervisor(client, ownerId) instanceof Response) || await adminReader(request));
  const applications = client.from("observership_applications").select("cv_id").eq("id", id);
  const { data: application } = await (staff ? applications
    : applications.eq(kind === "guest" ? "guest_id" : "account_id", ownerId)).maybeSingle();
  // cv_id is null once the retention job has deleted the CV (12 months after the decision).
  if (!application?.cv_id) return failure("not_found", 404);
  const { data: document } = await client.from("observership_documents").select("object_key,media_type")
    .eq("id", application.cv_id).eq("ready", true).maybeSingle();
  if (!document) return failure("not_found", 404);
  const { data: blob, error } = await client.storage.from(CV_BUCKET).download(document.object_key);
  if (error) return failure("unavailable", 503);
  if (staff) {
    const audit = await client.from("observership_events").insert({ application_id: id, actor: ownerId, action: "cv_download", notify: false });
    if (audit.error) return failure("unavailable", 503);
  }
  return new Response(blob, { headers: {
    ...PRIVATE_HEADERS, "content-type": document.media_type,
    "content-disposition": 'attachment; filename="observership-cv.pdf"',
    "content-security-policy": "sandbox; default-src 'none'",
  } });
}
