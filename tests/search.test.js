'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../app/library.js');

const docs = [
  { id: 'topic:p.n2', kind: 'lesson', topic: 'p.n2', title: "Newton's second law of motion", aliases: ['F = ma', 'second law of motion'], snippet: '', text: 'force mass acceleration net force' },
  { id: 'concept:p.w', kind: 'concept', topic: 'p.n2', title: 'Weight and mass', aliases: ['w = mg'], snippet: '', text: 'gravitational force' },
  { id: 'vault:p.w', kind: 'formula', topic: 'p.n2', title: 'Weight', aliases: [], snippet: '', text: 'weight formula gravitational field' },
  { id: 'topic:m.d', kind: 'lesson', topic: 'm.d', title: 'Introduction to differentiation', aliases: ['derivative'], snippet: '', text: 'gradient rate of change' },
  { id: 'topic:g.s', kind: 'lesson', topic: 'g.s', title: 'Solar system', aliases: [], snippet: '', text: 'venus greenhouse effect planets' },
  { id: 'course:c', kind: 'course', course: 'c', title: 'GST 118 · History and Philosophy of Science', aliases: ['GST 118', 'GST118'], code: 'GST 118', snippet: '', text: '' },
];
const lexicon = { synonyms: [['second', '2nd'], ['differentiation', 'derivative']], misspellings: { diffrentiation: 'differentiation' } };
const idx = S.createIndex(docs, lexicon);
const top = (q) => idx.search(q).results[0]?.doc.id;

test("natural language: Newton's second law", () => assert.equal(top("Newton's second law"), 'topic:p.n2'));
test('synonym: 2nd', () => assert.equal(top('newtons 2nd law'), 'topic:p.n2'));
test('formula: F = ma alias', () => assert.equal(top('F = ma'), 'topic:p.n2'));
test('definition intent and question words', () => { const r = idx.search('What is differentiation?'); assert.equal(r.results[0].doc.id, 'topic:m.d'); assert.ok(r.intents.includes('definition')); });
test('lexicon misspelling is corrected and reported', () => { const r = idx.search('diffrentiation'); assert.equal(r.results[0].doc.id, 'topic:m.d'); assert.deepEqual(r.corrections[0], ['diffrentiation', 'differentiation']); });
test('edit-distance correction for unseen typos', () => { const r = idx.search('acceleraton'); assert.equal(r.results[0]?.doc.id, 'topic:p.n2'); });
test('course codes with and without spaces', () => { assert.equal(top('GST 118'), 'course:c'); assert.equal(top('gst118'), 'course:c'); assert.equal(idx.search('gst 118').courseCode, 'GST 118'); });
test('formula intent boosts formula docs', () => assert.equal(top('formula for weight'), 'vault:p.w'));
test('a single generic shared word does not surface an unrelated lesson', () => assert.equal(idx.search('photoelectric effect').results.length, 0));
test('unknown topics return nothing (so the UI offers AI, never a fake lesson)', () => assert.equal(idx.search('quantum chromodynamics').results.length, 0));
test('edit distance handles transpositions', () => { assert.equal(S.editDistance('newotn', 'newton', 2), 1); assert.equal(S.editDistance('abc', 'xyz', 1), 2); });
