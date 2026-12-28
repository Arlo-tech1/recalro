/* ==========================================================================
   AI Tutor workspace.
   Components: TutorWorkspace · ConversationHistory · ConversationHeader ·
   ChatMessage / AIResponse (Markdown + maths) · MessageActions ·
   MessageComposer + AttachmentPreview · SubjectSelector · SuggestedPrompts ·
   ExplainItWorkspace.

   AI Tutor: uses the secure same-origin /api/tutor endpoint when configured.
   Local quiz, summary and review helpers remain available as fallbacks.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, ui = R.ui, esc = R.esc, icon = R.icon;
  const phone = () => window.matchMedia("(max-width: 767px)").matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, R.reducedMotion() ? 0 : ms));
  const blobToBase64 = (blob) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1]); reader.onerror = reject; reader.readAsDataURL(blob); });
  async function apiAuthHeaders() { await window.RecalroAuth?.ready; const token = window.RecalroAuth?.accessToken?.(); if (!token) throw new Error("Sign in to use Recalro AI."); return { Authorization:`Bearer ${token}` }; }
  const tutorFormat=R.tutorResponseFormat;
  function cleanAssistantMessage(m){
    if(m?.role!=="assistant"||typeof m.md!=="string")return false;
    const parsed=tutorFormat.inspect(m.md);
    if(!parsed.removed)return false;
    m.md=parsed.answer.trim()||(parsed.interaction?"Choose how you would like to continue.":"The answer was incomplete. Please continue or retry.");
    if(parsed.interaction&&!m.interaction)m.interaction=parsed.interaction;
    if(parsed.incomplete&&!m.interrupted&&m.stopped==null)m.interrupted="connection";
    return true;
  }
  // New clients opt into NDJSON; older servers and non-streaming responses still use JSON.
  async function readTutorResponse(response,onDelta){
    if(!response.ok||!response.headers.get("content-type")?.includes("application/x-ndjson"))return response.json();
    let buffer="",final=null;
    const processLine=line=>{if(!line.trim())return;const event=JSON.parse(line);if(event.type==="delta"&&typeof event.text==="string")onDelta(event.text);else if(event.type==="done")final=event;else if(event.type==="error")throw new Error(event.error||"The AI response was interrupted.");};
    const ingest=text=>{buffer+=text;let index;while((index=buffer.indexOf("\n"))>=0){const line=buffer.slice(0,index);buffer=buffer.slice(index+1);processLine(line);}if(buffer.length>1000000)throw new Error("The AI response was too large.");};
    if(response.body?.getReader){
      const reader=response.body.getReader(),decoder=new TextDecoder();
      try{while(true){const {done,value}=await reader.read();if(done)break;ingest(decoder.decode(value,{stream:true}));}ingest(decoder.decode());}
      catch(error){try{await reader.cancel();}catch{}throw error;}
      finally{reader.releaseLock();}
    }else ingest(await response.text());
    if(buffer.trim())processLine(buffer);
    if(!final||typeof final.answer!=="string")throw new Error("The AI response was interrupted. Please try again.");
    return final;
  }
  const emptyVoiceUsage = () => ({ responses:0, total_tokens:0, input_tokens:0, output_tokens:0, input_text_tokens:0, input_audio_tokens:0, input_image_tokens:0, cached_input_tokens:0, output_text_tokens:0, output_audio_tokens:0 });
  function readVoiceUsage(usage) {
    if (!usage || typeof usage !== "object") return null;
    const input = usage.input_token_details || usage.input_tokens_details || {};
    const output = usage.output_token_details || usage.output_tokens_details || {};
    const count = (...values) => {
      for (const value of values) {
        const number = Number(value);
        if (value !== null && value !== undefined && value !== "" && Number.isSafeInteger(number) && number >= 0) return number;
      }
      return 0;
    };
    const inputTokens = count(usage.input_tokens), outputTokens = count(usage.output_tokens);
    const totalTokens = count(usage.total_tokens) || inputTokens + outputTokens;
    if (!totalTokens) return null;
    return {
      responses:1, total_tokens:totalTokens, input_tokens:inputTokens, output_tokens:outputTokens,
      input_text_tokens:count(input.text_tokens, input.input_text_tokens),
      input_audio_tokens:count(input.audio_tokens, input.input_audio_tokens),
      input_image_tokens:count(input.image_tokens, input.input_image_tokens),
      cached_input_tokens:count(input.cached_tokens, usage.input_tokens_details?.cached_tokens),
      output_text_tokens:count(output.text_tokens, output.output_text_tokens),
      output_audio_tokens:count(output.audio_tokens, output.output_audio_tokens),
    };
  }
  let speechCancel = () => {};
  async function speakText(text, onState = () => {}, onCancel = () => {}) {
    if (!text) return;
    let url = "", audio = null, audioContext = null, analyser = null, frame = 0, cancelled = false, finishPlayback = () => {};
    const controller = new AbortController();
    const clear = () => { cancelAnimationFrame(frame); if (audioContext && audioContext.state !== "closed") audioContext.close().catch(() => {}); if (url) URL.revokeObjectURL(url); };
    const cancel = () => {
      cancelled = true; controller.abort();
      if (audio) { audio.pause(); audio.currentTime = 0; }
      finishPlayback(); clear(); onState("stopped", 0);
    };
    speechCancel = cancel; onCancel(cancel);
    try {
      const response = await fetch("/api/speech", { method:"POST", headers:{"Content-Type":"application/json",...(await apiAuthHeaders())}, body:JSON.stringify({ text:text.slice(0,4000) }), signal:controller.signal });
      if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || "Speech generation failed."); }
      if (cancelled) return;
      url = URL.createObjectURL(await response.blob()); audio = new Audio(url); audio.preload = "auto";
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) try {
        audioContext = new AudioContextClass(); analyser = audioContext.createAnalyser(); analyser.fftSize = 256;
        const source = audioContext.createMediaElementSource(audio); source.connect(analyser); analyser.connect(audioContext.destination); await audioContext.resume();
      } catch { analyser = null; }
      if (cancelled) { clear(); return; }
      const ended = new Promise((resolve, reject) => { finishPlayback = resolve; audio.addEventListener("ended", resolve, { once:true }); audio.addEventListener("error", () => reject(new Error("Speech playback failed.")), { once:true }); });
      audio.addEventListener("play", () => onState("speaking", 0), { once:true });
      if (analyser) {
        const samples = new Uint8Array(analyser.fftSize);
        const sample = () => {
          analyser.getByteTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length);
          onState("speaking", Math.min(1, rms * 3.5)); frame = requestAnimationFrame(sample);
        };
        frame = requestAnimationFrame(sample);
      }
      await audio.play(); await ended; clear();
      if (cancelled) return;
      if (speechCancel === cancel) speechCancel = () => {};
      onState("finished", 0);
    } catch (err) {
      clear();
      if (cancelled) return;
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { onState("error", 0); R.toast(err.message || "Read aloud is unavailable.", { icon:"info" }); return; }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0,12000));
      utterance.onstart = () => onState("speaking", .45);
      utterance.onboundary = () => onState("speaking", .8);
      let finishUtterance = () => {};
      const cancelFallback = () => { cancelled = true; window.speechSynthesis.cancel(); finishUtterance(); onState("stopped", 0); };
      speechCancel = cancelFallback; onCancel(cancelFallback);
      await new Promise((resolve) => {
        finishUtterance = resolve;
        utterance.onend = () => { if (speechCancel === cancelFallback) speechCancel = () => {}; if (!cancelled) onState("finished", 0); resolve(); };
        utterance.onerror = () => { if (speechCancel === cancelFallback) speechCancel = () => {}; if (!cancelled) onState("finished", 0); resolve(); };
        window.speechSynthesis.speak(utterance);
      });
    }
  }

  /* ======================= Markdown + maths (AIResponse) ======================= */
  const SYM = { Delta: "Δ", delta: "δ", eta: "η", rho: "ρ", theta: "θ", pi: "π", alpha: "α", beta: "β", gamma: "γ", omega: "ω", Omega: "Ω", sigma: "σ", Sigma: "Σ", mu: "μ", lambda: "λ", epsilon: "ε", phi: "φ", tau: "τ", geq: "≥", ge: "≥", leq: "≤", le: "≤", neq: "≠", approx: "≈", times: "×", cdot: "·", pm: "±", to: "→", rightarrow: "→", infty: "∞", sum: "∑", int: "∫", partial: "∂", nabla: "∇", degree: "°" };
  // A small LaTeX subset rendered with plain HTML: fractions, roots, sub/superscripts, Greek and operators.
  function mathHTML(src) {
    let s = esc(src);
    const group = "\\{([^{}]*(?:\\{[^{}]*\\}[^{}]*)*)\\}";
    for (let i = 0; i < 3; i++) s = s.replace(new RegExp(`\\\\frac${group}${group}`, "g"), (_, a, b) => `<span class="m-frac"><span>${a}</span><span>${b}</span></span>`);
    s = s.replace(new RegExp(`\\\\sqrt${group}`, "g"), (_, a) => `√<span class="m-root">${a}</span>`);
    s = s.replace(/\\([A-Za-z]+)/g, (m, name) => SYM[name] || (name === "text" ? "" : m));
    s = s.replace(new RegExp(`\\^${group}`, "g"), "<sup>$1</sup>").replace(/\^([A-Za-z0-9+\-]+?)(?=[^A-Za-z0-9]|$)/g, "<sup>$1</sup>");
    s = s.replace(new RegExp(`_${group}`, "g"), "<sub>$1</sub>").replace(/_([A-Za-z0-9]+)/g, "<sub>$1</sub>");
    return s.replace(/[{}]/g, "");
  }
  // KaTeX (app/math.js) upgrades these spans lazily; mathHTML stays as the instant fallback.
  const texAttr = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const texSpan = (tex, display, fallback) => `<span class="tex${display ? " tex-display" : ""}" data-tex="${texAttr(tex.trim())}"${display ? ' data-display="1"' : ""}>${fallback}</span>`;
  function inline(t) {
    const slots = [];
    const keep = (html) => `\u0000${slots.push(html) - 1}\u0000`;
    t = t.replace(/`([^`]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`));
    t = t.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => keep(texSpan(m, false, `<span class="m-inline">${mathHTML(m)}</span>`)));
    t = t.replace(/(^|[^\\$])\$(?!\s)([^$\n]*?[^\s$\\])\$(?!\d)/g, (_, pre, m) => pre + keep(texSpan(m, false, `<span class="m-inline">${mathHTML(m)}</span>`)));
    t = esc(t);
    t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>").replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,;:!?)])/g, "$1<em>$2</em>");
    t = t.replace(/\[([^\]]+)\]\((#\/app\/[^)\s]+|https?:\/\/[^)\s]+)\)/g, (_, label, href) => `<a href="${href}"${href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${label}</a>`);
    return t.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[i]);
  }
  R.md = (src) => {
    const lines = String(src || "").replace(/\r/g, "").split("\n"), out = [];
    let i = 0;
    const isTable = (l) => /^\s*\|.*\|\s*$/.test(l);
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      let m;
      if ((m = line.match(/^```(\w*)/))) {
        const lang = m[1], code = []; i++;
        while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]);
        i++;
        out.push(`<div class="md-code"><div class="md-code-head"><span>${esc(lang || "code")}</span><button type="button" class="md-copy" data-copy-code>${icon("copy")}Copy</button></div><pre tabindex="0" aria-label="${esc(lang || "code")} code, scrollable"><code>${esc(code.join("\n"))}</code></pre></div>`);
        continue;
      }
      if (line.trim().startsWith("$$")) {
        const buf = [line.trim().replace(/^\$\$/, "")];
        if (!/\$\$\s*$/.test(line.trim().slice(2))) { i++; while (i < lines.length && !lines[i].includes("$$")) buf.push(lines[i++]); buf.push((lines[i] || "").replace("$$", "")); }
        else buf[0] = buf[0].replace(/\$\$\s*$/, "");
        i++;
        out.push(`<div class="md-math" role="math">${texSpan(buf.join(" ").trim(), true, mathHTML(buf.join(" ").trim()))}</div>`);
        continue;
      }
      if ((m = line.match(/^(#{1,4})\s+(.*)/))) { const lvl = Math.max(2, Math.min(4, m[1].length)); out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`); i++; continue; }
      if (isTable(line) && isTable(lines[i + 1] || "") && /^[\s|:-]+$/.test(lines[i + 1])) {
        const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        const headRow = cells(line); i += 2; const rows = [];
        while (i < lines.length && isTable(lines[i])) rows.push(cells(lines[i++]));
        out.push(`<div class="md-table" tabindex="0" role="region" aria-label="Table, scrollable"><table><thead><tr>${headRow.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
        continue;
      }
      if (isTable(line)) { out.push(`<p>${inline(line)}</p>`); i++; continue; }
      if (line.startsWith(">!")) { // reveal-on-tap answer (used by quizzes)
        out.push(`<details class="md-reveal"><summary>Show answer</summary><div>${inline(line.slice(2).trim())}</div></details>`); i++; continue;
      }
      if (line.startsWith(">")) {
        const buf = []; while (i < lines.length && lines[i].startsWith(">") && !lines[i].startsWith(">!")) buf.push(lines[i++].replace(/^>\s?/, ""));
        out.push(`<aside class="md-callout">${icon("bulb")}<div>${buf.map((b) => `<p>${inline(b)}</p>`).join("")}</div></aside>`);
        continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
        const ordered = /^\s*\d+\./.test(line), items = [];
        while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
          let item = lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""), extra = "";
          while (i < lines.length && lines[i].startsWith(">!")) { extra += `<details class="md-reveal"><summary>Show answer</summary><div>${inline(lines[i].slice(2).trim())}</div></details>`; i++; }
          items.push(`<li>${inline(item)}${extra}</li>`);
        }
        out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
        continue;
      }
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>|\$\$|\s*([-*]|\d+\.)\s)/.test(lines[i]) && !isTable(lines[i])) para.push(lines[i++]);
      out.push(`<p>${inline(para.join(" "))}</p>`);
    }
    return out.join("");
  };

  /* ======================= Local answer engine ======================= */
  const STOP = new Set("the a an and or of to in on for is are was were be by with as at it this that from what why how when which who does do can could would should about into your you me my i we our their there than then so if not no yes give explain quiz summarize summarise example worked help understand mistakes wrong keep getting simply topic".split(" "));
  const words = (t) => (t.toLowerCase().match(/[a-zα-ω₀-₉²³⁰-⁹]+/gi) || []).filter((w) => w.length > 2 && !STOP.has(w));
  const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  function activeModule(subjectId) { const s = R.subject(subjectId); return s ? R.moduleStatus(s).find((m) => m.status === "active") || s.modules?.[0] : null; }
  function resolveTopic(prompt, subjectId) {
    const p = prompt.toLowerCase();
    const mods = R.subjects().flatMap((s) => (s.modules || []).map((m) => ({ ...m, subject: s.id })));
    const hit = mods.filter((m) => m.subject === subjectId).concat(mods).find((m) => p.includes(m.name.toLowerCase()) || words(m.name).some((w) => w.length > 5 && p.includes(w)));
    const mod = hit || activeModule(subjectId);
    return { mod, name: mod?.name || R.subject(subjectId)?.name || "your topic" };
  }
  const intentOf = (p) => /\b(quiz|test me|question me)\b/i.test(p) ? "quiz" : /summar|key points|recap|overview/i.test(p) ? "summary" : /mistake|wrong|weak|struggl/i.test(p) ? "mistakes" : /example/i.test(p) ? "example" : "explain";
  const NOTICE = "> **AI provider not connected.** I can't write new explanations yet, so this answer is built from your own flashcards and vault.";
  function composeAnswer(prompt, subjectId) {
    const intent = intentOf(prompt), { mod, name } = resolveTopic(prompt, subjectId), subj = R.subject(subjectId) || { name: "your studies" };
    const modCards = R.cards().filter((c) => c.module === mod?.id);
    const found = R.searchKnowledge(prompt, subjectId);
    const follow = [`Quiz me on ${name}`, `Summarize ${name}`, `What do I keep getting wrong in ${subj.name}?`];
    if (intent === "quiz") {
      const pick = shuffle(modCards.length ? modCards : R.cards(subjectId)).slice(0, 3);
      if (!pick.length) return { md: `I couldn't find any flashcards for **${name}** yet. [Add some cards](#/app/subjects/${subjectId}) and I'll quiz you on them.`, follow };
      return { kind: "quiz", follow: [`Quiz me on ${name}`, `Summarize ${name}`, `Explain ${name}`],
        md: `### Quick quiz · ${name}\nTry to answer each one from memory before you reveal it. Retrieval is what makes it stick.\n\n${pick.map((c) => `1. ${c.front}\n>!${c.back}`).join("\n")}\n\nWant these scheduled properly? [Review ${name}](#/app/flashcards?module=${mod.id}) and rate each card.\n\n_Built from your flashcards, no AI needed._` };
    }
    if (intent === "summary") {
      if (!modCards.length) return { md: `${NOTICE}\n\nThere are no cards for **${name}** to summarise yet.`, follow };
      const vault = R.vaultItems().filter((v) => v.subject === subjectId);
      return { kind: "summary", follow,
        md: `### ${name} in ${modCards.length} points\n${modCards.map((c) => `- **${c.front.replace(/\?$/, "")}**: ${c.back}`).join("\n")}\n${vault.length ? `\n#### Saved in your vault\n| Item | Detail |\n|---|---|\n${vault.map((v) => `| ${v.title} | ${v.detail.replace(/\|/g, "/")} |`).join("\n")}\n` : ""}\nMastery so far: **${R.pct(R.moduleMastery(mod.id))}**.\n\n_Built from your flashcards and vault, no AI needed._` };
    }
    if (intent === "mistakes") {
      const weak = R.weakTopics().filter((w) => w.module.subject.id === subjectId).slice(0, 3);
      if (!weak.length) return { md: `### No pattern of mistakes yet\nI look at your review ratings and practice answers in **${subj.name}**. There isn't enough history to spot a weak topic. Do a [review session](#/app/flashcards?subject=${subjectId}) or a [practice quiz](#/app/practice) and ask me again.`, follow };
      return { kind: "mistakes", follow: weak.map((w) => `Quiz me on ${w.module.name}`).concat(`Summarize ${weak[0].module.name}`),
        md: `### Where you're losing marks in ${subj.name}\n| Topic | Missed | Attempts |\n|---|---|---|\n${weak.map((w) => `| ${w.module.name} | ${w.errors} | ${w.attempts} |`).join("\n")}\n\n**Start with ${weak[0].module.name}.** Short, frequent reviews on it will pay off faster than anything else right now.\n\n- [Review ${weak[0].module.name}](#/app/flashcards?module=${weak[0].module.id})\n- [Open the Weakness Detector](#/app/weakness)\n\n_From your review ratings and practice answers._` };
    }
    // explain / worked example: honest about the missing provider, then show the student's own material.
    const pool = found.length ? found : modCards.slice(0, 3).map((c) => ({ kind: "Flashcard", title: c.front, body: c.back }));
    if (!pool.length) return { md: `${NOTICE}\n\nI couldn't find anything about that in your flashcards or vault. Try different keywords, or save what you learn to your [Knowledge Vault](#/app/vault).`, follow };
    return { kind: "sources", follow,
      md: `${NOTICE}\n\n### What your materials say about ${found.length ? "this" : name}\n${pool.map((d) => `- **${d.title}**\n  ${d.body}`).join("\n").replace(/\n  /g, " ")}\n\n${intent === "example" ? "Worked examples need the AI provider. Meanwhile, try the practice questions for this topic." : "Try explaining it back in your own words. That's the fastest way to find gaps."}\n\n- [Explain it back to me](#/app/tutor/explain?topic=${encodeURIComponent(name)})\n- [Practise ${name}](#/app/practice)` };
  }

  /* ======================= TutorWorkspace ======================= */
  const HISTORY_KEY = "recalro-tutor-history";
  const historyOpen = () => { try { return localStorage.getItem(HISTORY_KEY) !== "closed"; } catch { return true; } };
  const setHistoryOpen = (v) => { try { localStorage.setItem(HISTORY_KEY, v ? "open" : "closed"); } catch { /* storage unavailable */ } };

  R.page("tutor", {
    title: "AI Tutor",
    crumb: (ctx) => (ctx.sub[0] === "explain" ? "Explain it to me" : null),
    render(view, ctx) { view.classList.add("view-tutor"); return TutorWorkspace(view, ctx); },
  });

  function TutorWorkspace(view, ctx) {
    const st = R.state, mode = ctx.sub[0] === "explain" ? "explain" : "chat";
    let chat = mode === "chat" && !ctx.query.new ? st.chats.find((c) => c.id === ctx.query.chat) || null : null;
    let subject = ctx.query.subject || chat?.subject || R.subjects()[0]?.id || "";
    if (!R.subject(subject)) subject = R.subjects()[0]?.id || "";
    let streaming = null, request = null, disposed = false, attachment = null, learningMode = "ask", voiceSession = false, voiceConnecting = false, voiceScreen = null;
    let voicePeer = null, voiceChannel = null, voiceStream = null, voiceAudio = null, voiceAudioBlocked = false;
    let geminiSocket = null, geminiAudio = null, geminiProcessor = null, geminiPlaybackTime = 0, geminiSources = new Set(), geminiUserText = "", geminiAssistantText = "", geminiGeneration = 0;
    let voiceLevelContext = null, voiceLevelAnalyser = null, voiceLevelFrame = 0, voiceMicMuted = false;
    let pendingVoiceUser = null, pendingVoiceAssistantText = "", voiceUsageTotals = emptyVoiceUsage(), voiceUsageSending = false;
    const shell = R.$("#shell");
    const syncTutorNavigation = () => shell?.classList.toggle("hide-tutor-nav", !!st.settings.hideTutorNavigation);
    syncTutorNavigation();

    view.innerHTML = `
      <div class="tw ${historyOpen() ? "" : "is-history-closed"}" data-mode="${mode}">
        <aside class="tw-history" aria-label="Conversation history"></aside>
        <section class="tw-main">
          <header class="tw-head">
            <button type="button" class="icon-btn tw-hist-btn" data-history aria-label="Conversation history" data-tip="Chats">${icon("menu")}</button>
            <button type="button" class="tw-subject" data-subject aria-haspopup="dialog"></button>
            <span class="tw-status" data-tip="AI Tutor connection status"><span>AI Tutor</span></span>
            <button type="button" class="icon-btn" data-newchat aria-label="New chat" data-tip="New chat">${icon("edit")}</button>
            <button type="button" class="icon-btn" data-more aria-label="Tutor options" data-tip="More">${icon("more")}</button>
          </header>
          <div class="tw-body"></div>
        </section>
      </div>`;
    const root = R.$(".tw", view), body = R.$(".tw-body", view);
    const drawSubject = () => { const s = R.subject(subject), button = R.$("[data-subject]", view); button.innerHTML = s ? `${ui.subjectDot(subject)}<span class="tw-subject-label"><b>Recalro AI</b><small>${esc(s.name)}</small></span>${icon("chevron-down")}` : `<span class="tw-subject-label"><b>Recalro AI</b><small>General learning</small></span>${icon("chevron-down")}`; button.setAttribute("aria-label", s ? `Subject: ${s.name}. Change subject` : "Choose a subject"); };
    drawSubject();

    /* ---------- SubjectSelector ---------- */
    const chooseSubject = () => {
      if (!R.subjects().length) { R.go("subjects?new=1"); return; }
      return R.picker({ title: "Which subject are we studying?", value: subject,
      options: R.subjects().map((s) => ({ value: s.id, label: s.name, dot: s.id, sub: `${(s.modules || []).length} modules · ${R.cards(s.id).length} cards · ${R.pct(R.subjectMastery(s.id))} mastered` })),
      onSelect(v) { subject = v; if (chat) { chat.subject = v; R.save(); } drawSubject(); if (mode === "chat") { if (!chat?.messages.length) drawThread(); composer?.setPlaceholder(); } else explainWs?.reset(); R.$("[data-subject]", view).focus(); } });
    };

    /* ---------- ConversationHistory ---------- */
    const bucket = (iso) => { const d = (R.startOfDay() - R.startOfDay(new Date(iso))) / 86400000; return d <= 0 ? "Today" : d <= 7 ? "Previous 7 days" : "Older"; };
    let showArchived=false;
    const chatTitle=c=>String(c.title||"").trim().replace(/^[\s.!?]+$/,"")||"Untitled conversation";
    function historyMarkup(q=""){
      const query=q.trim().toLowerCase();
      const list=[...st.chats].filter(c=>!!c.archived===showArchived).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||String(b.updatedAt||"").localeCompare(String(a.updatedAt||""))).filter(c=>!query||[chatTitle(c),R.subject(c.subject)?.name,...(c.messages||[]).map(m=>m.text||m.md||"")].join(" ").toLowerCase().includes(query));
      let last="";
      return list.length?list.map(c=>{const group=c.pinned&&!showArchived?"Pinned":bucket(c.updatedAt),heading=group!==last?'<p class="tw-hgroup">'+esc(group)+'</p>':"";last=group;const active=chat?.id===c.id;
      return heading+'<div class="tw-hrow '+(active?"is-active":"")+'"><a href="#/app/tutor?chat='+encodeURIComponent(c.id)+'" '+(active?'aria-current="page"':'')+'>'+icon(c.pinned?"bookmark":"message")+'<span class="tw-htitle"><b>'+esc(chatTitle(c))+'</b>'+(R.subject(c.subject)?'<small>'+esc(R.subject(c.subject).name)+'</small>':"")+'</span></a><button type="button" class="icon-btn sm" data-chat-menu="'+esc(c.id)+'" aria-label="Manage '+esc(chatTitle(c))+'">'+icon("more")+'</button></div>';}).join(""):'<p class="tw-hempty">'+(query?"No matching conversations.":showArchived?"No archived conversations.":"Your conversations will appear here.")+'</p>';
    }
    const historyPanel=()=>'<div class="tw-hhead"><div class="tw-hbrand"><img src="/assets/recalro-mark-2026.png" alt=""><b>Recalro AI</b></div><button type="button" class="btn btn-primary btn-block" data-newchat>'+icon("edit")+'<span>New conversation</span></button><div class="tw-hsearch">'+icon("search")+'<input type="search" placeholder="Search conversations" aria-label="Search conversations" data-hsearch></div><div class="tw-hfilters"><button type="button" data-harchive="false" aria-pressed="'+!showArchived+'">Recent</button><button type="button" data-harchive="true" aria-pressed="'+showArchived+'">Archived</button></div></div><nav class="tw-hlist" aria-label="Conversations">'+historyMarkup()+'</nav><div class="tw-hfooter"><a href="#/app/profile">'+ui.avatar(32)+'<span><b>'+esc(R.displayName())+'</b><small>My learning profile</small></span>'+icon("chevron-right")+'</a></div>';
    const updateHistory=(h)=>{if(!h)return;const q=h.querySelector("[data-hsearch]")?.value||"";const list=h.querySelector(".tw-hlist");if(list)list.innerHTML=historyMarkup(q);h.querySelectorAll("[data-harchive]").forEach(b=>b.setAttribute("aria-pressed",String((b.dataset.harchive==="true")===showArchived)));};
    const drawHistory=()=>{const h=R.$(".tw-history",view);if(!h.firstChild)h.innerHTML=historyPanel();updateHistory(h);document.querySelectorAll(".tw-history-sheet[open]").forEach(updateHistory);};
    async function deleteChat(id,anchor){const c=st.chats.find(x=>x.id===id);if(!c)return;
      const ok=await R.confirm({title:"Delete this conversation?",body:'“'+esc(chatTitle(c))+'” will be removed from your chat history when saved.',confirmLabel:"Delete",tone:"danger"});
      if(!ok){anchor?.focus();return;}if(chat?.id===id){stopStream();chat=null;R.replaceRoute("tutor?new=1");if(mode==="chat")drawThread();}
      st.chats=st.chats.filter(x=>x.id!==id);R.save();drawHistory();R.toast("Conversation deleted.",{icon:"trash"});
    }
    function manageChat(id,anchor){const c=st.chats.find(x=>x.id===id);if(!c)return;
      R.sheet({title:"Conversation options",body:'<div class="tw-more-menu"><button class="menu-item" data-chat-action="rename">'+icon("edit")+' Rename</button><button class="menu-item" data-chat-action="pin">'+icon("bookmark")+' '+(c.pinned?"Unpin":"Pin conversation")+'</button><button class="menu-item" data-chat-action="archive">'+icon("archive")+' '+(c.archived?"Restore to recent":"Archive")+'</button><button class="menu-item" data-chat-action="delete">'+icon("trash")+' Delete</button></div>',onOpen(d,close){d.addEventListener("click",e=>{const b=e.target.closest("[data-chat-action]");if(!b)return;close();const action=b.dataset.chatAction;
      if(action==="rename"){R.formDialog({title:"Rename conversation",fields:[{name:"title",label:"Conversation title",required:true,maxLength:100,value:chatTitle(c)}],submitLabel:"Save",onSubmit:v=>{if(!v.title.trim())return;c.title=v.title.trim().slice(0,100);R.save();drawHistory();}});return;}
      if(action==="delete"){deleteChat(id,anchor);return;}
      if(action==="pin")c.pinned=!c.pinned;if(action==="archive"){c.archived=!c.archived;if(c.archived)c.pinned=false;}R.save();drawHistory();});}});
    }
    const openHistorySheet=()=>R.sheet({title:"Conversations",variant:"full",body:historyPanel(),cls:"tw-history-sheet",onOpen(d,close){
      d.addEventListener("input",e=>{if(e.target.matches("[data-hsearch]"))updateHistory(d);});
      d.addEventListener("click",e=>{if(e.target.closest("a"))close();if(e.target.closest("[data-newchat]")){close();newChat();}const a=e.target.closest("[data-harchive]");if(a){showArchived=a.dataset.harchive==="true";drawHistory();}const b=e.target.closest("[data-chat-menu]");if(b)manageChat(b.dataset.chatMenu,b);});
    }});
    const openMoreMenu = () => R.sheet({ title: "Tutor options", body: `<nav class="tw-more-menu" aria-label="Tutor options">
      <a class="menu-item" href="#/app/tutor">${icon("sparkles")}<span>Chat</span></a>
      <a class="menu-item" href="#/app/tutor/explain">${icon("quote")}<span>Explain it to me</span></a>
      <button type="button" class="menu-item" data-change-subject>${icon("book")}<span>Change subject</span>${icon("chevron-right", "menu-go")}</button>
      <label class="tw-setting-row"><span><b>Hide workspace navigation</b><small>Give the tutor more room while you study.</small></span><input type="checkbox" data-hide-navigation ${st.settings.hideTutorNavigation ? "checked" : ""}></label>
      <label class="tw-learning-mode"><span>Learning mode</span><select aria-label="Learning mode" data-learning-mode><option value="ask">Ask anything</option><option value="simple">Explain simply</option><option value="notes">Study my notes</option><option value="summary">Summarize</option><option value="quiz">Quiz me</option><option value="steps">Step-by-step</option></select></label>
    </nav>`, cls: "tw-options-sheet", onOpen(d, close) {
      const select = d.querySelector("[data-learning-mode]"); if (select) select.value = learningMode;
      d.addEventListener("click", (e) => {
        if (e.target.closest("a")) close();
        if (e.target.closest("[data-change-subject]")) { close(); chooseSubject(); }
      });
      d.querySelector("[data-hide-navigation]")?.addEventListener("change", (e) => {
        st.settings.hideTutorNavigation = e.target.checked; R.save(); syncTutorNavigation();
      });
      select?.addEventListener("change", () => { learningMode = select.value; composer?.setMode(learningMode); });
    } });

    /* ---------- Shared head actions ---------- */
    function newChat() {
      if (mode !== "chat") { R.go(`tutor?new=1&subject=${subject}`); return; }
      stopStream(); attachment=null; composer.clear(); chat = null; R.replaceRoute("tutor?new=1"); drawHistory(); drawThread(); if(!phone())composer.focus();
    }
    view.addEventListener("click", (e) => {
      if (e.target.closest("[data-subject]")) chooseSubject();
      if (e.target.closest("[data-newchat]")) newChat();
      if (e.target.closest("[data-more]")) openMoreMenu();
      if (e.target.closest("[data-history]")) {
        if (phone()) openHistorySheet();
        else { const closed = root.classList.toggle("is-history-closed"); setHistoryOpen(!closed); }
      }
      const manage=e.target.closest(".tw-history [data-chat-menu]");if(manage)manageChat(manage.dataset.chatMenu,manage);
      const archive=e.target.closest(".tw-history [data-harchive]");if(archive){showArchived=archive.dataset.harchive==="true";drawHistory();}
    });
    view.addEventListener("input", (e) => { if (e.target.matches(".tw-history [data-hsearch]")) drawHistory(); });
    drawHistory();

    if (mode === "explain") {
      if (!subject) { body.innerHTML = ui.empty({ icon: "book", title: "Add a subject to get started", body: "Your tutor is ready. Create a subject to organise explanations and study notes.", action: ui.btn("Add your first subject", { tone: "primary", icon: "plus", attrs: "data-add-subject" }) }); body.addEventListener("click", (e) => { if (e.target.closest("[data-add-subject]")) R.go("subjects?new=1"); }); return () => {}; }
      explainWs = ExplainItWorkspace(body, { getSubject: () => subject, topic: ctx.query.topic }); return () => {};
    }

    /* ---------- Conversation ---------- */
    body.innerHTML = `<div class="tw-scroll" id="twScroll"><div class="tw-thread" id="twThread" aria-live="polite"></div></div><div class="tw-dock"><div class="tw-follow" id="twFollow"></div><div class="tw-composer" id="twComposer"></div></div>`;
    const scroller = R.$("#twScroll", view), thread = R.$("#twThread", view), follow = R.$("#twFollow", view);
    const nearBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    const toBottom = (force) => { if (force || nearBottom()) scroller.scrollTop = scroller.scrollHeight; };

    /* SuggestedPrompts (empty state) */
    function emptyState() {
      const hasSubject = !!R.subject(subject), s = R.subject(subject) || { name: "your studies" }, mod = activeModule(subject), topic = mod?.name || s.name;
      const weak = hasSubject && R.weakTopics().find((w) => w.module.subject.id === subject);
      const starters = hasSubject ? [
        { ic: "bulb", t: "Explain a difficult concept", p: `Explain ${weak ? weak.module.name : topic}`, sub: weak ? `You've missed ${weak.module.name} ${R.plural(weak.errors, "time")}` : topic },
        { ic: "sigma", t: "Give me a worked example", p: `Give me a worked example on ${topic}`, sub: topic },
        { ic: "zap", t: "Quiz me on this subject", p: `Quiz me on ${topic}`, sub: `${R.cards().filter((c) => c.module === mod?.id).length} cards available` },
        { ic: "file", t: "Summarize a topic", p: `Summarize ${topic}`, sub: topic },
      ] : [
        { ic: "bulb", t: "Understand a concept", p: "Explain a topic in a simple way", sub: "Ask about anything you're learning" },
        { ic: "sigma", t: "Work through a problem", p: "Help me solve a problem step by step", sub: "Share the question you're working on" },
        { ic: "file", t: "Study with my notes", p: "Help me study the notes I attach", sub: "Attach a file with the + button" },
      ];
      return `<div class="tw-empty">
        <div class="tw-orb" aria-hidden="true">${icon("sparkles")}</div>
        <h1>What are we studying today?</h1>
        <p>Understand more. Learn at your own pace.</p>
        <div class="tw-starters">${starters.map((x, i) => `<button type="button" class="tw-starter" data-send="${esc(x.p)}" style="--i:${i}"><span class="tw-st-ic">${icon(x.ic)}</span><span><b>${x.t.replace("a difficult concept","a concept").replace("Give me a worked example","Worked example").replace("Quiz me on this subject","Test my knowledge").replace("Summarize a topic","Summarize notes")}</b></span></button>`).join("")}</div>

      </div>`;
    }

    /* ChatMessage + MessageActions */
    function messageHTML(m, idx, isLast, revealInteraction=true) {
      if (m.role === "user") return `<div class="tw-msg tw-user" data-idx="${idx}"><div class="tw-bubble">${m.image ? `<img src="${m.image}" alt="Attached image" class="tw-img">` : m.imageName ? `<span class="pill pill-neutral">${icon("image")}${esc(m.imageName)}</span>` : ""}${m.text ? `<p>${esc(m.text).replace(/\n/g, "<br>")}</p>` : ""}</div></div>`;
      if (m.error) return `<div class="tw-msg tw-ai is-error" data-idx="${idx}"><div class="tw-ai-body"><p>${esc(m.errorMessage || "That answer didn't come through. Please try again.")}</p><button type="button" class="btn btn-soft btn-sm" data-retry>${icon("refresh")}<span>Retry</span></button></div></div>`;
      const content = m.md != null ? (m.stopped != null ? stoppedHTML(m) : R.md(m.md)) : m.html || esc(m.text || "");
      return `<div class="tw-msg tw-ai" data-idx="${idx}"><div class="tw-ai-body"><div class="tw-md">${content}</div>${revealInteraction&&m.stopped==null&&m.interaction?R.tutorInteractionMarkup(m,idx):""}
        ${m.stopped != null ? `<p class="tw-stopped">${icon("stop")}Response stopped. <button type="button" class="link-btn" data-continue>Continue</button></p>` : m.interrupted ? `<p class="tw-stopped">${icon("stop")}${m.interrupted==="stopped"?"Response stopped.":"Response interrupted."} <button type="button" class="link-btn" data-send="Continue from where you stopped.">Continue</button></p>` : ""}
        <div class="tw-actions" role="group" aria-label="Response actions">
          <button type="button" class="tw-act" data-copy aria-label="Copy response" data-tip="Copy">${icon("copy")}</button>
          <button type="button" class="tw-act" data-speak aria-label="Read response aloud" data-tip="Read aloud">${icon("volume")}</button>
          ${saveLessonBtn(idx)}
          ${isLast ? `<button type="button" class="tw-act" data-regen aria-label="Regenerate response" data-tip="Regenerate">${icon("refresh")}</button>` : ""}
          <button type="button" class="tw-act ${m.feedback === "up" ? "is-on" : ""}" data-fb="up" aria-pressed="${m.feedback === "up"}" aria-label="Helpful" data-tip="Helpful">${thumb(true)}</button>
          <button type="button" class="tw-act ${m.feedback === "down" ? "is-on" : ""}" data-fb="down" aria-pressed="${m.feedback === "down"}" aria-label="Not helpful" data-tip="Not helpful">${thumb(false)}</button>
        </div></div></div>`;
    }
    /* "Save as lesson": turns the conversation up to this answer into a private, resumable AI lesson.
       One request per answer: a second click opens the saved lesson instead of asking the AI again. */
    function saveLessonBtn(idx) {
      if (!R.learn?.engine?.savedFrom || !chat?.id) return "";
      const saved = R.learn.engine.savedFrom(chat.id, idx);
      return `<button type="button" class="tw-act tw-act-text" data-save-lesson aria-label="${saved ? "Open the lesson saved from this answer" : "Save this conversation as an interactive lesson"}" data-tip="${saved ? "Open lesson" : "Save as lesson"}">${icon(saved ? "check-circle" : "book")}<span>${saved ? "Open lesson" : "Save as lesson"}</span></button>`;
    }
    const savingLesson = new Set();
    async function saveAsLesson(idx, btn) {
      const eng = R.learn.engine, key = `${chat.id}:${idx}`, done = eng.savedFrom(chat.id, idx);
      if (done) return R.go(`learn/ai/${done.id}`);
      if (savingLesson.has(key) || streaming || request) return;
      const msgs = chat.messages.slice(0, idx + 1).filter((x) => !x.error && (x.role === "user" || x.role === "assistant"));
      const asked = [...msgs].reverse().find((x) => x.role === "user")?.text || chat.title || "";
      const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), title = chat.title && chat.title !== "New chat" ? chat.title : "";
      const topic = (title && !norm(asked).startsWith(norm(title).slice(0, 40)) && !norm(title).startsWith(norm(asked).slice(0, 40)) ? `${title}: ${asked}` : asked || title).replace(/\s+/g, " ").trim().slice(0, 300);
      if (topic.length < 2) return R.toast("Ask a question first, then save the answer as a lesson.", { icon: "info" });
      const ok = await R.confirm({ title: "Save as a lesson?", body: "Recalro AI will turn this conversation into an interactive lesson with learning objectives, worked examples, quick checks, practice, a mastery check and flashcards. It's saved privately to your account so you can resume it later.<br><br>This uses <b>one</b> of your daily Recalro AI requests. The lesson is AI-generated and not reviewed by an academic.", confirmLabel: "Build my lesson" });
      if (!ok) return;
      savingLesson.add(key);
      const label = btn?.querySelector("span"); if (btn) { btn.disabled = true; btn.classList.add("is-loading"); if (label) label.textContent = "Building lesson…"; }
      try {
        const context = msgs.map((x) => ({ role: x.role, content: x.role === "assistant" ? (x.md || x.text || "") : (x.text || "") })).filter((x) => x.content.trim()).slice(-12);
        const id = await eng.generateAI(topic, "standard", btn, { context, source: { kind: "tutor", chat: chat.id, upto: idx, savedAt: new Date().toISOString() } });
        R.toast("Lesson saved. Find it under Learn → Your AI lessons.", { icon: "check-circle" });
        R.go(`learn/ai/${id}`);
      } catch (err) {
        R.toast(err.message || "Recalro couldn't build that lesson.", { icon: "info" });
        if (btn?.isConnected) { btn.disabled = false; btn.classList.remove("is-loading"); if (label) label.textContent = "Save as lesson"; }
      } finally { savingLesson.delete(key); }
    }
    const thumb = (up) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" style="${up ? "" : "transform:rotate(180deg)"}"><path d="M7 10v11H4V10h3zm0 0 4-7c1.7 0 2.6 1.3 2.2 3L12.5 10H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 21H7"/></svg>`;
    function drawThread() {
      const msgs = chat?.messages || [];
      let cleaned=false;for(const m of msgs)if(cleanAssistantMessage(m))cleaned=true;if(cleaned)R.save();
      const lastAi = msgs.map((m) => m.role).lastIndexOf("assistant");
      thread.innerHTML = msgs.length ? msgs.map((m, i) => messageHTML(m, i, i === lastAi)).join("") : emptyState();
      root.classList.toggle("is-empty", !msgs.length);
      drawFollow(); toBottom(true);
    }
    function drawFollow() {
      const last = chat?.messages[chat.messages.length - 1];
      follow.innerHTML = last?.role === "assistant" && last.follow?.length && !streaming ? last.follow.slice(0, 3).map((f) => `<button type="button" class="tw-chip" data-send="${esc(f)}">${icon("arrow-up-right")}${esc(f)}</button>`).join("") : "";
    }

    // A stopped answer keeps only the blocks that had arrived; "Continue" shows the rest.
    const stoppedHTML = (m) => { const tmp = document.createElement("div"); tmp.innerHTML = R.md(m.md); return [...tmp.children].slice(0, m.stopped).map((n) => n.outerHTML).join(""); };
    function stopStream() { if(request)request.abort(); if(streaming)streaming.stop=true; }

    async function respond(prompt, replaceIdx) {
      if(request||streaming||disposed||!chat)return;
      const target=chat,controller=new AbortController();request=controller;
      const typing = document.createElement("div");
      typing.className = "tw-msg tw-ai is-typing";
      typing.innerHTML = `<div class="tw-ai-body">${R.reasoningMarkup()}</div>`;
      if (replaceIdx != null) thread.querySelector(`[data-idx="${replaceIdx}"]`)?.replaceWith(typing); else thread.append(typing);
      toBottom(true);
      composer.setStreaming(true);
      let stopReasoning=R.startReasoning(typing);
      let m,partial="",rawPartial="",preview=null;
      const showDelta=delta=>{if(controller.signal.aborted||disposed||chat!==target)return;rawPartial+=delta;partial=tutorFormat.visibleTutorPrefix(rawPartial);if(!partial.trim())return;if(!preview){stopReasoning();typing.classList.remove("is-typing");preview=document.createElement("div");preview.className="tw-md tw-live-draft";typing.querySelector(".tw-ai-body").replaceChildren(preview);}preview.textContent=partial;toBottom();};
      try {
        const messages=chat?.messages||[];const prior=replaceIdx==null?messages.slice(0,-1):messages.slice(0,Math.max(0,replaceIdx-1));
        const history=prior.filter(x=>x.role==="user"||x.role==="assistant").slice(-12).map(x=>{cleanAssistantMessage(x);return {role:x.role,content:x.role==="assistant"?(x.md||x.text||""):(x.text||"")};});
        const subjectName = R.subject(subject)?.name || "General learning";
        const payload = { message: prompt, subject: subjectName, mode: learningMode, history, attachment: attachment?.payload || null,stream:true };
        const headers={"Content-Type":"application/json",...(await apiAuthHeaders())};
        let response,data;
        for(let attempt=0;attempt<2;attempt++){
          response=await fetch("/api/tutor",{signal:controller.signal,method:"POST",headers,body:JSON.stringify(payload)});
          data=await readTutorResponse(response,showDelta);
          // Retry only an explicit admission refusal, which has not consumed provider quota.
          if(attempt===0&&response.status===429&&["AI_REQUEST_IN_PROGRESS","AI_QUEUE_BUSY"].includes(data.code)){
            const delay=Math.min(5000,Math.max(1000,(Number(response.headers.get("Retry-After"))||2)*1000));
            stopReasoning();R.setReasoningText(typing,"Waiting for an available AI connection…");
            await new Promise(resolve=>setTimeout(resolve,delay));if(controller.signal.aborted)throw new DOMException("Aborted","AbortError");R.setReasoningText(typing,"Preparing your request…");stopReasoning=R.startReasoning(typing);continue;
          }
          break;
        }
        if (!response.ok) throw new Error(data.error || "The tutor could not respond. Please try again.");
        m = { role: "assistant", md: data.answer, interaction:data.interaction||null, ...(data.interrupted?{interrupted:"connection"}:{}), follow: data.interrupted?[]:data.follow || [`Give me an example`, `Quiz me on ${subjectName}`, `Explain that more simply`], at: new Date().toISOString() };cleanAssistantMessage(m);
      } catch (err) { if(partial.trim())m={role:"assistant",md:partial.trimEnd(),interrupted:controller.signal.aborted?"stopped":"connection",follow:[],at:new Date().toISOString()};else if(!controller.signal.aborted)m={role:"assistant",error:true,prompt,errorMessage:err.message}; } finally {stopReasoning();if(request===controller)request=null;}
      if(disposed||chat!==target||!m){typing.remove();if(!request&&!streaming)composer.setStreaming(false);return;}
      if (replaceIdx != null) target.messages[replaceIdx] = m; else target.messages.push(m);
      chat.updatedAt = new Date().toISOString(); R.save();
      const idx = chat.messages.indexOf(m);
      // Earlier answers lose their Regenerate button.
      thread.querySelectorAll(".tw-ai [data-regen]").forEach((b) => b.remove());
      // The stream has finished: render validated Markdown and interactive controls once.
      const holder=document.createElement("div");holder.innerHTML=messageHTML(m,idx,true);
      typing.replaceWith(holder.firstElementChild);composer.setStreaming(false);drawFollow();toBottom();drawHistory();
      return m;
    }
    async function send(text) {
      text = (text || "").trim();
      if ((!text && !attachment) || streaming || request || disposed) return;
      if (!chat) { chat = { id: R.uid(), title: (text || "Image question").slice(0, 60), subject, messages: [], updatedAt: new Date().toISOString() }; st.chats.push(chat); R.replaceRoute(`tutor?chat=${chat.id}`); }
      if (!chat.messages.length) thread.innerHTML = "";
      root.classList.remove("is-empty");
      const msg = { role: "user", text, at: new Date().toISOString(), ...(attachment ? { imageName: attachment.name } : {}) };
      chat.messages.push(msg); chat.subject = subject; chat.updatedAt = msg.at; R.save();
      const pendingAttachment = attachment; attachment = null; composer.clear(); follow.innerHTML = "";
      thread.insertAdjacentHTML("beforeend", messageHTML(msg, chat.messages.length - 1));
      R.animate(thread.lastElementChild, [{ opacity: 0, transform: "translateY(10px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 240 });
      R.record({ t: "chat", subject, xp: R.content.xp.chat });
      drawHistory();
      attachment = pendingAttachment;
      const reply = await respond(text || `Please help me understand the attached ${pendingAttachment?.name || "file"}.`);
      attachment = null;
      return reply;
    }

    /* MessageComposer + AttachmentPreview */
    const composer = MessageComposer(R.$("#twComposer", view), {
      placeholder: () => "Ask anything about your subject…",
      onSend: (t) => send(t), onStop: stopStream,
      onAttach: (a) => { attachment = a; }, onUnattach: () => { attachment = null; },
      onModeChange: (m) => { learningMode = m; },
      onVoiceMode: startVoiceMode,
      onVoice: async (blob) => {
        try { composer.setValue(await transcribeAudio(blob)); }
        catch (err) { R.toast(err.message || "Voice transcription failed.", { icon: "info" }); }
      },
    });

    voiceScreen = document.createElement("section");
    voiceScreen.className = "tw-voice-screen"; voiceScreen.hidden = true; voiceScreen.setAttribute("aria-label", "Voice conversation");
    voiceScreen.innerHTML = `<header class="tw-voice-head"><button type="button" class="icon-btn" data-voice-exit aria-label="Close voice chat">${icon("chevron-left")}</button><span>Voice chat</span><button type="button" class="icon-btn" data-voice-options aria-label="Tutor options">${icon("more")}</button></header>
      <div class="tw-voice-stage"><div class="tw-voice-orb" data-voice-orb>${R.voiceVisualizerMarkup()}</div><h1 data-voice-status>Voice chat ready</h1><p data-voice-caption aria-live="polite">Speak naturally. I’ll answer out loud.</p></div>
      <footer class="tw-voice-controls"><button type="button" class="tw-voice-mic" data-voice-toggle aria-label="Mute microphone">${icon("mic")}</button><button type="button" class="tw-voice-end" data-voice-end aria-label="End voice chat">${icon("x")}</button></footer>`;
    root.append(voiceScreen);

    async function transcribeAudio(blob) {
      const b64 = await blobToBase64(blob);
      const response = await fetch("/api/transcribe", { method: "POST", headers: { "Content-Type": "application/json", ...(await apiAuthHeaders()) }, body: JSON.stringify({ audio: b64, mimeType: blob.type || "audio/webm" }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Voice transcription failed.");
      return String(data.text || "").trim();
    }
    function voiceState(state, level = 0, caption) {
      if (!voiceScreen) return;
      const changed = voiceScreen.dataset.state !== state;
      voiceScreen.dataset.state = state;
      const status = voiceScreen.querySelector("[data-voice-status]"), mic = voiceScreen.querySelector("[data-voice-toggle]"), orb = voiceScreen.querySelector("[data-voice-orb]");
      const labels = { idle:"Voice chat ready", connecting: "Starting voice chat…", listening: "Listening…", thinking: "Thinking it through…", speaking: "Recalro is speaking", muted: "Microphone muted", error: "Voice chat couldn't connect" };
      if (changed) status.textContent = labels[state] || "Voice chat";
      if (caption !== undefined) { const cap = voiceScreen.querySelector("[data-voice-caption]"); if (cap.textContent !== caption) cap.textContent = caption; }
      R.updateVoiceVisualizer(orb,state,level);
      if (changed || mic.dataset.muted !== String(voiceMicMuted)) {
        mic.dataset.muted = String(voiceMicMuted);
        mic.disabled = state === "connecting";
        mic.setAttribute("aria-label", state === "error" ? "Retry voice chat" : state === "speaking" && !geminiSocket ? "Interrupt Recalro" : voiceMicMuted ? "Unmute microphone" : "Mute microphone");
        mic.classList.toggle("is-live", state === "listening" && !voiceMicMuted);
        mic.classList.toggle("is-muted", voiceMicMuted);
      }
    }
    function ensureVoiceChat() {
      if (chat) return chat;
      chat = { id:R.uid(), title:"Voice conversation", subject, messages:[], updatedAt:new Date().toISOString() };
      st.chats.push(chat); R.replaceRoute(`tutor?chat=${chat.id}`);
      return chat;
    }
    function addVoiceMessage(role, text) {
      const current = ensureVoiceChat(), value = String(text || "").trim();
      if (!value) return null;
      const msg = { role, text:value, at:new Date().toISOString() };
      current.messages.push(msg); current.updatedAt = msg.at; current.subject = subject;
      if (role === "user" && current.messages.filter((item) => item.role === "user").length === 1) current.title = value.slice(0, 60);
      R.save(); drawHistory(); drawThread();
      if (role === "user") R.record({ t:"chat", subject, xp:R.content.xp.chat });
      return msg;
    }
    function updateVoiceUserTranscript(text) {
      const transcript = String(text || "").trim();
      if (!transcript) return;
      if (!pendingVoiceUser) pendingVoiceUser = addVoiceMessage("user", transcript);
      else {
        pendingVoiceUser.text = transcript; pendingVoiceUser.at = new Date().toISOString();
        if (chat?.messages[0] === pendingVoiceUser) chat.title = transcript.slice(0, 60);
        chat.updatedAt = pendingVoiceUser.at; R.save(); drawHistory(); drawThread();
      }
      pendingVoiceUser = null;
    }
    function saveVoiceAssistantTranscript(text = pendingVoiceAssistantText) {
      const transcript = String(text || "").trim();
      if (transcript) addVoiceMessage("assistant", transcript);
      pendingVoiceAssistantText = "";
    }
    async function flushVoiceUsage() {
      if (voiceUsageSending || !voiceUsageTotals.responses) return;
      const snapshot = voiceUsageTotals;
      voiceUsageTotals = emptyVoiceUsage();
      voiceUsageSending = true;
      let sent = false;
      try {
        const headers = await apiAuthHeaders();
        const response = await fetch("/api/voice-usage", { method:"POST", headers:{ "Content-Type":"application/json", ...headers }, body:JSON.stringify({ usage:snapshot }), keepalive:true });
        if (!response.ok) throw new Error("Voice usage report failed.");
        sent = true;
      } catch {
        for (const key of Object.keys(snapshot)) voiceUsageTotals[key] += snapshot[key];
      } finally {
        voiceUsageSending = false;
        if (sent && voiceUsageTotals.responses && (!voiceSession || document.visibilityState === "hidden")) void flushVoiceUsage();
      }
    }
    function recordVoiceUsage(usage) {
      const counts = readVoiceUsage(usage);
      if (!counts) return;
      for (const key of Object.keys(counts)) voiceUsageTotals[key] += counts[key];
      if (voiceUsageTotals.responses >= 5) void flushVoiceUsage();
    }
    const flushVoiceUsageOnPageHide = () => { void flushVoiceUsage(); };
    window.addEventListener("pagehide", flushVoiceUsageOnPageHide);
    function handleRealtimeEvent(event) {
      if (!voiceSession || !event?.type) return;
      if (event.type === "session.created" || event.type === "session.updated") {
        voiceConnecting = false; voiceState("listening", 0, "Speak naturally. Recalro will answer out loud.");
      } else if (event.type === "input_audio_buffer.speech_started") {
        voiceState("listening", 0, "I'm listening.");
      } else if (event.type === "input_audio_buffer.speech_stopped") {
        if (pendingVoiceAssistantText) saveVoiceAssistantTranscript();
        pendingVoiceUser = addVoiceMessage("user", "Voice message…");
        voiceState("thinking", 0, "Let me think that through.");
      } else if (event.type === "conversation.item.input_audio_transcription.completed") {
        updateVoiceUserTranscript(event.transcript);
      } else if (event.type === "response.created") {
        voiceState("thinking", 0, "Working on a clear answer.");
      } else if (event.type === "output_audio_buffer.started") {
        voiceState("speaking", .35, pendingVoiceAssistantText || "Recalro is answering.");
      } else if (event.type === "response.output_audio_transcript.delta") {
        pendingVoiceAssistantText += event.delta || "";
        voiceState("speaking", .65, pendingVoiceAssistantText.slice(-280) || "Recalro is answering.");
      } else if (event.type === "response.output_audio_transcript.done") {
        if (event.transcript) pendingVoiceAssistantText = event.transcript;
        if (pendingVoiceAssistantText) saveVoiceAssistantTranscript();
      } else if (event.type === "output_audio_buffer.stopped") {
        if (pendingVoiceAssistantText) saveVoiceAssistantTranscript();
        voiceState("listening", 0, "Your turn. I'm listening.");
      } else if (event.type === "response.done") {
        recordVoiceUsage(event.response?.usage);
        if (event.response?.status === "failed") voiceState("error", 0, event.response?.status_details?.error?.message || "The voice response failed. Tap the mic to try again.");
        else if (voiceScreen.dataset.state !== "speaking") voiceState("listening", 0, "Your turn. I'm listening.");
      } else if (event.type === "error") {
        const message = event.error?.message || "The voice connection returned an error.";
        voiceState("error", 0, message); R.toast(message, { icon:"info" });
      }
    }
    function startVoiceLevelMeter() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass || !voiceStream) return;
      try {
        voiceLevelContext = new AudioContextClass(); voiceLevelAnalyser = voiceLevelContext.createAnalyser(); voiceLevelAnalyser.fftSize = 256;
        voiceLevelContext.createMediaStreamSource(voiceStream).connect(voiceLevelAnalyser);
        const samples = new Uint8Array(voiceLevelAnalyser.fftSize);
        const sample = () => {
          if (!voiceLevelAnalyser || !voiceSession) return;
          voiceLevelAnalyser.getByteTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length);
          if (!voiceMicMuted && voiceScreen.dataset.state === "listening") R.updateVoiceVisualizer(voiceScreen.querySelector("[data-voice-orb]"),"listening",Math.min(1,rms*5));
          voiceLevelFrame = requestAnimationFrame(sample);
        };
        void voiceLevelContext.resume().then(() => { voiceLevelFrame = requestAnimationFrame(sample); }).catch(() => {});
      } catch { voiceLevelAnalyser = null; }
    }
    function stopVoiceTransport() {
      geminiGeneration++;
      if (geminiUserText.trim()) addVoiceMessage("user", geminiUserText);
      if (geminiAssistantText.trim()) addVoiceMessage("assistant", geminiAssistantText);
      geminiUserText = ""; geminiAssistantText = "";
      if (geminiSocket) { geminiSocket.onclose = null; geminiSocket.close(); geminiSocket = null; }
      if (geminiProcessor) { geminiProcessor.disconnect(); geminiProcessor = null; }
      geminiSources.forEach((source) => { try { source.stop(); } catch {} }); geminiSources.clear();
      if (geminiAudio && geminiAudio.state !== "closed") geminiAudio.close().catch(() => {});
      geminiAudio = null; geminiPlaybackTime = 0;
      cancelAnimationFrame(voiceLevelFrame); voiceLevelFrame = 0;
      if (voiceLevelContext && voiceLevelContext.state !== "closed") voiceLevelContext.close().catch(() => {});
      voiceLevelContext = null; voiceLevelAnalyser = null;
      voiceChannel?.close(); voiceChannel = null;
      voicePeer?.close(); voicePeer = null;
      voiceStream?.getTracks().forEach((track) => track.stop()); voiceStream = null;
      if (voiceAudio) { voiceAudio.pause(); voiceAudio.srcObject = null; voiceAudio.remove(); voiceAudio = null; }
      voiceAudioBlocked = false; voiceConnecting = false;
    }
    async function startVoiceMode() {
      return startGeminiVoiceMode();
    }
    async function startGeminiVoiceMode() {
      if (voiceConnecting) return;
      stopVoiceTransport();
      const generation = geminiGeneration;
      voiceConnecting = true; voiceSession = true; voiceMicMuted = false;
      voiceScreen.hidden = false; root.classList.add("is-voice"); R.setFocusMode(true);
      voiceState("connecting", 0, "Connecting securely to your tutor…");
      try {
        if (!navigator.mediaDevices?.getUserMedia || !window.WebSocket) throw new Error("Live voice requires a supported browser on HTTPS or localhost.");
        const stream = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true, autoGainControl:true } });
        if (!voiceSession || generation !== geminiGeneration) { stream.getTracks().forEach(track => track.stop()); return; }
        voiceStream = stream;
        const history = (chat?.messages || []).filter(message => ["user", "assistant"].includes(message.role)).slice(-20).map(message => ({ role:message.role, content:String(message.text || message.md || "").slice(0,2000) }));
        const response = await fetch("/api/gemini-voice", { method:"POST", headers:{ "Content-Type":"application/json", ...(await apiAuthHeaders()) }, body:JSON.stringify({ subject:R.subject(subject)?.name || "general learning", history }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Voice chat could not connect.");
        if (!voiceSession || generation !== geminiGeneration) return;
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        geminiAudio = new AudioContextClass(); await geminiAudio.resume();
        if (!voiceSession || generation !== geminiGeneration) return;
        let lastMicSpeech=0,heardMicSpeech=false;
        const playbackMeter=geminiAudio.createAnalyser();playbackMeter.fftSize=256;playbackMeter.connect(geminiAudio.destination);
        const outputSamples=new Uint8Array(playbackMeter.fftSize);const outputTick=()=>{if(!voiceSession||generation!==geminiGeneration)return;if(geminiSources.size&&geminiPlaybackTime>geminiAudio.currentTime){playbackMeter.getByteTimeDomainData(outputSamples);const rms=Math.sqrt(outputSamples.reduce((sum,v)=>sum+((v-128)/128)**2,0)/outputSamples.length);if(!["error","connecting"].includes(voiceScreen.dataset.state))voiceState("speaking",Math.min(1,rms*5));}requestAnimationFrame(outputTick);};requestAnimationFrame(outputTick);
        geminiSocket = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(data.token)}`);
        const socket = geminiSocket;
        socket.onopen = () => socket.send(JSON.stringify({ setup:{ model:`models/${data.model}` } }));
        socket.onmessage = async (event) => {
          if (generation !== geminiGeneration) return;
          let message;
          try { message = JSON.parse(typeof event.data === "string" ? event.data : await event.data.text()); } catch { return; }
          if (!voiceSession || generation !== geminiGeneration) return;
          if (message.setupComplete) {
            const input = geminiAudio.createMediaStreamSource(voiceStream);
            geminiProcessor = geminiAudio.createScriptProcessor(4096, 1, 1);
            input.connect(geminiProcessor); geminiProcessor.connect(geminiAudio.destination);
            geminiProcessor.onaudioprocess = (audioEvent) => {
              if (socket.readyState !== WebSocket.OPEN || voiceMicMuted) return;
              const inputSamples = audioEvent.inputBuffer.getChannelData(0), ratio = geminiAudio.sampleRate / 16000;
              const rms=Math.sqrt(inputSamples.reduce((sum,v)=>sum+v*v,0)/inputSamples.length),now=performance.now(),state=voiceScreen.dataset.state;
              // Local silence is a waiting indicator, not an assertion about model reasoning.
              if(state==="listening"||state==="thinking"){
                if(rms>.025){lastMicSpeech=now;heardMicSpeech=true;if(state==="thinking")voiceState("listening",Math.min(1,rms*5),"I'm listening.");}
                if(state==="listening"){
                  R.updateVoiceVisualizer(voiceScreen.querySelector("[data-voice-orb]"),"listening",Math.min(1,rms*5));
                  if(heardMicSpeech&&now-lastMicSpeech>850){heardMicSpeech=false;voiceState("thinking",0,"Waiting for Recalro’s response…");}
                }
              }else{heardMicSpeech=false;}
              const pcm = new Int16Array(Math.floor(inputSamples.length / ratio));
              for (let i = 0; i < pcm.length; i++) { const sample = Math.max(-1, Math.min(1, inputSamples[Math.floor(i * ratio)])); pcm[i] = sample < 0 ? sample * 32768 : sample * 32767; }
              const bytes = new Uint8Array(pcm.buffer); let binary = "";
              for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
              socket.send(JSON.stringify({ realtimeInput:{ audio:{ mimeType:"audio/pcm;rate=16000", data:btoa(binary) } } }));
            };
            voiceConnecting = false; voiceState("listening", 0, "Speak naturally. Recalro will answer out loud.");
          }
          const content = message.serverContent;
          if (!content) return;
          if (content.inputTranscription?.text) geminiUserText += content.inputTranscription.text;
          if (content.outputTranscription?.text) { if (geminiUserText.trim()) { addVoiceMessage("user", geminiUserText); geminiUserText = ""; } geminiAssistantText += content.outputTranscription.text; if(!geminiSources.size&&!voiceMicMuted)voiceState("thinking",0,"Preparing spoken response…"); }
          if (content.interrupted) { geminiSources.forEach(source => { try { source.stop(); } catch {} }); geminiSources.clear(); geminiPlaybackTime = 0; if (geminiAssistantText.trim()) addVoiceMessage("assistant", geminiAssistantText); geminiAssistantText = ""; heardMicSpeech=false; voiceState(voiceMicMuted?"muted":"listening",0,voiceMicMuted?"Your microphone is off.":"I’m listening."); }
          for (const part of content.modelTurn?.parts || []) {
            if (!part.inlineData?.data) continue;
            const binary = atob(part.inlineData.data), bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
            const samples = new Int16Array(bytes.buffer), buffer = geminiAudio.createBuffer(1, samples.length, 24000), channel = buffer.getChannelData(0);
            for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
            const source = geminiAudio.createBufferSource(); source.buffer = buffer; source.connect(playbackMeter); geminiSources.add(source); source.onended = () => {geminiSources.delete(source);if(!geminiSources.size&&voiceSession&&generation===geminiGeneration&&voiceScreen.dataset.state!=="error")voiceState(voiceMicMuted?"muted":"listening",0,voiceMicMuted?"Your microphone is off.":"Your turn. I’m listening.");};
            geminiPlaybackTime = Math.max(geminiAudio.currentTime, geminiPlaybackTime); source.start(geminiPlaybackTime); geminiPlaybackTime += buffer.duration;heardMicSpeech=false;voiceState("speaking",0,geminiAssistantText.slice(-280)||"Recalro is answering.");
          }
          if (content.turnComplete) { if (geminiUserText.trim()) addVoiceMessage("user", geminiUserText); if (geminiAssistantText.trim()) addVoiceMessage("assistant", geminiAssistantText); geminiUserText = ""; geminiAssistantText = ""; if(!geminiSources.size)voiceState(voiceMicMuted?"muted":"listening",0,voiceMicMuted?"Your microphone is off.":"Your turn. I’m listening."); }
        };
        socket.onerror = () => { if (generation === geminiGeneration) voiceState("error", 0, "The voice connection failed. Tap the microphone to retry."); };
        socket.onclose = () => { if (generation === geminiGeneration && voiceSession) { voiceConnecting = false; voiceState("error", 0, "Voice session ended. Tap the microphone to reconnect."); } };
      } catch (error) {
        if (generation !== geminiGeneration) return;
        stopVoiceTransport(); voiceSession = true; voiceState("error", 0, error.message || "Voice chat could not connect.");
      }
    }
    async function startOpenAiVoiceMode() {
      if (voiceConnecting || (voiceSession && voicePeer?.connectionState === "connected")) return;
      void flushVoiceUsage();
      stopVoiceTransport(); voiceSession = true; voiceMicMuted = false;
      voiceScreen.hidden = false; root.classList.add("is-voice"); R.setFocusMode(true);
      voiceState("connecting", 0, "Connecting securely to your tutor…");
      try {
        if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) throw new Error("Live voice requires a supported browser on HTTPS or localhost.");
        voiceStream = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true, autoGainControl:true } });
        if (!voiceSession) { stopVoiceTransport(); return; }
        startVoiceLevelMeter();
        voicePeer = new RTCPeerConnection();
        voiceAudio = document.createElement("audio"); voiceAudio.autoplay = true; voiceAudio.playsInline = true; voiceAudio.setAttribute("aria-hidden", "true");
        Object.assign(voiceAudio.style, { position:"absolute", width:"1px", height:"1px", opacity:"0", pointerEvents:"none" }); voiceScreen.append(voiceAudio);
        voicePeer.ontrack = (event) => {
          voiceAudio.srcObject = event.streams[0] || new MediaStream([event.track]);
          voiceAudio.play().catch(() => { voiceAudioBlocked = true; voiceState("error", 0, "Tap the microphone button to enable voice playback."); });
        };
        voicePeer.onconnectionstatechange = () => {
          if (voicePeer?.connectionState === "failed" && voiceSession) voiceState("error", 0, "The voice connection dropped. Tap the microphone button to reconnect.");
        };
        voiceStream.getAudioTracks().forEach((track) => voicePeer.addTrack(track, voiceStream));
        voiceChannel = voicePeer.createDataChannel("oai-events");
        voiceChannel.onopen = () => { voiceConnecting = false; voiceState("listening", 0, "Speak naturally. Recalro will answer out loud."); };
        voiceChannel.onmessage = (message) => { try { handleRealtimeEvent(JSON.parse(message.data)); } catch { /* Ignore non-JSON transport messages. */ } };
        voiceChannel.onclose = () => { if (voiceSession) voiceState("error", 0, "The voice session ended. Tap the microphone button to reconnect."); };
        const offer = await voicePeer.createOffer();
        await voicePeer.setLocalDescription(offer);
        const history = (chat?.messages || []).filter((message) => ["user", "assistant"].includes(message.role)).slice(-20).map((message) => ({ role:message.role, content:String(message.text || message.md || message.errorMessage || "").slice(0,2000) }));
        const response = await fetch("/api/voice-session", { method:"POST", headers:{ "Content-Type":"application/json", ...(await apiAuthHeaders()) }, body:JSON.stringify({ sdp:voicePeer.localDescription?.sdp || offer.sdp, subject:R.subject(subject)?.name || "general learning", history }) });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || "Voice chat couldn't connect. Check your OpenAI API settings.");
        }
        const answer = await response.text();
        if (!voiceSession) { stopVoiceTransport(); return; }
        await voicePeer.setRemoteDescription({ type:"answer", sdp:answer });
      } catch (error) {
        stopVoiceTransport(); voiceSession = true;
        const message = error.message || "Voice chat couldn't connect. Check your microphone and try again.";
        voiceState("error", 0, message); R.toast(message, { icon:"info" });
      }
    }
    function closeVoiceMode() {
      if (pendingVoiceAssistantText) saveVoiceAssistantTranscript();
      void flushVoiceUsage();
      voiceSession = false; speechCancel(); stopVoiceTransport(); voiceState("idle",0,"Voice chat ready."); voiceScreen.hidden = true;
      root.classList.remove("is-voice"); R.setFocusMode(false);
    }
    async function toggleVoiceCapture() {
      if (!voiceSession) return;
      if (geminiSocket) {
        if (voiceScreen.dataset.state === "error") { await startGeminiVoiceMode(); return; }
        voiceMicMuted = !voiceMicMuted;
        voiceStream?.getAudioTracks().forEach(track => { track.enabled = !voiceMicMuted; });
        voiceState(geminiSources.size?"speaking":voiceMicMuted?"muted":"listening",0,voiceMicMuted?"Your microphone is off.":geminiSources.size?"Recalro is answering.":"I’m listening.");
        return;
      }
      if (voiceAudioBlocked && voiceAudio) {
        try { await voiceAudio.play(); voiceAudioBlocked = false; voiceState("listening", 0, "Speak naturally. Recalro will answer out loud."); } catch { voiceState("error", 0, "Audio is blocked. Tap again to enable playback."); }
        return;
      }
      if (voiceScreen.dataset.state === "error") { await startVoiceMode(); return; }
      if (!voiceChannel || voiceChannel.readyState !== "open") { await startVoiceMode(); return; }
      if (voiceScreen.dataset.state === "speaking") {
        voiceChannel.send(JSON.stringify({ type:"response.cancel" }));
        voiceChannel.send(JSON.stringify({ type:"output_audio_buffer.clear" }));
        voiceState("listening", 0, "Go ahead. I'm listening."); return;
      }
      voiceMicMuted = !voiceMicMuted;
      voiceStream?.getAudioTracks().forEach((track) => { track.enabled = !voiceMicMuted; });
      voiceState(voiceMicMuted ? "muted" : "listening", 0, voiceMicMuted ? "Your microphone is off." : "I'm listening.");
    }
    voiceScreen.addEventListener("click", (e) => {
      if (e.target.closest("[data-voice-end]") || e.target.closest("[data-voice-exit]")) closeVoiceMode();
      if (e.target.closest("[data-voice-toggle]")) toggleVoiceCapture();
      if (e.target.closest("[data-voice-options]")) openMoreMenu();
    });

    thread.addEventListener("change",e=>{if(e.target.matches(".tw-iq input[type=radio]")){const card=e.target.closest(".tw-iq"),check=card?.querySelector("[data-iq-check]");if(check)check.disabled=false;}});
    thread.addEventListener("click", async (e) => {
      const s = e.target.closest("[data-send]"); if (s) { send(s.dataset.send); return; }
      const msgEl = e.target.closest(".tw-msg"), idx = msgEl ? Number(msgEl.dataset.idx) : -1, m = chat?.messages[idx];
      if (e.target.closest("[data-copy-code]")) { copy(e.target.closest(".md-code").querySelector("code").textContent, e.target.closest("button")); return; }
      if (!m) return;
      const sl = e.target.closest("[data-save-lesson]"); if (sl) { await saveAsLesson(idx, sl); return; }
      if(e.target.closest("[data-iq-next]")){if(!streaming&&!request)send("Give me another knowledge check on this topic.");return;}
      if(e.target.closest("[data-iq-check]")){if(streaming||request||m.interactionResult!=null)return;const card=e.target.closest(".tw-iq"),selected=card.querySelector("input:checked");if(!selected)return;const i=Number(selected.value),q=m.interaction;if(!q||!Number.isInteger(i)||i<0||i>=q.options.length)return;m.interactionResult=i;R.save();card.outerHTML=R.tutorInteractionMarkup(m,idx);if(q.kind==="choice")await send(q.question+"\nMy choice: "+q.options[i]);return;}
      if (e.target.closest("[data-copy]")) copy(m.md ?? msgEl.querySelector(".tw-md").innerText, e.target.closest("button"));
      if (e.target.closest("[data-speak]")) speakText(msgEl.querySelector(".tw-md")?.innerText || "");
      const fb = e.target.closest("[data-fb]");
      if (fb) {
        m.feedback = m.feedback === fb.dataset.fb ? null : fb.dataset.fb; R.save();
        msgEl.querySelectorAll("[data-fb]").forEach((b) => { const on = b.dataset.fb === m.feedback; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
        if (m.feedback) { R.animate(fb, [{ transform: "scale(1)" }, { transform: "scale(1.3)" }, { transform: "scale(1)" }], { duration: 320, easing: "cubic-bezier(.3,1.6,.5,1)" }); R.toast("Thanks. Feedback is kept in this browser until a provider is connected.", { icon: "check-circle" }); }
      }
      if (e.target.closest("[data-regen]") || e.target.closest("[data-retry]")) {
        if (streaming||request) return;
        const prompt = [...chat.messages.slice(0, idx)].reverse().find((x) => x.role === "user")?.text || m.prompt || "";
        await respond(prompt, idx);
      }
      if (e.target.closest("[data-continue]")) { delete m.stopped; R.save(); msgEl.outerHTML = messageHTML(m, idx, true); drawFollow(); }
    });
    follow.addEventListener("click", (e) => { const s = e.target.closest("[data-send]"); if (s) send(s.dataset.send); });
    const copy = async (text, btn) => {
      try { await navigator.clipboard.writeText(text); }
      catch { const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      if (btn) { const prev = btn.innerHTML; btn.innerHTML = icon("check"); btn.classList.add("is-done"); setTimeout(() => { btn.innerHTML = prev; btn.classList.remove("is-done"); }, 1400); }
      R.toast("Copied to clipboard.", { icon: "copy" });
    };
    const onKey = (e) => {
      if (!view.isConnected) return;
      if (e.key === "Escape" && (streaming||request)) { e.preventDefault(); stopStream(); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); newChat(); }
    };
    document.addEventListener("keydown", onKey);

    drawThread();
    if (ctx.query.ask) composer.setValue(String(ctx.query.ask).slice(0, 1500)); // prefilled from Past Questions; the learner reviews it before sending
    else if (ctx.query.topic) composer.setValue(`Help me understand ${ctx.query.topic}`);
    if (!phone()) composer.focus();
    return () => { disposed=true; closeVoiceMode(); composer.stopDictation(); stopStream(); document.removeEventListener("keydown", onKey); window.removeEventListener("pagehide", flushVoiceUsageOnPageHide); };
  }
  let explainWs = null;

  /* ======================= MessageComposer ======================= */
  function MessageComposer(el, { placeholder, onSend, onStop, onAttach, onUnattach, onModeChange, onVoice, onVoiceMode }) {
    el.innerHTML = `<form class="tw-form" novalidate>
        <div class="tw-attach" hidden></div>
        <div class="tw-input">
          <textarea rows="1" aria-label="Message the tutor" enterkeyhint="send"></textarea>
          <label class="tw-tool" data-tip="Attach an image or document"><input type="file" accept="image/*,.pdf,.txt,.md,.docx" class="sr-only" aria-label="Attach an image or document">${icon("plus")}</label>
          <button type="button" class="tw-tool" data-mode-select aria-label="Choose learning mode" title="Learning mode">${icon("sliders")}</button>
          <button type="button" class="tw-tool" data-mic aria-label="Dictate a message" title="Dictate a message">${icon("mic")}</button>
          <button type="submit" class="tw-send" aria-label="Send message" disabled>${icon("arrow-up")}</button>
        </div>
        <p class="tw-hint"><span>${ui.kbd("Enter")} send · ${ui.kbd("Shift")}+${ui.kbd("Enter")} new line · ${ui.kbd("Esc")} stop</span><span>AI study assistant · check important answers</span></p>
      </form>`;
    const form = el.querySelector("form"), ta = el.querySelector("textarea"), sendBtn = el.querySelector(".tw-send"), file = el.querySelector("input[type=file]"), prev = el.querySelector(".tw-attach"), micBtn = el.querySelector("[data-mic]");
    let streaming = false, hasAttachment = false;
    const grow = () => { ta.style.height="auto";const limit=phone()?Math.max(44,Math.min(112,Math.floor((window.visualViewport?.height||innerHeight)*.25))):220;ta.style.height=`${Math.min(limit,ta.scrollHeight)}px`; };
    const sync = () => {
      if (streaming) return;
      const ready = !!ta.value.trim() || hasAttachment;
      sendBtn.classList.toggle("is-voice", !ready); sendBtn.type = ready ? "submit" : "button";
      sendBtn.disabled = false; sendBtn.setAttribute("aria-label", ready ? "Send message" : "Start voice chat");
      sendBtn.title = ready ? "Send message" : "Start voice chat"; sendBtn.innerHTML = icon(ready ? "arrow-up" : "voice");
    };
    const api = {
      setPlaceholder() { ta.placeholder = placeholder(); },
      setMode(m) { onModeChange?.(m); },
      focus() { ta.focus(); },
      setValue(v) { ta.value = v; grow(); sync(); },
      clear() { ta.value = ""; grow(); prev.hidden = true; prev.innerHTML = ""; hasAttachment = false; sync(); },
      setStreaming(on) {
        streaming = on;
        sendBtn.classList.toggle("is-stop", on); sendBtn.disabled = false;
        sendBtn.type = on ? "button" : "submit";
        sendBtn.setAttribute("aria-label", on ? "Stop generating" : "Send message");
        sendBtn.innerHTML = icon(on ? "stop" : "arrow-up");
        if (!on) sync();
      },
    };
    el.querySelector("[data-mode-select]").onclick=()=>R.picker({title:"Learning mode",options:[["ask","Ask anything"],["simple","Explain simply"],["notes","Study my notes"],["summary","Summarize"],["quiz","Interactive knowledge check"],["steps","Step-by-step"]].map(([value,label])=>({value,label})),onSelect:v=>{api.setMode(v);el.querySelector("[data-mode-select]").setAttribute("title","Learning mode: "+v);}});
    api.setPlaceholder();
    sync();
    ta.addEventListener("input", () => { grow(); sync(); });
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing ) { e.preventDefault(); form.requestSubmit(); } });
    // On phones, keep the newest message in view when the keyboard opens.
    ta.addEventListener("focus",()=>{const scroll=el.closest(".tw-main")?.querySelector(".tw-scroll");const near=scroll&&scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<100;if(near)setTimeout(()=>{if(el.isConnected&&document.activeElement===ta)scroll.scrollTop=scroll.scrollHeight;},300);});
    form.addEventListener("submit", (e) => { e.preventDefault(); if (streaming) return; onSend(ta.value); });
    sendBtn.addEventListener("click", (e) => { if (streaming) { e.preventDefault(); onStop(); } else if (sendBtn.classList.contains("is-voice")) { e.preventDefault(); onVoiceMode?.(); } });
    file.addEventListener("change", () => {
      const f = file.files[0]; if (!f) return;
      const done = (data) => {
        hasAttachment = true; onAttach({ name: f.name, data, payload: data ? { name: f.name, mimeType: f.type, data } : null }); prev.hidden = false;
        prev.innerHTML = `<div class="tw-attach-item">${f.type.startsWith("image/") && data ? `<img src="${data}" alt="">` : `<span class="tw-attach-ic">${icon("file-text")}</span>`}<span><b>${esc(f.name)}</b><small>${f.type.startsWith("image/") ? "Image attached" : "Document attached"}</small></span><button type="button" class="icon-btn sm" data-unattach aria-label="Remove attachment">${icon("x")}</button></div>`;
        R.animate(prev.firstElementChild, [{ opacity: 0, transform: "scale(.9)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(.3,1.4,.5,1)" });
        sync(); ta.focus();
      };
      const allowed = f.type.startsWith("image/") || f.type === "application/pdf" || /\.(txt|md|docx)$/i.test(f.name);
      if (!allowed) { R.toast("Choose an image, PDF, DOCX, TXT or Markdown file.", { icon: "info" }); return; }
      if (f.size > 12 * 1024 * 1024) { R.toast("Please keep attachments under 12 MB.", { icon: "info" }); return; }
      const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(f);
      file.value = "";
    });
    let recorder = null, chunks = [], recordStream = null, stopTimer = 0, discardRecording = false;
    const mimeType = () => ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find((type) => window.MediaRecorder?.isTypeSupported?.(type)) || "";
    const stopRecording = (discard = false) => {
      if (discard) discardRecording = true;
      clearTimeout(stopTimer);
      if (recorder?.state === "recording") recorder.stop();
    };
    const startRecording = async () => {
      if (recorder?.state === "recording") return true;
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { R.toast("Voice recording requires a supported browser on HTTPS or localhost.", { icon: "info" }); return false; }
      try {
        discardRecording = false; chunks = []; recordStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const type = mimeType(); recorder = new MediaRecorder(recordStream, type ? { mimeType: type } : undefined);
        recorder.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: recorder.mimeType || recordStream?.getAudioTracks()[0]?.getSettings?.().mimeType || "audio/webm" });
          recordStream?.getTracks().forEach((track) => track.stop()); recordStream = null;
          if (discardRecording) { discardRecording = false; return; }
          micBtn.classList.remove("is-recording");micBtn.setAttribute("aria-label","Dictate a message");onVoice?.(blob);
        };
        recorder.start();
        stopTimer = setTimeout(() => stopRecording(), 30000);
        return true;
      } catch (err) { recordStream?.getTracks().forEach((track) => track.stop()); R.toast("Microphone permission was not granted.", { icon: "info" }); return false; }
    };
    micBtn.addEventListener("click", async () => {
      if (recorder?.state === "recording") { stopRecording(); micBtn.classList.remove("is-recording"); micBtn.setAttribute("aria-label", "Dictate a message"); return; }
      const started = await startRecording();
      if (started) { micBtn.classList.add("is-recording"); micBtn.setAttribute("aria-label", "Stop dictation"); }
    });
    api.stopDictation = () => stopRecording(true);
    prev.addEventListener("click", (e) => { if (e.target.closest("[data-unattach]")) { hasAttachment = false; prev.hidden = true; prev.innerHTML = ""; onUnattach(); sync(); ta.focus(); } });
    return api;
  }

  /* ======================= ExplainItWorkspace ======================= */
  const VAGUE = /\b(basically|stuff|things?|kind of|sort of|somehow|etc)\b/gi;
  function ExplainItWorkspace(el, { getSubject, topic: initialTopic }) {
    let step = initialTopic ? 2 : 1, topic = initialTopic || "", text = "", prevPassed = null, delta = null;
    const termsFor = (tp) => {
      const pool = R.searchKnowledge(tp, getSubject());
      const modCards = R.cards().filter((c) => c.module === R.subjects().flatMap((s) => s.modules || []).find((m) => m.name === tp)?.id);
      const src = pool.length ? pool : modCards.map((c) => ({ title: c.front, body: c.back }));
      const map = new Map();
      src.forEach((d) => words(`${d.title} ${d.body}`).filter((w) => w.length > 4).forEach((w) => { if (!map.has(w)) map.set(w, d); }));
      return [...map.entries()].slice(0, 8).map(([w, d]) => ({ w, from: d }));
    };
    const analyse = (t, tp) => {
      const wc = (t.match(/\S+/g) || []).length, tw = new Set(words(t)), terms = termsFor(tp);
      const hit = terms.filter((x) => tw.has(x.w)), miss = terms.filter((x) => !tw.has(x.w));
      const checks = [
        { id: "def", ok: /\b(is|are|means|refers to|defined as)\b/i.test(t), label: "Defines it", tip: "Start with a one-sentence definition." },
        { id: "why", ok: /\b(because|so that|therefore|which means|due to|this causes)\b/i.test(t), label: "Explains why", tip: "Add a “because…” to explain the mechanism." },
        { id: "ex", ok: /\b(for example|e\.g\.|such as|for instance|imagine|like when)\b/i.test(t), label: "Gives an example", tip: "Add a concrete example." },
        { id: "len", ok: wc >= 40, label: `${wc} words`, tip: "Aim for at least 40 words." },
        { id: "terms", ok: terms.length ? hit.length >= Math.ceil(terms.length / 3) : null, label: terms.length ? `Key terms ${hit.length}/${terms.length}` : "Key terms", tip: "Use the key terms from your materials." },
      ];
      const vague = [...new Set((t.match(VAGUE) || []).map((v) => v.toLowerCase()))];
      const scored = checks.filter((c) => c.ok !== null), passed = scored.filter((c) => c.ok).length;
      return { wc, checks, hit, miss, vague, passed, total: scored.length, terms };
    };
    function stepper() {
      const s = ["Pick a topic", "Explain it", "Get feedback"];
      return `<ol class="ex-steps" aria-label="Progress">${s.map((l, i) => `<li class="${i + 1 < step ? "is-done" : i + 1 === step ? "is-current" : ""}" ${i + 1 === step ? 'aria-current="step"' : ""}><span>${i + 1 < step ? icon("check") : i + 1}</span>${l}</li>`).join("")}</ol>`;
    }
    function draw() {
      const subj = R.subject(getSubject());
      let inner = "";
      if (step === 1) {
        const mods = R.moduleStatus(subj);
        const past = R.state.explanations.slice(-4).reverse();
        inner = `<h2 class="ex-h">What will you teach back?</h2><p class="ex-sub">Explaining an idea in your own words is one of the quickest ways to find gaps. Pick a topic from <b>${esc(subj.name)}</b> or type your own.</p>
          <div class="ex-topics">${mods.map((m, i) => `<button type="button" class="ex-topic" data-topic="${esc(m.name)}" style="--i:${i}"><span class="ex-topic-ring">${ui.ring(m.mastery, { size: 40, stroke: 4, aria: `${Math.round(m.mastery)}% mastered` })}</span><span><b>${esc(m.name)}</b><small>${m.status === "active" ? "In progress" : m.status === "done" ? "Mastered" : m.status === "locked" ? "Not started" : R.pct(m.mastery) + " mastered"}</small></span>${icon("arrow-right")}</button>`).join("")}</div>
          <form class="ex-custom" data-custom><label for="exCustom" class="sr-only">Your own topic</label><input id="exCustom" placeholder="Or type a topic, e.g. Bernoulli's principle" maxlength="120" value="${esc(topic)}"><button type="submit" class="btn btn-primary">${icon("arrow-right")}<span>Start</span></button></form>
          ${past.length ? `<p class="ex-label">Recent</p><div class="ex-recent">${past.map((p) => `<button type="button" class="tw-chip" data-topic="${esc(p.topic)}">${icon("quote")}${esc(p.topic)}<small>${p.score}/5</small></button>`).join("")}</div>` : ""}`;
      } else if (step === 2) {
        const a = analyse(text, topic);
        inner = `<div class="ex-topic-bar"><span>${icon("quote")}Explaining</span><b>${esc(topic)}</b><button type="button" class="link-btn" data-back1>Change</button></div>
          <label for="exText" class="sr-only">Your explanation of ${esc(topic)}</label>
          <textarea id="exText" class="ex-text" placeholder="Explain it as if you were teaching a classmate. Say what it is, why it works and give an example…">${esc(text)}</textarea>
          <div class="ex-live" aria-live="polite">${liveChecks(a)}</div>
          <div class="ex-actions"><button type="button" class="btn btn-ghost" data-back1>${icon("arrow-left")}<span>Topics</span></button><button type="button" class="btn btn-primary" data-check ${text.trim() ? "" : "disabled"}>${icon("sparkles")}<span>Check my explanation</span></button></div>`;
      } else {
        const a = analyse(text, topic), pct = (a.passed / Math.max(1, a.total)) * 100;
        inner = `<div class="ex-result">
          <div class="ex-score">${ui.ring(pct, { size: 112, stroke: 10, tone: pct >= 80 ? "teal" : "orange", label: `${a.passed}/${a.total}`, aria: `${a.passed} of ${a.total} checks met` })}
            <div><h2>${a.passed === a.total ? "Excellent explanation" : a.passed >= a.total - 2 ? "Solid. A few gaps left" : "A good first draft"}</h2><p>${esc(topic)}</p>${delta != null ? `<span class="ex-delta ${delta > 0 ? "up" : ""}">${delta > 0 ? `+${delta} since your last try` : delta === 0 ? "Same as your last try" : `${delta} since your last try`}</span>` : ""}</div></div>
          <section class="ex-block ex-good"><h3>${icon("check-circle")}What you covered</h3><ul>${a.checks.filter((c) => c.ok).map((c) => `<li>${c.label}</li>`).join("") || "<li>Nothing yet. Start with a definition.</li>"}${a.hit.length ? `<li>Key terms: ${a.hit.map((h) => `<b>${esc(h.w)}</b>`).join(", ")}</li>` : ""}</ul></section>
          <section class="ex-block ex-miss"><h3>${icon("target")}Missing concepts</h3>${a.miss.length ? `<ul>${a.miss.slice(0, 5).map((m) => `<li><b>${esc(m.w)}</b><small>From “${esc(m.from.title)}”: ${esc(m.from.body)}</small></li>`).join("")}</ul>` : `<p>${a.terms.length ? "You used every key term from your materials." : "No matching cards or vault items to compare against yet."}</p>`}
            ${a.checks.filter((c) => c.ok === false).map((c) => `<p class="ex-tip">${icon("arrow-right")}${c.tip}</p>`).join("")}</section>
          <section class="ex-block ex-warn"><h3>${icon("info")}Possible misconceptions</h3>${a.vague.length ? `<p>Vague wording can hide a misunderstanding: ${a.vague.map((v) => `<b>“${esc(v)}”</b>`).join(", ")}. Replace it with the precise idea.</p>` : `<p>No vague wording found.</p>`}<p class="ex-na">Checking the science itself for misconceptions needs the AI provider. Compare with your course notes.</p></section>
          <div class="ex-actions"><button type="button" class="btn btn-ghost" data-back1>${icon("book")}<span>New topic</span></button><button type="button" class="btn btn-primary" data-again>${icon("refresh")}<span>Try again</span></button></div>
          <p class="ex-note">${icon("info")}Local text check against your own materials, not an AI or accuracy assessment.</p></div>`;
      }
      el.innerHTML = `<div class="ex">${stepper()}<div class="ex-panel">${inner}</div></div>`;
      R.animate(el.querySelector(".ex-panel"), [{ opacity: 0, transform: "translateX(16px)" }, { opacity: 1, transform: "none" }], { duration: 300 });
      if (step === 2) { const ta = el.querySelector("#exText"); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      if (step === 3) { const a = analyse(text, topic); R.$$(".ex-block", el).forEach((b, i) => R.animate(b, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 320, delay: 120 + i * 90 })); if (a.passed === a.total) setTimeout(() => R.burst(el.querySelector(".ring"), { count: 22, spread: 110 }), 300); }
    }
    const liveChecks = (a) => a.checks.map((c) => `<span class="ex-check ${c.ok ? "ok" : c.ok === null ? "na" : ""}">${icon(c.ok ? "check" : "plus")}${c.label}</span>`).join("");
    el.addEventListener("click", (e) => {
      const t = e.target.closest("[data-topic]"); if (t) { topic = t.dataset.topic; text = ""; prevPassed = null; delta = null; step = 2; draw(); return; }
      if (e.target.closest("[data-back1]")) { step = 1; draw(); return; }
      if (e.target.closest("[data-check]")) {
        if (!text.trim()) return;
        const a = analyse(text, topic);
        delta = prevPassed == null ? null : a.passed - prevPassed;
        prevPassed = a.passed;
        R.state.explanations.push({ topic, text, at: new Date().toISOString(), score: a.passed });
        R.record({ t: "explain", xp: R.content.xp.explain, topic }, e.target.closest("button"));
        step = 3; draw();
        return;
      }
      if (e.target.closest("[data-again]")) { step = 2; draw(); }
    });
    el.addEventListener("submit", (e) => { if (e.target.matches("[data-custom]")) { e.preventDefault(); const v = el.querySelector("#exCustom").value.trim(); if (!v) { el.querySelector("#exCustom").focus(); return; } topic = v; text = ""; prevPassed = null; delta = null; step = 2; draw(); } });
    el.addEventListener("input", (e) => {
      if (!e.target.matches("#exText")) return;
      text = e.target.value;
      el.querySelector(".ex-live").innerHTML = liveChecks(analyse(text, topic));
      el.querySelector("[data-check]").disabled = !text.trim();
    });
    draw();
    return { reset() { if (step === 1) draw(); } };
  }
})();

