// Shell: native detection, home screen, open/close apps, clock, URL hash routing.
(() => {
  const $ = id => document.getElementById(id);
  const screen = $("screen"), home = $("home"), app = $("app");

  // Real phone = small screen + touch. Drop the frame.
  const native = matchMedia("(max-width: 600px) and (pointer: coarse)").matches;
  document.body.classList.toggle("native", native);

  // Scale the framed phone to fit desktop windows.
  const fit = () => {
    if (native) return;
    const phone = $("phone");
    phone.style.transform = "none";
    const s = Math.min(1, (innerHeight - 80) / phone.offsetHeight, (innerWidth - 40) / phone.offsetWidth);
    phone.style.transform = `scale(${s})`;
  };
  addEventListener("resize", fit); fit();

  // Clock
  const tick = () => $("clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M/i, "");
  tick(); setInterval(tick, 30000);

  // Icons
  const iconHTML = a => `<span class="icon-img" style="background:${a.color}">${a.icon}</span><span>${a.name}</span>`;
  APPS.forEach(a => {
    const b = document.createElement("button");
    b.className = "icon"; b.innerHTML = iconHTML(a); b.setAttribute("aria-label", a.name);
    b.onclick = () => (location.hash = a.id);
    $("appGrid").appendChild(b);
  });
  SOCIALS.forEach(s => {
    const a = document.createElement("a");
    a.className = "icon"; a.innerHTML = iconHTML(s); a.setAttribute("aria-label", s.name);
    a.href = native && s.app ? s.app : s.url;
    if (!native) { a.target = "_blank"; a.rel = "noopener"; }
    if (native && s.app) a.onclick = () => setTimeout(() => (location.href = s.url), 800); // fallback if app not installed
    $("dock").appendChild(a);
  });

  // Open / close
  const open = async id => {
    const a = APPS.find(x => x.id === id);
    if (!a) return close();
    $("appTitle").textContent = a.name;
    $("appBody").innerHTML = "";
    app.hidden = false; app.classList.remove("closing");
    screen.classList.add("app-open");
    await a.render($("appBody"));
  };
  const close = () => {
    if (app.hidden) return;
    app.classList.add("closing");
    screen.classList.remove("app-open");
    const done = () => { app.hidden = true; app.classList.remove("closing"); };
    matchMedia("(prefers-reduced-motion: reduce)").matches ? done() : setTimeout(done, 220);
  };
  const route = () => { const id = location.hash.slice(1); id ? open(id) : close(); };
  const goHome = () => { if (location.hash) history.pushState("", "", location.pathname); close(); };

  addEventListener("hashchange", route);
  $("homeButton").onclick = goHome;
  $("appBack").onclick = goHome;
  addEventListener("keydown", e => { if (e.key === "Escape") goHome(); });
  route();
})();
