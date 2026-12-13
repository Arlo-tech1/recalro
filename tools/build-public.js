'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const roots=['index.html','admin.html','privacy.html','terms.html','offline.html','manifest.webmanifest','pwa.js','sw.js','robots.txt','sitemap.xml','app.js','auth.css','legal.css','marketing.css','styles.css','lib/branded-pdf.js','lib/exam-pdf.js'];
const dirs=['app','admin','auth','marketing','assets','data','past-papers','blog'];
const safe=/\.(?:html|css|js|json|pdf|png|jpe?g|webp|svg|ico|mp4|woff2?|ttf|txt|md|xml|webmanifest)$/i;
function build(destination=path.join(root,'public')){
 const target=path.resolve(destination);
 if(target===root||!target.startsWith(root+path.sep))throw Error('Output must be inside the project.');
 fs.rmSync(target,{recursive:true,force:true});fs.mkdirSync(target,{recursive:true});
 function copy(rel){const from=path.join(root,rel),to=path.join(target,rel);const stat=fs.lstatSync(from);if(stat.isSymbolicLink())throw Error('Symlinks are not deployable');if(stat.isDirectory()){for(const name of fs.readdirSync(from)){if(!name.startsWith('.'))copy(path.join(rel,name));}return;}if(!safe.test(rel))return;fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to);}
 for(const rel of [...roots,...dirs])copy(rel);
 return target;
}
if(require.main===module)console.log('Public assets copied to '+build());
module.exports={build};