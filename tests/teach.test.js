'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTeachLesson, buildTeachInstructions, TEACH_SCHEMA } = require('../lib/teach.js');

const item = (i, extra = {}) => ({ prompt: `Q${i}`, options: ['a', 'b', 'c', 'd'], answer: 1, explanation: 'why', hint: 'h', concept: 'c', ...extra });
const lesson = (over = {}) => ({ title: 'T', subject: 'S', supported: true, intro: { what: 'w', why: 'y', applications: [], outcomes: [] }, prerequisites: [], explanation: 'E', keyPoints: [], examples: [], checks: [item(1)], practice: [item(2)], assessment: [item(3), item(4), item(5)], flashcards: [], vault: [], uncertainty: '', ...over });

test('accepts a complete lesson', () => { assert.equal(validateTeachLesson(lesson()).assessment.length, 3); });
test('drops items with an out-of-range answer and then rejects an incomplete lesson', () => {
  assert.throws(() => validateTeachLesson(lesson({ assessment: [item(3), item(4), item(5, { answer: 7 })] })), /incomplete/);
});
test('rejects a lesson without checks', () => { assert.throws(() => validateTeachLesson(lesson({ checks: [] })), /incomplete/); });
test('unsupported requests pass through flagged, not thrown', () => { assert.equal(validateTeachLesson(lesson({ supported: false, checks: [] })).supported, false); });
test('vault categories are restricted', () => { assert.equal(validateTeachLesson(lesson({ vault: [{ name: 'x', category: 'evil', detail: 'd' }] })).vault.length, 0); });
test('parses JSON text', () => { assert.equal(validateTeachLesson(JSON.stringify(lesson())).title, 'T'); });
test('instructions forbid copying textbooks and require uncertainty', () => {
  const s = buildTeachInstructions({ level: 'simple' });
  assert.match(s, /Do not reproduce/); assert.match(s, /uncertainty/); assert.match(s, /plain, beginner-friendly/);
});
test('schema is strict', () => { assert.equal(TEACH_SCHEMA.additionalProperties, false); });
