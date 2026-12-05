import { getSupabaseServerClient } from "../../lib/supabase/server";
import { config, sha256Hex } from "./inbox-server";
import { isWellFormedToken } from "./patient-questions-server";
import { authorize, failure, observershipEnabled, type ObservershipClient } from "./observership-server";

export const GUEST_COOKIE = "sst_observer_access";
const SESSION_SECONDS = 12 * 60 * 60;

type ApplicantIdentity = {
  client: ObservershipClient;
  id: string;
  email: string;
  kind: "account" | "guest";
};

export function guestApplicationsEnabled() {
  return config("SST_OBSERVERSHIP_GUEST_APPLY") === "1";
}

export function observershipPreviewInbox(): string | undefined {
  if (config("SST_OBSERVERSHIP_PREVIEW") !== "1") return undefined;
  try {
    const inbox = new URL(config("SST_OBSERVERSHIP_PREVIEW_INBOX"));
    if (inbox.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(inbox.hostname)) return inbox.href;
  } catch {
    return undefined;
  }
}

export function observershipGuestCookie(request: Request, token: string, clear = false) {
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname);
  const secure = !(loopback && config("SST_OBSERVERSHIP_PREVIEW") === "1");
  return `${GUEST_COOKIE}=${token}; Path=/api/observership; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : SESSION_SECONDS}${secure ? "; Secure" : ""}`;
}

export function readGuestToken(request: Request): string | null {
  const prefix = `${GUEST_COOKIE}=`;
  const token = request.headers.get("cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(prefix))?.slice(prefix.length);
  return isWellFormedToken(token) ? token : null;
}

export async function authorizeApplicant(request: Request, staffDownload = false): Promise<ApplicantIdentity | Response> {
  if (!observershipEnabled()) return failure("not_found", 404);
  const guest = readGuestToken(request);
  const hasBearer = request.headers.has("authorization");
  try {
    if (guest && !(staffDownload && hasBearer)) {
      const client = getSupabaseServerClient();
      const { data, error } = await client.rpc("observership_guest_identity", { digest: await sha256Hex(guest) });
      if (error) return failure("unavailable", 503);
      if (data) return { client, kind: "guest", id: data.id, email: data.email };
      // Do not silently swap records to a signed-in site account after a guest session expires.
      return failure("verify_email", 401);
    }
    if (hasBearer) {
      const identity = await authorize(request);
      return identity instanceof Response ? identity : {
        client: identity.client, id: identity.user.id, email: identity.user.email!, kind: "account",
      };
    }
    return failure("verify_email", 401);
  } catch {
    return failure("unavailable", 503);
  }
}
