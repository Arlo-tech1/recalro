/* Debounced, per-user persistence for the existing Recalro state document. */
(function () {
  "use strict";

  const OWNER_KEY = "recalro-app-state-owner";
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

  async function writePending() {
    if (writing) return writing;
    if (!pending) return true;
    if(conflicted)return saveConflict(pending.state);
    writing = (async () => {
      let payload = null;
      try {
        const db = await client();
        if (!db) return false;
        while (pending && db) {
          payload = pending;
          pending = null;
          const table=db.from("user_app_state");
          const result=revision===null?await table.insert(payload).select("updated_at").single():await table.update({state:payload.state}).eq("user_id",payload.user_id).eq("updated_at",revision).select("updated_at").maybeSingle();
          if(result.error?.code==="23505"||(!result.error&&!result.data)){pending=pending||payload;markConflict(pending.state);return saveConflict(pending.state);}
          if(result.error)throw result.error;
          revision=result.data.updated_at;
        }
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

    if (data?.state && typeof data.state === "object" && !Array.isArray(data.state) && Object.keys(data.state).length) {
      window.R.replaceState(data.state);
    }
    local(() => localStorage.setItem(OWNER_KEY, userId));
    activeUserId = userId; revision=data?.updated_at||null;
    if(recovery())window.R?.toast("A saved recovery copy is available under Support & notices.",{icon:"info"});
    try { await window.R.refreshCloudMaterials?.(); } catch(error) { console.warn("Library sync unavailable",error); }
    if (!data || !Object.keys(data.state || {}).length) await flush();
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
    local(() => localStorage.removeItem(OWNER_KEY));
  }

  window.RecalroCloudSync = { activate, deactivate, flush, forget, schedule, recovery };
})();
