'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { TEACH_SCHEMA, buildTeachInstructions, validateTeachLesson, formatConversation } = require('./lib/teach');

const PORT = Number(process.env.PORT || 8000);
// Local development listens on this machine only. Set HOST=0.0.0.0 explicitly to test from a phone on your network.
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = __dirname;
// Base64 expands file bytes by roughly one third. Keep the raw upload cap at
// 3 MiB so the encoded JSON request stays below Vercel's standard 4.5 MB limit.
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_BODY = Math.floor(4.25 * 1024 * 1024);
// Static files follow lib/publication.js: an allow-list plus a publication-state
// filter (uncleared past questions and unpublished library content are never served).
// The draft library preview is served only when RECALRO_LIBRARY_PREVIEW=1 (npm run dev).
const publication = require('./lib/publication');
const LIBRARY_PREVIEW = process.env.RECALRO_LIBRARY_PREVIEW === '1' && process.env.NODE_ENV !== 'production';
let clearanceSets = null;
function publicationSets() { return clearanceSets || (clearanceSets = publication.clearedSets(publication.loadClearance())); }
const SECURITY_HEADERS = {
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'strict-origin-when-cross-origin',
  'X-Frame-Options':'DENY',
  'Permissions-Policy':'microphone=(self), camera=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy':'same-origin',
};
const MIME_TYPES = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2' };
const institutionCache = new Map();
const COUNTRY_CODES = { Nigeria:'NG', Ghana:'GH', Kenya:'KE', 'South Africa':'ZA', 'United Kingdom':'GB', 'United States':'US', Canada:'CA', India:'IN' };

