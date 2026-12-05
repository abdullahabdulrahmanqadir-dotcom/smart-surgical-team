import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PDFDocument, StandardFonts } from "pdf-lib";

// Local, disposable preview with invented accounts. Production uses Supabase; the /scan fixture is
// only used when SST_OBSERVERSHIP_SCANNER_URL points at it (the pilot runs without a scanner).
const port = Number(process.env.SST_OBSERVERSHIP_FIXTURE_PORT || "4286");
const sitePort = Number(process.env.SST_OBSERVERSHIP_SITE_PORT || "4287");
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key);
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
  create table public.profiles(id uuid primary key, full_name text, role text not null);
`);
await db.exec(await readFile(new URL("../supabase/migrations/20261205120000_observership.sql", import.meta.url), "utf8"));
await db.exec(await readFile(new URL("../supabase/migrations/20261205130000_observership_guests.sql", import.meta.url), "utf8"));
await db.exec(await readFile(new URL("../supabase/migrations/20261205140000_observership_single_supervisor.sql", import.meta.url), "utf8"));
await db.exec(await readFile(new URL("../supabase/migrations/20261205150000_observership_pdf_only.sql", import.meta.url), "utf8"));
const inbox = new Map();
const accounts = [
  { id: "dbfaed02-0c62-4e03-a56d-c94f52882731", email: "applicant@example.invalid", first: "Demo", last: "Observer" },
  { id: "dbfaed02-0c62-4e03-a56d-c94f52882732", email: "supervisor@example.invalid", first: "Demo", last: "Supervisor" },
  { id: "dbfaed02-0c62-4e03-a56d-c94f52882733", email: "owner@example.invalid", first: "Demo", last: "Owner" },
];
for (const account of accounts) await db.query("insert into auth.users values ($1)", [account.id]);
// Admin → Inbox reads staff roles from profiles. The Owner sees every application there without being a supervisor.
await db.query("insert into public.profiles values ($1,'Demo Applicant','member'),($2,'Demo Supervisor','member'),($3,'Demo Owner','owner')", accounts.map((account) => account.id));
await db.query("insert into public.observership_supervisors values ($1,'Dr. Demo Supervisor','Supervising Surgeon')", [accounts[1].id]);
await db.exec("update public.observership_settings set accepting = true");

const file = await PDFDocument.create();
const page = file.addPage();
page.drawText("Demonstration CV. This applicant is fictional.", { font: await file.embedFont(StandardFonts.Helvetica), x: 55, y: 720 });
const sample = Buffer.from(await file.save());
const sampleHash = createHash("sha256").update(sample).digest("hex");
const storage = new Map();
const postgrestTables = new Set(["profiles", "observership_settings", "observership_supervisors", "observership_documents", "observership_applications", "observership_events", "observership_certificates", "observership_access_links", "observership_guest_sessions"]);
const functions = {
  observership_reserve_cv: ["actor_id", "document_id", "storage_key", "content_type"],
  observership_submit: ["applicant_id", "applicant_email", "application_locale", "form", "document_id", "declaration"],
  observership_transition: ["application_id", "actor_id", "action_name", "payload", "guest_actor_id"],
  observership_create_access_link: ["address", "digest", "next_page"],
  observership_redeem_access_link: ["digest", "session_digest"],
  observership_guest_identity: ["digest"],
  observership_reserve_guest_cv: ["owner_id", "document_id", "storage_key", "content_type"],
  observership_submit_guest: ["owner_id", "application_locale", "form", "document_id", "declaration"],
  observership_verification_allowed: ["key"],
};

const asUser = (account) => ({
  id: account.id, aud: "authenticated", role: "authenticated", email: account.email,
  email_confirmed_at: "2026-01-01T00:00:00Z", created_at: "2026-01-01T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { first_name: account.first, last_name: account.last, organisation: "Example Medical School", country: "Iraq" },
  identities: [],
});
function token(account) {
  const encode = (object) => Buffer.from(JSON.stringify(object)).toString("base64url");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: account.id, exp: 4102444800 })}.fixture-only`;
}
function findAccount(request) {
  return accounts.find((account) => request.headers.authorization === `Bearer ${token(account)}`);
}
function respond(response, status, value, type = "application/json") {
  response.writeHead(status, {
    "content-type": type, "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization,apikey,content-type,x-client-info,x-supabase-api-version",
    "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "cache-control": "no-store",
  });
  response.end(type === "application/json" ? JSON.stringify(value) : value);
}

