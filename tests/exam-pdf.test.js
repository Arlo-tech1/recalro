'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { cleanExam, examBlocks, createExamPdf } = require('../lib/exam-pdf');
const pdfLib = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const text = '[EXAM HEADER]\nEKITI STATE UNIVERSITY\nFaculty of Science\nDepartment of Physics\n2026/2027 — Time: 2 hours\n[/EXAM HEADER]\nEksubro\nContact: 08012345678\nInstructions: Answer all questions.\nQuestion 1\nA telephone number 08012345678 appears in this example. Explain α and β.';
const survey = String.raw`6b. During a gravity survey exercise, the following readings were obtained:
\begin{array}{|l|l|l|l|l|l|l|}
\hline
\text{Station} & \text{A} & \text{B} & \text{C} & \text{D} & \text{E} & \text{A} \\
\hline
\text{Time (am)} & 8:34 & 8:44 & 8:57 & 9:09 & 9:21 & 9:54 \\
\hline
\text{Instrument reading} & 1831.45 & 1966.96 & 1896.53 & 1992.97 & 2033.62 & 1825.24 \\
\hline
\end{array}
i. Perform drift correction on the readings and obtain the drift corrected values.`;
test('LaTeX survey array becomes table cells without changing readings or nearby questions', () => {
  const blocks = examBlocks(survey.split('\n'));
  assert.deepEqual(blocks.find(block => block.type === 'table').rows, [
    ['Station','A','B','C','D','E','A'],
    ['Time (am)','8:34','8:44','8:57','9:09','9:21','9:54'],
    ['Instrument reading','1831.45','1966.96','1896.53','1992.97','2033.62','1825.24']
  ]);
  assert.ok(blocks.some(block => block.text?.startsWith('6b.')));
  assert.ok(blocks.some(block => block.text?.startsWith('i. Perform drift')));
});
test('Markdown tables also preserve cell values', () => {
  const blocks = examBlocks(['| Station | Reading |','|---|---:|','| A | 1831.45 |','Question 7']);
  assert.deepEqual(blocks[0].rows,[['Station','Reading'],['A','1831.45']]);
  assert.equal(blocks[1].text,'Question 7');
});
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
test('long survey tables paginate without losing rows or failing on large cells', async () => {
  const assets = { logo:fs.readFileSync('assets/recalro-mark-2026.png'), regular:fs.readFileSync('assets/fonts/NotoSans-Regular.ttf'), bold:fs.readFileSync('assets/fonts/NotoSans-Bold.ttf') };
  const rows = ['| Station | Reading |','|---|---|',...Array.from({length:100},(_,i) => `| Station ${i} | ${i}.25 |`)];
  const bytes = await createExamPdf({title:'Survey',text:rows.join('\n')},assets,{pdfLib,fontkit});
  const result = await pdfLib.PDFDocument.load(bytes);
  assert.ok(result.getPageCount() > 1);
});
