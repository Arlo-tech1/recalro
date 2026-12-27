/* Debounced, per-user persistence for the Recalro state document.

   Conflict safety (no schema change needed): every write is conditional on the row's
   `updated_at` still matching the version this device last saw. If another device saved
   in between, this device fetches the newer copy, merges it with its own state
   (app/state-merge.js) and retries, so progress from both devices is kept. */
(function () {
  "use strict";

  const OWNER_KEY = "recalro-app-state-owner";
  const MAX_CONFLICT_RETRIES = 3;
  const WARN_BYTES = 1.5 * 1024 * 1024;
  let activeUserId = null;
  let remoteVersion = null; // updated_at of the cloud row this device last read or wrote
  let hasRow = false;
  let timer = 0;
  let pending = false;
  let writing = null;

  const client = async () => window.RecalroSupabase?.ready;
  const local = (fn) => { try { return fn(); } catch { return null; } };
  const merge = (preferred, other) => window.RecalroStateMerge.mergeStates(preferred, other);
  const snapshot = () => JSON.parse(JSON.stringify(window.R.state));

  async function fetchRemote(db, userId) {
    const { data, error } = await db.from("user_app_state").select("state, updated_at").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    return data;
  }

  async function writeOnce(db, userId) {
    const state = snapshot();
    const size = JSON.stringify(state).length;
    if (size > WARN_BYTES) console.warn(`Recalro: learning state is large (${Math.round(size / 1024)} KB).`);
    const updatedAt = new Date().toISOString();
    if (!hasRow) {
      const { data, error } = await db.from("user_app_state").insert({ user_id: userId, state, updated_at: updatedAt }).select("updated_at").maybeSingle();
      if (error && error.code === "23505") return "conflict"; // another device created the row first
      if (error) throw error;
      hasRow = true; remoteVersion = data?.updated_at || updatedAt;
      return "ok";
    }
    const { data, error } = await db.from("user_app_state").update({ state, updated_at: updatedAt }).eq("user_id", userId).eq("updated_at", remoteVersion).select("updated_at");
    if (error) throw error;
    if (Array.isArray(data) && data.length === 1) { remoteVersion = data[0].updated_at || updatedAt; return "ok"; }
    return "conflict";
  }

  async function resolveConflict(db, userId) {
    const remote = await fetchRemote(db, userId);
    if (!remote) { hasRow = false; remoteVersion = null; return; }
    hasRow = true; remoteVersion = remote.updated_at;
    if (remote.state && typeof remote.state === "object" && !Array.isArray(remote.state)) {
      window.R.replaceState(merge(snapshot(), remote.state));
      window.R.emit("sync-merged");
    }
  }

  async function writePending() {
    if (writing) return writing;
    if (!pending) return true;
    writing = (async () => {
      try {
        const db = await client();
        if (!db || !activeUserId) return false;
        while (pending) {
          pending = false;
          let outcome = await writeOnce(db, activeUserId);
          for (let i = 0; outcome === "conflict" && i < MAX_CONFLICT_RETRIES; i++) {
            await resolveConflict(db, activeUserId);
            outcome = await writeOnce(db, activeUserId);
          }
          if (outcome !== "ok") throw new Error("Learning progress changed on another device and could not be merged yet.");
        }
        return true;
      } catch (error) {
        pending = true;
        window.R?.emit("save-error", error);
        console.error("Recalro: cloud save failed.", error);
        return false;
      }
    })();
    try { return await writing; } finally { writing = null; }
  }

  function schedule() {
    if (!activeUserId || !window.R) return;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => void writePending(), 700);
  }

  async function flush() {
    clearTimeout(timer);
    if (activeUserId && window.R) {
      pending = true;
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
    // Anonymous or another account's data must never be attached to this user.
    const sameOwner = previousOwner === userId;
    if (!sameOwner) window.R.resetForCloudUser();
    activeUserId = null;
    pending = false;

    const remote = await fetchRemote(db, userId);
    hasRow = Boolean(remote);
    remoteVersion = remote?.updated_at || null;
    const remoteState = remote?.state && typeof remote.state === "object" && !Array.isArray(remote.state) && Object.keys(remote.state).length ? remote.state : null;
    let needsWrite = !remoteState;
    if (remoteState) {
      if (sameOwner) {
        // Keep anything this device recorded that never reached the cloud (e.g. offline study).
        const merged = merge(snapshot(), remoteState);
        needsWrite = JSON.stringify(merged) !== JSON.stringify(remoteState);
        window.R.replaceState(merged);
      } else window.R.replaceState(remoteState);
    }
    local(() => localStorage.setItem(OWNER_KEY, userId));
    activeUserId = userId;
    if (needsWrite) await flush();
  }

  async function deactivate() {
    await flush();
    activeUserId = null;
    pending = false;
    remoteVersion = null;
    hasRow = false;
    clearTimeout(timer);
  }

  async function forget() {
    clearTimeout(timer);
    if (writing) await writing.catch(() => false);
    clearTimeout(timer);
    activeUserId = null;
    pending = false;
    remoteVersion = null;
    hasRow = false;
    local(() => localStorage.removeItem(OWNER_KEY));
  }

  window.RecalroCloudSync = { activate, deactivate, flush, forget, schedule };
})();
