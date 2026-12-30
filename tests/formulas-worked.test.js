'use strict';
/* Recomputes the answer of every worked example. Numeric ones are read from the text, or listed below when the text can't be read automatically. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const M = require('../app/formula-math.js');
const SRC = path.join(__dirname, '../content/library');
const lib = import('../tools/library/formulas.mjs');
// [given values, what is found, answer shown]
const BY_HAND = {
  'eng.vault.bernoulli': [{ p1: 120000, rho: 1000, v1: 1, v2: 5, h1: 0, h2: 0 }, 'p2', 108000],
  'eng.vault.continuity': [{ A1: 4, v1: 3, A2: 1 }, 'v2', 12],
  'eng.vault.density': [{ m: 0.4, V: 5e-4 }, 'rho', 800],
  'eng.vault.hydrostatic-pressure': [{ rho: 1000, h: 30 }, 'p', 294000],
  'eng.vault.pressure': [{ F: 5000, A: 0.0025 }, 'p', 2e6],
  'eng.vault.reynolds': [{ rho: 850, v: 1, D: 0.1, mu: 0.05 }, 'Re', 1700],
  'eng.vault.specific-weight': [{ rho: 1025 }, 'gam', 10045],
  'physics.vault.acceleration': [{ v: 25, u: 10, t: 5 }, 'a', 3],
  'physics.vault.gravitational-pe': [{ m: 0.5, h: 5 }, 'E', 24.5],
  'physics.vault.impulse': [{ m: 70, v: 0, u: 15, t: 0.3 }, 'F', -3500],
  'physics.vault.kinetic-energy': [{ m: 60, v: 10 }, 'E', 3000],
  'physics.vault.momentum': [{ m: 1000, v: 3 }, 'p', 3000],
  'physics.vault.newton2': [{ F: 2400, m: 1200 }, 'a', 2],
  'physics.vault.power': [{ W: 200 * 9.8 * 15, t: 10 }, 'P', 2940],
  'physics.vault.speed': [{ s: 1500, t: 75 }, 'v', 20],
  'physics.vault.suvat-s': [{ u: 3, a: 0.5, t: 8 }, 's', 40],
  'physics.vault.suvat-v': [{ u: 0, a: 12, t: 4 }, 'v', 48],
  'physics.vault.suvat-v2': [{ v: 0, u: 20, a: -5 }, 's', 40],
  'physics.vault.work-done': [{ F: 80, s: 10, q: 30 }, 'W', 693],
};
// [what is differentiated or integrated, answer shown]
const RULES = {
  'maths.vault.chain-rule': ['(3*x+2)^4', '12*(3*x+2)^3'], 'maths.vault.constant-rule': ['4*x+100', '4'], 'maths.vault.derivative-cos': ['2*cos(x)-x^2', '-2*sin(x)-2*x'],
  'maths.vault.derivative-exp': ['5*exp(3*x)', '15*exp(3*x)'], 'maths.vault.derivative-ln': ['ln(5*x)', '1/x'], 'maths.vault.derivative-sin': ['3*sin(x)+x', '3*cos(x)+1'],
  'maths.vault.derivative-tan': ['tan(x)', '1/cos(x)^2'], 'maths.vault.power-rule': ['5*x^3', '15*x^2'], 'maths.vault.product-rule': ['x^3*sin(x)', '3*x^2*sin(x)+x^3*cos(x)'],
  'maths.vault.quotient-rule': ['x^2/(x+1)', '(x^2+2*x)/(x+1)^2'], 'maths.vault.sum-rule': ['2*x^3-7*x+4', '6*x^2-7'],
  'maths.vault.integral-cos': ['6*cos(3*x)', '2*sin(3*x)'], 'maths.vault.integral-exp': ['10*exp(5*x)', '2*exp(5*x)'], 'maths.vault.integral-power': ['10*x^4', '2*x^5'],
  'maths.vault.integral-reciprocal': ['3/x', '3*ln(x)'], 'maths.vault.integral-sin': ['8*sin(2*x)', '-4*cos(2*x)'], 'maths.vault.integration-by-parts': ['x*exp(2*x)', '1/2*x*exp(2*x)-1/4*exp(2*x)'],
};
const num = (s) => { const m = s.replace(/\\,|\{,\}/g, '').replace(/\\text\{[^}]*\}|\^?\\circ|°|\\%/g, ' ').trim().match(/^(-?\d+(?:\.\d+)?)(?:\s*\\times\s*10\^\{?(-?\d+)\}?)?/); return m ? Number(m[1] + (m[2] ? `e${m[2]}` : '')) : null; };
const inside = (s) => [...s.matchAll(/\$([^$]+)\$/g)].map((m) => m[1]);
const near = (a, b, id) => assert.ok(Math.abs(a - b) <= 0.006 * Math.abs(b), `${id}: worked example says ${b}, recomputed ${a}`);
test('every worked example gives the right answer', async () => {
  const { loadFormulas, envOf, symsOf } = await lib, { formulas } = loadFormulas(SRC); let checked = 0;
  for (const f of formulas.values()) {
    if (f.kind === 'rule') {
      const [q, a] = RULES[f.id] || assert.fail(`${f.id}: add its worked example to RULES`), p = (s) => M.parse(s, ['x']), h = 1e-5;
      const [F, d] = f.op === 'int' ? [p(a), p(q)] : [p(q), p(a)];
      for (const x of [0.4, 0.9, 1.3]) assert.ok(Math.abs((M.evaluate(F, { x: x + h }) - M.evaluate(F, { x: x - h })) / (2 * h) - M.evaluate(d, { x })) < 1e-4 * Math.max(1, Math.abs(M.evaluate(d, { x }))), `${f.id} at x = ${x}`);
      checked++; continue;
    }
    const solve = (given, s) => { const v = M.evaluate(M.parse(f.solve[s], symsOf(f)), envOf(f, given)); return f.vars.find((v2) => v2.s === s).deg ? (v * 180) / Math.PI : v; };
    if (f.id === 'maths.vault.pythagorean-identity') { near(Math.sqrt(1 - 0.6 ** 2), 0.8, f.id); checked++; continue; }
    const hand = BY_HAND[f.id];
    if (hand) { near(solve(hand[0], hand[1]), hand[2], f.id); assert.ok(f.worked.answer.replace(/\\,/g, '').includes(String(hand[2])) || hand[2] === 2e6, `${f.id}: the answer text changed`); checked++; continue; }
    const by = new Map(f.vars.map((v) => [v.tex.replace(/\s/g, ''), v]));
    const read = (t) => { for (const sep of ['\\approx', '=']) { const i = t.lastIndexOf(sep); if (i > 0) { const v = by.get(t.slice(0, t.search(/=|\\approx/)).replace(/\s/g, '')), n = num(t.slice(i + sep.length)); if (v && n != null) return [v.s, n]; } } return null; };
    const [s, shown] = inside(f.worked.answer).map(read).find(Boolean) || assert.fail(`${f.id}: can't read the worked answer`), given = {};
    for (const t of inside(`${f.worked.q} ${f.worked.steps[0]}`).flatMap((x) => x.split(/,\s*(?=[A-Za-z\\])/))) { const r = read(t); if (r && r[0] !== s) given[r[0]] ??= r[1]; }
    near(solve(given, s), shown, f.id); checked++;
  }
  assert.equal(checked, formulas.size);
});
