/* Debounced, per-user persistence for the existing Recalro state document.
   Every write is conditional on the row this device last saw. If another device saved in
   between, both copies are merged by record id (app/state-merge.js) and the write is tried
   again. If that can't be done, the old behaviour remains: stop and keep a recovery copy. */
(function () {
  "use strict";

  const OWNER_KEY = "recalro-app-state-owner", DIRTY_KEY = "recalro-sync-unsaved", MERGE_TRIES = 4;
  let activeUserId = null;
  let timer = 0;
  let pending = null;
  let writing = null;
  let revision = null, conflicted = false;
  const backupKey = id => "recalro-sync-conflict:"+id;
  function saveConflict(state) { return local(()=>{localStorage.setItem(backupKey(activeUserId),JSON.stringify({savedAt:new Date().toISOString(),state}));return true;})===true; }
  function markConflict(state){conflicted=true;const saved=saveConflict(state);window.R?.toast(saved?"Another device saved newer progress. Export your local recovery copy from Support & notices before reloading.":"Another device saved newer progress. Recovery storage is full; do not reload until you export your study data.",{icon:"info"});}
  function recovery(){const id=window.RecalroAuth?.currentUser()?.id;if(!id||id!==activeUserId)return null;return local(()=>localStorage.getItem(backupKey(id)));}

  const client = async () => window.RecalroSupabase?.ready;
  const local = (fn) => { try { return fn(); } catch { return null; } };

  const usable = (s) => s && typeof s === "object" && !Array.isArray(s) && Object.keys(s).length > 0;
  /* Unfinished sessions stay the same objects, because an open page is still writing to them. */
  const LIVE = [["pastq", "active"], ["learn", "active"], ["formulaQuest", "active"], ["formulaQuest", "exam"]];
  function mergeIn(remote) {
    const live = window.R.state, merged = window.RecalroStateMerge.mergeStates(snapshot(), remote);
    LIVE.forEach(([a, b]) => { const mine = live[a]?.[b], kept = merged[a]?.[b]; if (mine && kept && mine.id === kept.id && !(kept.done && !mine.done)) merged[a][b] = mine; });
    merged.materials = [...(merged.materials || []).filter((f) => f.storage !== "cloud"), ...(live.materials || []).filter((f) => f.storage === "cloud")];
    Object.assign(live, merged);
    window.R.save({ localOnly: true });
    window.R.emit("sync-merged");
  }
  /* True when this device now holds both copies and may write again. */
  async function mergeRemote(db) {
    if (!window.RecalroStateMerge) return false;
    const { data, error } = await db.from("user_app_state").select("state,updated_at").eq("user_id", activeUserId).maybeSingle();
    if (error) throw error;
    revision = data?.updated_at || null;
    if (usable(data?.state)) mergeIn(data.state);
    return true;
  }

  async function writePending() {
    if (writing) return writing;
    if (!pending) return true;
    if(conflicted)return saveConflict(pending.state);
    writing = (async () => {
      let payload = null;
      try {
        const db = await client();
        if (!db) return false;
        let tries = 0;
        while (pending && db) {
          payload = pending;
          pending = null;
          const table=db.from("user_app_state");
          const result=revision===null?await table.insert(payload).select("updated_at").single():await table.update({state:payload.state}).eq("user_id",payload.user_id).eq("updated_at",revision).select("updated_at").maybeSingle();
          if(result.error?.code==="23505"||(!result.error&&!result.data)){
            if(tries++<MERGE_TRIES&&await mergeRemote(db)){pending={user_id:payload.user_id,state:snapshot(),updated_at:new Date().toISOString()};continue;}
            pending=pending||payload;markConflict(pending.state);return saveConflict(pending.state);
          }
          if(result.error)throw result.error;
          revision=result.data.updated_at;
        }
        local(() => localStorage.removeItem(DIRTY_KEY));
        return true;
      } catch (error) {
        if (!pending && payload) pending = payload;
        window.R?.emit("save-error", error);
        console.error("Recalro: cloud save failed.", error);
        return false;
      }
    })();
    try {
      return await writing;
    } finally {
      writing = null;
    }
  }

  function snapshot() { const state=JSON.parse(JSON.stringify(window.R.state)); state.materials=(state.materials||[]).filter(f=>f.storage!=="cloud"); return state; }
  function schedule() {
    if (!activeUserId || !window.R) return;
    pending = { user_id: activeUserId, state: snapshot(), updated_at: new Date().toISOString() };
    local(() => localStorage.setItem(DIRTY_KEY, activeUserId));
    clearTimeout(timer);
    if(conflicted){saveConflict(pending.state);return;}
    timer = setTimeout(() => void writePending(), 700);
  }

  async function flush() {
    clearTimeout(timer);
    if (activeUserId && window.R) {
      pending = { user_id: activeUserId, state: snapshot(), updated_at: new Date().toISOString() };
      if (!await writePending()) throw new Error("Learning progress could not sync. Check your connection and try again before switching accounts.");
    }
  }

  async function activate(userId) {
    if (!userId || !window.R) return;
    if (activeUserId === userId) return;
    const db = await client();
    if (!db) return;

    const previousOwner = local(() => localStorage.getItem(OWNER_KEY));
    if (activeUserId) await flush();
    // Anonymous prototype data must never be attached to the first signed-in user.
    // Existing accounts are restored from their cloud row immediately below.
    if (!previousOwner || previousOwner !== userId) window.R.resetForCloudUser();
    activeUserId = null;
    pending = null; revision=null; conflicted=false;

    const { data, error } = await db.from("user_app_state").select("state,updated_at").eq("user_id", userId).maybeSingle();
    if (error) throw error;

    // Study recorded here that never reached the cloud (a lost connection, a closed tab) is kept.
    const unsaved = previousOwner === userId && local(() => localStorage.getItem(DIRTY_KEY)) === userId && !!window.RecalroStateMerge;
    if (usable(data?.state)) window.R.replaceState(unsaved ? window.RecalroStateMerge.mergeStates(snapshot(), data.state) : data.state);
    local(() => localStorage.setItem(OWNER_KEY, userId));
    activeUserId = userId; revision=data?.updated_at||null;
    if(recovery())window.R?.toast("A saved recovery copy is available under Support & notices.",{icon:"info"});
    try { await window.R.refreshCloudMaterials?.(); } catch(error) { console.warn("Library sync unavailable",error); }
    if (unsaved || !usable(data?.state)) await flush();
  }

  async function deactivate() {
    await flush();
    activeUserId = null;
    pending = null;
    clearTimeout(timer);
  }

  async function forget() {
    clearTimeout(timer);
    if (writing) await writing.catch(() => false);
    clearTimeout(timer);
    activeUserId = null;
    pending = null;
    local(() => { localStorage.removeItem(OWNER_KEY); localStorage.removeItem(DIRTY_KEY); });
  }

  window.RecalroCloudSync = { activate, deactivate, flush, forget, schedule, recovery };
})();
