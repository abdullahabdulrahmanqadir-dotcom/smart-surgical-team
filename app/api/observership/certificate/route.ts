import certificateFont from "../../../../assets/certificate/IBMPlexSansArabic-Regular.ttf?inline";
import { authorizeApplicant } from "../../../lib/observership-access";
import { config, siteOrigin } from "../../../lib/inbox-server";
import { validId, type Award } from "../../../lib/observership";
import { renderCertificate } from "../../../lib/observership-certificate";
import { AWARD_COLUMNS, failure, PRIVATE_HEADERS } from "../../../lib/observership-server";

export async function GET(request: Request) {
  const auth = await authorizeApplicant(request);
  if (auth instanceof Response) return auth;
  const id = new URL(request.url).searchParams.get("id");
  if (!validId(id)) return failure("not_found", 404);
  const owner = auth.kind === "guest" ? "guest_id" : "account_id";
  const { data, error } = await auth.client.from("observership_certificates")
    .select(`${AWARD_COLUMNS},application:observership_applications!inner(${owner})`)
    .eq("id", id).eq(`application.${owner}`, auth.id).is("revoked_at", null).maybeSingle<Award>();
  if (error) return failure("unavailable", 503);
  if (!data) return failure("not_found", 404);
  try {
    const font = Uint8Array.from(atob(certificateFont.split(",")[1]), (character) => character.charCodeAt(0));
    const origin = config("SST_OBSERVERSHIP_PREVIEW") === "1" ? new URL(request.url).origin : siteOrigin(request);
    const pdf = await renderCertificate(data, origin, font);
    return new Response(new Uint8Array(pdf).buffer, {
      headers: { ...PRIVATE_HEADERS, "content-type": "application/pdf", "content-disposition": 'attachment; filename="sst-observership-certificate.pdf"' },
    });
  } catch {
    return failure("unavailable", 503);
  }
}
