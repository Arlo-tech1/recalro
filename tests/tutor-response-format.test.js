'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const format=require('../app/tutor-response-format');
const {streamTutorProvider}=require('../lib/tutor-speed');
const fence='\x60\x60\x60',prose='Choose a topic.\n\n';
const choice={kind:'choice',question:'What next?',options:['General solutions','Linear transformations','Applications']};
const quiz={kind:'quiz',question:'2+2?',options:['3','4'],correct:1,explanation:'Two plus two equals four.'};
const wrap=(data,label='json')=>prose+fence+label+'\n'+JSON.stringify(data,null,2)+'\n'+fence;
test('standard and reserved fences recover complete choices without leaking any partial prefix',()=>{
 for(const label of ['json','JSON','jsonc','recalro-interaction','']){
  const raw=wrap(choice,label);
  for(let i=prose.length;i<=raw.length;i++)assert.equal(format.visibleTutorPrefix(raw.slice(0,i)),prose);
  assert.deepEqual(format.parseTutorInteraction(raw),{answer:prose.trim(),interaction:choice});
 }
});
test('truncated JSON never appears in live text or saved assistant replies',()=>{
 const raw=prose+fence+'json\n{\n "kind": "choice",\n "question": "What next?",\n "options": ["General solutions","Linear transformations","General principles of a';
 assert.equal(format.visibleTutorPrefix(raw),prose);
 const recovered=format.inspect(raw);
 assert.equal(recovered.answer,prose.trim());
 assert.equal(recovered.interaction,null);
 assert.equal(recovered.incomplete,true);
});
test('valid quizzes are restored and invalid or duplicate options are rejected',()=>{
 assert.deepEqual(format.parseTutorInteraction(wrap(quiz)).interaction,quiz);
 assert.equal(format.parseTutorInteraction(wrap({...quiz,correct:9})).interaction,null);
 assert.equal(format.parseTutorInteraction(wrap({...choice,options:['A','a']})).interaction,null);
 assert.equal(format.parseTutorInteraction(wrap(choice)+'\n'+wrap(choice,'recalro-interaction')).interaction,null);
});
test('bare interaction objects are also hidden throughout streaming',()=>{
 const raw=prose+JSON.stringify(choice);
 for(let i=prose.length;i<=raw.length;i++)assert.equal(format.visibleTutorPrefix(raw.slice(0,i)),prose);
 assert.deepEqual(format.parseTutorInteraction(raw).interaction,choice);
});
test('ordinary JSON and programming examples remain intact',()=>{
 for(const raw of [prose+fence+'json\n{"name":"Ada","score":4}\n'+fence,prose+fence+'js\nconst value = {kind:"choice"};\n'+fence]){
  assert.equal(format.parseTutorInteraction(raw).answer,raw);
  let previous='';
  for(let i=0;i<=raw.length;i++){const next=format.visibleTutorPrefix(raw.slice(0,i));assert.ok(next.startsWith(previous));previous=next;}
  assert.equal(previous,raw);
 }
});
test('provider MAX_TOKENS returns recoverable partial content instead of exposing unfinished metadata',async()=>{
 const previous=global.fetch,raw=prose+fence+'json\n{"kind":"choice","question":"What next?","options":["First';
 const encoder=new TextEncoder(),packet=event=>encoder.encode('data: '+JSON.stringify(event)+'\n\n');
 try{
  global.fetch=async()=>({ok:true,body:(async function*(){for(const chunk of [raw.slice(0,20),raw.slice(20)])yield packet({candidates:[{content:{parts:[{text:chunk}]}}]});yield packet({candidates:[{finishReason:'MAX_TOKENS'}]});})()});
  let visible='';
  const result=await streamTutorProvider({model:'test',body:{},key:'test',onDelta:x=>visible+=x});
  assert.equal(result.finishReason,'MAX_TOKENS');
  assert.equal(visible,prose);
  assert.equal(format.inspect(result.raw).incomplete,true);
 }finally{global.fetch=previous;}
});
