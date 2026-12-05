import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const origin = process.env.SST_OBSERVERSHIP_ORIGIN || "http://localhost:4287";
const fixtures = `http://127.0.0.1:${process.env.SST_OBSERVERSHIP_FIXTURE_PORT || "4286"}`;
const json = { "content-type": "application/json" };

async function login(address) {
  const response = await fetch(`${fixtures}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: json, body: JSON.stringify({ email: `${address}@example.invalid`, password: "Preview-only-2026!" }),
  });
  assert.equal(response.status, 200);
  return (await response.json()).access_token;
}

async function call(path, { token, body, type = "application/json", expected = 200 } = {}) {
  const headers = { ...(body !== undefined ? { "content-type": type } : {}) };
  if (token?.startsWith("sst_observer_access=")) headers.cookie = token;
  else if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`${origin}/api/observership${path}`, {
    headers, method: body === undefined ? "GET" : "POST", body: type === "application/json" && body !== undefined ? JSON.stringify(body) : body,
  });
  assert.equal(response.status, expected, `${path} => ${response.status}: ${response.ok ? "" : await response.clone().text()}`);
  assert.match(response.headers.get("cache-control"), /no-store/);
  return type === "application/json" && !response.headers.get("content-disposition") ? response.json() : response;
}

for (const path of ["/en/observership", "/ar/observership", "/en/observership/apply", "/en/observership/supervisor", "/en/verify"]) {
  const response = await fetch(`${origin}${path}`);
  assert.equal(response.status, 200, `${path} => ${response.status}`);
  assert.match(response.headers.get("cache-control") || "", /no-store/, path);
  assert.match(response.headers.get("x-robots-tag") || "", /noindex/, path);
}
async function guestSession(email, destination = "apply") {
  await call("/access", { body: { action: "request", email, destination }, expected: 202 });
  const mailbox = new URL("/demo-inbox", fixtures);
  mailbox.searchParams.set("email", email);
  mailbox.searchParams.set("format", "json");
  const { link } = await (await fetch(mailbox)).json();
  const url = new URL(link);
  assert.equal(url.origin, origin);
  const page = await fetch(url);
  assert.equal(page.status, 200);
  const body = { action: "confirm", token: url.hash.slice(1) };
  const confirmation = await fetch(`${origin}/api/observership/access`, { method: "POST", headers: json, body: JSON.stringify(body) });
  assert.equal(confirmation.status, 200);
  const cookie = confirmation.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  assert.match(cookie, /Path=\/api\/observership/);
  assert.equal((await confirmation.json()).destination, destination);
  await call("/access", { body, expected: 410 });
  return cookie.split(";")[0];
}
const guest = process.argv.includes("--guest");
const address = `guest-${crypto.randomUUID()}@example.invalid`;
const applicant = guest ? await guestSession(address) : await login("applicant");
const supervisor = await login("supervisor");
await call("", { expected: 401 });
await call("/supervisor", { token: applicant, expected: guest ? 401 : 403 });
const sampleCv = await (await fetch(`${fixtures}/demo-cv.pdf`)).arrayBuffer();
if (guest) {
  assert.equal((await call("", { token: applicant })).email, address);
  await call("/cv", { body: sampleCv, type: "application/pdf", expected: 401 });
}
const scripted = new TextEncoder().encode("%PDF-1.7\n1 0 obj<</OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n%%EOF\n");
assert.equal((await (await call("/cv", { token: applicant, body: scripted, type: "application/pdf", expected: 422 })).json()).error, "cv_unsafe");
await call("/cv", { token: applicant, body: new TextEncoder().encode("PK word"), type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", expected: 415 });
const cv = await call("/cv", { token: applicant, body: sampleCv, type: "application/pdf", expected: 201 });
const { id: cvId } = await cv.json();

const form = {
  action: "submit", locale: "en", firstName: "Demo", lastName: "Observer", role: "student", training: "Final year",
  specialty: "Surgical education", institution: "Example Medical School", country: "Iraq", goals: "Observe clinic teaching.",
  interests: ["head-neck"], declaration: true,
};
assert.equal((await call("", { token: applicant, body: form, expected: 400 })).error, "cv_required");
const { id } = await call("", { token: applicant, body: { ...form, cvId }, expected: 201 });
if (guest) {
  const unrelated = await guestSession(`other-${crypto.randomUUID()}@example.invalid`, "my-application");
  assert.deepEqual((await call("", { token: unrelated })).applications, []);
  await call(`/cv?application=${id}`, { token: unrelated, expected: 404 });
  await call("", { token: unrelated, body: { id, action: "withdraw" }, expected: 404 });
}
const queue = await call("/supervisor", { token: supervisor });
assert.ok(queue.applications.some((application) => application.id === id));
const step = (action, fields = {}) => call("/supervisor", { token: supervisor, body: { id, action, ...fields } });
// No claim step: the program supervisor opens the CV straight from the queue.
const downloaded = await call(`/cv?application=${id}`, { token: supervisor });
assert.deepEqual(await downloaded.arrayBuffer(), sampleCv);
await step("review");
await step("interview", { at: "2099-01-01T09:00+03:00", instructions: "Demo interview" });
await fetch(`${fixtures}/test/advance-interview`, { method: "POST" });
await step("offer", {
  interviewComplete: "on", unit: "Example clinic", startDate: "2099-02-01", endDate: "2099-05-01", expiresAt: "2099-01-30T09:00+03:00",
  schedule: "As agreed at interview", scope: "Observation", requirements: "Evidence agreed in the interview",
});
await call("/supervisor", { token: supervisor, body: { action: "admissions", accepting: false } });
assert.equal((await call("", { token: applicant })).applications[0].status, "offered");
await call("", { token: applicant, body: { id, action: "accept" } });
await step("clear");
await fetch(`${fixtures}/test/advance-placement`, { method: "POST" });
await step("complete", { evidence: "Demo evidence" });
await step("issue", { name: "سارة أحمد كريم" });
const award = (await call("", { token: applicant })).applications[0].award;
assert.ok(award.code);
await call(`/certificate?id=${award.id}`, { token: supervisor, expected: 404 });
const pdf = await call(`/certificate?id=${award.id}`, { token: applicant });
assert.equal(pdf.headers.get("content-type"), "application/pdf");
const bytes = Buffer.from(await pdf.arrayBuffer());
assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
await mkdir("scratch/observership-pdf", { recursive: true });

const verification = await call("/verify", { body: { code: award.code } });
assert.equal(verification.status, "valid");
assert.deepEqual(Object.keys(verification).sort(), ["endDate", "issued", "name", "startDate", "status", "unit"]);
await step("revoke", { reason: "Demo revocation" });
assert.deepEqual(await call("/verify", { body: { code: award.code } }), { status: "revoked" });
await call(`/certificate?id=${award.id}`, { token: applicant, expected: 404 });
await step("issue", { name: "سارة أحمد كريم" });
const replacement = (await call("", { token: applicant })).applications[0].award;
assert.notEqual(replacement.code, award.code);
assert.equal((await call("/verify", { body: { code: replacement.code } })).status, "valid");
const finalPdf = await call(`/certificate?id=${replacement.id}`, { token: applicant });
await writeFile("scratch/observership-pdf/preview-certificate.pdf", Buffer.from(await finalPdf.arrayBuffer()));
await call("/supervisor", { token: supervisor, body: { action: "admissions", accepting: true } });
// Admin → Inbox: the Owner reads every application and CV, as with MDT inquiries; nobody else does.
const adminList = (token) => fetch(`${origin}/api/admin/observership`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
const owner = await login("owner");
const listed = await adminList(owner);
assert.equal(listed.status, 200);
assert.match(listed.headers.get("cache-control"), /no-store/);
assert.ok((await listed.json()).data.some((application) => application.id === id));
assert.equal((await adminList(supervisor)).status, 403, "a supervisor without a staff role does not see the Admin inbox");
if (!guest) assert.equal((await adminList(applicant)).status, 403);
assert.deepEqual(await (await call(`/cv?application=${id}`, { token: owner })).arrayBuffer(), sampleCv);
if (guest) {
  await call("/access", { token: applicant, body: { action: "end" } });
  await call("", { token: applicant, expected: 401 });
}
process.stdout.write(`${guest ? "Email-only guest" : "Site account"} flow passed from application through private CV, placement, certificate and revocation.\n`);
