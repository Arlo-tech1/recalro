/* Test account and test panel for tools/dev/formula-quest-tester.mjs. Never part of the public site. */
(async () => {
  "use strict";
  const R = window.R, route = (location.hash.match(/^#\/app\/(.+)$/) || [])[1] || "dashboard";
  const wait = (ok) => new Promise((done) => { const t = setInterval(() => { if (ok()) { clearInterval(t); done(); } }, 40); });
  await wait(() => window.RecalroAuth && document.readyState === "complete");
  const user = { id: "local-tester", email: "tester@example.test", name: "Local Tester", raw: { created_at: "2026-01-01T00:00:00Z" } };
  window.RecalroAuth.currentUser = () => user;
  await window.RecalroAuth.ready.catch(() => {});
  R.state.profile.displayName ||= user.name;
  R.state.onboarding ||= { v: 1, kind: "existing", whatsNew: 99 };
  R.save({ localOnly: true });
  window.openApp(route);
  const F = R.formulas;
  await F.load();

  const css = document.createElement("style");
  css.textContent = `.tst-open{position:fixed;right:0;top:42%;z-index:900;padding:12px 7px;border:0;border-radius:10px 0 0 10px;background:#5B3FD6;color:#fff;font:700 13px "DM Sans",sans-serif;writing-mode:vertical-rl;cursor:pointer}
    .tst{display:grid;gap:18px;padding:0 8px 8px}.tst h3{margin:0 0 8px;font-size:15px}.tst p{margin:0 0 8px;color:var(--text-2);font-size:14px;line-height:1.5}.tst-row{display:flex;flex-wrap:wrap;gap:8px}.tst details{border-top:1px solid var(--line);padding:10px 0}.tst summary{min-height:32px;font-weight:700;cursor:pointer}.tst li{display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:48px}.tst ul{margin:0;padding:0;list-style:none}.tst li>span:last-child{display:flex;gap:6px;flex:none}`;
  document.head.append(css);
  const b = (act, label) => `<button type="button" class="btn btn-soft btn-sm" data-tst="${act}">${label}</button>`;
  const published = localStorage.getItem("recalro-library") === "published";
  const shift = (days) => {
    const back = (x) => (x ? new Date(Date.parse(x) - days * 864e5).toISOString() : x);
    R.state.activity.forEach((a) => { a.at = back(a.at); });
    Object.values(R.state.cards).forEach((c) => { c.due = back(c.due); c.last = back(c.last); });
    R.save({ localOnly: true });
  };
  const nodes = () => F.paths().flatMap((p) => F.rules.nodesOf(p));
  const unlock = () => { const q = F.state(); nodes().forEach((n) => { if (n.kind !== "reward" && !F.nodeDone(n.id)) q.nodes[n.id] = { ...(q.nodes[n.id] || {}), placed: new Date().toISOString() }; }); R.save({ localOnly: true }); };
  const show = {
    badge: () => { const a = R.content.achievements.filter((x) => /^fq-/.test(x.id)); const x = a[(show.i = ((show.i ?? -1) + 1)) % a.length]; R.celebrate({ eyebrow: "Achievement unlocked", title: x.name, subtitle: x.desc, icon: x.icon, tone: "orange", cta: "Nice!" }); },
    streak: () => R.celebrate({ eyebrow: "Streak milestone", title: "7-day streak!", subtitle: "Consistency is what makes knowledge stick. Keep showing up.", icon: "flame", tone: "orange", big: true }),
    level: () => R.celebrate({ eyebrow: "Level up", title: "You reached level 5", subtitle: "Your effort is compounding.", icon: "award", tone: "teal", big: true }),
  };
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "tst-open"; btn.textContent = "Test panel";
  document.body.append(btn);
  btn.onclick = () => R.sheet({ title: "Test panel", cls: "fq-sheet", body: `<div class="tst">
    ${published ? "<p><b>Showing the site as students see it today.</b> Formula Quest is hidden.</p>" : ""}
    <section><h3>Steps</h3><p>Open every step on all three paths, so you can try any of them.</p><div class="tst-row">${b("unlock", "Unlock every step")}</div></section>
    <section><h3>Time</h3><p>Pretend days have passed. Formulas then fall due, and recalling them builds real mastery.</p><div class="tst-row">${b("d1", "Skip 1 day")}${b("d7", "Skip 7 days")}</div></section>
    <section><h3>Celebrations</h3><p>See how they look. These don't change your progress.</p><div class="tst-row">${b("badge", "Next badge")}${b("streak", "Streak")}${b("level", "Level up")}</div></section>
    <section><h3>Views</h3><div class="tst-row">${b("theme", "Light or dark")}${b("phone", "Phone sizes")}${b("live", published ? "Show drafts again" : "See what students see today")}${b("reset", "Start over")}</div></section>
    ${published ? "" : `<section><h3>All formulas</h3>${F.paths().map((p) => `<details><summary>${p.section} (${F.pathFormulas(p).length})</summary><ul>${F.pathFormulas(p).map((id) => `<li><span>${R.esc(F.summary(id).name)}</span><span>${b(`sim:${id}`, "Demo")}${b(`focus:${id}`, "Practise")}</span></li>`).join("")}</ul></details>`).join("")}</section>`}</div>`,
    onOpen(d, close) { d.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-tst]")?.dataset.tst; if (!act) return;
      const [k, id] = act.split(":");
      if (k === "reset" && !(await R.confirm({ title: "Start over?", body: "This clears the test progress in this browser.", confirmLabel: "Start over", tone: "danger" }))) return;
      close(); await new Promise((r) => setTimeout(r, 320));
      if (k === "unlock") { unlock(); R.toast("Every step is open."); R.go("formulas/path/mechanics"); R.refresh(); }
      else if (k === "d1" || k === "d7") { shift(k === "d1" ? 1 : 7); R.toast(`${k === "d1" ? "1 day" : "7 days"} later. ${F.due().length} due for revision.`); R.refresh(); }
      else if (show[k]) show[k]();
      else if (k === "theme") R.setTheme(R.resolvedTheme() === "dark" ? "light" : "dark");
      else if (k === "phone") window.open("/phone", "_blank");
      else if (k === "live") { published ? localStorage.removeItem("recalro-library") : localStorage.setItem("recalro-library", "published"); location.hash = "#/app/dashboard"; location.reload(); }
      else if (k === "reset") { localStorage.clear(); location.hash = "#/app/formulas"; location.reload(); }
      else { if (!F.start) { R.go("formulas"); await wait(() => F.start); } F.start({ kind: k, formula: id, formulas: [id], title: F.summary(id).name }); }
    }); } });
})();
