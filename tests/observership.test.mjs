import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { ACTIONS, APPLICANT_NOTICES, CV_LIMIT, CV_TYPES, SILENT_ACTIONS, validateApplicant, validateAction, certificateVerificationUrl } from "../app/lib/observership.ts";
import { checkCv } from "../app/lib/observership-cv.ts";

const migration = await readFile(new URL("../supabase/migrations/20261205120000_observership.sql", import.meta.url), "utf8");
const guestMigration = await readFile(new URL("../supabase/migrations/20261205130000_observership_guests.sql", import.meta.url), "utf8");
const singleSupervisorMigration = await readFile(new URL("../supabase/migrations/20261205140000_observership_single_supervisor.sql", import.meta.url), "utf8");
const pdfOnlyMigration = await readFile(new URL("../supabase/migrations/20261205150000_observership_pdf_only.sql", import.meta.url), "utf8");
const retentionMigration = await readFile(new URL("../supabase/migrations/20261205160000_observership_retention.sql", import.meta.url), "utf8");
const applicant = {
  firstName: "Demo", lastName: "Observer", role: "student", training: "Final year",
  specialty: "Surgical education", institution: "Example University", country: "Iraq",
  goals: "Observe outpatient education.", interests: ["head-neck"], declaration: true,
};

test("the application validates production fields and explicit agreement", () => {
  assert.equal(validateApplicant(applicant).firstName, "Demo");
  assert.equal(validateApplicant({ ...applicant, declaration: false }), null);
  assert.equal(validateApplicant({ ...applicant, goals: " " }), null);
  assert.equal(validateApplicant({ ...applicant, role: "attendee" }), null);
  assert.equal(validateApplicant({ ...applicant, interests: ["excluded"] }), null);
  assert.equal(validateApplicant({ ...applicant, bio: "x".repeat(1501) }), null);
  const id = crypto.randomUUID();
  assert.equal(validateAction({ id, action: "interview", at: "2099-01-02T10:00+03:00", instructions: "In clinic" }).action, "interview");
  assert.equal(validateAction({ id, action: "interview", at: "2099-02-30T10:00+03:00", instructions: "In clinic" }), null);
  const verification = new URL(certificateVerificationUrl("https://example.org", "ar", id));
  assert.equal(verification.pathname, "/ar/verify");
  assert.equal(verification.hash, `#${id}`);
});

