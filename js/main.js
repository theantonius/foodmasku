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
    // Layout centers the unscaled phone, which sits low when it's taller than the window.
    // Shift it so the scaled phone is centered in the viewport.
    const r = phone.getBoundingClientRect();
    const dx = innerWidth / 2 - (r.left + r.width / 2);
    const dy = innerHeight / 2 - (r.top + r.height / 2);
    phone.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
  };
  addEventListener("resize", fit); fit();

  // Wallpapers: random photos from content/photos.md on the phone's lock and home screens.
  (async () => {
    const all = await MD.load("photos");
    const pool = all.some(p => p.wallpaper) ? all.filter(p => p.wallpaper) : all;
    const pics = pool.map(p => src(p.image)).filter(Boolean);
    if (!pics.length) return;
    const shuffled = pics.sort(() => Math.random() - 0.5);
    const lockPic = shuffled[0], homePic = shuffled[shuffled.length > 1 ? 1 : 0];
    // Load each photo first, then fade it in, so there's no half-drawn image.
    const fadeIn = (el, url, tint) => {
      const img = new Image();
      img.decoding = "async";
      const original = new URL(url, location.href).href;
      img.onerror = () => { if (img.src !== original) img.src = original; }; // resized copy failed → use original
      url = thumb(url, 1200);
      img.onload = () => {
        el.style.setProperty("--wall", `${tint}, url("${img.src}")`);
        el.classList.add("wall-on");
      };
      url = new URL(url, location.href).href; // absolute, so CSS doesn't resolve it from /css/
      img.src = url;
    };
    fadeIn($("lock"), lockPic, "linear-gradient(rgba(0,0,0,.25), rgba(0,0,0,0) 40%, rgba(0,0,0,.35))");
    fadeIn(screen, homePic, "linear-gradient(rgba(0,0,0,.2), rgba(0,0,0,.05) 30%, rgba(0,0,0,.25))");
  })();

  // Clock
  const tick = () => {
    const d = new Date();
    const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M/i, "");
    $("clock").textContent = t; $("lockTime").textContent = t;
    $("lockDate").textContent = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  };
  tick(); setInterval(tick, 30000);

  // Icons: home grid + dock
  const iconHTML = a => `<span class="icon-img glass">${a.icon}</span><span>${a.name}</span>`;
  const folderHTML = a => `<span class="icon-img glass folder-icon">${a.folder.map(i => `<span class="mini">${i.icon}</span>`).join("")}</span><span>${a.name}</span>`;
  APPS.forEach(a => {
    const b = document.createElement("button");
    b.className = "icon"; b.setAttribute("aria-label", a.name);
    b.innerHTML = a.folder ? folderHTML(a) : iconHTML(a);
    b.onclick = () => (a.folder ? openFolder(a) : (location.hash = a.id));
    $(a.dock ? "dock" : "appGrid").appendChild(b);
  });

  // Folder overlay (Socials): links out — app on phones, new tab on desktop
  const folderEl = document.createElement("div");
  folderEl.className = "folder"; folderEl.hidden = true;
  screen.appendChild(folderEl);
  const closeFolder = () => { if (folderEl.hidden) return false; folderEl.classList.remove("show"); setTimeout(() => (folderEl.hidden = true), 200); return true; };
  const openFolder = f => {
    folderEl.innerHTML = `
      <div class="folder-name">${f.name}</div>
      <div class="folder-box" role="dialog" aria-label="${f.name}">
        ${f.folder.map(i => {
          const href = native && i.app ? i.app : i.url;
          const extra = native && i.app ? ` data-fallback="${i.url}"` : ` target="_blank" rel="noopener"`;
          return `<a class="icon folder-item" href="${href}"${extra}>${iconHTML(i)}</a>`;
        }).join("")}
      </div>`;
    folderEl.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => folderEl.classList.add("show")));
    folderEl.querySelector("a")?.focus();
  };
  folderEl.addEventListener("click", e => { if (!e.target.closest(".folder-box")) closeFolder(); });

  // Notification banner (first entry of content/notifications.md, once per visit). Off for now.
  const NOTIFICATIONS_ON = false;
  const notify = async () => {
    if (!NOTIFICATIONS_ON) return;
    try { if (sessionStorage.getItem("fm-notified")) return; sessionStorage.setItem("fm-notified", "1"); } catch {}
    const [n] = await MD.load("notifications");
    if (!n) return;
    const target = APPS.find(a => a.id === n.app);
    $("bannerIcon").style.background = target ? target.color : "#000";
    $("bannerIcon").textContent = target ? target.icon : "🎭";
    $("bannerTitle").textContent = n.title;
    $("bannerBody").textContent = n.body || "";
    const banner = $("banner");
    const hide = () => { banner.classList.remove("show"); setTimeout(() => (banner.hidden = true), 400); };
    banner.onclick = () => { hide(); if (target) location.hash = target.id; };
    setTimeout(() => {
      banner.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => banner.classList.add("show")));
      setTimeout(hide, 7000);
    }, 1200);
  };


  // Lock screen: swipe up (or tap / Enter / home button) to open. Shows on every page load.
  const lock = $("lock");
  let locked = false;
  const unlock = () => {
    if (!locked) return;
    locked = false;
    lock.classList.add("release");
    requestAnimationFrame(() => { lock.style.transform = "translateY(-100%)"; lock.style.opacity = ".6"; });
    setTimeout(() => { lock.hidden = true; notify(); }, 350);
  };
  const setupLock = () => {
    locked = true; lock.hidden = false;
    let startY = null, dy = 0, t0 = 0;
    lock.addEventListener("pointerdown", e => {
      startY = e.clientY; dy = 0; t0 = Date.now();
      lock.classList.remove("release", "bounce"); lock.classList.add("dragging");
      lock.setPointerCapture(e.pointerId);
    });
    lock.addEventListener("pointermove", e => {
      if (startY === null) return;
      dy = Math.min(0, e.clientY - startY);
      lock.style.transform = `translateY(${dy}px)`;
    });
    const end = () => {
      if (startY === null) return;
      startY = null; lock.classList.remove("dragging");
      const fast = dy < -30 && Date.now() - t0 < 250;
      if (dy < -lock.offsetHeight * 0.2 || fast || Math.abs(dy) < 5) unlock(); // tap also opens
      else { lock.classList.add("release"); lock.style.transform = ""; }
    };
    lock.addEventListener("pointerup", end);
    lock.addEventListener("pointercancel", end);
    lock.addEventListener("wheel", e => { if (e.deltaY > 10) unlock(); }, { passive: true });
    return true;
  };

  // Open / close
  const open = async (id, arg) => {
    const a = APPS.find(x => x.id === id);
    if (!a) return close();
    $("appTitle").textContent = a.name;
    $("appBody").innerHTML = "";
    app.hidden = false; app.classList.remove("closing");
    screen.classList.add("app-open");
    await a.render($("appBody"), arg);
  };
  const close = () => {
    if (app.hidden) return;
    app.classList.add("closing");
    screen.classList.remove("app-open");
    const done = () => { app.hidden = true; app.classList.remove("closing"); };
    matchMedia("(prefers-reduced-motion: reduce)").matches ? done() : setTimeout(done, 220);
  };
  // #app or #app/arg (e.g. #photos/nafas opens that project album)
  const route = () => { const [id, arg] = decodeURIComponent(location.hash.slice(1)).split("/"); id ? open(id, arg) : close(); };
  const goHome = () => { if (location.hash) history.pushState("", "", location.pathname); close(); };

  addEventListener("hashchange", route);
  $("homeButton").onclick = () => (locked ? unlock() : closeFolder() || goHome());
  $("appBack").onclick = goHome;
  addEventListener("keydown", e => {
    if (locked && ["Enter", " ", "ArrowUp"].includes(e.key)) { e.preventDefault(); unlock(); }
    else if (e.key === "Escape") closeFolder() || goHome();
  });
  route();
  if (!setupLock()) notify();
})();