function selectParts(value) {
  let depth = 0;
  let start = 0;
  const parts = [];
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "(") depth++;
    if (value[i] === ")") depth--;
    if (value[i] === "," && !depth) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  return [...parts, value.slice(start)];
}

async function project(row, fields, filters) {
  if (!fields || fields === "*") return row;
  const result = {};
  for (const field of selectParts(fields)) {
    const nested = /^([a-z]+):([\w!]+)\((.+)\)$/.exec(field);
    if (!nested) {
      if (Object.hasOwn(row, field)) result[field] = row[field];
      continue;
    }
    const [, alias, table, projection] = nested;
    if (table === "observership_applications!inner") {
      const { rows } = await db.query("select account_id,guest_id from public.observership_applications where id = $1", [row.application_id]);
      const owner = projection === "guest_id" ? "guest_id" : "account_id";
      const wanted = filters.get(`application.${owner}`)?.slice(3);
      if (!rows[0] || wanted && rows[0][owner] !== wanted) return null;
      result[alias] = { [owner]: rows[0][owner] };
      continue;
    }
    if (table !== "observership_certificates" && table !== "observership_events") continue;
    const notices = table === "observership_events";
    const query = notices
      ? "select * from public.observership_events where application_id = $1 and notify order by created_at desc limit 1"
      : "select * from public.observership_certificates where application_id = $1";
    const { rows } = await db.query(query, [row.id]);
    result[alias] = await Promise.all(rows.map((child) => project(child, projection, filters)));
  }
  return result;
}

