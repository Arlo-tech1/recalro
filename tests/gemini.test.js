'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
process.env.GEMINI_API_KEY = 'test-key';

const realFetch = global.fetch;
const requests = [];
let quotaAllowed = true;
let admissionState = 'active';
let releaseDelay=0,releaseCompleted=false,releaseAttempts=0,failReleaseOnce=false;
let paperFinishReason = 'STOP';
let geminiErrorStatus = 0;
let groupSlot = 1;
let groupUnavailable = false;
global.fetch = async (url, options) => {
  requests.push({ url:String(url), options });
  if (String(url).includes('/auth/v1/user')) return Response.json({ id:'learner' });
  if (String(url).includes('/rpc/recalro_ai_admit')) return Response.json({state:admissionState});
  if (String(url).includes('/rpc/recalro_ai_release')) {releaseAttempts++;if(failReleaseOnce){failReleaseOnce=false;return new Response(null,{status:503});}if(releaseDelay)await new Promise(resolve=>setTimeout(resolve,releaseDelay));releaseCompleted=true;return new Response(null,{status:204});}
  if (String(url).includes('/rpc/consume_ai_daily_quota')) return Response.json([{ allowed:quotaAllowed }]);
  if (String(url).includes('/rpc/get_ai_provider_group')) return groupUnavailable ? new Response('', { status:503 }) : Response.json(groupSlot);
  if (String(url).includes('/auth_tokens')) return Response.json({ name:'short-lived-token' });
  if (geminiErrorStatus) return Response.json({ error:{ status:'NOT_FOUND', message:'provider details' } }, { status:geminiErrorStatus });
  if (options?.body && JSON.parse(options.body)?.contents?.[0]?.parts?.some(part => part.inlineData)) return Response.json({ candidates:[{ finishReason:paperFinishReason, content:{ parts:[{ text:'1. Explain the cell.' }] } }] });
  return Response.json({ candidates:[{ content:{ parts:[{ text:'[{"front":"Question?","back":"Answer"}]' }] } }] });
};
// Only papers listed in content/publication/clearance.json are served, so the
// transcription tests use a test-only paper: a tiny PDF, a catalogue entry and a clearance entry.
const fs = require('node:fs'), path = require('node:path');
const TEST_PAPER = 'f'.repeat(64);
const paperDir = path.join(__dirname, '..', 'past-papers'), paperFile = path.join(paperDir, `${TEST_PAPER}.pdf`);
const paperDirExisted = fs.existsSync(paperDir);
fs.mkdirSync(paperDir, { recursive:true });
fs.writeFileSync(paperFile, '%PDF-1.4\n% Recalro test paper\n%%EOF\n');
require.cache[require.resolve('../data/pastq/paper-library.json')] = { exports:{ papers:[{ id:TEST_PAPER, file:`/past-papers/${TEST_PAPER}.pdf`, code:'TST 101' }] } };
const publication = require('../lib/publication');
publication.loadClearance = () => ({ pastq:{ collections:[], papers:[{ id:TEST_PAPER }] }, books:[] });
after(() => { fs.rmSync(paperFile, { force:true }); if (!paperDirExisted) fs.rmSync(paperDir, { recursive:true, force:true }); });
const server = http.createServer(require('../server'));
const ready = new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
after(() => { server.close(); global.fetch = realFetch; });

async function post(path, body, authenticated = true) {
  await ready;
  return realFetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method:'POST', headers:{ 'Content-Type':'application/json', ...(authenticated ? { Authorization:'Bearer session' } : {}) }, body:JSON.stringify(body)
  });
}

test('study generation validates input and requires a signed-in learner', async () => {
  assert.equal((await post('/api/gemini-study', { kind:'cards', topic:'cells' }, false)).status, 401);
  assert.equal((await post('/api/gemini-study', { kind:'cards', topic:'' })).status, 400);
  const response = await post('/api/gemini-study', { kind:'cards', topic:'cells', subject:'biology' });
  assert.deepEqual((await response.json()).cards, [{ front:'Question?', back:'Answer' }]);
  const quota = requests.find(request => request.url.includes('/rpc/consume_ai_daily_quota'));
  assert.equal(JSON.parse(quota.options.body).p_feature, 'tutor');
});

