'use strict';
// Apply only to generated AI material, not to original student notes.
function cleanAcademicOutput(value){
 const lines=String(value||'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim().split('\n');
 const preamble=/^(?:(?:sure|certainly|of course|absolutely)[!,.:]?\s*)?(?:here(?: is|'s| are) (?:the|your|a) (?:requested |complete |cleaned |revised |academic |faithful )?(?:transcription|study guide|document|notes|past paper|exam paper)(?:[:.!]|\s*below[:.!]?)|(?:sure|certainly|of course|absolutely)[!.]?)$/i;
 const closing=/^(?:let me know if you (?:need|want|would like).+|(?:i hope|hope) this helps[!.]?|(?:feel free to ask|would you like me to).+)$/i;
 const fence=/^\s*\x60{3}(?:markdown|md|text|plaintext)?\s*$/i;
 const trim=()=>{while(lines.length&&!lines[0].trim())lines.shift();while(lines.length&&!lines.at(-1).trim())lines.pop();};
 trim();
 for(let i=0;i<4;i++){if(fence.test(lines[0]||'')||preamble.test(lines[0]?.trim()||''))lines.shift();else break;trim();}
 for(let i=0;i<4;i++){if(fence.test(lines.at(-1)||'')||closing.test(lines.at(-1)?.trim()||''))lines.pop();else break;trim();}
 const text=lines.join('\n').trim();
 if(!text||/^\s*(?:<\|(?:im_start|im_end|system|assistant|user)\|>|\[INST\]|\[\/INST\]|(?:SYSTEM|ASSISTANT|DEVELOPER)\s*:\s*(?:you are|ignore|instruction))/im.test(text))throw Object.assign(new Error('The AI returned unusable formatting. Generate again or upload the original PDF.'),{status:422});
 return text;
}
module.exports={cleanAcademicOutput};