async function bootstrap(db) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text);
    create schema vault;
    create table vault.decrypted_secrets(name text primary key, decrypted_secret text);
    create schema net;
    create table net.calls(url text, headers jsonb);
    create function net.http_delete(url text, headers jsonb) returns bigint language sql as $$ insert into net.calls values (url, headers); select 1::bigint $$;
  `);
  await db.exec(migration);
  await db.exec(guestMigration);
  await db.exec(singleSupervisorMigration);
  await db.exec(pdfOnlyMigration);
  await db.exec(retentionMigration);
}

test("every event the database marks for notice has an applicant email in both languages", () => {
  // The database records the action name ("offer", not "offered"); a missing key silently sends nothing.
  for (const name of ["submitted", ...ACTIONS.filter((action) => !SILENT_ACTIONS.includes(action))]) {
    const [en, ar] = APPLICANT_NOTICES[name] ?? [];
    assert.ok(en && ar, `no applicant email for "${name}"`);
  }
});

test("private PostgreSQL admissions complete, issue, revoke, and protect an award", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await bootstrap(db);

  const a = crypto.randomUUID(), b = crypto.randomUUID(), supervisor = crypto.randomUUID(), otherSupervisor = crypto.randomUUID();
  const cvA = crypto.randomUUID(), cvB = crypto.randomUUID();
  for (const user of [a, b, supervisor, otherSupervisor]) await db.query("insert into auth.users values ($1)", [user]);
  for (const id of [supervisor, otherSupervisor]) {
    await db.query("insert into public.observership_supervisors values ($1, 'Sample Supervisor', 'Supervising Surgeon')", [id]);
  }
  const reserve = (id, doc) => db.query("select public.observership_reserve_cv($1,$2,$3,$4)", [id, doc, `staging/${doc}`, CV_TYPES.pdf]);
  const submit = async (id, doc) => (await db.query(
    "select public.observership_submit($1,$2,'en',$3,$4,'test') as id", [id, `${id}@example.invalid`, JSON.stringify(applicant), doc],
  )).rows[0].id;
  const action = (id, actor, name, payload = {}) => db.query(
    "select public.observership_transition($1,$2,$3,$4) as event", [id, actor, name, JSON.stringify(payload)],
  );

  await assert.rejects(reserve(a, cvA), /admissions_paused/);
  await db.exec("update public.observership_settings set accepting = true");
  await assert.rejects(submit(a, cvA), /cv_required/);
  await reserve(a, cvA);
  await reserve(b, cvB);
  await assert.rejects(submit(a, cvA), /cv_required/);
  await db.exec("update public.observership_documents set ready = true");
  await assert.rejects(submit(a, cvB), /cv_required/);
  const idA = await submit(a, cvA);
  assert.equal(await submit(a, cvA), idA);
  const idB = await submit(b, cvB);
  assert.equal((await db.query("select count(*)::int as count from public.observership_events")).rows[0].count, 2);

  await db.exec("set role authenticated");
  await assert.rejects(db.query("select * from public.observership_applications"), /permission denied/);
  await assert.rejects(action(idA, supervisor, "review"), /permission denied/);
  await db.exec("reset role");

  await assert.rejects(action(idA, b, "review"), /not_found/);
  await assert.rejects(action(idA, b, "interview", { at: "2024-01-01T11:00+03:00", instructions: "Demo interview" }), /not_found/);
  // One program supervisor role: no claim step, and any listed supervisor may act.
  await action(idA, supervisor, "review");
  await action(idA, otherSupervisor, "interview", { at: "2024-01-01T11:00+03:00", instructions: "Demo interview" });
  assert.equal((await db.query("select supervisor_id from public.observership_applications where id = $1", [idA])).rows[0].supervisor_id, otherSupervisor);
  await action(idB, supervisor, "interview", { at: "2024-01-01T11:00+03:00", instructions: "Demo interview" });
  const offer = { interviewComplete: "on", unit: "Clinic", startDate: "2099-02-01", endDate: "2099-05-01", expiresAt: "2099-01-29T12:00+03:00", schedule: "Agreed", scope: "Observe", requirements: "Agreed" };
  await assert.rejects(action(idA, supervisor, "offer", { ...offer, endDate: "2099-04-01" }), /invalid_offer/);
  await action(idA, supervisor, "offer", offer);
  await assert.rejects(action(idB, supervisor, "offer", offer), /at_capacity/);
  await assert.rejects(action(idA, b, "accept"), /not_found/);
  await db.exec("update public.observership_settings set accepting = false");
  await action(idA, a, "accept");
  await assert.rejects(action(idA, supervisor, "complete", { evidence: "Demo" }), /invalid_transition/);
  await action(idA, supervisor, "clear");
  await assert.rejects(action(idA, supervisor, "complete", { evidence: "Demo" }), /invalid_transition/);

  // Move the accepted dates into the past to exercise the completion gate in a single run.
  await db.query("update public.observership_applications set offer = offer || $1::jsonb where id = $2",
    [JSON.stringify({ startDate: "2024-02-01", endDate: "2024-05-01" }), idA]);
  await action(idA, supervisor, "complete", { evidence: "Demo completion" });
  await assert.rejects(action(idA, b, "issue", { name: "Demo Observer" }), /not_found/);
  await action(idA, supervisor, "issue", { name: "Demo Observer" });
  await assert.rejects(action(idA, supervisor, "issue", { name: "Demo Observer" }), /duplicate key/);
  const issued = (await db.query("select * from public.observership_certificates")).rows[0];
  assert.equal(issued.snapshot.name, "Demo Observer");
  assert.equal(issued.signed_by, supervisor);
  assert.notEqual(issued.id, issued.code);
  await action(idA, supervisor, "revoke", { reason: "Correction" });
  await action(idA, supervisor, "issue", { name: "Updated Observer" });
  const replaced = (await db.query("select * from public.observership_certificates where revoked_at is null")).rows[0];
  assert.notEqual(replaced.code, issued.code);

  for (let attempt = 0; attempt < 30; attempt++) {
    assert.equal((await db.query("select public.observership_verification_allowed('sample') as allowed")).rows[0].allowed, true);
  }
  assert.equal((await db.query("select public.observership_verification_allowed('sample') as allowed")).rows[0].allowed, false);
  assert.equal((await db.query("select public from storage.buckets")).rows[0].public, false);
  assert.deepEqual((await db.query("select allowed_mime_types from storage.buckets")).rows[0].allowed_mime_types, ["application/pdf"]);
  await db.query("delete from auth.users where id = $1", [a]);
  assert.equal((await db.query("select count(*)::int as count from public.observership_applications where id = $1", [idA])).rows[0].count, 0);
  // Issued awards outlive the account, so a shared verification code still answers.
  const kept = (await db.query("select application_id, snapshot, revoked_at from public.observership_certificates where code = $1", [replaced.code])).rows[0];
  assert.equal(kept.application_id, null);
  assert.equal(kept.snapshot.name, "Updated Observer");
  assert.equal(kept.revoked_at, null);
  assert.equal((await db.query("select account_id from public.observership_documents where id = $1", [cvA])).rows[0].account_id, null);
});

test("guest links are expiring and single-use, and guest applications are isolated", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await bootstrap(db);
  const account = crypto.randomUUID();
  await db.query("insert into auth.users values ($1)", [account]);
  const request = async (email, hash, page = "apply") => (await db.query(
    "select public.observership_create_access_link($1,$2,$3) as allowed", [email, hash, page],
  )).rows[0].allowed;
  const redeem = async (hash, session) => (await db.query(
    "select public.observership_redeem_access_link($1,$2) as destination", [hash, session],
  )).rows[0].destination;
  const identity = async (session) => (await db.query(
    "select public.observership_guest_identity($1) as identity", [session],
  )).rows[0].identity;
  const one = "visitor@example.invalid", two = "other@example.invalid";
  assert.equal(await request(one, "link-one"), true);
  assert.equal(await request(one, "too-soon"), false);
  assert.equal(await request(two, "link-two", "my-application"), true);
  assert.equal(await identity("link-one"), null);
  assert.equal(await redeem("link-one", "session-one"), "apply");
  assert.equal(await redeem("link-one", "cannot-reuse"), null);
  assert.equal(await redeem("link-two", "session-two"), "my-application");
  const guest = await identity("session-one");
  const unrelated = await identity("session-two");
  assert.equal(guest.email, one);
  assert.notEqual(guest.id, unrelated.id);
  await db.query("update public.observership_guest_sessions set expires_at = now() - interval '1 second' where token_hash = $1", ["session-two"]);
  assert.equal(await identity("session-two"), null);
  assert.equal(await request("expired@example.invalid", "old-link"), true);
  await db.query("update public.observership_access_links set created_at = now() - interval '31 minutes' where token_hash = $1", ["old-link"]);
  assert.equal(await redeem("old-link", "cannot-redeem"), null);

  await db.exec("update public.observership_settings set accepting = true");
  const document = crypto.randomUUID();
  await db.query("select public.observership_reserve_guest_cv($1,$2,$3,$4)", [guest.id, document, "guest-attachment", CV_TYPES.pdf]);
  const submit = async (owner) => (await db.query(
    "select public.observership_submit_guest($1,'en',$2,$3,'test') as id", [owner, JSON.stringify(applicant), document],
  )).rows[0].id;
  await assert.rejects(submit(guest.id), /cv_required/);
  await db.exec("update public.observership_documents set ready = true");
  await assert.rejects(submit(unrelated.id), /cv_required/);
  const id = await submit(guest.id);
  assert.equal(await submit(guest.id), id);
  const transition = (name, actor, guestActor) => db.query(
    "select public.observership_transition($1,$2,$3,'{}',$4)", [id, actor, name, guestActor],
  );
  await assert.rejects(transition("withdraw", null, unrelated.id), /not_found/);
  await assert.rejects(transition("withdraw", account, null), /not_found/);
  await assert.rejects(transition("review", null, guest.id), /not_found/);
  await transition("withdraw", null, guest.id);
  assert.equal((await db.query("select status from public.observership_applications where id = $1", [id])).rows[0].status, "withdrawn");
  assert.equal((await db.query("select guest_actor from public.observership_events where application_id = $1 and action = 'withdraw'", [id])).rows[0].guest_actor, guest.id);

  await db.exec("set role authenticated");
  await assert.rejects(db.query("select * from public.observership_guest_sessions"), /permission denied/);
  await assert.rejects(db.query("select public.observership_guest_identity('session-one')"), /permission denied/);
  await db.exec("reset role");
});

test("CV uploads accept plain PDFs only and refuse active content", () => {
  const pdf = (body) => new TextEncoder().encode(`%PDF-1.7
