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
  const tick = () => {
    const d = new Date();
    const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M/i, "");
    $("clock").textContent = t; $("lockTime").textContent = t;
    $("lockDate").textContent = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  };
  tick(); setInterval(tick, 30000);

  // Icons: home grid + dock
  const iconHTML = a => `<span class="icon-img" style="background:${a.color}">${a.icon}</span><span>${a.name}</span>`;
  APPS.forEach(a => {
    const b = document.createElement("button");
    b.className = "icon"; b.innerHTML = iconHTML(a); b.setAttribute("aria-label", a.name);
    b.onclick = () => (location.hash = a.id);
    $(a.dock ? "dock" : "appGrid").appendChild(b);
  });

  // Notification banner (first entry of content/notifications.md, once per visit)
  const notify = async () => {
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


  // Lock screen: swipe up (or tap / Enter / home button) to open. Once per visit; skipped on deep links.
  const lock = $("lock");
  let locked = false;
  const unlock = () => {
    if (!locked) return;
    locked = false;
    try { sessionStorage.setItem("fm-unlocked", "1"); } catch {}
    lock.classList.add("release");
    requestAnimationFrame(() => { lock.style.transform = "translateY(-100%)"; lock.style.opacity = ".6"; });
    setTimeout(() => { lock.hidden = true; notify(); }, 350);
  };
  const setupLock = () => {
    let seen = false;
    try { seen = !!sessionStorage.getItem("fm-unlocked"); } catch {}
    if (seen || location.hash) return false;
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
  $("homeButton").onclick = () => (locked ? unlock() : goHome());
  $("appBack").onclick = goHome;
  addEventListener("keydown", e => {
    if (locked && ["Enter", " ", "ArrowUp"].includes(e.key)) { e.preventDefault(); unlock(); }
    else if (e.key === "Escape") goHome();
  });
  route();
  if (!setupLock()) notify();
})();
