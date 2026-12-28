'use strict';
// Kept for existing callers. The real build, with the publication gate and the
// audit of its own output, is tools/build-public.mjs (what Vercel runs).
const path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
function build(destination=path.join(root,'dist')){
 const target=path.resolve(destination);
 execFileSync(process.execPath,[path.join(__dirname,'build-public.mjs'),'--out',target],{cwd:root,stdio:'pipe'});
 return target;
}
if(require.main===module)console.log('Public assets copied to '+build());
module.exports={build};