${body}
trailer<</Root 1 0 R>>
%%EOF
`);
  assert.deepEqual(Object.values(CV_TYPES), ["application/pdf"]);
  assert.equal(checkCv(pdf("1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj /Font/Helvetica /JSON 1 /XFAx"), CV_TYPES.pdf), "ok");
  for (const body of ["/OpenAction<</S/JavaScript/JS(app.alert(1))>>", "/AA<</O<</S/J#53 (x)>>>>", "/S /Launch /F(cmd.exe)",
    "/Names<</EmbeddedFiles 3 0 R>>", "/Type/EmbeddedFile", "/RichMedia", "/AcroForm<</XFA 5 0 R>>", "/#4a#61vaScript"]) {
    assert.equal(checkCv(pdf(body), CV_TYPES.pdf), "unsafe", body);
  }
  assert.equal(checkCv(pdf(""), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "invalid");
  assert.equal(checkCv(new TextEncoder().encode("PK\u0003\u0004 not a pdf %%EOF"), CV_TYPES.pdf), "invalid");
  assert.equal(checkCv(new TextEncoder().encode("%PDF-1.7 truncated without an end marker"), CV_TYPES.pdf), "invalid");
  const big = new Uint8Array(CV_LIMIT + 1); big.set(pdf(""));
  assert.equal(checkCv(big, CV_TYPES.pdf), "invalid");
});

test("the retention job deletes CVs and applications on schedule and keeps certificates verifiable", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await bootstrap(db);
  const purge = async () => (await db.query("select public.observership_purge() as r")).rows[0].r;
  const app = async (label, status, decidedAgo, action, { certificate = false } = {}) => {
    const user = crypto.randomUUID(), doc = crypto.randomUUID(), id = crypto.randomUUID();
    await db.query("insert into auth.users values ($1)", [user]);
    await db.query("insert into public.observership_documents(id, account_id, object_key, media_type, ready, created_at) values ($1,$2,$3,'application/pdf',true, now() - interval '7 years')", [doc, user, `${user}/${doc}.pdf`]);
    await db.query("insert into storage.objects values ('sst-observership-cv', $1)", [`${user}/${doc}.pdf`]);
    await db.query(`insert into public.observership_applications(id, account_id, cv_id, email, locale, applicant, declaration_version, status)
      values ($1,$2,$3,$4,'en',$5,'test',$6)`, [id, user, doc, `${label}@example.invalid`, JSON.stringify(applicant), status]);
    if (action) await db.query(`insert into public.observership_events(application_id, action, created_at) values ($1,$2, now() - $3::interval)`, [id, action, decidedAgo]);
    let code = null;
    if (certificate) code = (await db.query("insert into public.observership_certificates(application_id, snapshot) values ($1, '{}') returning code", [id])).rows[0].code;
    return { id, doc, key: `${user}/${doc}.pdf`, code };
  };
  const declinedOld = await app("declined-old", "declined", "13 months", "decline");
  const withdrawnRecent = await app("withdrawn-recent", "withdrawn", "11 months", "withdraw");
  const completedOld = await app("completed-old", "completed", "13 months", "complete", { certificate: true });
  const completedAncient = await app("completed-ancient", "completed", "6 years", "complete", { certificate: true });
  const pending = await app("pending", "submitted", null, null);
  await db.query("update public.observership_applications set created_at = now() - interval '3 years' where id = $1", [pending.id]);
  const orphan = async (age) => {
    const doc = crypto.randomUUID();
    await db.query("insert into public.observership_documents(id, object_key, media_type, created_at) values ($1,$2,'application/pdf', now() - $3::interval)", [doc, `loose/${doc}.pdf`, age]);
    await db.query("insert into storage.objects values ('sst-observership-cv', $1)", [`loose/${doc}.pdf`]);
    return { doc, key: `loose/${doc}.pdf` };
  };
  const abandoned = await orphan("26 hours"), uploading = await orphan("2 hours");
  const exists = async (table, id) => (await db.query(`select 1 from public.${table} where id = $1`, [id])).rows.length === 1;

  // Without the Vault secrets nothing is sent to Storage and no CV row is removed.
  let result = await purge();
  assert.equal(result.storage_configured, false);
  assert.equal((await db.query("select count(*)::int as n from net.calls")).rows[0].n, 0);
  assert.ok(await exists("observership_documents", completedOld.doc));

  await db.exec("insert into vault.decrypted_secrets values ('observership_storage_url','https://project.example'), ('observership_storage_key','service-key')");
  await db.exec("delete from net.calls");
  result = await purge();
  const requested = (await db.query("select url, headers from net.calls")).rows;
  assert.deepEqual(requested.map((call) => call.url.replace("https://project.example/storage/v1/object/sst-observership-cv/", "")).sort(),
    [declinedOld.key, completedOld.key, completedAncient.key, abandoned.key].sort());
  assert.equal(requested[0].headers.authorization, "Bearer service-key");
  // Applications past their period are gone; the rest stay.
  assert.equal(await exists("observership_applications", declinedOld.id), false);
  assert.equal(await exists("observership_applications", completedAncient.id), false);
  for (const kept of [withdrawnRecent, completedOld, pending]) assert.ok(await exists("observership_applications", kept.id));
  // Certificates outlive their application and stay verifiable.
  for (const award of [completedOld, completedAncient]) {
    assert.equal((await db.query("select count(*)::int as n from public.observership_certificates where code = $1 and revoked_at is null", [award.code])).rows[0].n, 1);
  }
  assert.equal((await db.query("select application_id from public.observership_certificates where code = $1", [completedAncient.code])).rows[0].application_id, null);
  assert.ok(await exists("observership_documents", uploading.doc));

  // Once Storage has deleted the files, the next run removes their rows; the completed record keeps its data without a CV.
  await db.query("delete from storage.objects where name = any($1)", [[declinedOld.key, completedOld.key, abandoned.key, completedAncient.key]]);
  result = await purge();
  for (const gone of [declinedOld, completedOld, abandoned, completedAncient]) assert.equal(await exists("observership_documents", gone.doc), false);
  assert.equal((await db.query("select cv_id from public.observership_applications where id = $1", [completedOld.id])).rows[0].cv_id, null);
  for (const kept of [withdrawnRecent, pending, uploading]) assert.ok(await exists("observership_documents", kept.doc));

  // Guest housekeeping: expired sessions, used links and unused addresses go; a guest with an application stays.
  const lonely = crypto.randomUUID(), active = crypto.randomUUID();
  await db.query("insert into public.observership_guests(id, email, created_at) values ($1, 'lonely@example.invalid', now() - interval '31 days'), ($2, 'active@example.invalid', now() - interval '31 days')", [lonely, active]);
  await db.query("insert into public.observership_guest_sessions(token_hash, guest_id, expires_at) values ('old', $1, now() - interval '1 hour')", [lonely]);
  await db.query("insert into public.observership_access_links(token_hash, guest_id, destination, used_at) values ('used', $1, 'apply', now())", [lonely]);
  const doc = crypto.randomUUID();
  await db.query("insert into public.observership_documents(id, guest_id, object_key, media_type) values ($1,$2,'g.pdf','application/pdf')", [doc, active]);
  await db.query(`insert into public.observership_applications(guest_id, cv_id, email, locale, applicant, declaration_version)
    values ($1,$2,'active@example.invalid','en',$3,'test')`, [active, doc, JSON.stringify(applicant)]);
  await purge();
  assert.equal((await db.query("select count(*)::int as n from public.observership_guest_sessions")).rows[0].n, 0);
  assert.equal((await db.query("select count(*)::int as n from public.observership_access_links")).rows[0].n, 0);
  assert.equal(await exists("observership_guests", lonely), false);
  assert.ok(await exists("observership_guests", active));
});
