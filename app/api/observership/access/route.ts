import { getSupabaseServerClient } from "../../../../lib/supabase/server";
import { clientIp, config, emailLayout, hashIp, refuseForeignRequest, requestHostname, sendResendEmail, sha256Hex, siteOrigin, verifyTurnstile } from "../../../lib/inbox-server";
import { createEmailToken, isWellFormedToken } from "../../../lib/patient-questions-server";
import { guestApplicationsEnabled, observershipGuestCookie, observershipPreviewInbox, readGuestToken } from "../../../lib/observership-access";
import { record } from "../../../lib/observership";
import { failure, observershipEnabled, PRIVATE_HEADERS, result } from "../../../lib/observership-server";

function normalizeAddress(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ? email : null;
}

function withGuestCookie(request: Request, value: unknown, token: string, clear = false) {
  return Response.json(value, {
    headers: { ...PRIVATE_HEADERS, "set-cookie": observershipGuestCookie(request, token, clear) },
  });
}

export async function POST(request: Request) {
  if (!observershipEnabled()) return failure("not_found", 404);
  const foreign = refuseForeignRequest(request);
  if (foreign) return failure("invalid_request", foreign);
  if (Number(request.headers.get("content-length")) > 8192) return failure("invalid_request", 413);
  const payload = record(await request.json().catch(() => null));
  if (!payload) return failure("invalid_request", 400);
  try {
    const client = getSupabaseServerClient();
    if (payload.action === "end") {
      const token = readGuestToken(request);
      if (token) {
        const { error } = await client.from("observership_guest_sessions").delete().eq("token_hash", await sha256Hex(token));
        if (error) return failure("unavailable", 503);
      }
      return withGuestCookie(request, { ok: true }, "", true);
    }
    if (payload.action === "confirm") {
      if (!isWellFormedToken(payload.token)) return failure("invalid_link", 400);
      const { token, hash } = await createEmailToken();
      const { data, error } = await client.rpc("observership_redeem_access_link", {
        digest: await sha256Hex(payload.token), session_digest: hash,
      });
      if (error) return failure("unavailable", 503);
      if (!data) return failure("invalid_link", 410);
      return withGuestCookie(request, { destination: data }, token);
    }
    if (payload.action !== "request") return failure("invalid_request", 400);
    const address = normalizeAddress(payload.email);
    if (!address) return failure("invalid_email", 400);
    const destination = payload.destination === "apply" ? "apply" : "my-application";
    if (destination === "apply" && !guestApplicationsEnabled()) return failure("admissions_paused", 409);
    const locale = payload.locale === "ar" ? "ar" : "en";
    const ip = clientIp(request);
    const preview = config("SST_OBSERVERSHIP_PREVIEW") === "1";
    if (!preview) {
      const captcha = await verifyTurnstile(payload.captchaToken, ip, requestHostname(request));
      if (captcha !== "passed") return failure(captcha === "failed" ? "invalid_request" : "unavailable", captcha === "failed" ? 400 : 503);
    }

    const limit = await client.rpc("observership_verification_allowed", { key: `guest-access:${await hashIp(ip) ?? "shared"}` });
    if (limit.error) return failure("unavailable", 503);
    if (!limit.data) return failure("too_many", 429);
    const { token, hash } = await createEmailToken();
    const reserved = await client.rpc("observership_create_access_link", { address, digest: hash, next_page: destination });
    if (reserved.error) return failure("unavailable", 503);
    if (!reserved.data) return result({ ok: true }, 202);

    const origin = preview ? new URL(request.url).origin : siteOrigin(request);
    const url = new URL(`/${locale}/observership/access`, origin);
    url.hash = token;
    const caption = locale === "ar" ? "تأكيد عنوان البريد الإلكتروني" : "Confirm your email address";
    const paragraph = locale === "ar"
      ? "افتح الرابط لمتابعة طلب الملاحظة الجراحية. الرابط صالح لمدة ٣٠ دقيقة ويُستخدم مرة واحدة."
      : "Open this link to continue with your Surgical Observership application. It expires in 30 minutes and can be used once.";
    const link = url.href;
    let delivered = false;
    if (preview) {
      const inbox = observershipPreviewInbox();
      if (inbox) {
        try {
          const response = await fetch(inbox, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: address, link }), redirect: "manual", signal: AbortSignal.timeout(5000),
          });
          delivered = response.ok;
        } catch {
          // The local preview never falls back to sending an external email.
        }
      }
    } else {
      delivered = await sendResendEmail({
        to: address, subject: caption, text: `${paragraph}\n\n${link}`,
        html: emailLayout(locale, { paragraphs: [paragraph], action: { label: caption, href: link } }),
        idempotencyKey: `observership-guest/${hash}`,
      });
    }
    if (!delivered) {
      await client.from("observership_access_links").delete().eq("token_hash", hash);
      return failure("unavailable", 503);
    }
    return result({ ok: true }, 202);
  } catch {
    return failure("unavailable", 503);
  }
}
