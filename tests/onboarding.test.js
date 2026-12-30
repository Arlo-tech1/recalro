"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const CFG = require("../app/onboarding-config.js");
const root = path.join(__dirname, ".."), read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const NOTHING = { lessons: 0, books: 0, papers: 0, pastq: 0, quick: false };
const ALL = { lessons: 4, books: 1, papers: 91, pastq: 3, quick: true };
const blank = () => ({ activity: [], customCards: [], savedVault: [], pastq: { attempts: [] } });
const pages = new Set(fs.readdirSync(path.join(root, "app")).filter((f) => f.endsWith(".js")).flatMap((f) => [...read(`app/${f}`).matchAll(/R\.page\(\s*["'](\w+)["']/g)].map((m) => m[1])));

test("the tour has seven steps with unique ids and short copy", () => {
  const steps = CFG.tour(ALL);
  assert.deepEqual(steps.map((s) => s.id), ["search", "library", "learn", "tutor", "practice", "progress", "start"]);
  for (const s of steps) { assert.ok(s.title && s.body && s.icon); assert.ok(s.body.length < 230, `${s.id} is too long`); }
});

test("copy only promises what the site has", () => {
  const text = JSON.stringify([CFG.tour(NOTHING), CFG.benefits(NOTHING)]);
  assert.doesNotMatch(text, /past questions|past.papers?|textbook|built-in|animation|simulation|mock exam|quick practice/i);
  const live = JSON.stringify([CFG.tour({ ...NOTHING, papers: 91, pastq: 3 }), CFG.benefits({ ...NOTHING, papers: 91, pastq: 3 })]);
  assert.match(live, /91 past-paper PDFs/); assert.match(live, /AI lessons are always labelled/);
  assert.doesNotMatch(live, /textbook|animation|simulation/i);
  assert.match(JSON.stringify(CFG.tour(ALL)), /simulations/);
});

test("the past-questions guide is hidden without a question bank", () => {
  const f = CFG.features.find((x) => x.id === "pastq");
  assert.ok(!f.when(NOTHING)); assert.ok(f.when(ALL));
});

test("every feature guide is complete and every route exists", () => {
  assert.deepEqual(CFG.features.map((f) => f.id), ["learn", "library", "lesson", "tutor", "flashcards", "pastq", "formulas", "vault", "roadmap", "progress"]);
  for (const f of CFG.features) {
    assert.ok(f.title && f.line && f.points.length >= 3 && f.steps.length >= 2, f.id);
    if (f.route) assert.ok(pages.has(f.route), `${f.id}: no page "${f.route}"`);
    for (const s of f.steps) assert.ok(s.target.length && s.title && s.body);
  }
  for (const c of CFG.checklist) assert.ok(pages.has(typeof c.route === "function" ? c.route(ALL) : c.route), c.id);
  for (const x of CFG.whatsNew.flatMap((w) => w.items)) assert.ok(x.action.tour || pages.has(x.action.route));
});

test("guides stay out of sessions, exams and sub-pages", () => {
  const at = (page, sub = [""], query = {}) => CFG.features.find((f) => f.match({ page, sub, query }))?.id;
  assert.equal(at("flashcards"), "flashcards");
  assert.equal(at("flashcards", [""], { subject: "s", mode: "all" }), undefined);
  assert.equal(at("pastq", ["run"]), undefined); assert.equal(at("pastq", ["course", "x"]), undefined);
  assert.equal(at("exam"), undefined); assert.equal(at("learn", ["lesson", "x"]), "lesson");
});

test("checklist items are ticked only by the real action", () => {
  const done = (s, o = {}) => CFG.checklist.filter((c) => c.done(s, o)).map((c) => c.id);
  const s = blank();
  assert.deepEqual(done(s), []);
  assert.deepEqual(done(s, { mission: { status: "done" }, tour: { status: "done" }, guides: { library: "x" } }), [], "tour, guides and demo lesson don't count");
  s.activity.push({ t: "lesson", kind: "start" }); assert.deepEqual(done(s), []);
  s.activity.push({ t: "lesson", kind: "complete" }, { t: "chat" }); s.customCards.push({}); s.pastq.attempts.push({});
  assert.deepEqual(done(s, { seen: { library: "x", search: "x" } }), CFG.checklist.map((c) => c.id));
});

test("the demo lesson cannot write progress", () => {
  const src = read("app/first-lesson.js");
  assert.match(src, /Demonstration/);
  assert.doesNotMatch(src, /R\.(log|award|addXP|addXp|state\.activity|state\.learn|record)/);
});

test("the page loads the onboarding files", () => {
  const html = read("index.html");
  for (const f of ["app/onboarding.css", "app/onboarding-config.js", "app/onboarding.js", "app/first-lesson.js"]) assert.ok(html.includes(f), f);
  assert.ok(html.indexOf("onboarding-config.js") < html.indexOf("app/onboarding.js"));
});
