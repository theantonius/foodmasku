// Dropbox -> web masters -> R2.
// Reads media/manifest.csv. For each row: skip if already in R2, else download the
// original from Dropbox, make a capped web copy, upload. Originals never leave this runner.
//
// Photos: 2400px long edge, JPEG q85, metadata stripped.
// Videos: short side <= 1080, H.264 ~5 Mbps, AAC, faststart, metadata stripped, + poster JPEG.
//
// Env: DROPBOX_APP_KEY, DROPBOX_APP_SECRET, DROPBOX_REFRESH_TOKEN,
//      R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (default foodmasku-media)
//      FORCE=1 re-uploads everything; ONLY=<project> limits to one project.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import sharp from "sharp";
import { S3Client, HeadObjectCommand, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

const env = (k, d) => process.env[k] || d || (() => { throw new Error(`missing env ${k}`); })();
const BUCKET = env("R2_BUCKET", "foodmasku-media");
const FORCE = process.env.FORCE === "1";
const ONLY = process.env.ONLY || "";
const MANIFEST = process.argv[2] || "media/manifest.csv";

const PHOTO_MAX = 2400;
const VIDEO_SHORT_SIDE = 1080;
const THUMB = 480; // grid thumbnails: <base>-thumb.jpg, square-cropped by CSS, so keep the short side >= 480

const s3 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT || `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
  forcePathStyle: !!process.env.R2_ENDPOINT,
  credentials: { accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY") },
});

// Minimal CSV parser (quoted fields, commas, newlines in quotes).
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

// Test hook: read "Dropbox" files from a local folder instead of the API.
const MOCK = process.env.DROPBOX_MOCK_DIR;

// Retry network calls a few times: a run once died on a single connect timeout.
async function retry(fn, tries = 4) {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, 2000 * i)); }
  }
}

async function dropboxToken() {
  if (MOCK) return "mock";
  const r = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: env("DROPBOX_REFRESH_TOKEN"),
      client_id: env("DROPBOX_APP_KEY"),
      client_secret: env("DROPBOX_APP_SECRET"),
    }),
  });
  if (!r.ok) throw new Error(`dropbox token: ${r.status} ${await r.text()}`);
  return (await r.json()).access_token;
}

async function download(token, src, dest) {
  if (MOCK) { fs.copyFileSync(path.join(MOCK, path.basename(src)), dest); return; }
  // Dropbox-API-Arg must be ASCII: escape non-ASCII as \uXXXX.
  const arg = JSON.stringify({ path: src }).replace(/[\u007f-￿]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  const r = await fetch("https://content.dropboxapi.com/2/files/download", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Dropbox-API-Arg": arg },
  });
  if (!r.ok) throw new Error(`download ${src}: ${r.status} ${await r.text()}`);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(dest));
}

async function head(key) {
  try { return await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key })); }
  catch (e) { if (e.$metadata?.httpStatusCode === 404 || e.name === "NotFound") return null; throw e; }
}
const exists = async key => !!(await head(key));

// Covers and trims can change, so those files are cached briefly; everything else is immutable.
async function put(key, file, type, meta = {}, cache = "public, max-age=31536000, immutable") {
  await s3.send(new PutObjectCommand({
    Bucket: BUCKET, Key: key, Body: fs.readFileSync(file), ContentType: type, Metadata: meta, CacheControl: cache,
  }));
}
const SHORT = "public, max-age=300";

async function getObject(key) {
  const r = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  return Buffer.from(await r.Body.transformToByteArray());
}

async function thumbFrom(input, outFile) {
  await sharp(input, { failOn: "none" }).rotate()
    .resize(THUMB, THUMB, { fit: "outside", withoutEnlargement: true })
    .jpeg({ quality: 78, mozjpeg: true }).toFile(outFile);
}

async function photo(srcFile, outFile) {
  await sharp(srcFile, { failOn: "none" })
    .rotate() // apply EXIF orientation before metadata is dropped
    .resize(PHOTO_MAX, PHOTO_MAX, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85, mozjpeg: true })
    .toFile(outFile); // sharp drops EXIF/GPS unless withMetadata() is called
}

// trim "a-b" in seconds (e.g. "0-21") keeps only that part.
const trimArgs = t => { const m = (t || "").match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/); return m ? ["-ss", m[1], "-to", m[2]] : []; };

function grabFrame(input, at, out) {
  // A time at or past the end (the browser can report a hair more than the encoded length) uses the last frame.
  const dur = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input]).toString()) || 0;
  const t = dur ? Math.max(0, Math.min(+at, dur - 0.2)) : +at;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", t.toFixed(2), "-i", input, "-frames:v", "1", "-q:v", "2", out],
    { stdio: ["ignore", "ignore", "pipe"] });
  if (!fs.existsSync(out) || !fs.statSync(out).size)
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-sseof", "-0.5", "-i", input, "-frames:v", "1", "-q:v", "2", out],
      { stdio: ["ignore", "ignore", "pipe"] });
}

function video(srcFile, outFile, posterFile, trim, posterAt) {
  const s = VIDEO_SHORT_SIDE;
  const scale = `scale='if(gt(iw,ih),-2,min(${s},iw))':'if(gt(iw,ih),min(${s},ih),-2)'`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...trimArgs(trim), "-i", srcFile,
    "-vf", scale, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-maxrate", "5M", "-bufsize", "10M",
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-map_metadata", "-1", "-movflags", "+faststart", outFile]);
  const dur = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", outFile]).toString()) || 0;
  const at = posterAt !== "" && posterAt != null ? Math.min(+posterAt, Math.max(0, dur - 0.1)) : Math.min(1, dur / 2);
  const raw = posterFile + ".raw.jpg";
  grabFrame(outFile, at.toFixed(2), raw);
  return { dur, raw };
}

const rows = parseCSV(fs.readFileSync(MANIFEST, "utf8")).filter(r => r.slug && r.dropbox && (!ONLY || r.project === ONLY));
console.log(`${rows.length} rows${ONLY ? ` (project ${ONLY})` : ""}`);
// Only connect to Dropbox when a file actually has to be downloaded.
let token;
const getToken = async () => (token ||= await retry(dropboxToken));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "media-"));
let done = 0, skipped = 0, failed = 0;

for (const r of rows) {
  const base = `projects/${r.project}/${r.slug}`;
  const isVideo = r.type === "video";
  const key = isVideo ? `${base}.mp4` : `${base}.jpg`;
  const thumbKey = `${base}-thumb.jpg`;
  const trim = isVideo ? (r.trim || "") : "", posterAt = isVideo ? (r.poster_at || "") : "";
  const cur = FORCE ? null : await head(key);
  // A different trim means the video itself must be re-made from the original.
  const needVideo = !cur || (isVideo && (cur.Metadata?.trim || "") !== trim);
  if (!needVideo && isVideo) {
    const poster = await head(`${base}-poster.jpg`);
    if ((poster?.Metadata?.["poster-at"] || "") !== posterAt) {
      // New cover frame: grab it from the copy already on R2, no Dropbox download.
      try {
        const raw = path.join(tmp, "frame.jpg"), p = path.join(tmp, "poster.jpg"), t = path.join(tmp, "thumb.jpg");
        const mp4 = path.join(tmp, "copy.mp4");
        await pipeline(Readable.from((await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))).Body), fs.createWriteStream(mp4));
        grabFrame(mp4, posterAt || "1", raw);
        await photo(raw, p); await thumbFrom(p, t);
        await put(`${base}-poster.jpg`, p, "image/jpeg", { "poster-at": posterAt }, SHORT);
        await put(thumbKey, t, "image/jpeg", {}, SHORT);
        console.log(`cover ${base} at ${posterAt || "default"}s`); done++;
      } catch (e) { failed++; console.error(`FAIL cover ${r.project}/${r.slug}: ${String(e.stderr || e.message).replace(/https?:\/\/\S+/g, "[url]").trim().split("\n").pop()}`); }
      finally { for (const f of fs.readdirSync(tmp)) fs.rmSync(path.join(tmp, f), { force: true }); }
      continue;
    }
  }
  if (!needVideo) {
    if (await exists(thumbKey)) { skipped++; continue; }
    // Older upload without a thumbnail: make one from the copy already in R2.
    try {
      const t = path.join(tmp, "thumb.jpg");
      await thumbFrom(await getObject(isVideo ? `${base}-poster.jpg` : key), t);
      await put(thumbKey, t, "image/jpeg");
      console.log(`thumb ${thumbKey}`); done++;
    } catch (e) { failed++; console.error(`FAIL thumb ${r.project}/${r.slug}: ${e.message}`); }
    continue;
  }
  const src = path.join(tmp, "src" + (path.extname(r.dropbox_name || "") || (isVideo ? ".mov" : ".jpg")));
  try {
    await retry(async () => download(await getToken(), r.dropbox, src));
    if (isVideo) {
      const out = path.join(tmp, "out.mp4"), poster = path.join(tmp, "poster.jpg");
      const { dur, raw } = video(src, out, poster, trim, posterAt);
      await photo(raw, poster);
      await put(`${base}-poster.jpg`, poster, "image/jpeg", { "poster-at": posterAt }, SHORT);
      const t = path.join(tmp, "thumb.jpg"); await thumbFrom(poster, t); await put(thumbKey, t, "image/jpeg", {}, SHORT);
      await put(key, out, "video/mp4", { trim }, trim ? SHORT : undefined);
      console.log(`video ${key} ${dur.toFixed(1)}s ${(fs.statSync(out).size / 1e6).toFixed(1)}MB`);
    } else {
      const out = path.join(tmp, "out.jpg");
      await photo(src, out);
      const m = await sharp(out).metadata();
      if (Math.max(m.width, m.height) > PHOTO_MAX) throw new Error("size cap check failed");
      await put(key, out, "image/jpeg");
      const t = path.join(tmp, "thumb.jpg"); await thumbFrom(out, t); await put(thumbKey, t, "image/jpeg");
      console.log(`photo ${key} ${m.width}x${m.height} ${(fs.statSync(out).size / 1e3).toFixed(0)}KB`);
    }
    done++;
  } catch (e) {
    failed++; console.error(`FAIL ${r.project}/${r.slug}: ${e.message}`);
  } finally {
    for (const f of fs.readdirSync(tmp)) fs.rmSync(path.join(tmp, f), { force: true });
  }
}
console.log(`uploaded ${done}, skipped ${skipped} (already in R2), failed ${failed}`);
if (failed) process.exit(1);
