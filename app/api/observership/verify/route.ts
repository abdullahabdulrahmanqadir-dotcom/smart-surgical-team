import { clientIp, hashIp, refuseForeignRequest } from "../../../lib/inbox-server";
import { record, validId, type Award } from "../../../lib/observership";
import { failure, observershipEnabled, result } from "../../../lib/observership-server";
import { getSupabaseServerClient } from "../../../../lib/supabase/server";

export async function POST(request: Request) {
  if (!observershipEnabled()) return failure("not_found", 404);
  const blocked = refuseForeignRequest(request);
  if (blocked) return failure("invalid_request", blocked);
  const query = record(await request.json().catch(() => null));
  if (!validId(query?.code)) return result({ status: "unknown" });
  try {
    const client = getSupabaseServerClient();
    const fingerprint = await hashIp(clientIp(request)) ?? "shared";
    const limit = await client.rpc("observership_verification_allowed", { key: fingerprint });
    if (limit.error) return failure("unavailable", 503);
    if (!limit.data) return failure("too_many", 429);
    const { data, error } = await client.from("observership_certificates")
      .select("snapshot,issued_at,revoked_at").eq("code", query.code).maybeSingle<Pick<Award, "snapshot" | "issued_at" | "revoked_at">>();
    if (error) return failure("unavailable", 503);
    if (!data) return result({ status: "unknown" });
    if (data.revoked_at) return result({ status: "revoked" });
    const { name, unit, startDate, endDate } = data.snapshot;
    return result({ status: "valid", name, unit, startDate, endDate, issued: data.issued_at.slice(0, 10) });
  } catch {
    return failure("unavailable", 503);
  }
}
