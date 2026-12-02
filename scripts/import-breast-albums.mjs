import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

// Imports one batch of breast case albums prepared from the team's Word
// documents (owner's decisions 2026-12-02: consent confirmed, publish in
// checked batches of ten). Mirrors scripts/import-sst-gallery-cases.mjs:
// photos go to the smart-media R2 bucket and are served by /api/media;
// rows match the recent Head & Neck albums (case_article, Clinical
// education, labelled case_sections, Prof. Abdulwahid as contributor).
//
//   node scripts/import-breast-albums.mjs <batch.json> <processed-photos-dir> [--dry-run]
//
// The batch JSON holds de-identified text only; the photos were already
// redacted, cropped, stripped of metadata and converted to WebP.
// Refuses to touch a slug that already exists, so a re-run cannot duplicate
// or silently overwrite a published case.

for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([^#=]+)=(.*)$/);
  if (match) process.env[match[1].trim()] = match[2].trim().replace(/^['"]|['"]$/g, "");
}

const [batchPath, photosDir, flag] = process.argv.slice(2);
const dryRun = flag === "--dry-run";
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const R2_BUCKET = "smart-media";
const CANONICAL = new Set(["presentation", "imaging", "procedure", "histopathology", "outcome"]);
const LEAD = "Prof. Abdulwahid M. Salih";

const slugify = (value) => value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const escapeHtml = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Runs the project's own wrangler through Node directly: going through cmd.exe
// and npx on Windows double-quoted the arguments and npm rejected them.
const WRANGLER = path.resolve("node_modules/wrangler/bin/wrangler.js");
function putObject(storagePath, file) {
  execFileSync(process.execPath, [WRANGLER, "r2", "object", "put", `${R2_BUCKET}/${storagePath}`, "--file", file, "--content-type", "image/webp", "--remote"], { stdio: "pipe" });
}

const batch = JSON.parse(fs.readFileSync(batchPath, "utf8"));
const { data: topics, error: topicError } = await supabase.from("topics").select("id,slug,parent_id");
if (topicError) throw topicError;
const { data: lead, error: leadError } = await supabase.from("contributors").select("id").eq("display_name", LEAD).single();
if (leadError) throw leadError;

const now = Date.now();
for (const [index, item] of batch.entries()) {
  const slug = slugify(item.title);
  const topic = topics.find((candidate) => candidate.slug === item.topic);
  if (!topic) throw new Error(`${slug}: topic ${item.topic} does not exist`);
  const { data: existing } = await supabase.from("content_items").select("id").eq("slug", slug).maybeSingle();
  if (existing) { console.log(`SKIP (already exists): ${slug}`); continue; }

  const files = fs.readdirSync(path.join(photosDir, item.case)).filter((name) => name.endsWith(".webp")).sort();
  if (files.length !== item.images.keep.length) throw new Error(`${slug}: expected ${item.images.keep.length} photos, found ${files.length}`);
  const coverPosition = item.images.keep.indexOf(item.images.cover);
  if (coverPosition < 0) throw new Error(`${slug}: cover image ${item.images.cover} is not among the kept photos`);

  const sections = item.sections.map(([key, label, text]) => ({
    key: CANONICAL.has(key) ? key : `section-${randomBytes(6).toString("hex")}`,
    label,
    body: `<p>${escapeHtml(text)}</p>`,
  }));
  const media = files.map((name, sortOrder) => {
    const storagePath = `topics/breast/${slug}/${String(sortOrder + 1).padStart(2, "0")}-${randomBytes(4).toString("hex")}.webp`;
    return { file: path.join(photosDir, item.case, name), storage_path: storagePath, public_url: `/api/media/${storagePath}`, kind: "image", alt_text: null, caption: null, sort_order: sortOrder };
  });
  const publishedAt = new Date(now - index * 60_000).toISOString();

  if (dryRun) {
    console.log(`DRY ${slug}\n    topic ${item.topic}, ${sections.length} sections, ${media.length} photos, cover #${coverPosition + 1}, published ${publishedAt}`);
    continue;
  }

  for (const entry of media) putObject(entry.storage_path, entry.file);

  const { data: saved, error } = await supabase.from("content_items").insert({
    title: item.title, slug, summary: item.summary, kind: "case_article", status: "published", access_level: "public",
    level: "Clinical education", published_at: publishedAt, updated_at: publishedAt, contributor_id: lead.id,
    thumbnail_source: "image", thumbnail_media_path: media[coverPosition].storage_path,
    case_sections: sections, is_teaching: false, justify_body: true,
  }).select("id").single();
  if (error) throw new Error(`${slug}: ${error.message}`);

  const rows = [
    ["content_topics", [topic.id, topic.parent_id].filter(Boolean).map((topic_id) => ({ content_id: saved.id, topic_id }))],
    ["content_contributors", [{ content_id: saved.id, contributor_id: lead.id }]],
    ["content_media", media.map(({ file, ...row }) => ({ ...row, content_id: saved.id }))],
  ];
  for (const [table, values] of rows) {
    const { error: insertError } = await supabase.from(table).insert(values);
    if (insertError) throw new Error(`${slug} ${table}: ${insertError.message}`);
  }
  console.log(`Imported: ${slug} (${media.length} photos)`);
}
