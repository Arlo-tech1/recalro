/* ==========================================================================
   Onboarding content. All tour steps, feature tutorials, checklist items,
   What's New entries and help topics live here; app/onboarding.js is the engine.

   Targets are CSS selectors, tried in order. A selector may be given per layout:
     target: { phone: [...], desktop: [...] }
   A step whose target is missing, hidden or unavailable is skipped (tutorials)
   or shown as a centred card (main tour), so layout changes never break a tour.

   `avail` is what this site really offers right now (see availability() in the
   engine). Copy must only promise things that are in it.

   Works in the browser (window.RecalroOnboardingConfig) and in Node for tests.
   ========================================================================== */
(function (root) {
  "use strict";
  const VERSION = 1;               // raise when the welcome or main tour changes enough to matter
  const RELEASED = "2026-12-30";   // accounts created before this are existing users, never "new"
  const EXAMPLE = "Newton's second law";

  const list = (items) => {
    const a = items.filter(Boolean);
    return a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
  };

  /* ---------- Welcome ---------- */
  const benefits = (avail) => [
    { icon: "search", text: "Learn a topic by searching for it. No PDF needed." },
    avail.lessons ? { icon: "play", text: "Understand ideas with animations you can control." } : { icon: "play", text: "Learn in small steps, with worked examples and quick checks." },
    { icon: "archive", text: `Explore ${list([avail.lessons && "built-in courses", avail.books && "textbooks", avail.papers && "past papers", "your own materials"])}.` },
    { icon: "sparkles", text: "Ask your personal AI Tutor when you're stuck." },
    { icon: "clipboard", text: `Practise for exams${avail.pastq ? " with past questions" : ""}.` },
    { icon: "chart", text: "See what you know and what to revise next." },
  ];

  /* ---------- Main product tour ---------- */
  const tour = (avail) => [
    { id: "search", icon: "search", title: "Search for anything",
      body: "Search for any topic, concept or question you want to understand. You don't need to upload a PDF to start learning.",
      target: ["#lxDash [data-search]"], example: { input: "#dashLearnQ", text: EXAMPLE } },
    { id: "library", icon: "archive", title: "Your academic library",
      body: `${avail.papers ? `Browse ${avail.papers} past-paper PDFs by course and year` : "Find academic resources by course"}, and keep your own study files in one place.${avail.lessons ? ` Built-in courses, lessons${avail.books ? " and textbooks" : ""} are next door, in Learn.` : ""}`,
      target: { phone: [".dash-quick a[href='#/app/library']"], desktop: ["#sbNav a[data-route='library']"] } },
    { id: "learn", icon: "book", title: "Lessons that teach step by step",
      body: avail.lessons
        ? "Lessons mix clear explanations, worked examples, animations and simulations you control, with quick checks along the way."
        : "Pick a topic and Recalro AI builds a lesson for you: an explanation, worked examples, quick checks and a mastery check. AI lessons are always labelled.",
      target: { phone: ["#tabbar [data-tab='learn']"], desktop: ["#sbNav a[data-route='learn']"] } },
    { id: "tutor", icon: "sparkles", title: "Stuck? Ask your AI Tutor",
      body: "Ask a question, get a simpler explanation, or work through a hard idea one step at a time.",
      target: { phone: ["#tabbar [data-tab='tutor']"], desktop: ["#sbNav a[data-route='tutor']"] } },
    { id: "practice", icon: "cards", title: "Practise until it sticks",
      body: `Test yourself with ${list([avail.pastq && "real past questions", "flashcards", avail.quick && "quick practice", (avail.pastq || avail.quick) && "mock exams"])}. Every answer shows Recalro what to bring back.`,
      target: { phone: ["#tabbar [data-tab='practice']"], desktop: [".nav-group[data-group='study'] .nav-group-head"] } },
    { id: "progress", icon: "chart", title: "Watch your progress grow",
      body: "Your streak, study time and accuracy show up here as you study. Weak concepts and what to revise next come from your own answers.",
      target: [".dash-modern .stat-row"] },
    { id: "start", icon: "check-circle", title: "You're ready to start", final: true,
      body: "Try a one-minute lesson to see how learning here feels, or go straight to a topic of your own." },
  ];

  /* ---------- Feature tutorials (first visit, Help centre, and the ? button) ----------
     match:  which screens the tutorial belongs to
     used:   true when the student clearly knows the feature already (never shown unasked)
     points: what the feature sheet explains
     steps:  "Show me on this page": spotlights real controls; missing ones are skipped */
  const isPage = (page, subs = [""]) => (ctx) => ctx.page === page && subs.includes(ctx.sub[0] || "") && !["run", "mode", "module", "subject", "cram", "resume"].some((k) => k in ctx.query);
  const has = (state, test) => (state.activity || []).some(test);
  const features = [
    { id: "learn", icon: "book", route: "learn", name: "Learn", match: isPage("learn"),
      used: (s) => has(s, (a) => a.t === "lesson"),
      title: "Start with a topic", line: "Search it, learn it step by step, and pick up where you left off.",
      points: [["search", "Search a topic", "Type a topic, a formula or a course code. You'll see the best match first."], ["play", "Learn in small steps", "Each lesson explains, shows an example, then checks you've got it."], ["refresh", "Resume any time", "Unfinished lessons wait under Continue learning, on this page and on Overview."]],
      steps: [{ target: [".lx-hero [data-search]"], title: "Search a topic", body: "Type what you want to understand, then press Search." }, { target: [".lx-try"], title: "Not sure where to start?", body: "Tap one of these examples to see what a result looks like." }, { target: [".lx-cont"], title: "Pick up where you left off", body: "Your unfinished lessons wait here." }] },
    { id: "library", icon: "archive", route: "library", name: "Library", match: isPage("library", [""]),
      used: () => false,
      title: "Find papers and materials", line: "Filter by course, year and level, then read or practise.",
      points: [["filter", "Narrow it down", "Search a course code or title, then filter by session, semester or level."], ["eye", "Read or practise", "Preview or download a paper, or open it beside an answer sheet with Practise."], ["upload", "Keep your own files", "My uploads holds the study materials you add to your subjects."]],
      steps: [{ target: [".pq-doc-search"], title: "Search papers", body: "Try a course code, a title or a year." }, { target: [".pq-paper-filters"], title: "Filter the list", body: "Choose a session, semester or level." }, { target: [".pq-doc-row .pq-doc-actions"], title: "Open a paper", body: "Practise opens the paper with an answer sheet. Preview and Download give you the PDF." }, { target: ["#view .tabs"], title: "Switch shelves", body: "Move between past papers, your uploads and shared materials." }] },
    { id: "lesson", icon: "play", route: null, name: "Lessons", match: (ctx) => ctx.page === "learn" && ["lesson", "ai"].includes(ctx.sub[0]),
      used: (s) => has(s, (a) => a.t === "lesson" && a.kind === "complete"),
      title: "How lessons work", line: "Short steps, quick checks, and a mastery check at the end.",
      points: [["arrow-right", "Move at your pace", "Use Next and Back, or jump between stages. Courses also let you go to the previous or next lesson."], ["sliders", "Try things out", "Where a lesson has an animation or simulation, change the controls and watch what happens."], ["check-circle", "Check yourself", "Quick checks give feedback straight away. Hints are fine while you're learning."], ["bookmark", "Bookmark and take notes", "Save your place, or write a note in your own words."], ["award", "Prove it", "Pass the mastery check with 80% or more, without hints, to show you understand."]],
      steps: [{ target: [".lx-ws-bar [data-curr]"], title: "Curriculum", body: "See every lesson in this course and jump to one." }, { target: [".lx-stages"], title: "Lesson stages", body: "See where you are, or go back to an earlier stage." }, { target: [".lx-ws-bar [data-bookmark]"], title: "Bookmark this step", body: "Save your place. Bookmarks appear on the Learn page." }, { target: [".lx-ws-bar [data-followup]"], title: "Ask about this step", body: "The AI Tutor opens with this lesson in mind." }, { target: [".lx-nav"], title: "Next and back", body: "Your place is saved as you go, so you can stop at any time." }] },
    { id: "tutor", icon: "sparkles", route: "tutor", name: "AI Tutor", match: isPage("tutor"), inline: ".tw-empty",
      used: (s) => has(s, (a) => a.t === "chat"),
      title: "Get more from your AI Tutor", line: "Ask, attach, simplify, or be guided step by step.",
      points: [["message", "Ask like you'd ask a person", "Say what you're studying and which part is confusing."], ["image", "Attach a picture or document", "Use the + button to add a photo of a question, a PDF or your notes."], ["sliders", "Choose how it helps", "Learning mode can explain simply, quiz you, summarise, or guide you step by step."], ["book", "Save it as a lesson", "Turn a useful answer into a lesson with Save as lesson under the reply."], ["info", "Check what matters", "AI can be wrong. Compare important answers with your course materials."]],
      steps: [{ target: [".tw-input"], title: "Ask here", body: "Type your question, then press send." }, { target: [".tw-input label.tw-tool"], title: "Attach something", body: "Add a photo, a PDF or a text file." }, { target: ["[data-mode-select]"], title: "Learning mode", body: "Pick simple explanations, a quiz, or step-by-step help." }, { target: [".tw-hist-btn"], title: "Past conversations", body: "Your chats are kept here so you can return to them." }] },
    { id: "flashcards", icon: "cards", route: "flashcards", name: "Flashcards", match: isPage("flashcards"),
      used: (s) => has(s, (a) => a.t === "review"),
      title: "How flashcards work", line: "Answer, reveal, rate. Recalro decides when you'll see it again.",
      points: [["eye", "Tap to reveal", "Try to answer first, then tap the card to check."], ["check", "Rate honestly", "Again, Hard, Good or Easy: tell Recalro how well you remembered."], ["refresh", "Spaced repetition", "Hard cards come back soon. Easy ones wait longer, so you revise just before you'd forget."], ["clock", "See what's due", "Cards due today appear in the Review center and on Overview."]],
      steps: [{ target: [".session-hero"], title: "Today's cards", body: "Start here to review what's due or learn new cards." }, { target: [".deck-grid .deck"], title: "Your decks", body: "Each subject has its own deck, with due, new and total cards." }, { target: ["[data-newcard]"], title: "Make a card", body: "Write a question on the front and the answer on the back." }] },
    { id: "pastq", icon: "cap", route: "pastq", name: "Past Questions", match: isPage("pastq"), when: (avail) => avail.pastq,
      used: (s) => has(s, (a) => a.t === "pastq"),
      title: "Practise real exam questions", line: "Pick a course, choose a mode, and learn from each mistake.",
      points: [["book", "Choose a course", "Then pick a paper, a topic or a mix."], ["bulb", "Practice mode", "Check each answer as you go, with an explanation."], ["clock", "Exam mode", "A realistic CBT with an optional timer. Answers stay hidden until you submit."], ["grid", "Move around", "Jump to any question from the question map, and flag ones to revisit."], ["target", "Fix your mistakes", "Anything you miss is saved in My Mistakes, ready to try again."]],
      steps: [{ target: [".pq-card"], title: "Choose a course", body: "Open one to pick a paper, a mode and how many questions." }, { target: [".pq-tabs a[href='#/app/pastq/continue']"], title: "Unfinished sessions", body: "Stopped halfway? Continue from here." }, { target: [".pq-tabs a[href='#/app/pastq/mistakes']"], title: "My Mistakes", body: "Questions you missed are kept here until you've got them." }] },
    { id: "formulas", icon: "sigma", route: "formulas", name: "Formula Quest", match: isPage("formulas", ["", "path"]), when: (avail) => avail.formulas,
      used: (s) => has(s, (a) => a.t === "learn" && a.kind === "formula"),
      title: "Learn formulas for good", line: "Understand one, rebuild it from memory, then use it.",
      points: [["map", "Follow the path", "Each formula has a short set of steps. Finish one to open the next, or take a placement challenge to skip ahead."], ["edit", "Rebuild it with tiles", "Tap symbols, fractions and powers into place. No special typing needed."], ["award", "Mastery is earned", "It grows when you answer without hints, and only completes after you recall the formula on a later day."], ["refresh", "Come back to revise", "Formulas return just before you'd forget them. If one fades, it asks for revision."]],
      steps: [{ target: ["[data-fq-first]", ".fq-node.is-current"], title: "Your next step", body: "Start here. Each step takes about two minutes." }, { target: [".fq-units-btn"], title: "All units", body: "Jump to another unit or path, and see how well you know each formula." }] },
    { id: "vault", icon: "archive", route: "vault", name: "Knowledge Vault", match: isPage("vault"),
      used: (s) => (s.savedVault || []).length > 0,
      title: "Keep what matters", line: "Save formulas, laws and definitions, then test yourself on them.",
      points: [["plus", "Save something", "Add a formula, law, definition, date or note."], ["book", "Save from a lesson", "The Revise step at the end of a lesson can add its key facts here."], ["brain", "Recall mode", "Hide the details and try to remember before you reveal them."]],
      steps: [{ target: ["#view .page-actions [data-addv]"], title: "Save knowledge", body: "Add a formula, law, definition, date or note." }, { target: ["#view .chips"], title: "Browse by type", body: "Show only formulas, definitions, laws or your favourites." }, { target: ["[data-recallmode]"], title: "Recall mode", body: "Hide the details and test your memory." }] },
    { id: "roadmap", icon: "map", route: "roadmap", name: "Learning Roadmap", match: isPage("roadmap"),
      used: () => false,
      title: "Your path through a subject", line: "Modules in order, with your progress on each one.",
      points: [["map", "One module at a time", "Your subject's modules appear in the order you planned them, so foundations come first."], ["target", "What counts as done", "A module is complete at 80% mastery, based on how well you remember its flashcards."], ["flag", "Set milestones", "Add your own goals and dates to stay on track."]],
      steps: [{ target: [".path .path-node.active", ".path"], title: "Where you are", body: "The highlighted module is your next step." }, { target: [".rm-summary"], title: "Progress so far", body: "How many modules are done, and your mastery overall." }, { target: ["[data-addms]"], title: "Add a milestone", body: "Set yourself a goal with a date." }] },
    { id: "progress", icon: "chart", route: "analytics", name: "Progress", match: isPage("analytics"),
      used: () => false,
      title: "What your progress means", line: "Finishing a lesson and mastering it are different things.",
      points: [["check", "Completed", "You worked through every step of a lesson."], ["bulb", "Understood", "You passed its mastery check with 80% or more, without hints."], ["brain", "Retained", "You still answered correctly on a later day."], ["award", "Mastered", "You passed the mastery check on two different days, with no weak concept left."]],
      steps: [{ target: ["#view .stat-row"], title: "The big picture", body: "Your study activity for the period you choose." }, { target: ["#view .segmented"], title: "Change the period", body: "Compare a week, a month or longer." }] },
  ];

  /* ---------- Getting-started checklist: every item is ticked by a real action ---------- */
  const checklist = [
    { id: "library", icon: "archive", label: "Explore the Library", route: "library", done: (s, o) => !!o.seen?.library },
    { id: "search", icon: "search", label: "Search for your first topic", route: "learn", done: (s, o) => !!o.seen?.search },
    { id: "lesson", icon: "book", label: "Complete a lesson", route: "learn", done: (s) => has(s, (a) => a.t === "lesson" && a.kind === "complete") },
    { id: "tutor", icon: "sparkles", label: "Ask the AI Tutor a question", route: "tutor", done: (s) => has(s, (a) => a.t === "chat") },
    { id: "practice", icon: "clipboard", label: "Finish a practice session", route: (avail) => (avail.pastq ? "pastq" : "practice"), done: (s) => has(s, (a) => a.t === "exam" || a.t === "pastq-exam") || (s.pastq?.attempts || []).length > 0 },
    { id: "card", icon: "cards", label: "Save a flashcard for revision", route: "flashcards", done: (s) => (s.customCards || []).length > 0 },
  ];

  /* ---------- What's New (existing users only; newest first, `v` only goes up) ---------- */
  const whatsNew = [
    { v: 1, title: "A friendlier Recalro", items: [
      { icon: "flag", title: "A quick tour", body: "See where everything is, on the real screens.", action: { label: "Take the tour", tour: true } },
      { icon: "help", title: "Help and getting started", body: "Short guides for every main feature, whenever you need them.", action: { label: "Open Help", route: "help" } },
      { icon: "play", title: "A one-minute demo lesson", body: "Try how a Recalro lesson teaches, checks and gives feedback.", action: { label: "Try it", route: "start" } },
    ] },
  ];

  /* ---------- Help centre ---------- */
  const faq = [
    ["Do I need to upload a PDF to start?", "No. Search for a topic in Learn and start from there. Uploading is only for studying your own notes."],
    ["What does “AI-generated” mean?", "Recalro AI wrote that lesson for you and no academic has reviewed it. It can contain mistakes, so check important facts against your course materials."],
    ["Why hasn't my mastery gone up?", "Mastery comes from answering correctly without hints, on more than one day. Reading a lesson doesn't change it."],
    ["Will I lose my place if I stop?", "No. Lessons save as you go, and unfinished practice waits under Continue."],
    ["Can I change my daily goal or theme?", "Yes. Both are in Settings."],
    ["Something isn't working. Who do I tell?", "Open Support and notices from your account menu and send a request."],
  ];

  const api = { VERSION, RELEASED, EXAMPLE, benefits, tour, features, checklist, whatsNew, faq };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RecalroOnboardingConfig = api;
})(typeof window !== "undefined" ? window : globalThis);
