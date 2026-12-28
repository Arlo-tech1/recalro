'use strict';
// Public legacy endpoints remain stable; Vercel groups their invocations.
const GROUPS = Object.freeze({
  "study": {
    "generate": "/api/gemini-study",
    "teach": "/api/teach"
  },
  "library": {
    "paper": "/api/gemini-paper",
    "extract": "/api/library-extract"
  },
  "voice": {
    "live": "/api/gemini-voice",
    "session": "/api/voice-session",
    "usage": "/api/voice-usage",
    "transcribe": "/api/transcribe",
    "speech": "/api/speech"
  },
  "system": {
    "config": "/api/config",
    "health": "/api/health",
    "institutions": "/api/institutions"
  },
  "account": {
    "delete": "/api/account/delete"
  }
});
const LEGACY = new Set(Object.values(GROUPS).flatMap(group=>Object.values(group)));
function resolveApiPath(url) {
  const path=url.pathname;
  if(path==='/api/tutor'||LEGACY.has(path))return path;
  const group=path.match(/^\/api\/(study|library|voice|system|account)$/)?.[1];
  if(!group)return path;
  const values=url.searchParams.getAll('_recalro_action');
  if(values.length!==1||!Object.hasOwn(GROUPS[group],values[0]))return null;
  return GROUPS[group][values[0]];
}
module.exports={GROUPS,resolveApiPath};
