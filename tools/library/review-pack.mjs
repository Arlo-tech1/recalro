/* Printable review packs for academics:  npm run review:pack -- <path-id | subject> [...] [--out <folder>]
   One PDF per path or subject: a cover page, then one sheet per formula with a table to fill in.
   Content comes from formula-sheet.mjs, so a pack always matches the files being reviewed.
   Needs Google Chrome to print (set CHROME to use another copy). */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { loadFormulas } from "./formulas.mjs";
import { formulaSheet } from "./formula-sheet.mjs";
import { contentHash, STATE_LABELS } from "./review-lib.mjs";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../.."), R = ROOT + "/";
const katex = createRequire(import.meta.url)("../../vendor/katex/katex.min.js");
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const inl=s=>{const m=[];s=s.replace(/\$\$?([^$]+)\$\$?/g,(x,t)=>{m.push(katex.renderToString(t,{throwOnError:true,strict:'ignore',displayMode:x.startsWith('$$')}));return `\u0001${m.length-1}\u0001`});return esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\[([^\]]+)\]\((http[^)]+)\)/g,'<a href="$2">$1</a>').replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\u0001(\d+)\u0001/g,(_,i)=>m[i])};
const md=t=>{const out=[];let mode='';const close=()=>{if(mode){out.push(mode==='table'?'</table>':`</${mode}>`);mode=''}};
 for(const l of t.split('\n')){let m;
  if(!l.trim()){if(mode==='table')close();continue}
  if(l.startsWith('|')){if(/^\|[-|]+\|$/.test(l))continue;const c=l.replace(/\\\|/g,'\u0002').split('|').slice(1,-1).map(x=>inl(x.trim()));if(mode!=='table'){close();mode='table';out.push('<table><tr>'+c.map(x=>`<th>${x}</th>`).join('')+'</tr>')}else out.push('<tr>'+c.map(x=>`<td>${x}</td>`).join('')+'</tr>');continue}
  if(m=l.match(/^(\d+)\. (.*)/)){if(mode!=='ol'||m[1]==='1'){close();mode='ol';out.push('<ol>')}out.push(`<li>${inl(m[2])}</li>`);continue}
  if(m=l.match(/^- (.*)/)){if(mode!=='ul'){close();mode='ul';out.push('<ul>')}out.push(`<li>${inl(m[1])}</li>`);continue}
  if(/^   \S/.test(l)&&mode==='ol'){const i=out.length-1;out[i]=out[i].replace('</li>',`<br>${inl(l.trim())}</li>`);continue}
  close();if(m=l.match(/^(#+) (.*)/))out.push(`<h${m[1].length+1}>${inl(m[2])}</h${m[1].length+1}>`);else out.push(`<p>${inl(l)}</p>`)}
 close();return out.join('\n')};
const checks=[['Accuracy','Every statement, definition and fact is correct for first-year university.'],['Clarity','A first-year student can follow the wording.'],['Completeness','Nothing essential is missing, including assumptions and limits.'],['Maths','The formula, units, rearranged forms and answers are right.'],['Worked example','Each step is correct and the reasoning is shown.'],['Questions','Each question has one correct answer, and the marked answer is right.'],['Explanations','The reasons given for common mistakes are correct.'],['Further reading','The links point to the right material.'],['Difficulty','Suitable for 100-level students.']];

const args = process.argv.slice(2), at = args.indexOf("--out"), OUT = path.resolve(at >= 0 ? args.splice(at, 2)[1] : path.join(ROOT, "content/library/review-sheets"));
const { formulas, paths, errors } = loadFormulas(path.join(ROOT, "content/library"));
if (errors.length) console.warn(`${errors.length} content problem(s): run npm run library:check first`);
if (!args.length) { console.error("Give a path id or subject: " + [...new Set(paths.flatMap((p) => [p.subject, p.id]))].join(", ")); process.exit(1); }
const today = new Date().toISOString().slice(0, 10);
for (const want of args) {
  const chosen = paths.filter((p) => p.id === want || p.subject === want), seen = new Set();
  if (!chosen.length) { console.error(`No path or subject called ${want}`); process.exitCode = 1; continue; }
  const name = chosen[0].id === want ? chosen[0].section : chosen[0].subjectTitle, groups = [];
  // A formula shared between paths is reviewed once, in the first path that uses it.
  for (const p of chosen) for (const u of p.units) { const ids = u.formulas.filter((id) => formulas.has(id) && !seen.has(id) && (formulas.get(id).subject === p.subject || chosen.length === 1)); ids.forEach((id) => seen.add(id)); if (ids.length) groups.push({ title: chosen.length > 1 ? `${p.section}: ${u.title}` : u.title, ids }); }
  const total = seen.size, forms = [], toc = []; let n = 0;
  for (const g of groups) {
    toc.push(`<h3>${esc(g.title)}</h3><ol start="${n + 1}">`);
    for (const id of g.ids) {
      n++; const f = formulas.get(id), t = formulaSheet(f, today);
      toc.push(`<li>${esc(f.name)}</li>`);
      forms.push(`<section class="f"><p class="k">${esc(g.title)} · Formula ${n} of ${total}</p><h1>${esc(f.name)}</h1>${md(t.slice(t.indexOf("## The formula")))}
        <div class="rv"><h2>Your review</h2><table class="c"><tr><th>Check</th><th>What to confirm</th><th>Pass</th><th>Fix</th><th>N/A</th></tr>${checks.map((c) => `<tr><td><b>${c[0]}</b></td><td>${c[1]}</td><td>☐</td><td>☐</td><td>☐</td></tr>`).join("")}</table><p><b>Corrections needed</b></p><div class="ln"></div><div class="ln"></div><div class="ln"></div>
        <p class="sg"><span>Reviewer</span><span>Signature</span><span>Date</span></p><p class="ref">Record reference: ${id}, version ${f.review.version}, ${contentHash(f)}<br>Status when printed (${today}): ${STATE_LABELS[f.review.state]}. ${f.review.reviewedBy ? `Reviewed by ${esc(f.review.reviewedBy)} on ${f.review.reviewedAt}.` : "No academic has reviewed it yet."}</p></div></section>`);
    }
    toc.push("</ol>");
  }
  const html = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>${esc(name)} formulas for academic review</title><link rel="stylesheet" href="file://${R}vendor/katex/katex.min.css"><style>
@page{size:A4;margin:17mm 18mm}body{font:10.5pt/1.5 "Helvetica Neue",Arial,sans-serif;color:#17302f;margin:0}.f{break-before:page}h1{font-size:21pt;line-height:1.2;margin:0 0 10pt}h2{font-size:21pt}h3{font-size:12.5pt;margin:15pt 0 5pt;color:#0B5F5D;break-after:avoid}.f h2{font-size:13pt;margin:0 0 6pt;color:#0B5F5D}p{margin:0 0 6pt}.k{color:#A94F00;font-weight:600;margin-bottom:2pt}ol,ul{margin:0 0 7pt;padding-left:18pt}li{margin-bottom:3pt;break-inside:avoid}table{border-collapse:collapse;width:100%;margin:4pt 0 8pt}th,td{border:.6pt solid #b8c7c5;padding:4pt 6pt;text-align:left;vertical-align:top}th{background:#EAF4F3}tr{break-inside:avoid}.c td:nth-child(n+3),.c th:nth-child(n+3){text-align:center;width:30pt}.c td:nth-child(n+3){font-size:13pt;line-height:1}.rv{break-inside:avoid;margin-top:16pt;padding-top:12pt;border-top:1.5pt solid #0B5F5D}.ln{border-bottom:.6pt solid #8aa;height:20pt}.sg{display:flex;gap:16pt;margin-top:26pt}.sg span{flex:1;border-top:.6pt solid #17302f;padding-top:3pt;font-size:9pt}.ref{font-size:8.5pt;color:#526b69}a{color:#0B5F5D}.katex-display{margin:8pt 0;font-size:1.25em}.cover p,.cover li{font-size:11.5pt}.cover h1{font-size:27pt;margin-top:20pt}</style>
    <section class="cover"><p class="k">Recalro · Formula Quest</p><h1>${esc(name)} formulas for academic review</h1><p>Recalro is a study app for university students. ${total === 1 ? "This formula was" : `These ${total} formulas were`} drafted with AI and ${total === 1 ? "has" : "have"} not been checked by an academic. Students can't see them until a reviewer has approved them.</p>
    <h3>What we need from you</h3><ol><li>Read each formula sheet. It lists what students will see: definitions, units, assumptions, rearranged forms, questions and answers.</li><li>Fill in the review table at the end of the sheet. Tick Fix for anything that is wrong, unclear or unsuitable.</li><li>Write what should change, then sign and date the sheet.</li></ol><p>You can approve some formulas and send others back. Each one is published or held on its own.</p><p>A program has already checked the algebra: units balance, rearranged forms agree, and derivatives and integrals match. It can't judge the science, the wording or the level, so please look closely at those.</p><h3>Formulas in this pack</h3>${toc.join("")}</section>${forms.join("")}</html>`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "recalro-pack-")), page = path.join(tmp, "pack.html"), pdf = path.join(OUT, `${name.replace(/\s+/g, "-")}-formula-review-pack.pdf`);
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(page, html);
  execFileSync(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless", "--disable-gpu", `--user-data-dir=${path.join(tmp, "profile")}`, "--allow-file-access-from-files", "--no-pdf-header-footer", `--print-to-pdf=${pdf}`, `file://${page}`], { stdio: "ignore", timeout: 120000 });
  console.log(`${pdf}: ${total} formula(s), ${(fs.readFileSync(pdf).toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length} pages`);
}
