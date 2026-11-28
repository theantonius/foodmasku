// App registry. Each app: id, name, icon (placeholder emoji until real icons), color, and render(body) or link.
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isNative = () => document.body.classList.contains("native");

window.APPS = [
  {
    id: "instagram", name: "Instagram", icon: "📷", color: "linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)",
    async render(body) {
      const posts = await MD.load("instagram");
      body.innerHTML = `
        <div class="ig-head">
          <div class="ig-avatar"><div>🎭</div></div>
          <div><strong>foodmasku</strong><div class="sub">${posts.length} posts</div></div>
        </div>
        ${posts.length ? `<div class="ig-grid">${posts.map((p, i) =>
          `<button data-i="${i}" aria-label="${esc(p.title)}" style="background-image:url('content/${esc(p.image)}')"></button>`).join("")}</div>`
          : `<p class="empty">Add posts to content/instagram.md</p>`}`;
      body.querySelectorAll(".ig-grid button").forEach(b => b.onclick = () => {
        const p = posts[b.dataset.i];
        body.innerHTML = `
          <div class="ig-post">
            <img src="content/${esc(p.image)}" alt="${esc(p.alt || p.title)}">
            <p class="cap"><strong>foodmasku</strong> ${esc(p.caption || p.title)}</p>
            <a href="${esc(p.url)}" target="_blank" rel="noopener">View on Instagram</a>
          </div>`;
      });
    },
  },
  {
    id: "photos", name: "Photos", icon: "🌼", color: "#fff",
    async render(body) {
      const photos = await MD.load("photos");
      body.innerHTML = photos.length
        ? `<div class="photo-grid">${photos.map(p => `<img loading="lazy" src="content/${esc(p.image)}" alt="${esc(p.alt || p.title)}">`).join("")}</div>`
        : `<p class="empty">Add photos to content/photos.md</p>`;
    },
  },
  {
    id: "videos", name: "Videos", icon: "▶️", color: "#ff3b30",
    async render(body) {
      const vids = await MD.load("videos");
      body.innerHTML = vids.length ? vids.map(v => `
        <div class="video-card">
          ${v.stream ? `<iframe loading="lazy" src="https://iframe.videodelivery.net/${esc(v.stream)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(v.title)}"></iframe>`
            : `<div class="ph"></div>`}
          <div class="meta">${esc(v.title)}</div>
        </div>`).join("") : `<p class="empty">Add videos to content/videos.md</p>`;
    },
  },
  {
    id: "notes", name: "Notes", icon: "📝", color: "#ffcc00",
    async render(body) {
      const notes = await MD.load("notes");
      body.innerHTML = notes.map(n => `<article class="note"><h2>${esc(n.title)}</h2>${n.body.map(p => `<p>${esc(p)}</p>`).join("")}</article>`).join("")
        || `<p class="empty">Add your bio to content/notes.md</p>`;
    },
  },
  {
    id: "contacts", name: "Contacts", icon: "👤", color: "#8e8e93",
    async render(body) {
      const links = await MD.load("contacts");
      body.innerHTML = links.length ? `<div class="list">${links.map(l =>
        `<a href="${esc(l.url)}" target="_blank" rel="noopener"><span>${esc(l.title)}</span></a>`).join("")}</div>`
        : `<p class="empty">Add links to content/contacts.md</p>`;
    },
  },
  {
    id: "settings", name: "Settings", icon: "⚙️", color: "#8e8e93",
    async render(body) {
      const versions = await MD.load("changelog");
      body.innerHTML = `<div class="list"><div class="row"><span>Software Update</span></div></div>` +
        versions.map(v => `<div class="update"><h3>${esc(v.title)}</h3>${v.date ? `<div class="sub">${esc(v.date)}</div>` : ""}<ul>${v.body.map(b => `<li>${esc(b)}</li>`).join("")}</ul></div>`).join("");
    },
  },
];

// Social link-outs (dock). url = web, app = app deep link (used on real phones).
window.SOCIALS = [
  { id: "tiktok", name: "TikTok", icon: "🎵", color: "#000", url: "https://www.tiktok.com/@foodmasku" },
  { id: "ig-link", name: "Instagram", icon: "📸", color: "linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)", url: "https://www.instagram.com/foodmasku/", app: "instagram://user?username=foodmasku" },
  { id: "x", name: "X", icon: "✖️", color: "#000", url: "https://x.com/foodmasku" },
];