function json(res, status, data) { res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' }); res.end(JSON.stringify(data)); }
function isStaticPathAllowed(pathname) {
  return publication.isPublicPath(String(pathname || '').replace(/^\/+/, ''), { sets: publicationSets(), preview: LIBRARY_PREVIEW });
}
function isSupabasePublicKey(key) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  const payload = key.split('.')[1];
  if (!payload) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role === 'anon'; }
  catch { return false; }
}
function supabaseConfig() {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';
  return {
    url:(process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
    key:isSupabasePublicKey(key) ? key : ''
  };
}
function readBody(req) {
  // Vercel parses JSON before invoking a Node.js Function; the local server streams it.
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try { return Promise.resolve(JSON.parse(req.body || '{}')); }
      catch { return Promise.reject(Object.assign(new Error('Invalid JSON request.'), { status:400 })); }
    }
    return Promise.resolve(req.body);
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Request is too large. Keep attachments under 3 MB.'), { status:413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(Object.assign(new Error('Invalid JSON request.'), { status:400 })); }
    });
    req.on('error', reject);
  });
}
function requireKey(res) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) { json(res, 503, { error:'AI is not configured yet. Add OPENAI_API_KEY to your server environment and restart Recalro.' }); return false; }
  if (!/^sk-/.test(key)) { json(res, 503, { error:'OPENAI_API_KEY is not an OpenAI secret API key. Replace it with a secret key from the OpenAI API dashboard.' }); return false; }
  return true;
}
async function requireSupabaseUser(req, res) {
  const config = supabaseConfig();
  if (!config.url || !config.key) { json(res, 503, { error:'Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to the server environment.' }); return null; }
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) { json(res, 401, { error:'Sign in to use Recalro AI.' }); return null; }
  let response;
  try { response = await fetch(`${config.url}/auth/v1/user`, { headers:{ apikey:config.key, Authorization:`Bearer ${token}` }, signal:AbortSignal.timeout(8000) }); }
  catch { json(res, 503, { error:'Sign-in could not be checked right now. Please try again in a moment.' }); return null; }
  if (!response.ok) { json(res, 401, { error:'Your session has expired. Sign in again to continue.' }); return null; }
  return response.json();
}
function hasRecentSupabaseAuth(req, maxAgeSeconds = 300) {
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
  const payload = token.split('.')[1];
  if (!payload) return false;
  try {
    const authTime = Number(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).auth_time);
    const age = Date.now() / 1000 - authTime;
    return Number.isFinite(authTime) && age >= 0 && age <= maxAgeSeconds;
  } catch { return false; }
}
// Daily AI limits (supabase/migrations/0003_ai_daily_usage.sql). Fails closed: if the
// limit cannot be checked, no OpenAI request is made.
async function consumeAiQuota(req, res, feature) {
  const config = supabaseConfig();
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1];
  const unavailable = () => { json(res, 503, { error:'AI usage limits are not available right now. Please try again later.' }); return false; };
  if (!config.url || !config.key || !token) return unavailable();
  let response;
  try {
    response = await fetch(`${config.url}/rest/v1/rpc/consume_ai_daily_quota`, {
      method:'POST',
      headers:{ apikey:config.key, Authorization:`Bearer ${token}`, 'Content-Type':'application/json' },
      body:JSON.stringify({ p_feature:feature }),
      signal:AbortSignal.timeout(5000),
    });
  } catch { return unavailable(); }
  const data = await response.json().catch(() => null);
  const result = Array.isArray(data) ? data[0] : null;
  if (!response.ok || !result || typeof result.allowed !== 'boolean') {
    console.error(JSON.stringify({ event:'recalro_ai_quota_check_failed', feature, status:response.status }));
    return unavailable();
  }
  if (!result.allowed) {
    json(res, 429, { error:'You have reached today’s limit for this AI feature. It resets at 00:00 UTC.', code:'DAILY_AI_LIMIT', remaining:0, dailyLimit:result.daily_limit });
    return false;
  }
  return true;
}
async function openai(pathname, options) { const r = await fetch(`https://api.openai.com/v1/${pathname}`, { ...options, headers: { Authorization:`Bearer ${process.env.OPENAI_API_KEY}`, ...(options.headers || {}) } }); const data = await r.json().catch(() => ({})); if (!r.ok) throw new Error(data.error?.message || `OpenAI request failed (${r.status}).`); return data; }
function extractDocxText(buffer) {
  let cursor = 0;
  while (cursor + 46 < buffer.length) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) { cursor++; continue; }
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLen = buffer.readUInt16LE(cursor + 28), extraLen = buffer.readUInt16LE(cursor + 30), commentLen = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    if (name === 'word/document.xml') {
      const localNameLen = buffer.readUInt16LE(localOffset + 26), localExtraLen = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = buffer.subarray(start, start + compressedSize);
      const xml = method === 0 ? compressed.toString('utf8') : method === 8 ? zlib.inflateRawSync(compressed).toString('utf8') : '';
      if (!xml) throw new Error('This DOCX compression format is not supported. Please export it as PDF or TXT.');
      return xml.replace(/<w:tab\b[^>]*\/>/g,'\t').replace(/<w:br\b[^>]*\/>/g,'\n').replace(/<\/w:p>/g,'\n').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('Could not read text from this DOCX file. Please export it as PDF or TXT.');
}
function dataUrlParts(value) { const m = /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/.exec(value || ''); if (!m) throw new Error('The attachment could not be read. Please upload it again.'); return { mime:m[1], buffer:Buffer.from(m[2], 'base64') }; }
const SEARCH_STOPWORDS = new Set('the a an and or of to in on for is are was were be by with as at it this that from what why how when which who does do can could would should about into your you me my we our their there than then so if not no yes explain tell give make help please'.split(' '));
function searchTerms(text) { return new Set((String(text || '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(word => !SEARCH_STOPWORDS.has(word))); }
function selectTutorHistory(history, prompt, options = {}) {
  const messages = (Array.isArray(history) ? history : []).filter(m => ['user','assistant'].includes(m?.role)).slice(-24).map(m => ({ role:m.role, content:String(m.content || '').trim() }));
  const maxMessages = options.maxMessages || 6, maxChars = options.maxChars || 7000, perMessage = options.perMessage || 1400;
  const recentCount = Math.min(options.recentCount || 4, maxMessages, messages.length), selected = new Set();
  for (let i = messages.length - recentCount; i < messages.length; i++) selected.add(i);
  const queryTerms = searchTerms(prompt), candidates = [];
  if (queryTerms.size) for (let i = 0; i < messages.length - recentCount; i++) {
    const terms = searchTerms(messages[i].content); let overlap = 0;
    for (const term of queryTerms) if (terms.has(term)) overlap++;
    if (overlap) candidates.push({ i, score:overlap / Math.sqrt(queryTerms.size) + i / Math.max(1, messages.length) * 0.05 });
  }
  candidates.sort((a,b) => b.score - a.score || b.i - a.i);
  for (const item of candidates) { if (selected.size >= maxMessages) break; selected.add(item.i); }
  let remaining = maxChars;
  const result = [];
  for (const i of [...selected].sort((a,b) => b-a)) {
    const content = messages[i].content.slice(0, Math.min(perMessage, remaining));
    remaining -= content.length;
    if (content) result.push({ role:messages[i].role, content });
  }
  return result.reverse();
}
function relevantExcerpts(text, prompt, options = {}) {
  const maxChunk = options.maxChunk || 1200, maxChars = options.maxChars || 6000, maxChunks = options.maxChunks || 5;
  const pieces = String(text || '').replace(/\r/g,'').split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean), chunks = [];
  let current = '';
  for (const piece of pieces) {
    if (piece.length > maxChunk) {
      if (current) { chunks.push(current); current = ''; }
      for (let i = 0; i < piece.length; i += maxChunk - 120) chunks.push(piece.slice(i, i + maxChunk));
    } else if (!current || current.length + piece.length + 1 <= maxChunk) current += (current ? ' ' : '') + piece;
    else { chunks.push(current); current = piece; }
  }
  if (current) chunks.push(current);
  const terms = searchTerms(prompt);
  const ranked = chunks.map((content,index) => {
    const words = searchTerms(content); let hits = 0;
    for (const word of terms) if (words.has(word)) hits++;
    return { content,index,score:terms.size ? hits / Math.sqrt(terms.size) : 0 };
  }).sort((a,b) => b.score - a.score || a.index - b.index);
  const selected = []; let used = 0;
  for (const item of ranked) {
    if (selected.length >= maxChunks) break;
    if (used + item.content.length > maxChars) continue;
    selected.push(item); used += item.content.length;
  }
  return selected.sort((a,b) => a.index - b.index).map((item,i) => `[Excerpt ${i+1}] ${item.content}`).join('\n\n');
}
function logOpenAiUsage(route, model, result) {
  const usage = result?.usage;
  if (!usage) return;
  console.info(JSON.stringify({ event:'recalro_openai_usage', route, model, request_id:result.id || null, input_tokens:usage.input_tokens || 0, output_tokens:usage.output_tokens || 0, cached_input_tokens:usage.input_tokens_details?.cached_tokens || 0 }));
}

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (req.method === 'GET' && url.pathname === '/api/config') {
      const config = supabaseConfig();
      return json(res, 200, { supabaseUrl:config.url, supabaseKey:config.key });
    }
    if (req.method === 'GET' && url.pathname === '/api/health') {
      const config = supabaseConfig();
      return json(res, 200, { ok:true, aiConfigured:/^sk-/.test(process.env.OPENAI_API_KEY?.trim() || ''), supabaseConfigured:Boolean(config.url && config.key) });
    }
    if (req.method === 'GET' && url.pathname === '/api/institutions') {
      const q = String(url.searchParams.get('q') || '').trim().replace(/[+\-=!(){}\[\]^"~*?:\\/|<>]/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
      const country = String(url.searchParams.get('country') || '').trim().slice(0, 60);
      if (q.length < 3) return json(res, 200, { items:[] });
      const key = `${country.toLowerCase()}:${q.toLowerCase()}`;
      const cached = institutionCache.get(key);
      if (cached && cached.until > Date.now()) return json(res, 200, { items:cached.items });
      const upstream = new URL('https://api.ror.org/v2/organizations');
      upstream.searchParams.set('query', q);
      const code = COUNTRY_CODES[country];
      if (code) upstream.searchParams.set('filter', `types:education,country.country_code:${code}`);
      else if (country && country !== 'Other' && /^[\p{L} .'-]+$/u.test(country)) upstream.searchParams.set('filter', `types:education,country.country_name:${country}`);
      else upstream.searchParams.set('filter', 'types:education');
      let response;
      try { response = await fetch(upstream, { headers:{ Accept:'application/json' }, signal:AbortSignal.timeout(5000) }); }
      catch { return json(res, 503, { error:'School search is temporarily unavailable. Enter your institution manually.' }); }
      if (!response.ok) return json(res, 503, { error:'School search is temporarily unavailable. Enter your institution manually.' });
      const data = await response.json();
      const items = (Array.isArray(data.items) ? data.items : []).map(item => ({
        id:item.id,
        name:item.names?.find(n => n.types?.includes('ror_display'))?.value || item.names?.find(n => n.types?.includes('label'))?.value || '',
        country:item.locations?.[0]?.geonames_details?.country_name || ''
      })).filter(item => item.name).slice(0, 15);
      if (institutionCache.size > 150) institutionCache.clear();
      institutionCache.set(key, { items, until:Date.now() + 5*60*1000 });
      return json(res, 200, { items });
    }
    if (req.method === 'POST' && url.pathname === '/api/tutor') {
      if (!requireKey(res)) return;
      if (!await requireSupabaseUser(req, res)) return;
      const body = await readBody(req);
      const subject = String(body.subject || 'your subject').slice(0,120);
      const modePrompts = { ask:'Answer clearly and conversationally.', simple:'Explain in plain, beginner-friendly language. Define unfamiliar terms and use a relatable everyday example.', notes:'Use the supplied study material as the primary source. Distinguish what the material says from any extra explanation.', summary:'Create a well-organized, concise summary with key ideas, definitions and takeaways.', quiz:'Act as an active-recall tutor. Ask one question at a time and wait for the student to answer; do not reveal the answer immediately.', steps:'Break the solution into numbered steps, show reasoning and check units or assumptions where relevant.' };
      const message = String(body.message || 'Please help me study.').slice(0,12000);
      const instructions = `You are Recalro, a careful and encouraging academic tutor. The student's selected subject is ${subject}. ${modePrompts[body.mode] || modePrompts.ask} Give the shortest complete answer that meets the learning mode; add detail whenever the learner asks or the problem requires it. Adapt examples to the student's discipline; do not assume engineering. Explain accurately, show required calculation steps, and never invent facts, citations, or claims about uploaded documents. If a question is ambiguous, state your assumption. If the uploaded material does not answer it, say so and label any general knowledge. Use readable Markdown and LaTeX for equations. Help the student learn rather than simply doing graded work for them.`;
      const input = selectTutorHistory(body.history, message).map(m => ({ role:m.role, content:m.content }));
      const content = [{ type:'input_text', text:message }];
      if (body.attachment?.data) {
        const a = body.attachment, parts = dataUrlParts(a.data);
        if (parts.buffer.length > MAX_UPLOAD_BYTES) return json(res,413,{error:'Attachment exceeds the 3 MB limit.'});
        if (parts.mime.startsWith('image/')) content.push({ type:'input_image', image_url:a.data, detail:'high' });
        else if (parts.mime === 'application/pdf') content.push({ type:'input_file', filename:String(a.name || 'study-material.pdf'), file_data:a.data });
        else if (parts.mime.startsWith('text/') || /\.(txt|md)$/i.test(a.name || '')) {
          const fileName = String(a.name || 'study-material.txt').replace(/[\r\n]/g,' ').slice(0,120);
          const excerpts = relevantExcerpts(parts.buffer.toString('utf8').slice(0,50000), message);
          content.push({ type:'input_text', text:`\n\nRelevant excerpts from uploaded text (${fileName}):\n${excerpts}` });
        }
        else if (/\.docx$/i.test(a.name || '') || parts.mime.includes('wordprocessingml')) {
          const fileName = String(a.name || 'study-material.docx').replace(/[\r\n]/g,' ').slice(0,120);
          const excerpts = relevantExcerpts(extractDocxText(parts.buffer).slice(0,50000), message);
          content.push({ type:'input_text', text:`\n\nRelevant excerpts from uploaded DOCX (${fileName}):\n${excerpts}` });
        }
        else return json(res,415,{error:'Unsupported attachment. Use an image, PDF, TXT or Markdown file.'});
      }
      input.push({ role:'user', content });
      const model = process.env.OPENAI_TUTOR_MODEL || 'gpt-4.1-mini';
      const mode = ['ask','simple','notes','summary','quiz','steps'].includes(body.mode) ? body.mode : 'ask';
      const detailedRequest = /\b(detailed|in depth|in-depth|comprehensive|step by step|step-by-step|show your work|show all workings|full explanation)\b/i.test(message);
      const outputLimits = { ask:900, simple:900, notes:1200, summary:1200, quiz:700, steps:1800 };
      let outputLimit = detailedRequest ? 1800 : outputLimits[mode];
      if (!await consumeAiQuota(req, res, 'tutor')) return;
      const request = (maxOutputTokens) => openai('responses', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ model, instructions, input, max_output_tokens:maxOutputTokens }) });
      let result = await request(outputLimit);
      logOpenAiUsage('tutor', model, result);
      if (result.status === 'incomplete' && result.incomplete_details?.reason === 'max_output_tokens' && outputLimit < 1800) {
        outputLimit = 1800;
        result = await request(outputLimit);
        logOpenAiUsage('tutor_quality_retry', model, result);
      }
      const answer = result.output?.flatMap(o => o.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('\n').trim();
      if (!answer) throw new Error('The AI returned an empty response. Please try again.');
      return json(res,200,{answer,follow:['Give me a practical example','Quiz me on this topic','Explain that in simpler terms']});
    }
    if (req.method === 'POST' && url.pathname === '/api/teach') {
      if (!requireKey(res)) return;
      if (!await requireSupabaseUser(req, res)) return;
      const body = await readBody(req);
      const topic = String(body.topic || '').replace(/\s+/g,' ').trim().slice(0,300);
      if (topic.length < 2) return json(res,400,{error:'Tell Recalro what you would like to learn.'});
      const level = ['simple','standard','deeper'].includes(body.level) ? body.level : 'standard';
      const subject = String(body.subject || '').replace(/[\r\n]/g,' ').slice(0,120);
      // "Save as lesson" from the AI Tutor sends the conversation so the lesson teaches what was discussed.
      const conversation = formatConversation(body.context);
      // A Teach-me session counts as one tutor request against the daily limit.
      if (!await consumeAiQuota(req, res, 'tutor')) return;
      const model = process.env.OPENAI_TEACH_MODEL || process.env.OPENAI_TUTOR_MODEL || 'gpt-4.1-mini';
      const result = await openai('responses', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({
        model,
        instructions: buildTeachInstructions({ level, subject, fromConversation: !!conversation }),
        input: [{ role:'user', content:[{ type:'input_text', text: conversation ? `Teach me: ${topic}\n\n<conversation>\n${conversation}\n</conversation>` : `Teach me: ${topic}` }] }],
        max_output_tokens: 6000,
        text: { format: { type:'json_schema', name:'recalro_lesson', schema:TEACH_SCHEMA, strict:true } },
      }) });
      logOpenAiUsage('teach', model, result);
      const text = result.output?.flatMap(o => o.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('').trim();
      let lesson;
      try { lesson = validateTeachLesson(text); }
      catch (error) {
        console.error(JSON.stringify({ event:'recalro_teach_invalid', model, reason:String(error.message).slice(0,120) }));
        return json(res,502,{error:'Recalro could not build a complete lesson for that request. Try rephrasing it.'});
      }
      if (!lesson.supported) return json(res,422,{error:'That request is not something Recalro can teach as an academic lesson.'});
      return json(res,200,{ lesson, generated:true, model, level, fromConversation: !!conversation });
    }
    if (req.method === 'POST' && url.pathname === '/api/voice-session') {
      if (!requireKey(res)) return;
      const user = await requireSupabaseUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const sdp = String(body.sdp || '');
      if (!sdp.trim() || sdp.length > 64*1024) return json(res,400,{error:'A valid voice connection offer is required.'});
      if (!await consumeAiQuota(req, res, 'voice_session')) return;
      const subject = String(body.subject || 'general learning').slice(0,120).replace(/[\r\n]/g,' ');
      const history = selectTutorHistory(body.history, '', { maxMessages:6, maxChars:6600, perMessage:1100, recentCount:6 }).map(m => `${m.role === 'assistant' ? 'Recalro' : 'Learner'}: ${m.content}`).join('\n');
      const instructions = `You are Recalro, a warm, accurate academic tutor in a natural spoken conversation. The learner is studying ${subject}. Keep each first response brief and conversational (usually 2–4 short sentences), then let the learner guide the depth. Use the language the learner speaks. Explain clearly, ask a helpful follow-up when useful, and preserve context across turns. Do not use Markdown, stage directions, or announce that you are an AI. Never invent facts or claim to have searched the web. If an idea is uncertain, say so plainly.${history ? `\n\nRecent conversation for context:\n${history}` : ''}`;
      const session = {
        type:'realtime',
        model:process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1-mini',
        instructions,
        audio:{
          input:{
            noise_reduction:{type:'near_field'},
            transcription:{model:'gpt-realtime-whisper'},
            turn_detection:{type:'server_vad',threshold:0.45,prefix_padding_ms:300,silence_duration_ms:500,create_response:true,interrupt_response:true}
          },
          output:{voice:process.env.OPENAI_REALTIME_VOICE || 'marin'}
        }
      };
      const form = new FormData(); form.set('sdp',sdp); form.set('session',JSON.stringify(session));
      const safetyId = crypto.createHash('sha256').update(String(user.id)).digest('hex');
      const upstream = await fetch('https://api.openai.com/v1/realtime/calls',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'OpenAI-Safety-Identifier':safetyId},body:form,signal:AbortSignal.timeout(30000)});
      const answer = await upstream.text();
      if (!upstream.ok) {
        let message = 'Realtime voice could not start. Check the OpenAI API configuration and try again.';
        try { message = JSON.parse(answer).error?.message || message; } catch { if (answer.trim()) message = answer.trim().slice(0,300); }
        return json(res,502,{error:message});
      }
      res.writeHead(200,{'Content-Type':'application/sdp','Cache-Control':'no-store'});
      return res.end(answer);
    }
    if (req.method === 'POST' && url.pathname === '/api/voice-usage') {
      const user = await requireSupabaseUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const source = body.usage && typeof body.usage === 'object' ? body.usage : {};
      const fields = ['responses','total_tokens','input_tokens','output_tokens','input_text_tokens','input_audio_tokens','input_image_tokens','cached_input_tokens','output_text_tokens','output_audio_tokens'];
      const usage = Object.fromEntries(fields.map(field => {
        const value = Number(source[field]);
        return [field, Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 100000000) : 0];
      }));
      if (!usage.responses || !usage.input_tokens && !usage.output_tokens && !usage.total_tokens) return json(res,400,{error:'No Realtime token usage was provided.'});
      console.info(JSON.stringify({ event:'recalro_openai_usage', route:'realtime_voice', model:process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1-mini', ...usage }));
      return json(res,200,{ok:true});
    }
    if (req.method === 'POST' && url.pathname === '/api/transcribe') {
      if (!requireKey(res)) return;
      if (!await requireSupabaseUser(req, res)) return;
      const body = await readBody(req); const audio = Buffer.from(String(body.audio || ''),'base64');
      if (!audio.length || audio.length > MAX_UPLOAD_BYTES) return json(res,400,{error:'Audio is empty or exceeds the 3 MB upload limit.'});
      if (!await consumeAiQuota(req, res, 'transcribe')) return;
      const mime = String(body.mimeType || 'audio/webm').split(';')[0]; const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : 'webm';
      const form = new FormData(); form.append('file', new Blob([audio],{type:mime}),`voice.${ext}`); form.append('model',process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe');
      const result = await openai('audio/transcriptions',{method:'POST',body:form});
      return json(res,200,{text:result.text || ''});
    }
    if (req.method === 'POST' && url.pathname === '/api/speech') {
      if (!requireKey(res)) return;
      if (!await requireSupabaseUser(req, res)) return;
      const body = await readBody(req); const text = String(body.text || '').slice(0,4000);
      if (!text.trim()) return json(res,400,{error:'There is no text to read aloud.'});
      if (!await consumeAiQuota(req, res, 'speech')) return;
      const speech = await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts',voice:'alloy',input:text,response_format:'mp3'})});
      if (!speech.ok) { const e=await speech.json().catch(()=>({})); throw new Error(e.error?.message || `Speech request failed (${speech.status}).`); }
      const audio = Buffer.from(await speech.arrayBuffer()); res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':audio.length,'Cache-Control':'no-store'}); return res.end(audio);
    }
    if (req.method === 'DELETE' && url.pathname === '/api/account/delete') {
      const user = await requireSupabaseUser(req, res);
      if (!user) return;
      if (!hasRecentSupabaseAuth(req)) return json(res,403,{error:'For account security, confirm your password again before deleting your account.'});
      const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
      if (!adminKey) return json(res,503,{error:'Account deletion is not configured yet. Contact info@recalro.com for help.'});
      const config = supabaseConfig();
      let response;
      try {
        response = await fetch(`${config.url}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, {
          method:'DELETE',
          headers:{ apikey:adminKey, Authorization:`Bearer ${adminKey}` },
          signal:AbortSignal.timeout(10000),
        });
      } catch { return json(res,503,{error:'Your account could not be deleted right now. Please try again or contact support.'}); }
      if (!response.ok) {
        console.error(JSON.stringify({ event:'recalro_account_delete_failed', status:response.status }));
        return json(res,502,{error:'Your account could not be deleted right now. Please try again or contact support.'});
      }
      return json(res,200,{ok:true});
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res,405,{error:'Method not allowed.'});
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { return json(res,400,{error:'Bad request.'}); }
    if (pathname === '/') pathname = '/index.html';
    const notFound = () => { res.writeHead(404,{ ...SECURITY_HEADERS, 'Content-Type':'text/plain; charset=utf-8' }); return res.end('Not found'); };
    if (!isStaticPathAllowed(pathname)) return notFound();
    const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
    if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return notFound();
    fs.stat(filePath,(err,stat)=>{
      if (err || !stat.isFile()) return notFound();
      const ext=path.extname(filePath).toLowerCase(); const type=MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200,{ ...SECURITY_HEADERS, 'Content-Type':type,'Content-Length':stat.size,'Cache-Control':'no-cache' });
      if(req.method==='HEAD') return res.end(); fs.createReadStream(filePath).pipe(res);
    });
  } catch (err) { console.error(err); if (!res.headersSent) json(res,err.status || 500,{error:err.message || 'Unexpected server error.'}); }
}

module.exports = handleRequest;
module.exports.isStaticPathAllowed = isStaticPathAllowed;
if (require.main === module) {
  http.createServer(handleRequest).listen(PORT, HOST, ()=>console.log(`Recalro running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/`));
}

