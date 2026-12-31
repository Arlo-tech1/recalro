/* Weekly leaderboard. Every point comes from a ranked challenge that the database sets, times and
   marks (docs/learning/proposals/leaderboard.sql). Nothing here is worked out from the XP saved in
   the browser, because a student could edit that. Until the database has these functions, the
   page shows only the personal learning tiers and nothing mentions a leaderboard.

   Routes: #/app/leaderboards            this week's board and today's challenges
           #/app/leaderboards/tiers      personal learning tiers (the page that was here before)
           #/app/leaderboards/play/<subject> */
(() => {
  "use strict";
  const R = window.R, { esc, ui } = R, icon = R.icon || ui.icon, tiers = R.pages.leaderboards, SEEN = "recalro-board", DRAFT = "recalro-ranked-draft";
  const NAME = { physics: "Physics", mathematics: "Mathematics", engineering: "Engineering", chemistry: "Chemistry" }, name = (id) => NAME[id] || id.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  const ICON = { physics: "bolt", mathematics: "sigma", engineering: "settings", chemistry: "flame" };
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } } };
  const t = (s) => R.texText(s), big = (s) => `<div class="fq-formula">${R.math.texify(esc(`$$${s}$$`))}</div>`;
  let on = store.get(SEEN) === "1", asked = null;

  async function call(action, data = {}) {
    const db = await window.RecalroSupabase?.ready;
    if (!db) throw Object.assign(new Error("Sign in to use the leaderboard."), { missing: true });
    const { data: out, error } = await db.rpc("recalro_ranked", { p_action: action, p_data: data });
    if (error) throw Object.assign(new Error(error.message || "Something went wrong."), { missing: /PGRST202|42883/.test(error.code || "") });
    return out;
  }
  function setOn(v) {
    if (v === on && R.NAV.flatMap((g) => g.items).find((i) => i.route === "leaderboards")?.tag === (v ? "Beta" : undefined)) return;
    on = v; store.set(SEEN, v ? "1" : null);
    const it = R.NAV.flatMap((g) => g.items).find((i) => i.route === "leaderboards");
    if (it) { it.label = v ? "Leaderboard" : "Learning tiers"; if (v) it.tag = "Beta"; else delete it.tag; it.keywords = v ? "leaderboard ranking points weekly competition tiers" : "rank personal progress"; }
    R.refreshNav?.();
  }
  /* Is the leaderboard there? Asked once per visit; a lost connection changes nothing. */
  const probe = () => (asked ||= call("status").then((s) => { setOn(!!s.subjects.length); return s; }, (e) => { if (e.missing) setOn(false); asked = null; throw e; }));

  const seg = (at) => `<nav class="lb-seg" aria-label="Leaderboard sections"><a href="#/app/leaderboards" ${at === "board" ? 'aria-current="page"' : ""}>Leaderboard</a><a href="#/app/leaderboards/tiers" ${at === "tiers" ? 'aria-current="page"' : ""}>My tiers</a></nav>`;
  const beta = `<p class="fq-beta">These questions were checked by AI, not yet by an academic. If your course materials say something different, follow them.</p>`;
  const wait = '<div class="fq-wait" role="status"><span class="sr-only">Loading the leaderboard</span><i></i><i></i><i></i></div>';
  const rules = `<details class="lb-rules"><summary>How points work</summary><ul>
    <li>A challenge has 8 questions and lasts 10 minutes.</li><li>Get 4 or more right to score. You earn 10 points, plus 5 for each right answer. Fewer than 4 scores nothing.</li>
    <li>You get one challenge per subject a day, and three a day in total. Leaving a challenge doesn't give you another try.</li><li>The week starts on Monday, Nigerian time.</li>
    <li>Your everyday XP, lessons and Formula Quest progress don't count here. They stay personal.</li></ul></details>`;

  const old = tiers.render;
  R.page("leaderboards", {
    ...tiers,
    get title() { return on ? "Leaderboard" : tiers.title; },
    crumb: (ctx) => (ctx.sub[0] === "tiers" && on ? "My tiers" : ctx.sub[0] === "play" ? "Challenge" : null),
    render(view, ctx) {
      let dead = false, off = null; const done = () => { dead = true; off?.(); };
      const plain = () => { if (!dead) { view.innerHTML = ""; old(view, ctx); if (on) { const d = view.querySelector(".page-head p, header p"); if (d) d.textContent = "Your own learning milestones, based on recorded study activity. Only you see these."; view.insertAdjacentHTML("afterbegin", seg("tiers")); } } };
      if (ctx.sub[0] === "tiers") { plain(); probe().then((s) => { if (s && !view.querySelector(".lb-seg")) plain(); }, () => {}); return done; }
      if (ctx.sub[0] === "play") { view.innerHTML = wait; off = play(view, ctx.sub[1] || "", () => dead); return done; }
      if (on) view.innerHTML = wait; else plain();
      asked = null;
      probe().then((s) => { if (!dead) (on ? (off = board(view, s, () => dead)) : plain()); }, (e) => {
        if (dead) return; if (!on) return e.missing ? null : plain();
        view.innerHTML = seg("board") + ui.empty({ icon: "info", title: "The leaderboard couldn't load", body: "Check your connection and try again. Your points are safe.", action: ui.btn("Try again", { attrs: "data-again" }) });
        view.querySelector("[data-again]").onclick = () => R.renderRoute();
      });
      return done;
    },
  });

  /* ---------------- This week ---------------- */
  function board(view, status, dead) {
    let subject = "", week = "this", run = 0;
    const doneToday = status.subjects.filter((x) => x.state === "done" || x.state === "expired").length;
    const tile = (x) => {
      const label = { open: status.left ? "Start" : "Tomorrow", running: "Continue", done: `${x.score} of 8`, expired: "Time ran out" }[x.state], idle = x.state === "open" && !status.left;
      return `<li><button type="button" class="lb-tile is-${x.state}" data-play="${esc(x.id)}" data-state="${x.state}" ${idle ? "disabled" : ""}><span class="lb-ic">${icon(x.state === "done" ? "check" : ICON[x.id] || "sigma")}</span><b>${esc(name(x.id))}</b><small>${x.state === "done" ? `${label} right. See answers` : label}</small></button></li>`;
    };
    view.innerHTML = `<div class="fq lb">${seg("board")}${ui.header({ eyebrow: "Community", title: 'Leaderboard <span class="fq-tag">Beta</span>', desc: "Take short ranked challenges and see how you compare this week." })}
      ${status.joined ? `<section class="fq-lead is-slim lb-me"><span class="lb-ava" aria-hidden="true">${icon("trophy")}</span><div><h2>${esc(status.nickname)}</h2><p data-mine>Your leaderboard name</p></div></section>
        <section class="fq-sec"><h2>Today's challenges</h2><p class="muted">${status.left ? `You can take ${status.left} more today.` : "You've used all three today. Come back tomorrow."}${doneToday ? "" : " Each has 8 questions and takes up to 10 minutes."}</p><ul class="lb-tiles">${status.subjects.map(tile).join("")}</ul></section>`
      : `<section class="fq-lead lb-join"><div><h2>Ready to compete?</h2><p>Answer 8 questions in 10 minutes. The more you get right, the more points you earn for the week.</p>
          <ul class="lb-facts"><li>${icon("user")}<span>You appear under a made-up name, such as Bright Heron 42. Your real name is never shown.</span></li><li>${icon("shield")}<span>Nobody sees you unless you join, and you can leave at any time.</span></li></ul>${ui.btn("Join the leaderboard", { size: "lg", attrs: "data-join" })}</div></section>`}
      <section class="fq-sec" data-board ${status.joined ? "" : "hidden"}><div class="lb-top"><h2>Top students</h2><div class="segmented" role="group" aria-label="Week"><button type="button" data-week="this" class="is-on" aria-pressed="true">This week</button><button type="button" data-week="last" aria-pressed="false">Last week</button></div></div>
        <div class="chips" role="group" aria-label="Subject"><button type="button" class="chip-btn is-on" data-sub="" aria-pressed="true">All subjects</button>${status.subjects.map((x) => `<button type="button" class="chip-btn" data-sub="${esc(x.id)}" aria-pressed="false">${esc(name(x.id))}</button>`).join("")}</div><div data-rows aria-live="polite"></div></section>
      ${rules}${beta}${status.joined ? `<p class="lb-leave"><button type="button" class="btn btn-ghost btn-sm" data-leave>Leave the leaderboard</button></p>` : ""}</div>`;
    const rows = view.querySelector("[data-rows]");
    async function load() {
      const n = ++run; rows.innerHTML = wait;
      let r; try { r = await call("board", { week, ...(subject ? { subject } : {}) }); } catch { if (n === run && !dead()) { rows.innerHTML = `<div class="lb-none"><p>The board couldn't load.</p>${ui.btn("Try again", { tone: "soft", size: "sm", attrs: "data-reload" })}</div>`; } return; }
      if (n !== run || dead()) return;
      const me = r.rows?.find((x) => x.me);
      if (!subject && week === "this") view.querySelector("[data-mine]").textContent = me ? `${me.points} points this week. You're ${ord(me.place)}.` : "Your leaderboard name. You have no points yet this week.";
      if (!r.available) { rows.innerHTML = `<div class="lb-none">${icon("users")}<p><b>The board opens when ${r.needed === 1 ? "one more student joins" : `${R.plural(r.needed, "more student")} join`}.</b> You can take today's challenges now. Your points will count.</p></div>`; return; }
      if (!r.rows.length) { rows.innerHTML = `<div class="lb-none">${icon("trophy")}<p><b>${week === "last" ? "Nobody scored points last week." : "No points yet this week."}</b>${week === "last" ? "" : " Take a challenge to go first."}</p></div>`; return; }
      rows.innerHTML = `<ol class="lb-rows">${r.rows.map((x, i) => `${i && x.me && x.place > r.rows[i - 1].place + 1 && i === r.rows.length - 1 && i >= 20 ? '<li class="lb-gap" aria-hidden="true">•••</li>' : ""}<li class="${x.me ? "is-me" : ""} ${x.place < 4 ? `p${x.place}` : ""}"><span class="lb-place"><span class="sr-only">Place </span>${x.place}</span><span class="lb-name"><b>${esc(x.name)}</b><small>${x.me ? "You, " : ""}${R.plural(x.taken, "challenge")}</small></span><strong>${R.fmt(x.points)}<small> points</small></strong></li>`).join("")}</ol>`;
    }
    const press = (sel, b) => view.querySelectorAll(sel).forEach((x) => { const y = x === b; x.classList.toggle("is-on", y); x.setAttribute("aria-pressed", y); });
    view.onclick = async (e) => {
      const b = e.target.closest("button"); if (!b || b.disabled) return;
      if (b.dataset.week) { week = b.dataset.week; press("[data-week]", b); return load(); }
      if ("sub" in b.dataset) { subject = b.dataset.sub; press("[data-sub]", b); return load(); }
      if ("reload" in b.dataset) return load();
      if ("join" in b.dataset) { b.disabled = true; try { const r = await call("join"); R.toast(`You're in as ${r.nickname}.`, { icon: "check-circle" }); R.renderRoute(); } catch (x) { b.disabled = false; R.toast(x.message, { icon: "info" }); } return; }
      if ("leave" in b.dataset) { if (!(await R.confirm({ title: "Leave the leaderboard?", body: "Your name and points disappear from the board now. If you join again, you get a new name and start from zero.", confirmLabel: "Leave", cancelLabel: "Stay" }))) return; try { await call("leave"); R.toast("You've left the leaderboard."); R.renderRoute(); } catch (x) { R.toast(x.message, { icon: "info" }); } return; }
      if (b.dataset.play) {
        if (b.dataset.state === "open" && !(await R.confirm({ title: `Start the ${name(b.dataset.play)} challenge?`, body: "You have 10 minutes for 8 questions. The clock keeps running if you leave, and you get one try today.", confirmLabel: "Start", cancelLabel: "Not now" }))) return;
        R.go(`leaderboards/play/${b.dataset.play}`);
      }
    };
    if (status.joined) load();
    return () => { run++; };
  }
  const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

  /* ---------------- The challenge ---------------- */
  function play(view, subject, dead) {
    let clock = null, a = null, i = 0, answers = [], ends = 0, sending = false;
    const keep = () => store.set(DRAFT, JSON.stringify({ id: a.id, answers, i }));
    const stop = () => { clearInterval(clock); clock = null; };
    const fail = (title, body, again = true) => { if (dead()) return; R.setFocusMode(false); view.innerHTML = ui.empty({ icon: "info", title, body, action: again ? ui.btn("Try again", { attrs: "data-again" }) : ui.link("Back to the leaderboard", "leaderboards") }); const b = view.querySelector("[data-again]"); if (b) b.onclick = () => R.renderRoute(); };
    const left = () => Math.max(0, Math.ceil((ends - Date.now()) / 1000)), mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    call("start", { subject }).then((r) => {
      if (dead()) return; a = r;
      if (r.over) return result(r);
      const d = (() => { try { return JSON.parse(store.get(DRAFT)); } catch { return null; } })();
      answers = d?.id === r.id && Array.isArray(d.answers) && d.answers.length === 8 ? d.answers : Array(8).fill(null); i = d?.id === r.id ? Math.min(7, Math.max(0, d.i | 0)) : 0;
      ends = Date.now() + r.seconds * 1000; R.setFocusMode(true); draw();
      clock = setInterval(() => { const s = left(), el = view.querySelector("[data-time]"); if (el) { el.textContent = mmss(s); el.classList.toggle("is-low", s <= 60); } if (!s && !sending) submit(true); }, 500);
    }, (e) => (e.missing ? R.go("leaderboards") : /three ranked/.test(e.message) ? fail("That's all for today", "You can take three ranked challenges a day. Come back tomorrow.", false) : /Join/.test(e.message) ? R.go("leaderboards") : /No ranked/.test(e.message) ? fail("No challenge here yet", "This subject doesn't have a ranked challenge yet.", false) : fail("The challenge couldn't load", "Check your connection and try again. If you already started, the clock keeps running.")));

    function draw() {
      const q = a.questions[i], small = q.options.every((o) => o.length < 34), last = i === 7;
      view.innerHTML = `<div class="fqs fqx lb-play"><header class="fqs-bar"><button type="button" class="icon-btn" data-exit aria-label="Leave the challenge">${icon("x")}</button><div class="fqs-prog" role="progressbar" aria-label="Question" aria-valuemin="1" aria-valuemax="8" aria-valuenow="${i + 1}"><i style="width:${((i + 1) / 8) * 100}%"></i></div><b class="fqs-count" role="timer" data-time>${mmss(left())}</b></header>
        <div class="fqs-body" tabindex="-1"><article class="fqs-card"><p class="lb-n">Question ${i + 1} of 8</p><h1 class="fqs-q">${t(q.prompt)}</h1>${q.show ? big(q.show) : ""}<div class="fqs-opts ${small ? "is-compact" : ""}" role="radiogroup" aria-label="Answers">${q.options.map((o, k) => `<button type="button" role="radio" class="fqs-opt ${answers[i] === k ? "is-on" : ""}" aria-checked="${answers[i] === k}" data-k="${k}">${t(o)}</button>`).join("")}</div></article></div>
        <footer class="fqs-foot"><div class="fqs-act">${ui.btn("Previous", { tone: "ghost", size: "lg", attrs: `data-prev ${i ? "" : "disabled"}` })}${ui.btn(last ? "Finish" : "Next", { size: "lg", cls: "fqs-main", attrs: last ? "data-finish" : "data-next", iconRight: last ? "" : "arrow-right" })}</div></footer></div>`;
      window.scrollTo(0, 0); view.querySelector(".fqs-body").focus({ preventScroll: true });
    }
    async function submit(auto = false) {
      if (sending || dead()) return;
      const open = answers.filter((x) => x == null).length;
      if (!auto && open && !(await R.confirm({ title: "Finish now?", body: `${R.plural(open, "question has", "questions have")} no answer and will be marked wrong.`, confirmLabel: "Finish", cancelLabel: "Keep going" }))) return;
      if (sending || dead()) return;
      sending = true; const b = view.querySelector("[data-finish]"); if (b) b.disabled = true;
      try { const r = await call("submit", { id: a.id, answers }); stop(); store.set(DRAFT, null); result({ ...a, ...r, submitted: true }, true); }
      catch (e) {
        if (/Time ran out/.test(e.message)) { stop(); try { a = await call("start", { subject }); return result(a); } catch { return fail("Time ran out", "Your answers didn't reach us in time.", false); } }
        sending = false; if (dead()) return; if (b) b.disabled = false;
        if (left() > 0) R.toast("Your answers couldn't be sent. Check your connection and choose Finish again.", { icon: "info" });
        else setTimeout(() => { if (!sending && !dead() && clock) submit(true); }, 1500);
      }
    }
    function result(r, fresh) {
      if (dead()) return; stop(); R.setFocusMode(false);
      const got = r.score ?? 0, pts = got >= 4 && r.submitted ? 10 + 5 * got : 0, d = fresh ? answers : null;
      // A finished challenge counts as a study day and earns ordinary personal XP, once.
      if (fresh && !R.state.activity.some((x) => x.id === `ranked:${r.id}`)) R.record({ id: `ranked:${r.id}`, t: "exam", mode: "exam", source: "ranked", score: got, total: 8, xp: got * 2 });
      view.innerHTML = `<div class="fq fqt lb"><div class="fq-top"><a class="lx-back" href="#/app/leaderboards">${icon("chevron-left")}<span>Leaderboard</span></a></div>${ui.header({ title: r.submitted ? "Challenge results" : "Time ran out", desc: `${esc(name(subject))}` })}
        <section class="fq-lead is-slim fqx-score">${ui.ring((got / 8) * 100, { size: 112, label: `${got}/8`, aria: `${got} of 8 correct` })}<div><h2>${pts ? `+${pts} points` : "No points this time"}</h2><p>${!r.submitted ? "The answers weren't sent before the 10 minutes ended. You can still learn from the questions below." : pts ? "Added to this week's leaderboard." : "You need 4 or more right to score. Look through the answers, then try again tomorrow."}</p></div></section>
        <section class="fq-sec"><h2>Answers</h2><div class="lb-review">${r.questions.map((q, n) => { const mine = d?.[n], ok = d && mine === q.answer; return `<details ${d && !ok ? "open" : ""}><summary>${d ? `<span class="lb-mark ${ok ? "is-ok" : "is-no"}">${icon(ok ? "check" : "x")}<span class="sr-only">${ok ? "Right" : "Wrong"}</span></span>` : `<span class="lb-mark">${n + 1}</span>`}<span>${t(q.prompt)}</span></summary><div>${q.show ? big(q.show) : ""}${d && !ok ? `<p><small>Your answer</small>${mine == null ? "None" : t(q.options[mine])}</p>` : ""}<p><small>Correct answer</small>${t(q.options[q.answer])}</p><p class="lb-why">${t(q.explanation)}</p><div class="fq-lead-act">${R.formulas?.index?.()?.formulas?.[q.formula] ? ui.link("Study this formula", `formulas/formula/${q.formula}`, { tone: "soft", size: "sm" }) : ""}<button type="button" class="fq-report" data-report="${n}">${icon("flag")}<span>Report an error</span></button></div></div></details>`; }).join("")}</div></section>
        <div class="fq-lead-act">${ui.link("See the leaderboard", "leaderboards", { iconRight: "arrow-right" })}</div>${beta}</div>`;
      a = r; asked = null; window.scrollTo(0, 0);
    }
    view.onclick = async (e) => {
      const b = e.target.closest("button"); if (!b || b.disabled || !a) return;
      if (b.dataset.k != null) { answers[i] = +b.dataset.k; keep(); view.querySelectorAll("[data-k]").forEach((x) => { const y = x === b; x.classList.toggle("is-on", y); x.setAttribute("aria-checked", y); }); return; }
      if ("next" in b.dataset) { i++; keep(); return draw(); } if ("prev" in b.dataset) { i--; keep(); return draw(); }
      if ("finish" in b.dataset) return submit();
      if ("exit" in b.dataset) { if (await R.confirm({ title: "Leave the challenge?", body: "Your answers are saved on this device, but the clock keeps running. If you don't finish in time, the challenge scores nothing.", confirmLabel: "Leave", cancelLabel: "Keep going" })) R.go("leaderboards"); return; }
      if (b.dataset.report != null) {
        const q = a.questions[+b.dataset.report];
        try { await R.formulas.ensureUI(); R.formulas.kit.report({ id: q.formula, where: "leaderboard challenge", prompt: q.prompt, ref: { question: q.id } }); } catch { location.href = `mailto:info@recalro.com?subject=${encodeURIComponent(`Leaderboard question ${q.id}`)}`; }
      }
    };
    view.onkeydown = (e) => { const g = e.target.closest?.('[role="radiogroup"]'), d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!g || !d) return; e.preventDefault(); const l = [...g.children], n = l[(l.indexOf(document.activeElement) + d + l.length) % l.length]; n.focus(); n.click(); };
    return () => { stop(); R.setFocusMode(false); };
  }

  if (on) { on = false; setOn(true); }
  // Ask once, quietly, when a signed-in student arrives.
  let first = true; R.on("route", () => { if (!first) return; first = false; setTimeout(() => probe().catch(() => {}), 2500); });
  R.leaderboard = { on: () => on, probe };
})();
