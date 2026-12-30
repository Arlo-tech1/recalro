/* A calmer dashboard built from the same live learner state as the other pages. */
(function () {
  "use strict";
  const R = window.R, ui = R.ui, esc = R.esc, icon = R.icon;
  const clamp = (value) => Math.max(0, Math.min(100, Math.round(value) || 0));

  R.page("dashboard", { title: "Dashboard", render(view) {
    const due = R.dueCards(), fresh = R.newCards();
    const hasSubjects = R.subjects().length > 0, hasCards = R.cards().length > 0;
    const todayMins = R.minutesFor(R.activityOn(R.dayKey()));
    const weeklyMins = R.minutesFor(R.activitySince(R.startOfWeek()));
    const goal = R.state.settings.dailyGoal || 30;
    const goalPct = clamp(todayMins / goal * 100);
    const accuracy = R.accuracy(R.activitySince(R.addDays(R.startOfDay(), -6)));
    const subjects = R.subjects().map((subject) => ({ subject, last: R.lastStudied(subject.id) }))
      .sort((a, b) => (b.last || "").localeCompare(a.last || "")).slice(0, 3);
    const streak = R.streak(), distinctions=R.achievementList(), earned=distinctions.filter(a=>a.unlockedAt), next=distinctions.filter(a=>!a.unlockedAt).sort((a,b)=>b.value/b.target-a.value/a.target)[0];
    const todayTasks = R.state.planner.filter((task) => task.date === R.dayKey()).sort((a,b)=>Number(a.done)-Number(b.done)||String(a.time||"").localeCompare(String(b.time||""))).slice(0, 5);
    const upcoming = R.cards().filter((card) => {
      const saved = R.state.cards[card.id], next = saved?.due ? new Date(saved.due) : null;
      return next && next > new Date() && next < R.addDays(new Date(), 7);
    }).slice(0, 3);
    const primary = due.length ? ui.link(`Review ${R.plural(due.length, "card")}`, "review", { icon: "play", size: "lg" })
      : fresh.length ? ui.link("Learn new cards", "flashcards", { icon: "play", size: "lg" })
      : R.learn?.continueList?.().length ? ui.link("Continue learning", "learn", { icon: "play", size: "lg" })
      : !hasSubjects || !hasCards ? ui.link("Start learning", "learn", { icon: "search", size: "lg" })
      : ui.link("Take a quick practice", "practice", { icon: "zap", size: "lg" });
    const summary = [
      { label: "Study streak", value: R.plural(streak.current, "day"), detail: streak.todayDone ? `Best: ${R.plural(streak.best, "day")}` : streak.current ? "Study today to keep it going" : "Start with one session", route: "quests", glyph: "flame", cls: "is-streak" },
      { label: "Flashcards due", value: due.length, detail: `${fresh.length} new available`, route: "review", glyph: "cards" },
      { label: "Study time", value: `${(weeklyMins / 60).toFixed(1)} h`, detail: "This week · estimated", route: "reports", glyph: "clock" },
      { label: "Recent accuracy", value: accuracy==null?"—":R.pct(accuracy), detail: accuracy==null?"No recorded attempts":"Last 7 days", route: "analytics", glyph: "target" },
    ];

    view.innerHTML = `
      <div class="dash dash-modern">
        <section class="hero-card" aria-labelledby="dashGreeting">
          <div class="hero-main">
            <span class="dash-date">${esc(new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"}))}</span><h1 id="dashGreeting">${esc(R.timeGreeting())}, <span class="dash-name ${R.firstName().length > 16 ? "is-long" : ""}">${esc(R.firstName())}</span></h1>
            <p>${due.length ? `You have ${R.plural(due.length, "card")} ready for review. A short session will keep you moving.` : !hasSubjects ? "Add a subject to set up your learning space and start tracking progress." : !hasCards ? "Add a few flashcards to start reviewing and build your learning history." : "Choose one small step today and keep your learning moving."}</p>
            <div class="hero-actions">${primary}${ui.link("Browse library", "library", { tone: "ghost", icon: "archive", size: "lg" })}</div>
          </div>
          <div class="hero-goal"><div class="dash-profile-summary">${R.academicProfileTrigger()}</div>
            <div class="goal-title"><b>Daily goal</b><span>${Math.round(todayMins)} of ${goal} min</span></div>
            ${ui.progress(goalPct, { label: `Daily goal: ${Math.round(todayMins)} of ${goal} minutes` })}
            <small>${goalPct}% complete · estimated from activity</small>
          </div>
        </section>

        <div class="dash-quick" aria-label="Quick access">${[["subjects","book","My subjects","Organise notes and courses"],["library","archive","Library","Find and download papers"],["pastq","cap","Past questions","Practise with CBT"],["tutor","sparkles","AI Tutor","Get help with a topic"]].map(([route,glyph,title,description])=>`<a href="#/app/${route}" class="dash-quick-link"><span class="dash-quick-icon">${icon(glyph)}</span><span><b>${title}</b><small>${description}</small></span>${icon("chevron-right")}</a>`).join("")}</div>
        <div class="ob-check-slot" id="obCheckSlot">${R.onboarding?.checklistHTML() || ""}</div>
        ${R.learn ? R.learn.dashboardHTML() : ""}

        <div class="stat-row" aria-label="Your learning at a glance">
          ${summary.map((item) => `<a class="stat ${item.cls || ""}" href="#/app/${item.route}">
            <span class="stat-ic">${icon(item.glyph)}</span>
            <span class="stat-copy"><span class="stat-label">${item.label}</span><strong>${item.value}</strong><small>${item.detail}</small></span>
          </a>`).join("")}
        </div>

        <section class="card dash-section dash-continue">
          <div class="card-head"><div class="card-title"><h2>Continue learning</h2></div>${ui.link("All subjects", "subjects", { tone: "ghost", size: "sm", iconRight: "arrow-right" })}</div>
          <div class="continue-list">${subjects.map(({ subject, last }) => {
            const modules = R.moduleStatus(subject), active = modules.find((item) => item.status === "active") || modules[modules.length - 1];
            const mastery = clamp(R.subjectMastery(subject.id));
            const route = `subjects/${subject.id}`;
            return `<a class="continue-item" href="#/app/${route}">
              <span class="ci-icon">${icon("book")}</span>
              <span class="ci-body"><span class="ci-top"><strong>${esc(subject.name)}</strong></span>
                <small>${last ? `Last studied ${R.relTime(last)}` : "Ready when you are"}</small>
                <span class="ci-progress">${ui.progress(mastery, { label: `${subject.name} mastery` })}<span>${mastery}%</span></span>
              </span>${icon("chevron-right", "ci-arrow")}
            </a>`;
          }).join("") || ui.empty({ icon: "upload", title: "Studying from your own notes?", body: "Add a subject to upload materials and make your own flashcards.", action: ui.link("Add a subject", "subjects", { icon: "plus", tone: "soft" }) })}</div>
        </section>

        <section class="card dash-section dash-plan">
          <div class="card-head"><div class="card-title"><h2>Today’s study plan</h2><p>${todayTasks.filter(task=>task.done).length} of ${todayTasks.length} planned tasks complete</p></div>${ui.link("Planner", "planner", { tone: "ghost", size: "sm" })}</div>
          <ul class="plan-list">
            ${todayTasks.map((task) => `<li class="plan-item ${task.done ? "is-done" : ""}">
              <button type="button" class="plan-check as-btn" data-plan="${esc(task.id)}" aria-pressed="${task.done}" aria-label="Mark ${esc(task.title)} as ${task.done ? "not done" : "done"}">${icon(task.done ? "check" : "calendar")}</button>
              <span class="plan-copy"><b>${esc(task.title)}</b><small>${task.time?esc(task.time)+" · ":""}${task.duration} min</small></span>
            </li>`).join("")}
          </ul>
          ${todayTasks.length ? "" : `<p class="muted small">Nothing scheduled yet. Set aside time for a focused session.</p>`}<a class="plan-add" href="#/app/planner">${icon("plus")}Plan a study block</a>
        </section>

        <section class="card dash-section dash-progress">
          <div class="card-head"><div class="card-title"><h2>Learning activity</h2><p>Estimated study minutes over the last 7 days</p></div>${ui.link("Full analytics", "analytics", { tone: "ghost", size: "sm", iconRight: "arrow-right" })}</div>
          <div id="dashChart"></div>
        </section>

        <section class="card dash-section dash-upcoming">
          <div class="card-head"><div class="card-title"><h2>Upcoming reviews</h2></div>${ui.link("Review center", "review", { tone: "ghost", size: "sm" })}</div>
          <div class="due-hero"><div><strong>${due.length}</strong><span>due now</span></div><div><strong>${fresh.length}</strong><span>new</span></div></div>
          ${upcoming.length ? `<ul class="mini-list">${upcoming.map((card) => `<li>${ui.subjectDot(card.subject)}<span>${R.texText(card.front)}</span></li>`).join("")}</ul>` : `<p class="muted small">Review cards to build a schedule for the week ahead.</p>`}
        </section>
        <section class="card dash-section dash-distinction"><div class="card-head"><div class="card-title"><h2>Academic distinctions</h2><p>${earned.length} of ${distinctions.length} in-app milestones earned</p></div>${ui.link("View collection","achievements",{tone:"ghost",size:"sm"})}</div>${next?`<div class="dash-distinction-row">${R.distinctionMark(next.icon,false,"silver")}<div><strong>${esc(next.name)}</strong><p class="muted small">${esc(next.desc)}</p>${ui.progress(next.value/next.target*100,{label:"Next distinction progress"})}<small>${R.fmt(next.value)} / ${R.fmt(next.target)}</small></div></div>`:`<p class="muted small">${distinctions.length?"All current milestones earned.":"Start learning to build your collection."}</p>`}</section>
      </div>`;

    R.learn?.attachDashboard(view);
    const series = R.series(7);
    R.$("#dashChart", view).innerHTML = series.some((day) => day.minutes > 0)
      ? R.chart.columns(series.map((day, index) => ({
        label: R.dayName(day.day).slice(0, 3), value: day.minutes, highlight: index === 6,
        tip: `${R.fmtDate(day.day, { weekday: "long" })}: ${R.fmt(day.minutes)} min`,
      })), { aria: "Estimated study minutes per day, last 7 days", unit: " min" })
      : ui.empty({ icon: "chart", title: "Your progress appears after a study session", body: "Review cards or answer a practice question to start this chart.", action: ui.link("Start studying", R.subjects().length ? "flashcards" : "subjects", { icon: "play" }) });
    view.addEventListener("click", (event) => {
      const button = event.target.closest("[data-plan]");
      if (!button) return;
      const task = R.state.planner.find((item) => item.id === button.dataset.plan);
      if (!task) return;
      task.done = !task.done;
      R.save();
      if (task.done) R.toast(`Nice work: ${task.title} done.`);
      R.refresh();
    });
  } });
})();
