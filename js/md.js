// Tiny parser for the /content markdown files.
// Format: "## Title" starts an entry; "key: value" lines set fields;
// other lines become entry.body. Bare URLs on their own line become entries with {url}.
window.MD = {
  async load(name) {
    try {
      const res = await fetch(`content/${name}.md`, { cache: "no-cache" });
      if (!res.ok) return [];
      return this.parse(await res.text());
    } catch { return []; }
  },

  parse(text) {
    const entries = [];
    let cur = null;
    text = text.replace(/<!--[\s\S]*?-->/g, ""); // drop comments, including multi-line ones
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith("## ")) {
        cur = { title: line.slice(3).trim(), body: [] };
        entries.push(cur);
        continue;
      }
      if (/^https?:\/\/\S+$/.test(line) && !cur) {
        entries.push({ url: line, body: [] });
        continue;
      }
      const kv = line.match(/^([a-z_]+):\s*(.*)$/i);
      if (kv && cur && !/^https?$/i.test(kv[1])) {
        cur[kv[1].toLowerCase()] = kv[2];
        continue;
      }
      if (line.startsWith("# ")) continue;
      if (!cur) { cur = { title: "", body: [] }; entries.push(cur); }
      cur.body.push(line.replace(/^-\s+/, ""));
    }
    return entries;
  },
};
