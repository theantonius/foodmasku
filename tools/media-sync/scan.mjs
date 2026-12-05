// Scan mapped Dropbox folders -> review thumbnails in R2 + media/candidates.json.
// Reads media/scan.csv (project,folder,match,skip,after,before,kind). after/before: capture-date range
// (Dropbox client_modified, ISO). kind: video or photo to keep only that type.
// preview: seconds of low-res mp4 to make per video (review/…/<hash>.mp4), for telling clips apart. No originals are downloaded for photos:
// thumbnails come from Dropbox's thumbnail API. Videos get a poster grabbed from the first
// seconds via a temporary link (ffmpeg reads only what it needs).
//
// Env: same as sync.mjs.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const env = (k, d) => process.env[k] || d || (() => { throw new Error(`missing env ${k}`); })();
const BUCKET = env("R2_BUCKET", "foodmasku-media");
const PUBLIC = env("MEDIA_BASE", "https://media.foodmasku.com");
const s3 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT || `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
  forcePathStyle: !!process.env.R2_ENDPOINT,
  credentials: { accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY") },
});

const IMG = /\.(jpe?g|png|webp|gif|tiff?|heic)$/i;
const VID = /\.(mp4|mov|m4v)$/i;
// Folders and files that are never deliverables.
const JUNK = /(\/|^)(RAW|PSD|old|Peak Files|Adobe Premiere[^/]*|[^/]*\.PRV|[^/]*-assets|Auto-Save)(\/|$)|\.(psd|ai|prproj|aep|cr2|cr3|arw|nef|dng|xmp|txt|zip)$/i;

function parseCSV(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.some(x => x.trim()));
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || "").trim()])));
}

const ascii = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

let TOKEN;
async function token() {
  const r = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: env("DROPBOX_REFRESH_TOKEN"),
      client_id: env("DROPBOX_APP_KEY"), client_secret: env("DROPBOX_APP_SECRET") }),
  });
  if (!r.ok) throw new Error(`dropbox token: ${r.status} ${await r.text()}`);
  TOKEN = (await r.json()).access_token;
}
async function api(ep, body) {
  const r = await fetch(`https://api.dropboxapi.com/2/${ep}`, {
    method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${ep}: ${r.status} ${await r.text()}`);
  return r.json();
}
async function listAll(folder) {
  // Folder paths are display paths, so the app's root (the user's whole Dropbox) applies.
  let res = await api("files/list_folder", { path: folder, recursive: true, limit: 2000 });
  const out = [...res.entries];
  while (res.has_more) { res = await api("files/list_folder/continue", { cursor: res.cursor }); out.push(...res.entries); }
  return out.filter(e => e[".tag"] === "file");
}
async function thumb(id) {
  const r = await fetch("https://content.dropboxapi.com/2/files/get_thumbnail_v2", {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Dropbox-API-Arg": ascii({ resource: { ".tag": "path", path: id }, format: "jpeg", size: "w640h480", mode: "bestfit" }) },
  });
  if (!r.ok) throw new Error(`thumb ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
async function videoPoster(id, previewSecs) {
  // The temporary link grants access to the original: never let it reach the (public) log.
  const { link } = await api("files/get_temporary_link", { path: id });
  const out = path.join(os.tmpdir(), "poster.jpg");
  const run = (cmd, args, timeout) => {
    try { return execFileSync(cmd, args, { timeout, stdio: ["ignore", "pipe", "pipe"] }); }
    catch (e) { throw new Error(`${cmd} failed (${String(e.stderr || "").replace(/https?:\/\/\S+/g, "[link]").trim().split("\n").pop() || "no output"})`); }
  };
  // Grab at 1s; very short clips fall back to the first frame.
  try { run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "1", "-i", link, "-frames:v", "1", "-vf", "scale=640:-2", out], 120000); }
  catch { run("ffmpeg", ["-y", "-loglevel", "error", "-i", link, "-frames:v", "1", "-vf", "scale=640:-2", out], 120000); }
  const dur = parseFloat(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", link], 60000).toString()) || 0;
  // Optional low-res preview clip (first N seconds) so you can tell look-alike videos apart on the review page.
  let preview = null;
  if (previewSecs) {
    const pv = path.join(os.tmpdir(), "preview.mp4");
    run("ffmpeg", ["-y", "-loglevel", "error", "-t", String(previewSecs), "-i", link, "-map", "0:v:0", "-map", "0:a:0?",
      "-vf", "scale=480:480:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=24",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "32", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-ac", "1",
      "-map_metadata", "-1", "-movflags", "+faststart", pv], 300000);
    preview = fs.readFileSync(pv);
  }
  return { buf: fs.readFileSync(out), dur, preview };
}

