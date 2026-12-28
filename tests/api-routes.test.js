'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {GROUPS,resolveApiPath}=require('../lib/api-routes');
const config=require('../vercel.json');
const url=p=>new URL(p,'http://localhost');
test('six Vercel entry points and each legacy path maps to the correct operation',()=>{
 const files=fs.readdirSync(path.join(__dirname,'../api'),{recursive:true}).filter(f=>f.endsWith('.js')).sort();
 assert.deepEqual(files,['account.js','library.js','study.js','system.js','tutor.js','voice.js']);
 const paths=Object.entries(GROUPS).flatMap(([group,ops])=>Object.entries(ops).map(([action,legacy])=>({source:legacy,destination:'/api/'+group+'?_recalro_action='+action})));
 assert.deepEqual(config.rewrites,paths);
 for(const r of paths){
  assert.equal(resolveApiPath(url(r.source)),r.source);
  assert.equal(resolveApiPath(url(r.destination)),r.source);
 }
 // Past-paper PDFs are withheld until cleared, so no function bundles them.
 assert.ok(!config.functions?.['api/library.js']?.includeFiles?.includes('past-papers'));
 assert.equal(resolveApiPath(url('/api/tutor')),'/api/tutor');
});
test('invalid, inherited, duplicate and cross-group operation names are rejected',()=>{
 for(const p of ['/api/library','/api/library?_recalro_action=__proto__','/api/library?_recalro_action=constructor','/api/library?_recalro_action=health','/api/library?_recalro_action=paper&_recalro_action=extract'])assert.equal(resolveApiPath(url(p)),null);
 assert.equal(resolveApiPath(url('/api/gemini-paper?_recalro_action=extract')),'/api/gemini-paper');
});
test('system routes, legacy aliases and protected grouped API calls work over HTTP',async()=>{
 process.env.SUPABASE_URL='https://example.supabase.co';
 process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';
 const server=http.createServer(require('../server'));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 try{
  for(const endpoint of ['/api/health','/api/system?_recalro_action=health']){
   const r=await fetch(base+endpoint);assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
  }
  for(const endpoint of ['/api/institutions?q=ab','/api/system?_recalro_action=institutions&q=ab']){
   const r=await fetch(base+endpoint);assert.equal(r.status,200);assert.deepEqual(await r.json(),{items:[]});
  }
  for(const endpoint of ['/api/library-extract','/api/library?_recalro_action=extract','/api/study?_recalro_action=generate','/api/voice?_recalro_action=live','/api/tutor']){
   const r=await fetch(base+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,401,endpoint);
  }
  assert.equal((await fetch(base+'/api/library?_recalro_action=invalid')).status,404);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
