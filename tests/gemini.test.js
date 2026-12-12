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
let paperFinishReason = 'STOP';
let geminiErrorStatus = 0;
global.fetch = async (url, options) => {
  requests.push({ url:String(url), options });
  if (String(url).includes('/auth/v1/user')) return Response.json({ id:'learner' });
  if (String(url).includes('/rpc/consume_ai_daily_quota')) return Response.json([{ allowed:quotaAllowed }]);
  if (String(url).includes('/auth_tokens')) return Response.json({ name:'short-lived-token' });
  if (geminiErrorStatus) return Response.json({ error:{ status:'NOT_FOUND', message:'provider details' } }, { status:geminiErrorStatus });
  if (options?.body && JSON.parse(options.body)?.contents?.[0]?.parts?.some(part => part.inlineData)) return Response.json({ candidates:[{ finishReason:paperFinishReason, content:{ parts:[{ text:'1. Explain the cell.' }] } }] });
  return Response.json({ candidates:[{ content:{ parts:[{ text:'[{"front":"Question?","back":"Answer"}]' }] } }] });
};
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
