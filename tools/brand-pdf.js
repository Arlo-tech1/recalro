'use strict';
const fs = require('fs/promises');
const { brandPdf } = require('../lib/branded-pdf');
async function main() {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error('Usage: node tools/brand-pdf.js input.pdf output.pdf');
  await fs.writeFile(output, await brandPdf(await fs.readFile(input)));
  console.log(`Created ${output}`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