test('voice token is single-use and carries recent tutor history', async () => {
  const response = await post('/api/gemini-voice', { subject:'biology', history:[{ role:'user', content:'Remember mitochondria' }] });
  assert.equal((await response.json()).token, 'short-lived-token');
  const request = requests.find(item => item.url.includes('/auth_tokens'));
  const body = JSON.parse(request.options.body);
  assert.equal(body.uses, 1);
  assert.match(body.bidiGenerateContentSetup.systemInstruction.parts[0].text, /Remember mitochondria/);
});

test('an exhausted quota prevents provider calls', async () => {
  quotaAllowed = false;
  const priorCalls = requests.filter(request => request.url.includes('generativelanguage.googleapis.com')).length;
  const response = await post('/api/gemini-study', { kind:'pdf', topic:'cells' });
  assert.equal(response.status, 429);
  assert.equal(requests.filter(request => request.url.includes('generativelanguage.googleapis.com')).length, priorCalls);
});

test('a selected library PDF is sent to Gemini only after validation and quota approval', async () => {
  quotaAllowed = true;
  assert.equal((await post('/api/gemini-paper', { paperId:'../../server.js' })).status, 400);
  assert.equal((await post('/api/gemini-paper', { paperId:'0'.repeat(64) })).status, 404);
  const paperId = require('../data/pastq/paper-library.json').papers[0].id;
  assert.equal((await post('/api/gemini-paper', { paperId }, false)).status, 401);
  const response = await post('/api/gemini-paper', { paperId });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).text, '1. Explain the cell.');
  const request = requests.find(item => item.url.includes('generativelanguage.googleapis.com') && item.options?.body && JSON.parse(item.options.body)?.contents?.[0]?.parts?.some(part => part.inlineData));
  assert.match(request.url, /models\/gemini-3\.5-flash-lite:generateContent/);
  const pdf = JSON.parse(request.options.body).contents[0].parts[1].inlineData;
  assert.equal(pdf.mimeType, 'application/pdf');
  assert.ok(Buffer.from(pdf.data, 'base64').subarray(0, 1024).includes(Buffer.from('%PDF-')));
  quotaAllowed = false;
  const providerCount = requests.filter(item => item.url.includes('generativelanguage.googleapis.com')).length;
  assert.equal((await post('/api/gemini-paper', { paperId })).status, 429);
  assert.equal(requests.filter(item => item.url.includes('generativelanguage.googleapis.com')).length, providerCount);
});

test('an unavailable model reports a useful error without exposing provider details', async () => {
  quotaAllowed = true;
  geminiErrorStatus = 404;
  const paperId = require('../data/pastq/paper-library.json').papers[0].id;
  const response = await post('/api/gemini-paper', { paperId });
  assert.equal(response.status, 502);
  const result = await response.json();
  assert.match(result.error, /configured Gemini model is unavailable/);
  assert.doesNotMatch(result.error, /provider details/);
  geminiErrorStatus = 0;
});

test('a truncated paper transcription is not returned as complete', async () => {
  quotaAllowed = true;
  paperFinishReason = 'MAX_TOKENS';
  const paperId = require('../data/pastq/paper-library.json').papers[0].id;
  const response = await post('/api/gemini-paper', { paperId });
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /could not be completed/);
  paperFinishReason = 'STOP';
});

test('tutor uses Gemma with conversation history and does not call OpenAI', async () => {
  requests.length = 0;
  const response = await post('/api/tutor', { message:'Explain this', subject:'biology', history:[{ role:'user', content:'We studied cells' }, { role:'assistant', content:'Cells are alive' }] });
  assert.equal(response.status, 200);
  assert.ok((await response.json()).answer);
  const request = requests.find(item => item.url.includes(':generateContent'));
  assert.match(request.url, /gemma-4-26b-a4b-it/);
  const prompt = JSON.parse(request.options.body).contents[0].parts[0].text;
  assert.match(prompt, /We studied cells/);
  assert.match(prompt, /Cells are alive/);
  assert.ok(!requests.some(item => item.url.includes('api.openai.com')));
});

test('tutor uses the multimodal model for an image attachment', async () => {
  requests.length = 0;
  const response = await post('/api/tutor', { message:'Explain this', attachment:{ name:'page.png', data:'data:image/png;base64,aGVsbG8=' } });
  assert.equal(response.status, 200);
  const request = requests.find(item => item.url.includes(':generateContent'));
  assert.match(request.url, /gemini-3\.5-flash-lite/);
  assert.equal(JSON.parse(request.options.body).contents[0].parts[1].inlineData.mimeType, 'image/png');
});

