#!/usr/bin/env python3
"""Grab a preview image for each story in content/press.md.

For every entry that has a link: but no image:, this fetches the article page,
finds its share image (og:image / twitter:image), saves a small copy to
content/media/press/, and adds an image: line to press.md.

Run from the repo root:  python3 tools/press-previews.py
Safe to re-run: entries that already have an image, or are marked no_image: yes, are skipped.
"""
import html, os, re, shutil, subprocess, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRESS = os.path.join(ROOT, "content", "press.md")
OUT = os.path.join(ROOT, "content", "media", "press")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

META = [
    r'<meta[^>]+property=["\']og:image(?::secure_url)?["\'][^>]+content=["\']([^"\']+)',
    r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image',
    r'<meta[^>]+name=["\']twitter:image(?::src)?["\'][^>]+content=["\']([^"\']+)',
    r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+name=["\']twitter:image',
]

def get(url, limit=None):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read(limit) if limit else r.read(), r.headers.get("Content-Type", "")

def find_image(page_url):
    body, _ = get(page_url, 600_000)
    text = body.decode("utf-8", "ignore")
    for pat in META:
        m = re.search(pat, text, re.I)
        if m:
            return urllib.parse.urljoin(page_url, html.unescape(m.group(1)))
    return None

def slugify(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:60] or "story"

def shrink(path):
    # macOS has sips built in; make it 400px max so the News list loads fast.
    if shutil.which("sips"):
        subprocess.run(["sips", "-Z", "400", "-s", "format", "jpeg", path, "--out", path],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def main():
    import urllib.parse  # noqa: F401  (used in find_image)
    os.makedirs(OUT, exist_ok=True)
    lines = open(PRESS, encoding="utf-8").read().split("\n")
    out, i, added, failed = [], 0, 0, []
    while i < len(lines):
        line = lines[i]
        out.append(line)
        if line.startswith("## "):
            title = line[3:].strip()
            block = []
            j = i + 1
            while j < len(lines) and not lines[j].startswith("## "):
                block.append(lines[j]); j += 1
            fields = dict(re.match(r"^([a-z_]+):\s*(.*)$", b).groups() for b in block if re.match(r"^([a-z_]+):", b))
            link = fields.get("link", "")
            if link and not fields.get("image") and not fields.get("no_image"):
                try:
                    img = find_image(link)
                    if not img:
                        raise ValueError("no share image on page")
                    data, ctype = get(img)
                    ext = ".png" if "png" in ctype else ".webp" if "webp" in ctype else ".jpg"
                    name = slugify(f"{fields.get('outlet','')}-{title}") + ext
                    path = os.path.join(OUT, name)
                    open(path, "wb").write(data)
                    shrink(path)
                    # insert image: right after link:
                    for k, b in enumerate(block):
                        if b.startswith("link:"):
                            block.insert(k + 1, f"image: media/press/{name}")
                            break
                    added += 1
                    print(f"✓ {fields.get('outlet','')}: {title[:60]}")
                except Exception as e:
                    failed.append(f"{fields.get('outlet','')}: {title[:60]} ({e})")
            out.extend(block)
            i = j
            continue
        i += 1
    open(PRESS, "w", encoding="utf-8").write("\n".join(out))
    print(f"\nAdded {added} preview images.")
    if failed:
        print(f"No image for {len(failed)} (they'll show without a thumbnail):")
        for f in failed:
            print("  - " + f)

if __name__ == "__main__":
    import urllib.parse
    main()