const rows = parseCSV(fs.readFileSync(process.argv[2] || "media/scan.csv", "utf8")).filter(r => r.project && r.folder);
await token();
const projects = new Map();
let n = 0, fails = 0;

for (const r of rows) {
  const match = r.match ? new RegExp(r.match, "i") : null;
  const skip = r.skip ? new RegExp(r.skip, "i") : null;
  let files;
  try { files = await listAll(r.folder); }
  catch (e) { console.error(`LIST FAIL ${r.project} ${r.folder}: ${e.message}`); fails++; continue; }
  files = files.filter(f => (IMG.test(f.name) || VID.test(f.name)) && !JUNK.test(f.path_display)
    && (!match || match.test(f.path_display)) && (!skip || !skip.test(f.path_display))
    && (!r.after || f.client_modified >= r.after) && (!r.before || f.client_modified < r.before)
    && (!r.kind || (r.kind === "video" ? VID : IMG).test(f.name)));
  console.log(`${r.project}: ${r.folder} -> ${files.length} files`);
  const list = projects.get(r.project) || [];
  for (const f of files) {
    if (list.some(x => x.id === f.id)) continue;
    const isVid = VID.test(f.name);
    const key = `review/${r.project}/${crypto.createHash("sha1").update(f.id).digest("hex").slice(0, 16)}.jpg`;
    const item = { id: f.id, name: f.name, path: f.path_display, type: isVid ? "video" : "photo", size: f.size,
      date: f.client_modified, thumb: `${PUBLIC}/${key}` };
    try {
      let buf;
      if (isVid) {
        const p = await videoPoster(f.id, +r.preview || 0); buf = p.buf; item.duration = Math.round(p.dur);
        if (p.preview) {
          const pk = key.replace(/\.jpg$/, ".mp4");
          await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: pk, Body: p.preview, ContentType: "video/mp4", CacheControl: "public, max-age=3600" }));
          item.preview = `${PUBLIC}/${pk}`;
        }
      }
      else buf = await thumb(f.id);
      const meta = await sharp(buf).metadata(); item.w = meta.width; item.h = meta.height;
      await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: buf, ContentType: "image/jpeg", CacheControl: "public, max-age=3600" }));
      n++;
    } catch (e) { item.thumb = null; item.error = e.message; fails++; console.error(`THUMB FAIL ${f.path_display}: ${e.message}`); }
    list.push(item);
  }
  projects.set(r.project, list);
}

// Merge into the existing list: scan.csv only names the folders to (re)scan now.
// A project scanned now keeps its earlier items (from other folders) and gains the new ones.
const outFile = "media/candidates.json";
const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")).projects : [];
const merged = prev.map(p => {
  const fresh = projects.get(p.project);
  if (!fresh) return p;
  projects.delete(p.project);
  const byId = new Map(p.items.map(i => [i.id, i]));
  for (const i of fresh) byId.set(i.id, i);
  return { project: p.project, items: [...byId.values()] };
});
for (const [project, items] of projects) merged.push({ project, items });
// Within a folder, oldest first (camera exports have random names, so date is the useful order).
const dir = x => x.path.slice(0, x.path.lastIndexOf("/"));
for (const p of merged) p.items.sort((a, b) => dir(a).localeCompare(dir(b)) || (a.date || "").localeCompare(b.date || "") || a.path.localeCompare(b.path));
fs.writeFileSync(outFile, JSON.stringify({ generated: new Date().toISOString(), projects: merged }, null, 1));
console.log(`thumbnails ${n}, failures ${fails}, wrote ${outFile}`);
