'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { cleanExam, createExamPdf } = require('../lib/exam-pdf');
const pdfLib = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const text = '[EXAM HEADER]\nEKITI STATE UNIVERSITY\nFaculty of Science\nDepartment of Physics\n2026/2027 — Time: 2 hours\n[/EXAM HEADER]\nEksubro\nContact: 08012345678\nInstructions: Answer all questions.\nQuestion 1\nA telephone number 08012345678 appears in this example. Explain α and β.';
test('exam cleanup removes promotional contacts and preserves question data', () => {
  const [exam] = cleanExam(text);
  assert.equal(exam.header[0], 'EKITI STATE UNIVERSITY');
  assert.ok(!exam.body.includes('Eksubro'));
  assert.ok(!exam.body.includes('Contact: 08012345678'));
  assert.ok(exam.body.some(line => line.includes('A telephone number 08012345678')));
});
test('direct exam PDF supports Unicode and keeps separate exams on separate pages', async () => {
  const assets = { logo:fs.readFileSync('assets/recalro-mark-2026.png'), regular:fs.readFileSync('assets/fonts/NotoSans-Regular.ttf'), bold:fs.readFileSync('assets/fonts/NotoSans-Bold.ttf') };
  const bytes = await createExamPdf({title:'Exam test',text:text+'\n'+text},assets,{pdfLib,fontkit});
  const result = await pdfLib.PDFDocument.load(bytes);
  assert.equal(result.getPageCount(),2);
});
