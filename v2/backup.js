/* The backup file, made on this device from what its browser already holds. It needs no TV and no connection.
   Saved data is only ever READ here: nothing is written, changed or removed. */
window.XGBackup = (() => {
  const { el } = XG;
  const LIMIT = 6000; // ms: storage that never answers must not hold up the file
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const hasQs = (d) => !!d && Array.isArray(d.quizQs) && d.quizQs.length > 0;
  // A TV page that was only opened once holds the built-in sample questions. They must never stand in for the real quiz.
  const texts = (qs) => JSON.stringify((qs || []).map((q) => q.q));
  const real = (d) => hasQs(d) && texts(d.quizQs) !== texts(window.CONFIG.quiz);
  // Photos and songs that ship with the app: they are safe without this device.
  const BAKED = window.BAKED || {}, shippedPhotos = new Set(Object.values(BAKED.photos || {})), shippedSongs = new Set(Object.values(BAKED.songs || {}));
  const isPtr = (v) => typeof v === 'string' && v.startsWith('idb:');
  const FIELDS = ['quizQs', 'players', 'games', 'charades', 'charadesRev', 'pts', 'emojiSongs', 'songsRev', 'themes', 'themeGames', 'teamCount'];
  const bufB64 = (buf) => { const u = new Uint8Array(buf); let o = ''; for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(o); };

  // Every entry of a database, or null when it is missing or does not answer. A missing one is never created.
  const readStore = (name, store) => new Promise((res) => {
    const out = {};
    let db = null;
    const done = (v) => { clearTimeout(t); if (db) db.close(); db = null; res(v); };
    const t = setTimeout(() => done(null), LIMIT);
    try {
      const r = indexedDB.open(name);
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) {} };
      r.onerror = (e) => { e.preventDefault(); done(null); };
      r.onsuccess = () => {
        db = r.result;
        if (!db.objectStoreNames.contains(store)) return done(null);
        const c = db.transaction(store).objectStore(store).openCursor();
        c.onerror = () => done(null);
        c.onsuccess = () => { const x = c.result; if (!x) return done(out); out[String(x.key)] = x.value; x.continue(); };
      };
    } catch (e) { done(null); }
  });

  // The saved nights of one version ('xg2' or 'xg'), the most used one first.
  function rooms(pre) {
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(pre + '-tv-')) { const o = get(k); if (o) out.push(o); } } } catch (e) {}
    return out.sort((a, b) => (b.seq || 0) - (a.seq || 0));
  }
  function tvCopy(pre) {
    const all = rooms(pre), night = all[0] || {}, d = {};
    FIELDS.forEach((k) => { if (night[k] !== undefined && night[k] !== null) d[k] = night[k]; });
    if (night.testBackup && Array.isArray(night.testBackup.games)) d.games = night.testBackup.games; // a test replaces the game list for a while
    const qs = get(pre + '-quizqs');
    if (Array.isArray(qs) && qs.length) d.quizQs = qs;
    else if (!real(d)) { const o = all.find(real); if (o) d.quizQs = o.quizQs; }
    return d;
  }

  /* Everything this browser holds: V2 first, then V1. `live` is what the host page knows from the TV right now. */
  async function collect(live) {
    const [tv2, host2, tv1, host1] = await Promise.all([readStore('xg2-audio', 'a'), readStore('xg2-host', 'k'), readStore('xg-audio', 'a'), readStore('xg-host', 'k')]);
    const images = {}, audio = {}, copies = [];
    const media = (store) => Object.entries(store || {}).forEach(([k, v]) => {
      if (k.startsWith('img:')) images[k.slice(4)] = images[k.slice(4)] || v;
      else if (k.startsWith('aud:')) audio[k.slice(4)] = audio[k.slice(4)] || v;
      else if (v instanceof ArrayBuffer) audio[k] = audio[k] || bufB64(v);
    });
    const add = (from, d) => {
      if (!real(d)) return;
      Object.entries(d.audio || {}).forEach(([id, v]) => { audio[id] = audio[id] || v; });
      copies.push({ from, at: d.at || null, data: Object.assign({}, d, { audio: undefined }) });
    };
    [tv2, host2, tv1, host1].forEach(media);
    add('Live from the TV', live);
    add('V2 on the TV', tvCopy('xg2'));
    add('V2 on the host phone', (host2 && host2.backup) || get('xg2-host-backup'));
    add('V1 on the TV', tvCopy('xg'));
    add('V1 on the host phone', (host1 && host1.backup) || get('xg-host-backup'));
    if (!copies.length) return null;

    const main = Object.assign({}, copies[0].data);
    main.quizQs = main.quizQs.map((q) => {
      const id = isPtr(q.img) && q.img.slice(4), img = id && (images[id] || (shippedPhotos.has(id) && `assets/q-${id}.jpg`));
      return img ? Object.assign({}, q, { img }) : q;
    });
    if (main.themeGames) { const g = main.themeGames; main.themes = (main.themes || []).map((n, i) => n + ' | ' + (g[i] || n)); delete main.themeGames; }
    const uses = main.quizQs.concat(main.emojiSongs || []);
    const songs = [...new Set(uses.map((x) => x.aud).filter(Boolean))];
    const noPhoto = main.quizQs.filter((q) => isPtr(q.img)).length, noSong = songs.filter((id) => !audio[id] && !shippedSongs.has(id)).length;
    const data = Object.assign({ app: 'christmas-games', v: 1 }, main, { at: new Date().toISOString(), audio, images, copies });
    return { data, others: copies.slice(1).filter((c) => JSON.stringify(c.data.quizQs) !== JSON.stringify(copies[0].data.quizQs)).length, questions: main.quizQs.length, photos: main.quizQs.filter((q) => q.img).length - noPhoto, songs: songs.length - noSong, noPhoto, noSong };
  }

  const fileName = () => `christmas-games-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  /* The file is ready before the button shows, so the tap itself starts the download. Browsers block one that starts later. */
  async function panel(live) {
    let r = null;
    try { r = await collect(live); } catch (e) { console.warn('backup', e); return el('p', { class: 'sub' }, 'The saved quiz could not be read here. Nothing was changed. Please tell Claude: ' + e.message); }
    if (!r) return el('p', { class: 'sub' }, 'No quiz is saved in this browser. Open this page on the host phone, or on the computer that showed the TV page, in the same browser you used then.');
    const file = new File([JSON.stringify(r.data)], fileName(), { type: 'application/json' }), url = URL.createObjectURL(file);
    const mb = file.size / 1048576, said = el('p', { class: 'note', role: 'status' });
    const lost = [r.noPhoto && count(r.noPhoto, 'photo'), r.noSong && count(r.noSong, 'song')].filter(Boolean).join(' and ');
    const canShare = (() => { try { return !!navigator.canShare && navigator.canShare({ files: [file] }); } catch (e) { return false; } })();
    const share = () => navigator.share({ files: [file] }).then(() => { said.textContent = 'Shared.'; }, (e) => { if (e.name !== 'AbortError') said.textContent = 'Sharing did not work here. Use “Save the file”.'; });
    return el('div', { class: 'bk' },
      el('section', { class: 'tcard' }, el('h2', {}, count(r.questions, 'question')), el('p', { class: 'sub' }, `${count(r.photos, 'photo')}, ${count(r.songs, 'song')}, ${mb < 0.1 ? 'under 0.1' : mb.toFixed(1)} MB`),
        r.others ? el('p', { class: 'sub' }, `${count(r.others, 'other saved version')} of the quiz ${r.others === 1 ? 'is' : 'are'} in the file too.`) : null,
        lost ? el('p', { class: 'sub' }, `${lost} ${r.noPhoto + r.noSong === 1 ? 'is' : 'are'} not on this device. Save the file on the TV’s computer too.`) : null),
      el('div', { class: 'actions' },
        el('a', { class: 'btn foil', href: url, download: file.name, onclick: () => { said.textContent = 'Look for the file in Downloads. On an iPhone: the Files app.'; } }, 'Save the file'),
        canShare ? el('button', { class: 'btn quiet', onclick: share }, 'Share the file') : null, said));
  }
  return { collect, panel };
})();
