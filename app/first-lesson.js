/* ==========================================================================
   The one-minute demo lesson (#/app/start): search → open → try → answer →
   feedback → result. It teaches how Recalro works by letting the student do it.

   The content is original and deliberately elementary (distance = speed × time),
   so every number can be checked by hand. It is labelled as a demonstration, and
   nothing here awards XP, a streak, or mastery: only the student's own result is
   kept, in R.state.onboarding.mission.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, ui = R.ui, esc = R.esc, icon = R.icon, $ = R.$;
  const STEPS = ["Search", "Learn", "Try it", "Check", "Result"];
  const GOAL = 30;
  const OPTIONS = [
    { t: "9 m", why: "That adds 4 and 5. Each second adds another 4 metres, so multiply instead." },
    { t: "20 m", ok: true },
    { t: "1.25 m", why: "That divides 5 by 4. The cyclist covers 4 metres in every one of the 5 seconds, so multiply." },
    { t: "45 m", why: "That puts the digits side by side. Multiply the speed by the time." },
  ];
  const MATCH = /speed|distance|time|motion|velocity|fast|travel|cycl/i;

  R.page("start", { title: "Demo lesson", render(view) {
    const O = () => R.onboarding.state(), m = O().mission;
    const st = { step: m.status === "active" ? Math.min(m.step || 0, 3) : 0, q: "", hit: null, speed: 2, time: 5, solved: false, tries: 0, picked: null, first: null };
    const keep = (patch) => { Object.assign(O().mission, patch, { at: new Date().toISOString() }); R.save(); };
    view.classList.add("fl");

    const frame = (inner) => `<div class="fl-wrap">
      <header class="fl-top"><a class="lx-back" href="#/app/dashboard">${icon("chevron-left")}<span>Overview</span></a><span class="lx-badge is-ai fl-tag">${icon("info")}Demonstration</span></header>
      <ol class="fl-steps" aria-label="Demo progress">${STEPS.map((s, i) => `<li class="${i < st.step ? "is-past" : i === st.step ? "is-on" : ""}" ${i === st.step ? 'aria-current="step"' : ""}><i></i><span>${s}</span></li>`).join("")}</ol>
      <article class="card fl-card" id="flCard" tabindex="-1" aria-labelledby="flT">${inner}</article></div>`;
    const next = (label = "Continue") => `<div class="fl-act"><button type="button" class="btn btn-primary btn-lg" data-fl-next><span>${label}</span>${icon("arrow-right")}</button></div>`;

    const screens = [
      () => `<h1 id="flT">Start with a search</h1><p class="fl-lead">Everything here begins with something you want to understand. Search for “speed”.</p>
        <form class="lx-search is-big" data-fl-search role="search">${icon("search")}<label class="sr-only" for="flQ">Search the demo</label><input type="search" id="flQ" name="q" placeholder="Try: speed" value="${esc(st.q)}" autocomplete="off" enterkeyhint="search"><button type="submit" class="btn btn-primary">Search</button></form>
        ${st.hit === null ? `<button type="button" class="ob-example" data-fl-fill>${icon("edit")}<span>Fill in “speed” for me</span></button>`
          : st.hit ? `<button type="button" class="fl-hit" data-fl-next><span class="ob-card-ic">${icon("book")}</span><span><b>Speed, distance and time</b><small>Demonstration lesson · 1 minute</small></span>${icon("chevron-right")}</button>`
          : `<p class="fl-none" role="status">This practice search only knows one lesson. Try “speed”, or <a href="#/app/learn/search?q=${encodeURIComponent(st.q)}">search for “${esc(st.q)}” in Learn</a>.</p>`}`,
      () => `<h1 id="flT">Speed, distance and time</h1><p class="fl-lead">Speed tells you how far something moves in each second.</p>
        <p>A cyclist riding at <b>3 metres per second</b> covers 3 metres in the first second, 3 more in the next, and so on. After 4 seconds that's 3 + 3 + 3 + 3 = <b>12 metres</b>.</p>
        <p class="fl-formula" aria-label="distance equals speed times time"><span>distance</span> = <span>speed</span> × <span>time</span></p>
        <p>Recalro lessons work like this: one idea at a time, then something to try.</p>${next("Try it yourself")}`,
      () => `<h1 id="flT">Now you're in control</h1><p class="fl-lead">Move the sliders until the cyclist travels exactly <b>${GOAL} metres</b>.</p>
        <div class="fl-sim"><svg viewBox="0 0 320 74" role="img" aria-label="Track from 0 to 60 metres"><line x1="16" y1="50" x2="304" y2="50" class="fl-road"/><line x1="16" y1="50" x2="16" y2="50" class="fl-done" data-fl-line/>${[0, 10, 20, 30, 40, 50, 60].map((n) => `<line x1="${16 + n * 4.8}" y1="46" x2="${16 + n * 4.8}" y2="54" class="fl-tick"/><text x="${16 + n * 4.8}" y="69" text-anchor="middle">${n}</text>`).join("")}<path d="M${16 + GOAL * 4.8} 44V16l14 5-14 5" class="fl-flag"/><g class="fl-rider" data-fl-rider><circle cx="-7" cy="0" r="5.5"/><circle cx="7" cy="0" r="5.5"/><path d="M-7 0 0-8 7 0M0-8l-2-5M-2-13h4"/></g></svg>
          <p class="fl-out" aria-live="polite" data-fl-out></p>
          <label class="fl-range"><span>Speed <b data-fl-s></b></span><input type="range" min="1" max="10" step="1" value="${st.speed}" data-fl-speed></label>
          <label class="fl-range"><span>Time <b data-fl-t></b></span><input type="range" min="1" max="6" step="1" value="${st.time}" data-fl-time></label></div>
        <div data-fl-solved></div>`,
      () => `<h1 id="flT">Check you've got it</h1><p class="fl-lead">A cyclist rides at 4 metres per second for 5 seconds. How far do they travel?</p>
        <div class="fl-opts" role="group" aria-label="Answers">${OPTIONS.map((o, i) => { const wrong = st.wrong?.includes(i), right = st.right && o.ok; return `<button type="button" class="fl-opt ${right ? "is-right" : wrong ? "is-wrong" : ""}" data-fl-opt="${i}" ${st.right || wrong ? "disabled" : ""}><b>${"ABCD"[i]}</b><span>${o.t}</span>${right ? icon("check") : wrong ? icon("x") : ""}</button>`; }).join("")}</div>
        <div role="status">${st.right ? `<div class="fl-fb is-good"><b>${icon("check-circle")}Correct</b><p>4 metres every second, for 5 seconds: 4 × 5 = 20 metres.</p></div>` : st.picked != null ? `<div class="fl-fb"><b>${icon("bulb")}Not quite</b><p>${OPTIONS[st.picked].why} Have another go.</p></div>` : ""}</div>
        ${st.right ? next("See my result") : ""}`,
      () => { const pick = R.onboarding.publishedLesson(); const d = O().mission;
        return `<span class="fl-badge">${icon("check")}</span><h1 id="flT">That's how Recalro works</h1><p class="fl-lead">You searched, learned an idea, tried it, and proved you understood it.</p>
        <dl class="fl-result"><div><dt>Your answer</dt><dd>${d.first ? "Right first time" : `Right on try ${d.tries || 1}`}</dd></div><div><dt>Lesson type</dt><dd>Demonstration</dd></div></dl>
        <p class="muted small">Saved to your account as a finished demo. It doesn't add XP or mastery: those come from real lessons and practice.</p>
        <div class="fl-act">${pick ? ui.link(`Start: ${esc(pick.title)}`, `learn/topic/${pick.id}`, { size: "lg", icon: "play" }) : ui.link("Find my first topic", "learn", { size: "lg", icon: "search" })}${ui.link("Back to Overview", "dashboard", { tone: "ghost", size: "lg" })}</div>`; },
    ];

    function draw(focus = true) {
      view.innerHTML = frame(screens[st.step]());
      if (st.step === 2) sim();
      if (focus) { window.scrollTo(0, 0); $("#flCard", view).focus({ preventScroll: true }); R.animate($("#flCard", view), [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 280 }); }
    }
    function sim() {
      const d = st.speed * st.time, x = 16 + d * 4.8;
      $("[data-fl-rider]", view).style.transform = `translate(${x}px, 38px)`;
      $("[data-fl-line]", view).setAttribute("x2", x);
      $("[data-fl-s]", view).textContent = `${st.speed} m/s`; $("[data-fl-t]", view).textContent = `${st.time} s`;
      $("[data-fl-out]", view).innerHTML = `${st.speed} × ${st.time} = <b>${d} metres</b>`;
      if (d === GOAL && !st.solved) { st.solved = true; $("[data-fl-solved]", view).innerHTML = `<div class="fl-fb is-good" role="status"><b>${icon("check-circle")}That's it</b><p>${st.speed} metres every second, for ${st.time} seconds, makes ${GOAL} metres. Other pairs work too.</p></div>${next("Check what I learned")}`; }
    }
    const advance = () => { st.step++; if (st.step < 4) keep({ status: "active", step: st.step }); draw(); };

    view.addEventListener("submit", (e) => { if (!e.target.closest("[data-fl-search]")) return; e.preventDefault(); st.q = $("#flQ", view).value.trim(); if (!st.q) { $("#flQ", view).focus(); return; } st.hit = MATCH.test(st.q); draw(false); $(st.hit ? ".fl-hit" : "#flQ", view).focus(); });
    view.addEventListener("input", (e) => { if (e.target.matches("[data-fl-speed]")) st.speed = Number(e.target.value); else if (e.target.matches("[data-fl-time]")) st.time = Number(e.target.value); else return; sim(); });
    view.addEventListener("click", (e) => {
      if (e.target.closest("[data-fl-fill]")) { $("#flQ", view).value = "speed"; $("[data-fl-search] button", view).focus(); }
      if (e.target.closest("[data-fl-next]")) return advance();
      const b = e.target.closest("[data-fl-opt]"); if (!b || st.right) return;
      const i = Number(b.dataset.flOpt); st.tries++; st.picked = i;
      if (OPTIONS[i].ok) { st.right = true; keep({ status: "done", step: 4, first: st.tries === 1, tries: st.tries }); } else (st.wrong = st.wrong || []).push(i);
      draw(false); $(st.right ? "[data-fl-next]" : ".fl-opt:not(:disabled)", view)?.focus();
    });
    draw(false);
  } });
})();
