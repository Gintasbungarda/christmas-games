/* V2 starts with a COPY of what V1 saved in this browser. V1's data is only ever read here, never written. */
window.V1COPY = (() => {
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  // Every V1 room saved in this browser, the most used one first.
  function rooms() {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('xg-tv-')) { const o = get(k); if (o && o.v === 1) out.push(o); }
    }
    return out.sort((a, b) => (b.seq || 0) - (a.seq || 0));
  }
  // What the TV needs: questions, names, games, songs, tasks and point values. Not the scores.
  function tvData() {
    const all = rooms(), r = all[0] || {};
    const quizQs = get('xg-quizqs') || (all.find((x) => Array.isArray(x.quizQs) && x.quizQs.length) || {}).quizQs || null;
    if (!all.length && !quizQs) return null;
    const d = { quizQs, music: get('xg-music') || {} };
    ['players', 'games', 'emojiSongs', 'themes', 'themeGames', 'charades', 'charadesRev', 'pts', 'teamCount', 'lang'].forEach((k) => { if (r[k] !== undefined && r[k] !== null) d[k] = r[k]; });
    // A test of one game replaces the game list for a while: take the real list then.
    if (r.testBackup && Array.isArray(r.testBackup.games)) d.games = r.testBackup.games;
    return d;
  }
  // Read a V1 database without ever creating it.
  const openOld = (name) => new Promise((res) => {
    const t = setTimeout(() => res(null), 4000), done = (v) => { clearTimeout(t); res(v); };
    try {
      const r = indexedDB.open(name);
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) {} };
      r.onsuccess = () => done(r.result);
      r.onerror = (e) => { e.preventDefault && e.preventDefault(); done(null); };
      r.onblocked = () => done(null);
    } catch (e) { done(null); }
  });
  // Copy every entry of a V1 store into the V2 store. Entries V2 already has stay as they are.
  async function copyStore(oldName, store, newDb, overwrite) {
    if (!newDb) return 0;
    const old = await openOld(oldName);
    if (!old) return 0;
    try {
      if (!old.objectStoreNames.contains(store)) return 0;
      const keys = await new Promise((res) => { const r = old.transaction(store).objectStore(store).getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => res([]); });
      let n = 0;
      for (const k of keys) { // one at a time: songs are big
        if (String(k).startsWith('pend:')) continue;
        const v = await new Promise((res) => { const r = old.transaction(store).objectStore(store).get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); });
        if (v === undefined) continue;
        const ok = await new Promise((res) => {
          const tx = newDb.transaction(store, 'readwrite'), s = tx.objectStore(store);
          const has = s.getKey(k); has.onsuccess = () => { if (overwrite || has.result === undefined) s.put(v, k); };
          tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false);
        });
        if (ok) n++;
      }
      return n;
    } catch (e) { return 0; } finally { old.close(); }
  }
  return { get, tvData, copyStore };
})();
