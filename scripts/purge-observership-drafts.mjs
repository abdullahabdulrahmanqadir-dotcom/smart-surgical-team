import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error("Set the target Supabase service credentials.");
const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const cutoff = new Date(Date.now() - 25 * 3600_000).toISOString();
const { data, error } = await client.from("observership_documents")
  .select("id,object_key,applications:observership_applications(id)")
  .or(`and(account_id.is.null,guest_id.is.null),created_at.lt.${cutoff}`)
  .is("applications", null).limit(200);
if (error) throw new Error("Could not load unreferenced CVs.");
const candidates = data ?? [];
if (!process.argv.includes("--apply")) {
  process.stdout.write(`${candidates.length} unreferenced documents eligible for deletion.\n`);
} else {
  let failures = 0;
  for (const candidate of candidates) {
    const { error: storageError } = await client.storage.from("sst-observership-cv").remove([candidate.object_key]);
    if (storageError) {
      failures++;
      continue;
    }
    const { error: recordError } = await client.from("observership_documents").delete().eq("id", candidate.id);
    if (recordError) failures++;
  }
  const expiredLinks = await client.from("observership_access_links").delete().lt("created_at", cutoff);
  const expiredSessions = await client.from("observership_guest_sessions").delete().lt("expires_at", new Date().toISOString());
  const accessCleanupFailed = Boolean(expiredLinks.error || expiredSessions.error);
  if (accessCleanupFailed) process.stderr.write("Could not finish the expired access cleanup.\n");
  process.stdout.write(`Cleaned up ${candidates.length - failures} unreferenced files. Failed: ${failures}.\n`);
  process.exitCode = failures || accessCleanupFailed ? 1 : 0;
}