async function rest(request, response, url, body) {
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    const name = url.pathname.split("/").at(-1);
    const args = Object.hasOwn(functions, name) ? functions[name] : null;
    if (!args) return respond(response, 404, {});
    const values = JSON.parse(body);
    const { rows } = await db.query(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) as result`,
      args.map((key) => values[key] ?? null));
    return respond(response, 200, rows[0].result);
  }
  const table = url.pathname.split("/").at(-1);
  if (!postgrestTables.has(table)) return respond(response, 200, []);
  const filters = url.searchParams;
  const values = [];
  const parts = [];
  const allowedColumns = new Set(["id", "cv_id", "status", "action", "account_id", "application_id", "supervisor_id", "singleton", "ready", "code", "revoked_at", "guest_id", "token_hash"]);
  for (const [key, value] of filters) {
    if (!allowedColumns.has(key)) continue;
    if (value === "is.null") parts.push(`${key} is null`);
    if (value.startsWith("eq.")) {
      values.push(value.slice(3));
      parts.push(`${key} = $${values.length}`);
    }
  }
  if (filters.has("or")) {
    const conditions = [];
    for (const item of filters.get("or").replace(/^\(|\)$/g, "").split(",")) {
      const [, column, operator, value] = /^([a-z_]+)\.(eq|is)\.(.+)$/.exec(item) ?? [];
      if (!allowedColumns.has(column)) continue;
      if (operator === "is" && value === "null") conditions.push(`${column} is null`);
      if (operator === "eq") {
        values.push(value);
        conditions.push(`${column} = $${values.length}`);
      }
    }
    if (conditions.length) parts.push(`(${conditions.join(" or ")})`);
  }
  const where = parts.length ? ` where ${parts.join(" and ")}` : "";
  if (request.method === "DELETE" && ["observership_access_links", "observership_guest_sessions"].includes(table) && filters.has("token_hash")) {
    await db.query(`delete from public.${table}${where}`, values);
    return respond(response, 200, []);
  }
  if (request.method === "POST" && table === "observership_events") {
    const event = JSON.parse(body);
    await db.query("insert into public.observership_events(application_id, actor, action, notify) values ($1,$2,$3,$4)",
      [event.application_id, event.actor, event.action, event.notify]);
    return respond(response, 201, []);
  }
  if (request.method === "PATCH") {
    const fields = Object.entries(JSON.parse(body)).filter(([key]) => ["ready", "accepting", "updated_at", "updated_by", "attempted_at", "sent_at"].includes(key));
    await db.query(`update public.${table} set ${fields.map(([key], i) => `${key} = $${values.length + i + 1}`).join(",")}${where}`,
      [...values, ...fields.map(([, value]) => value)]);
    return respond(response, 200, []);
  }
  const order = filters.get("order") === "created_at.desc" ? " order by created_at desc" : "";
  const limit = Math.min(200, Math.max(1, Number(filters.get("limit")) || 200));
  const { rows } = await db.query(`select * from public.${table}${where}${order} limit ${limit}`, values);
  const output = (await Promise.all(rows.map((row) => project(row, filters.get("select"), filters)))).filter(Boolean);
  const single = request.headers.accept?.includes("vnd.pgrst.object");
  return respond(response, 200, single ? output[0] ?? null : output);
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:4286");
  if (request.method === "OPTIONS") return respond(response, 204, null);
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const body = bytes.toString("utf8");
    if (url.pathname === "/demo-inbox" && request.method === "POST") {
      const { email, link } = JSON.parse(body);
      if (typeof email !== "string" || !/^[a-z0-9._+-]+@example\.invalid$/.test(email)) {
        return respond(response, 400, { error: "Use a fictional example.invalid address." });
      }
      const destination = new URL(link);
      if (![`http://localhost:${sitePort}`, `http://127.0.0.1:${sitePort}`].includes(destination.origin) ||
        !/^\/(en|ar)\/observership\/access$/.test(destination.pathname) || !/^#[A-Za-z0-9_-]{43}$/.test(destination.hash)) {
        return respond(response, 400, { error: "Invalid preview link." });
      }
      inbox.set(email, link);
      return respond(response, 200, { ok: true });
    }
    if (url.pathname === "/demo-inbox") {
      const link = inbox.get(url.searchParams.get("email"));
      if (url.searchParams.get("format") === "json") return respond(response, 200, { link: link ?? null });
      const action = link ? `<p><a href="${link}">Open verification link</a></p>` : "<p>No verification link yet. Request one from the preview.</p>";
      return respond(response, 200, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Observership demo inbox</title><main style="font:1rem system-ui;max-width:36rem;margin:3rem auto;padding:1rem"><h1>Observership demo inbox</h1>${action}</main></html>`, "text/html; charset=utf-8");
    }
    if (url.pathname === "/demo-cv.pdf") return respond(response, 200, sample, "application/pdf");
    if (url.pathname === "/scan") return respond(response, 200, { clean: createHash("sha256").update(bytes).digest("hex") === sampleHash });
    if (url.pathname === "/auth/v1/token") {
      const { email, password } = JSON.parse(body);
      const account = accounts.find((fixture) => fixture.email === email && password === "Preview-only-2026!");
      return account
        ? respond(response, 200, { access_token: token(account), refresh_token: token(account), expires_in: 3600, token_type: "bearer", user: asUser(account) })
        : respond(response, 400, { message: "Invalid login credentials" });
    }
    if (url.pathname === "/auth/v1/user") {
      const account = findAccount(request);
      return account ? respond(response, 200, asUser(account)) : respond(response, 401, { message: "Invalid preview session" });
    }
    if (url.pathname.startsWith("/storage/v1/object/")) {
      const key = url.pathname.replace(/^\/storage\/v1\/object\/(?:authenticated\/)?/, "");
      if (request.method === "POST") {
        storage.set(key, { bytes, type: request.headers["content-type"] });
        return respond(response, 200, { Key: key });
      }
      if (request.method === "DELETE") {
        for (const name of JSON.parse(body).prefixes) storage.delete(`${key}/${name}`);
        return respond(response, 200, []);
      }
      const item = storage.get(key);
      return item ? respond(response, 200, item.bytes, item.type) : respond(response, 404, {});
    }
    if (url.pathname === "/test/advance-interview" && request.method === "POST") {
      await db.exec(`update public.observership_applications set interview = interview || '{"at":"2024-02-01T09:00+03:00"}'::jsonb where status = 'interview'`);
      return respond(response, 200, { ok: true });
    }
    if (url.pathname === "/test/advance-placement" && request.method === "POST") {
      await db.exec(`update public.observership_applications set offer = offer || '{"startDate":"2024-03-01","endDate":"2024-06-01"}'::jsonb where status = 'accepted'`);
      return respond(response, 200, { ok: true });
    }
    if (url.pathname.startsWith("/rest/v1/")) return await rest(request, response, url, body);
    return respond(response, 404, {});
  } catch (error) {
    return respond(response, 400, { code: error.code || "fixture_error", message: error.message });
  }
}).listen(port, "127.0.0.1", () => process.stdout.write(`Observership fixtures ready at http://127.0.0.1:${port}\n`));
