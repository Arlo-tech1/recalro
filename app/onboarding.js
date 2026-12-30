/* ==========================================================================
   Onboarding engine: welcome, product tour, feature tutorials, getting-started
   checklist, What's New and the Help centre. Content: app/onboarding-config.js.

   State lives in R.state.onboarding, inside the learner's own state document, so
   it is saved, synced and reset per account like the rest of their progress:
     { v, kind: "new"|"existing", welcome: iso, tour: { status, step, at },
       guides: { id: iso }, views: { id: n }, seen: { library, search },
       checklist: { collapsed, dismissedAt, completedAt }, mission: {…}, whatsNew: n }

   Rules it keeps:
   - Nothing appears by itself in focus mode (exams, card sessions), over an open
     dialog, or on a page that is mid-assessment.
   - At most one unasked-for card at a time, and none of them block the page. Only
     the welcome (new accounts, once) opens as a dialog.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, ui = R.ui, esc = R.esc, icon = R.icon, CFG = window.RecalroOnboardingConfig;
  const $ = R.$, phone = () => window.matchMedia("(max-width: 767px)").matches;
  const now = () => new Date().toISOString();
  const LATEST = Math.max(0, ...CFG.whatsNew.map((x) => x.v));
  const MAX_VIEWS = 2; // an ignored tutorial card stops appearing after this many visits

  /* ---------------- State ---------------- */
  function classify(s) {
    const used = ["activity", "subjects", "customCards", "savedVault", "chats", "materials", "examHistory", "planner"].some((k) => (s[k] || []).length);
    const created = Date.parse(window.RecalroAuth?.currentUser?.()?.raw?.created_at || "");
    return used || (Number.isFinite(created) && created < Date.parse(CFG.RELEASED)) ? "existing" : "new";
  }
  function O() {
    const s = R.state;
    if (!s.onboarding || typeof s.onboarding !== "object") {
      const kind = classify(s);
      s.onboarding = { v: CFG.VERSION, kind, startedAt: now(), whatsNew: kind === "new" ? LATEST : 0 };
    }
    const o = s.onboarding;
    for (const k of ["guides", "views", "seen", "checklist", "mission"]) if (!o[k] || typeof o[k] !== "object") o[k] = {};
    if (!o.tour || typeof o.tour !== "object") o.tour = { status: "none", step: null };
    return o;
  }
  const save = () => R.save();
  const busy = () => document.body.classList.contains("focus-mode") || !!document.querySelector("dialog[open]") || !!$("#app")?.classList.contains("hidden");

  /* What this site offers right now. Tours only talk about things listed here. */
  let paperCount = null;
  async function availability() {
    const quiet = (p) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((r) => setTimeout(() => r(null), 2500))]);
    const [, , books] = await Promise.all([quiet(R.library?.load?.()), quiet(R.pastq?.load?.()), quiet(R.library?.books?.()),
      paperCount == null ? quiet(fetch("/data/pastq/paper-library.json").then((r) => r.json()).then((d) => { paperCount = (d.papers || []).length; })) : null]);
    await quiet(R.formulas?.load?.());
    const lessons = R.library?.ready?.() ? R.library.subjectsWithLessons().length : 0;
    return { lessons, books: (books || []).length, papers: paperCount || 0, pastq: (R.pastq?.courses?.() || []).length, formulas: Object.keys(R.formulas?.index?.()?.formulas || {}).length,
      quick: lessons > 0 || Object.keys(R.state.learn?.ai || {}).length > 0 };
  }

  /* ---------------- Spotlight tour engine ----------------
     run({ steps, start, onStep, onEnd, label }) shows one step at a time over the real
     interface. onEnd receives "done", "skipped" or "paused" (the page changed). */
  let live = null;
  const shown = (el) => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 4 && r.height > 4 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const selectors = (t) => (!t ? [] : Array.isArray(t) ? t : phone() ? t.phone || [] : t.desktop || []);
  const find = (step) => { for (const sel of selectors(step.target)) { const el = [...document.querySelectorAll(sel)].find(shown); if (el) return el; } return null; };
  async function waitFor(step, ms) { const end = Date.now() + ms; for (;;) { const el = find(step); if (el || Date.now() > end) return el; await new Promise((r) => setTimeout(r, 80)); } }

  function run({ steps, start = 0, label = "Tour", skipLabel = "Skip tour", optional = false, onStep, onEnd }) {
    if (live) live.stop("paused");
    const app = $("#app"), opener = document.activeElement;
    const layer = document.createElement("div");
    layer.className = "ob-layer";
    layer.innerHTML = `<div class="ob-spot" aria-hidden="true"></div>
      <section class="ob-tip" role="dialog" aria-modal="true" aria-labelledby="obTitle" aria-describedby="obBody" tabindex="-1"></section>
      <p class="sr-only" aria-live="polite" data-ob-live></p>`;
    document.body.append(layer);
    const spot = $(".ob-spot", layer), tip = $(".ob-tip", layer);
    let index = -1, target = null, frame = 0, last = "", ended = false, token = 0, dir = 1;
    app.inert = true;
    document.body.classList.add("ob-touring");

    /* Keep the spotlight on its target and the card beside it, never on top of it. */
    function place(force) {
      if (ended) return;
      if (target && !shown(target)) target = find(steps[index]);
      const vv = window.visualViewport, W = document.documentElement.clientWidth, H = Math.round(vv?.height || window.innerHeight);
      const r = target?.getBoundingClientRect(), pad = phone() ? 6 : 8;
      const key = r ? [r.left, r.top, r.width, r.height, W, H, tip.offsetHeight].map(Math.round).join() : `none,${W},${H},${tip.offsetHeight}`;
      if (!force && key === last) return;
      last = key;
      layer.classList.toggle("is-centred", !r);
      const tw = tip.offsetWidth, th = tip.offsetHeight, gap = 14, edge = 12;
      if (!r) {
        Object.assign(spot.style, { left: `${W / 2}px`, top: `${H / 2}px`, width: "0px", height: "0px", borderRadius: "50%" });
        tip.dataset.side = "none";
        tip.style.left = `${Math.round((W - tw) / 2)}px`; tip.style.top = `${Math.max(edge, Math.round((H - th) / 2))}px`;
        return;
      }
      const box = { l: Math.max(4, r.left - pad), t: Math.max(4, r.top - pad), r: Math.min(W - 4, r.right + pad), b: Math.min(H - 4, r.bottom + pad) };
      // A target too tall to sit beside the card: light up its top part, so the card never covers what's lit.
      const beside = !phone() && (W - box.r - gap - edge >= tw || box.l - gap - edge >= tw);
      if (!beside && H - box.b - gap - edge < th && box.t - gap - edge < th) box.b = Math.max(box.t + 56, H - th - gap - edge);
      Object.assign(spot.style, { left: `${box.l}px`, top: `${box.t}px`, width: `${Math.max(0, box.r - box.l)}px`, height: `${Math.max(0, box.b - box.t)}px`, borderRadius: `${Math.min(26, (parseFloat(getComputedStyle(target).borderTopLeftRadius) || 8) + pad)}px` });
      const room = { right: W - box.r - gap - edge, left: box.l - gap - edge, bottom: H - box.b - gap - edge, top: box.t - gap - edge };
      const fits = { right: room.right >= tw, left: room.left >= tw, bottom: room.bottom >= th, top: room.top >= th };
      const side = (phone() ? ["bottom", "top"] : ["right", "bottom", "left", "top"]).find((s) => fits[s]) || (room.bottom >= room.top ? "bottom" : "top");
      let x, y;
      if (side === "right" || side === "left") { x = side === "right" ? box.r + gap : box.l - gap - tw; y = (box.t + box.b) / 2 - th / 2; }
      else { x = (box.l + box.r) / 2 - tw / 2; y = side === "bottom" ? box.b + gap : box.t - gap - th; }
      x = R.clamp(x, edge, Math.max(edge, W - tw - edge)); y = R.clamp(y, edge, Math.max(edge, H - th - edge));
      tip.dataset.side = side;
      tip.style.left = `${Math.round(x)}px`; tip.style.top = `${Math.round(y)}px`;
      tip.style.setProperty("--ax", `${R.clamp((box.l + box.r) / 2 - x, 22, tw - 22)}px`);
      tip.style.setProperty("--ay", `${R.clamp((box.t + box.b) / 2 - y, 22, th - 22)}px`);
    }
    const loop = () => { if (ended) return; place(); frame = requestAnimationFrame(loop); };

    function reveal(el) {
      R.showMobileNav?.();
      if (el.closest(".tabbar, .topbar, .tw")) return;
      if (el.closest(".sidebar")) { el.scrollIntoView({ block: "nearest", behavior: "instant" }); return; }
      const r = el.getBoundingClientRect(), top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tb-h")) || 60, H = window.innerHeight;
      const y = phone() || r.height > H * .6 ? r.top - top - 16 : r.top < top + 10 || r.bottom > H - 40 ? r.top - (H - r.height) / 2 : 0;
      if (Math.abs(y) > 1) window.scrollBy({ top: y, behavior: "instant" });
      R.showMobileNav?.();
    }

    function card(step) {
      const n = index + 1, total = steps.length, lastOne = index === total - 1;
      tip.innerHTML = `<div class="ob-tip-top"><span class="ob-tip-ic">${icon(step.icon || "bulb")}</span><span class="ob-count">${n} of ${total}</span>${lastOne ? "" : `<button type="button" class="ob-skip" data-ob="skip">${skipLabel}</button>`}</div>
        <h2 id="obTitle">${esc(step.title)}</h2><p id="obBody">${esc(step.body)}</p>
        ${step.example ? `<button type="button" class="ob-example" data-ob="example">${icon("edit")}<span>Try “${esc(step.example.text)}”</span></button>` : ""}
        ${step.extra || ""}
        <div class="ob-dots" role="progressbar" aria-label="${esc(label)} progress" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${n}" aria-valuetext="Step ${n} of ${total}">${steps.map((_, i) => `<i class="${i < index ? "is-past" : i === index ? "is-on" : ""}"></i>`).join("")}</div>
        <div class="ob-nav">${index ? `<button type="button" class="btn btn-ghost" data-ob="prev">${icon("arrow-left")}<span>Previous</span></button>` : "<span></span>"}${step.actions || `<button type="button" class="btn btn-primary" data-ob="next"><span>${lastOne ? "Done" : "Continue"}</span>${icon(lastOne ? "check" : "arrow-right")}</button>`}</div>`;
    }

    async function go(i) {
      if (ended) return;
      if (i >= steps.length) return stop("done");
      if (i < 0) return;
      dir = i >= index ? 1 : -1;
      const mine = ++token, step = steps[i], first = index < 0;
      clearExample();
      const el = step.target ? await waitFor(step, first ? 2500 : 900) : null;
      if (ended || mine !== token) return;
      if (step.target && !el && optional) { const next = i + dir; if (next < 0) return; index = i; return go(next); }
      index = i; target = el;
      if (el) reveal(el);
      card(step);
      if (!first) layer.classList.add("is-moving");
      place(true);
      setTimeout(() => layer.classList.remove("is-moving"), 380);
      const from = { right: "translateX(-10px)", left: "translateX(10px)", bottom: "translateY(-10px)", top: "translateY(10px)", none: "translateY(12px) scale(.98)" }[tip.dataset.side];
      R.animate(tip, [{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,1.2,.4,1)" });
      if (first) tip.focus({ preventScroll: true });
      else { ($("[data-ob='next']", tip) || $(".ob-nav .btn-primary", tip) || tip).focus({ preventScroll: true }); $("[data-ob-live]", layer).textContent = `Step ${i + 1} of ${steps.length}. ${step.title}. ${step.body}`; }
      onStep?.(step, i);
    }

    /* The example is typed into the real search box, then cleared when the step ends. */
    let typing = 0, typed = null;
    function clearExample() { clearTimeout(typing); if (typed?.isConnected) typed.value = ""; typed = null; }
    function example(ex) {
      const input = $(ex.input); if (!input) return;
      clearExample(); typed = input;
      if (R.reducedMotion()) { input.value = ex.text; return; }
      let n = 0; const tick = () => { if (ended || typed !== input) return; input.value = ex.text.slice(0, ++n); if (n < ex.text.length) typing = setTimeout(tick, 38); }; tick();
    }

    function stop(result) {
      if (ended) return;
      ended = true; clearExample(); cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey, true);
      app.inert = false;
      document.body.classList.remove("ob-touring");
      live = null;
      const gone = () => layer.remove();
      if (R.reducedMotion()) gone(); else { layer.classList.add("is-leaving"); setTimeout(gone, 200); }
      if (result !== "paused") (opener?.isConnected && opener !== document.body && !opener.closest("dialog") ? opener : $("#view"))?.focus({ preventScroll: true });
      onEnd?.(result);
    }
    function onKey(e) {
      if (ended) return;
      const keep = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.key === "Escape") { keep(); stop("skipped"); }
      else if (e.key === "ArrowRight") { keep(); if (index < steps.length - 1) go(index + 1); }
      else if (e.key === "ArrowLeft") { keep(); go(index - 1); }
      else if (e.key === "Tab") {
        const f = [...tip.querySelectorAll("button, a[href]")], at = f.indexOf(document.activeElement);
        if (!f.length) return;
        if (at < 0 || (e.shiftKey ? at === 0 : at === f.length - 1)) { keep(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      } else if (e.key === "/" || e.key.toLowerCase() === "k") e.stopPropagation(); // the page's search shortcuts wait
    }
    document.addEventListener("keydown", onKey, true);
    tip.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ob]"); if (!b) return;
      const act = b.dataset.ob;
      if (act === "next") go(index + 1);
      else if (act === "prev") go(index - 1);
      else if (act === "skip") stop("skipped");
      else if (act === "example") example(steps[index].example);
      else if (act.startsWith("go:")) { stop("done"); R.go(act.slice(3)); }
    });
    live = { stop, get index() { return index; } };
    loop();
    go(R.clamp(start, 0, steps.length - 1));
    return live;
  }

  /* ---------------- Main tour ---------------- */
  let expecting = false; // true while the tour itself is opening the dashboard
  async function startTour({ resume = false } = {}) {
    clearHost();
    if (R.currentRoute()?.page !== "dashboard") {
      expecting = true; R.go("dashboard");
      for (let i = 0; i < 40 && !$(".dash-modern"); i++) await new Promise((r) => setTimeout(r, 50));
      expecting = false;
      if (R.currentRoute()?.page !== "dashboard") return; // e.g. the student chose to stay in an exam
    }
    const avail = await availability();
    if (busy() || R.currentRoute()?.page !== "dashboard") return;
    const o = O(), steps = CFG.tour(avail);
    const end = steps[steps.length - 1], pick = publishedLesson();
    end.actions = `<button type="button" class="btn btn-primary" data-ob="go:${pick ? `learn/topic/${pick.id}` : "start"}"><span>Start my first lesson</span>${icon("arrow-right")}</button>`;
    end.extra = `<button type="button" class="ob-example" data-ob="go:learn">${icon("search")}<span>Find my own topic</span></button>`;
    if (pick) end.body = `“${pick.title}” is a good first lesson. Or go straight to a topic of your own.`;
    const at = resume ? Math.max(0, steps.findIndex((s) => s.id === o.tour.step)) : 0;
    o.tour = { ...o.tour, status: "active", step: steps[at].id, at: now() }; save();
    run({ steps, start: at, label: "Product tour",
      onStep: (step, i) => { const t = O().tour; t.step = step.id; t.at = now(); if (i === steps.length - 1) t.status = "done"; save(); },
      onEnd: (how) => { const t = O().tour; if (how === "skipped" && t.status !== "done") { t.status = "skipped"; R.toast("Tour closed. Replay it from Help.", { icon: "help" }); } t.at = now(); save(); drawChecklist(); } });
  }

  /* A published lesson that fits what the student said they study; otherwise the first beginner one. */
  function publishedLesson() {
    if (!R.library?.ready?.()) return null;
    const p = R.state.profile?.onboarding || {}, d = p.details || {};
    const words = [...(p.interests || []), d.department, d.field, d.programme, d.proField, d.topics].filter(Boolean).join(" ").toLowerCase();
    const subjects = R.library.subjectsWithLessons();
    const fit = subjects.find((s) => words && s.title.toLowerCase().split(/\W+/).some((w) => w.length > 3 && words.includes(w.slice(0, 5)))) || subjects[0];
    const ids = (fit?.modules || []).flatMap((m) => m.topics), topics = ids.map((id) => R.library.topicSummary(id)).filter(Boolean);
    return topics.find((t) => /intro|begin|found/i.test(`${t.level || ""} ${t.title}`)) || topics[0] || null;
  }

  /* ---------------- Welcome ---------------- */
  async function welcome() {
    const o = O();
    o.welcome = now(); o.checklist.startedAt = now(); save();
    const avail = await availability();
    if (busy() || R.currentRoute()?.page !== "dashboard") { delete O().welcome; save(); return; }
    const name = R.displayName() === "Learner" ? "" : R.firstName();
    let choice = "explore";
    R.dialog({ cls: "ob-welcome", labelled: false,
      body: `<div class="ob-w-art" aria-hidden="true"><span class="ob-orbit"></span><span class="ob-orbit is-2"></span><img src="assets/recalro-mark-2026-256.png" alt="" width="256" height="256"></div>
        <h2 id="obWelcome">Welcome to Recalro${name ? `, <span>${esc(name)}</span>` : ""}.</h2>
        <p class="ob-w-lead">Learning just got a little easier.</p>
        <ul class="ob-w-list">${CFG.benefits(avail).map((b, i) => `<li style="--i:${i}"><span>${icon(b.icon)}</span>${esc(b.text)}</li>`).join("")}</ul>
        <div class="ob-w-actions"><button type="button" class="btn btn-primary btn-lg" data-tour>${icon("play")}<span>Show me around</span></button><button type="button" class="btn btn-ghost btn-lg" data-close>I'll explore on my own</button></div>
        <p class="ob-w-note">It takes about a minute. You can replay it from Help.</p>`,
      onOpen(d) {
        d.setAttribute("aria-labelledby", "obWelcome");
        d.addEventListener("click", (e) => { if (e.target.closest("[data-tour]")) { choice = "tour"; d.close(); } });
        $("[data-tour]", d).focus({ preventScroll: true });
      },
      onClose() {
        if (choice === "tour") return void startTour();
        const t = O().tour; if (t.status === "none") { t.status = "skipped"; t.at = now(); save(); }
        drawChecklist();
        $("#view")?.focus({ preventScroll: true });
      } });
  }

  /* ---------------- The one quiet card above the page ---------------- */
  const host = () => $("#obHost");
  function clearHost() { const h = host(); if (h) h.replaceChildren(); document.querySelectorAll(".ob-inline").forEach((n) => n.remove()); }
  function hostCard({ ic, eyebrow, title, line, primary, dismiss = "Not now", onPrimary, onDismiss, mount }) {
    const el = document.createElement("section");
    el.className = `ob-card ${mount ? "ob-inline" : ""}`; el.setAttribute("aria-label", title);
    el.innerHTML = `<span class="ob-card-ic">${icon(ic)}</span><div class="ob-card-copy">${eyebrow ? `<small>${esc(eyebrow)}</small>` : ""}<b>${esc(title)}</b><p>${esc(line)}</p></div>
      <div class="ob-card-act"><button type="button" class="btn btn-soft btn-sm" data-yes>${esc(primary)}</button><button type="button" class="btn btn-ghost btn-sm" data-no>${esc(dismiss)}</button></div>`;
    const leave = (fn) => { const had = el.contains(document.activeElement); const done = () => { el.remove(); if (had && !document.querySelector("dialog[open]")) $("#view")?.focus({ preventScroll: true }); }; if (R.reducedMotion()) done(); else R.animate(el, [{ opacity: 1 }, { opacity: 0, transform: "translateY(-6px)" }], { duration: 160 }).finished.then(done); fn?.(); };
    $("[data-yes]", el).addEventListener("click", () => leave(onPrimary));
    $("[data-no]", el).addEventListener("click", () => leave(onDismiss));
    clearHost();
    (mount || host())?.append(el);
    R.animate(el, [{ opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "none" }], { duration: 300 });
    return el;
  }

  /* ---------------- Feature tutorials ---------------- */
  const feature = (id) => CFG.features.find((f) => f.id === id);
  const featureFor = (ctx) => (ctx ? CFG.features.find((f) => f.match(ctx)) : null);
  const allowed = (f, avail) => !f.when || f.when(avail);
  const doneGuide = (id) => { O().guides[id] = now(); save(); };
  const pointsHTML = (f) => `<ul class="ob-points">${f.points.map(([ic, t, b]) => `<li><span>${icon(ic)}</span><div><b>${esc(t)}</b><p>${esc(b)}</p></div></li>`).join("")}</ul>`;

  function openGuide(id) {
    const f = feature(id); if (!f) return;
    clearHost(); doneGuide(id);
    const here = f.match(R.currentRoute()), can = here && !document.body.classList.contains("focus-mode") && f.steps.some(find);
    let next = null;
    R.sheet({ title: esc(f.title), cls: "ob-guide", body: `<p class="ob-guide-line">${esc(f.line)}</p>${pointsHTML(f)}
        <div class="ob-guide-act">${can ? `<button type="button" class="btn btn-primary" data-show>${icon("target")}<span>Show me on this page</span></button>` : ""}<button type="button" class="btn ${can ? "btn-ghost" : "btn-primary"}" data-close>Got it</button></div>`,
      onOpen(d, close) { d.addEventListener("click", (e) => { if (e.target.closest("[data-show]")) { next = () => spotlight(f); close(); } }); },
      onClose() { if (next) setTimeout(next, 30); else $("#view")?.focus({ preventScroll: true }); } });
  }
  function spotlight(f) {
    const steps = f.steps.filter(find).map((s) => ({ icon: f.icon, ...s }));
    if (!steps.length || busy()) return;
    run({ steps, optional: true, label: f.name, skipLabel: "Close" });
  }

  function midAssessment(ctx) {
    if (ctx.page !== "learn") return false;
    const s = R.state.learn?.sessions?.[ctx.sub[1]];
    return !!(s?.assess && !s.assess.finishedAt);
  }
  async function suggestGuide(ctx) {
    const f = featureFor(ctx), o = O();
    if (!f || o.guides[f.id] || (o.views[f.id] || 0) >= MAX_VIEWS || midAssessment(ctx)) return;
    if (f.used(R.state, o)) return;
    if (f.when) { const avail = await availability(); if (!allowed(f, avail)) return; }
    let mount = null;
    if (f.inline) { for (let i = 0; i < 20 && !(mount = $(f.inline)); i++) await new Promise((r) => setTimeout(r, 60)); if (!mount) return; }
    if (busy() || live || R.currentRoute()?.hash !== ctx.hash) return;
    o.views[f.id] = (o.views[f.id] || 0) + 1; save();
    hostCard({ ic: f.icon, eyebrow: "New here?", title: f.title, line: f.line, primary: "Show me how", dismiss: "Got it", mount, onPrimary: () => openGuide(f.id), onDismiss: () => doneGuide(f.id) });
  }

  /* ---------------- What's New ---------------- */
  function openWhatsNew() {
    const o = O(), items = CFG.whatsNew.flatMap((r) => r.items);
    o.whatsNew = LATEST; save(); clearHost();
    let next = null;
    R.sheet({ title: "What's new", cls: "ob-guide", body: `<ul class="ob-points">${items.map((x, i) => `<li><span>${icon(x.icon)}</span><div><b>${esc(x.title)}</b><p>${esc(x.body)}</p><button type="button" class="btn btn-soft btn-sm" data-new="${i}">${esc(x.action.label)}</button></div></li>`).join("")}</ul>`,
      onOpen(d, close) { d.addEventListener("click", (e) => { const b = e.target.closest("[data-new]"); if (!b) return; const a = items[b.dataset.new].action; next = () => (a.tour ? startTour() : R.go(a.route)); close(); }); },
      onClose() { if (next) setTimeout(next, 30); } });
  }

  /* ---------------- Getting-started checklist ---------------- */
  let celebrated = false;
  const progress = () => { const o = O(); return CFG.checklist.map((c) => ({ ...c, ok: !!c.done(R.state, o) })); };
  function checklistVisible() {
    const c = O().checklist;
    return !!c.startedAt && !c.dismissedAt && (!c.completedAt || celebrated);
  }
  function checklistHTML() {
    if (!checklistVisible()) return "";
    const o = O(), items = progress(), n = items.filter((x) => x.ok).length, all = n === items.length, open = !o.checklist.collapsed;
    if (all) {
      if (!o.checklist.completedAt) { o.checklist.completedAt = now(); celebrated = true; save(); }
      return `<section class="card ob-check is-done" id="obCheck" aria-labelledby="obCheckT"><span class="ob-check-badge">${icon("check")}</span><div><h2 id="obCheckT">You know your way around</h2><p>You've tried every part of Recalro's basics. Keep going at your own pace.</p></div><button type="button" class="btn btn-ghost btn-sm" data-ob-dismiss>Close</button></section>`;
    }
    const seen = new Set(o.checklist.shown || []);
    const route = (x) => (typeof x.route === "function" ? x.route({ pastq: (R.pastq?.courses?.() || []).length }) : x.route);
    const html = `<section class="card ob-check ${open ? "is-open" : ""}" id="obCheck" aria-labelledby="obCheckT">
      <header><div class="ob-check-head"><h2 id="obCheckT">Getting started</h2><p>${n ? `${n} of ${items.length} done` : "Try these in any order"}</p></div>
        <button type="button" class="icon-btn" data-ob-toggle aria-expanded="${open}" aria-controls="obCheckList" aria-label="${open ? "Collapse" : "Expand"} getting started">${icon("chevron-down")}</button>
        <button type="button" class="icon-btn" data-ob-dismiss aria-label="Dismiss getting started">${icon("x")}</button></header>
      ${ui.progress((n / items.length) * 100, { size: "thin", label: `Getting started: ${n} of ${items.length} done` })}
      <div id="obCheckList" ${open ? "" : "hidden"}><ul>${items.map((x) => `<li class="${x.ok ? "is-ok" : ""} ${x.ok && !seen.has(x.id) ? "is-fresh" : ""}"><a href="#/app/${route(x)}"><span class="ob-tick">${icon(x.ok ? "check" : x.icon)}</span><span>${esc(x.label)}${x.ok ? `<span class="sr-only"> (done)</span>` : ""}</span>${x.ok ? "" : icon("chevron-right")}</a></li>`).join("")}</ul>
      ${O().mission.status === "done" ? "" : `<p class="ob-check-foot">New to this? <a href="#/app/start">Try a one-minute demo lesson</a> first.</p>`}</div></section>`;
    const ok = items.filter((x) => x.ok).map((x) => x.id);
    if (ok.length !== seen.size) { o.checklist.shown = ok; save(); }
    return html;
  }
  function drawChecklist() {
    const slot = $("#obCheckSlot"); if (slot) slot.innerHTML = checklistHTML();
  }
  document.addEventListener("click", (e) => {
    const c = e.target.closest?.("#obCheck"); if (!c) return;
    const st = O().checklist;
    if (e.target.closest("[data-ob-toggle]")) { st.collapsed = !st.collapsed; save(); drawChecklist(); $("[data-ob-toggle]")?.focus(); }
    if (e.target.closest("[data-ob-dismiss]")) { st.dismissedAt = now(); save(); drawChecklist(); $("#view")?.focus({ preventScroll: true }); if (!st.completedAt) R.toast("Hidden. You can bring it back from Help.", { icon: "help" }); }
  });

  /* ---------------- Route handling ---------------- */
  function onRoute(ctx) {
    if (!ctx) return;
    if (live && !expecting) live.stop("paused");
    clearHost();
    const o = O();
    let changed = false;
    if (ctx.page === "library" && !o.seen.library) { o.seen.library = now(); changed = true; }
    if (ctx.page === "learn" && ctx.sub[0] === "search" && (ctx.query.q || "").trim() && !o.seen.search) { o.seen.search = now(); changed = true; }
    if (changed) save();
    if (ctx.page !== "dashboard" && o.checklist.completedAt) celebrated = false;
    if (expecting) return;
    // Let the page settle (some switch to focus mode after loading) before offering anything.
    setTimeout(() => {
      if (busy() || live || expecting || R.currentRoute()?.hash !== ctx.hash) return;
      if (ctx.page !== "dashboard") return void suggestGuide(ctx);
      const s = O();
      if (s.kind === "new" && !s.welcome) return void welcome();
      if (s.tour.status === "active") return void hostCard({ ic: "flag", title: "Pick up your tour?", line: "You left it partway through. It only takes a moment.", primary: "Resume tour", dismiss: "No thanks", onPrimary: () => startTour({ resume: true }), onDismiss: () => { O().tour.status = "skipped"; save(); } });
      if (s.whatsNew < LATEST) hostCard({ ic: "sparkles", eyebrow: "What's new", title: CFG.whatsNew[0].title, line: "A quick tour, short guides and a Help page are here when you want them.", primary: "See what's new", dismiss: "Dismiss", onPrimary: openWhatsNew, onDismiss: () => { O().whatsNew = LATEST; save(); } });
    }, 350);
  }
  R.on("route", onRoute);
  R.on("app-closed", () => { live?.stop("paused"); clearHost(); celebrated = false; });

  /* ---------------- Help centre ---------------- */
  R.page("help", { title: "Help and getting started", render(view) {
    const link = (label, route, ic) => ui.link(label, route, { tone: "soft", size: "sm", icon: ic });
    const draw = (avail) => {
      const guides = CFG.features.filter((f) => allowed(f, avail)), c = O().checklist;
      view.innerHTML = `${ui.header({ eyebrow: "Account", title: "Help and getting started", desc: "Short answers and guides. Open one, or see it on the real page." })}
        <div class="ob-help">
          <section class="card ob-help-tour"><span class="ob-card-ic">${icon("flag")}</span><div><h2>Take the tour</h2><p>See the main features on the real screens. About a minute.</p></div><div class="ob-help-act"><button type="button" class="btn btn-primary" data-help-tour>${icon("play")}<span>Start the tour</span></button>${ui.link("Demo lesson", "start", { tone: "soft", icon: "book" })}</div></section>
          <section><h2 class="section-h">Guides</h2><div class="ob-guides">${guides.map((f) => `<details class="ob-acc" id="help-${f.id}"><summary><span class="ob-card-ic">${icon(f.icon)}</span><span><b>${esc(f.name)}</b><small>${esc(f.line)}</small></span>${icon("chevron-down", "ob-chev")}</summary><div>${pointsHTML(f)}${f.route ? `<button type="button" class="btn btn-soft btn-sm" data-help-show="${f.id}">${icon("target")}<span>Show me on the page</span></button>` : link("Open Learn", "learn", "search")}</div></details>`).join("")}</div></section>
          <section><h2 class="section-h">Common questions</h2><div class="ob-guides">${CFG.faq.map(([q, a]) => `<details class="ob-acc is-faq"><summary><b>${esc(q)}</b>${icon("chevron-down", "ob-chev")}</summary><div><p>${esc(a)}</p></div></details>`).join("")}</div></section>
          <section class="card ob-help-more"><div><h2>Still stuck?</h2><p>Send the Recalro team a message, or bring back your getting-started list.</p></div><div class="ob-help-act">${link("Contact support", "support", "message")}<button type="button" class="btn btn-ghost btn-sm" data-help-check ${checklistVisible() && !c.completedAt ? "disabled" : ""}>${icon("check-circle")}<span>${checklistVisible() && !c.completedAt ? "List is on Overview" : "Show getting-started list"}</span></button></div></section>
        </div>`;
    };
    draw({ pastq: (R.pastq?.courses?.() || []).length });
    availability().then((a) => { if (view.isConnected && !view.querySelector("details[open]") && a.pastq && !$("#help-pastq", view)) draw(a); });
    view.addEventListener("click", (e) => {
      if (e.target.closest("[data-help-tour]")) return void startTour();
      const s = e.target.closest("[data-help-show]"); if (s) return void replay(s.dataset.helpShow);
      if (e.target.closest("[data-help-check]")) { const c = O().checklist; delete c.dismissedAt; delete c.completedAt; c.collapsed = false; c.startedAt = c.startedAt || now(); celebrated = true; save(); R.go("dashboard"); }
    });
  } });
  /* Replay a feature tutorial: open its page, then spotlight it (or explain it in a sheet when there's nothing to point at yet). */
  async function replay(id) {
    const f = feature(id); if (!f?.route) return;
    expecting = true; R.go(f.route);
    for (let i = 0; i < 40 && !f.steps.some(find); i++) await new Promise((r) => setTimeout(r, 50));
    expecting = false;
    if (!f.match(R.currentRoute() || { page: "", sub: [], query: {} })) return;
    doneGuide(id);
    if (f.steps.some(find)) spotlight(f); else openGuide(id);
  }

  /* The ? button in the top bar: this page's guide if it has one, otherwise Help. */
  R.openHelp = () => { const f = featureFor(R.currentRoute()); if (f) openGuide(f.id); else R.go("help"); };

  R.onboarding = { state: O, startTour, openGuide, replay, openWhatsNew, checklistHTML, drawChecklist, publishedLesson, availability,
    isNew: () => O().kind === "new" && !O().welcome, _test: { classify, run, find, stop: (r) => live?.stop(r || "paused"), get live() { return live; } } };
})();
