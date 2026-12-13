'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument, PDFName } = require('pdf-lib');
const { brandPdf } = require('../lib/branded-pdf');

test('branding preserves every original page and adds a linked promotion page', async () => {
  const source = await PDFDocument.create();
  source.addPage([595, 842]).drawText('Original question 1');
  source.addPage([612, 792]).drawText('Original question 2');
  const output = await PDFDocument.load(await brandPdf(await source.save()));
  assert.equal(output.getPageCount(), 3);
  for (const page of output.getPages()) {
    assert.ok(Math.abs(page.getWidth() - 595.28) < 1);
    assert.ok(Math.abs(page.getHeight() - 841.89) < 1);
    assert.ok(page.node.Annots()?.size() >= 1, 'page contains a website link');
  }
  assert.ok(output.getPage(0).node.Resources().lookup(PDFName.of('XObject')));
});