test('assigned groups use the same connection across tutor, study and voice', async () => {
  process.env.GEMINI_API_KEY_2 = 'second-key';
  process.env.GEMINI_API_KEY_3 = 'third-key';
  try {
    for (const slot of [1, 2, 3]) {
      groupSlot = slot;
      requests.length = 0;
      assert.equal((await post('/api/tutor', { message:'Explain how osmosis works' })).status, 200);
      assert.equal((await post('/api/gemini-study', { kind:'cards', topic:'cells' })).status, 200);
      assert.equal((await post('/api/gemini-voice', {})).status, 200);
      const paperId = require('../data/pastq/paper-library.json').papers[0].id;
      assert.equal((await post('/api/gemini-paper', { paperId })).status, 200);
      const calls = requests.filter(item => item.url.includes('generativelanguage.googleapis.com'));
      assert.equal(calls.length, 4);
      assert.ok(calls.every(item => item.options.headers['x-goog-api-key'] === ['test-key','second-key','third-key'][slot-1]));
    }
    delete process.env.GEMINI_API_KEY_3;
    groupSlot = 3;
    requests.length = 0;
    assert.equal((await post('/api/tutor', { message:'Explain how osmosis works' })).status, 200);
    assert.equal(requests.find(item => item.url.includes(':generateContent')).options.headers['x-goog-api-key'], 'test-key');
    groupUnavailable = true;
    requests.length = 0;
    assert.equal((await post('/api/tutor', { message:'Explain how osmosis works' })).status, 503);
    assert.ok(!requests.some(item => item.url.includes('generativelanguage.googleapis.com')));
  } finally {
    delete process.env.GEMINI_API_KEY_2;
    delete process.env.GEMINI_API_KEY_3;
    groupUnavailable = false;
  }
});

test('duplicate AI admission stops the request before provider work', async()=>{quotaAllowed=true;admissionState='duplicate';const before=requests.filter(r=>r.url.includes('generativelanguage.googleapis.com')).length;try{const response=await post('/api/gemini-study',{kind:'cards',topic:'test'});assert.equal(response.status,429);assert.equal(response.headers.get('retry-after'),'5');assert.equal(requests.filter(r=>r.url.includes('generativelanguage.googleapis.com')).length,before);}finally{admissionState='active';}});

test('AI lease cleanup completes before successful tutor response reaches browser',async()=>{quotaAllowed=true;admissionState='active';releaseDelay=90;releaseCompleted=false;try{const response=await post('/api/tutor',{message:'Explain how osmosis works'});assert.equal(response.status,200);await response.json();assert.equal(releaseCompleted,true);}finally{releaseDelay=0;}});
test('quota and provider errors also release admission before responding',async()=>{releaseDelay=50;try{quotaAllowed=false;releaseCompleted=false;assert.equal((await post('/api/tutor',{message:'Explain how osmosis works'})).status,429);assert.equal(releaseCompleted,true);quotaAllowed=true;geminiErrorStatus=404;releaseCompleted=false;assert.equal((await post('/api/tutor',{message:'Explain how osmosis works'})).status,502);assert.equal(releaseCompleted,true);}finally{releaseDelay=0;quotaAllowed=true;geminiErrorStatus=0;}});
test('transient release failure is retried before delivering response',async()=>{releaseCompleted=false;releaseAttempts=0;failReleaseOnce=true;const response=await post('/api/tutor',{message:'Explain how osmosis works'});assert.equal(response.status,200);assert.equal(releaseAttempts,2);assert.equal(releaseCompleted,true);});
test('duplicate admission has explicit pre-provider retry code',async()=>{admissionState='duplicate';try{const response=await post('/api/tutor',{message:'Explain how osmosis works'});assert.equal(response.status,429);assert.equal((await response.json()).code,'AI_REQUEST_IN_PROGRESS');}finally{admissionState='active';}});
test('a plain greeting is answered locally: no admission, quota or provider call',async()=>{requests.length=0;const response=await post('/api/tutor',{message:'Hello'});assert.equal(response.status,200);assert.match((await response.json()).answer,/Recalro/);assert.ok(!requests.some(r=>/generativelanguage|recalro_ai_admit|consume_ai_daily_quota/.test(r.url)));});
