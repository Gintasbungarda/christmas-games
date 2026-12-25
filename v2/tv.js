/* Christmas games · TV page.
   The TV is the source of truth: it keeps the night's state, saves it in localStorage,
   and phones (host + captains) talk to it over PeerJS. */
(() => {
  const { $, el, esc, sounds, tileUrl, TILE_ORDER, SYMBOLS, COLORS, symbolImg, TEAM_DEFAULTS } = XG;
  const P = XG.hashParams();
  const ROOM = (P.r || '').toUpperCase();
  const HOST_KEY = P.k || '';
  if (!ROOM || !HOST_KEY) {
    document.body.innerHTML = '<p style="font:32px sans-serif;color:#F2EFE6;padding:96px">This TV link is missing its room code. Open the start page and use the TV link from there.</p>';
    return;
  }
  const SAVE_KEY = 'xg2-tv-' + ROOM;

  /* ---------------- stage scaling ---------------- */
  const stage = $('#stage');
  function fit() {
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    stage.style.transform = `scale(${s}) translate(-50%, -50%)`;
    stage.style.transformOrigin = '0 0';
    stage.style.left = '50%'; stage.style.top = '50%';
    stage.style.transform = `translate(-50%, -50%) scale(${s})`;
    stage.style.transformOrigin = '50% 50%';
  }
  addEventListener('resize', fit); fit();

  /* ---------------- state ---------------- */
  const now = () => Date.now();
  function kickoffFrom(hhmm) {
    const [h, m] = String(hhmm).split(':').map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    // A time more than 6 hours in the past means tomorrow.
    if (d.getTime() < now() - 6 * 3600e3) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  const QTYPES = ['choice', 'music', 'image', 'text', 'order'];
  /* Uploaded songs: kept in IndexedDB on the TV (too big for localStorage), played from blob URLs */
  const audioUrls = {};
  let audioEl = null;
  const idb = new Promise((res) => { try { const r = indexedDB.open('xg2-audio', 1); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } }).then(async (db) => {
    // First start of V2 in this browser: copy the songs and photos V1 saved here (V1 keeps its own).
    if (db && !localStorage.getItem('xg2-media-copied')) { await V1COPY.copyStore('xg-audio', 'a', db, false); try { localStorage.setItem('xg2-media-copied', '1'); } catch (e) {} }
    return db;
  });
  const audioSecs = {}; // length of each saved song, from its WAV header
  const addUrl = (id, buf) => { try { audioSecs[id] = Math.round((buf.byteLength - 44) / new DataView(buf).getUint32(28, true)); } catch (e) {} audioUrls[id] = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })); };
  /* Photos in questions are big: they live in IndexedDB too; localStorage only keeps a short "idb:id" pointer. */
  const imgStore = {};
  const hashMemo = new Map();
  const hashStr = (str) => { const mk = str.length + ':' + str.slice(60, 120) + str.slice(-60); if (hashMemo.has(mk)) return hashMemo.get(mk); const h = hashStr0(str); hashMemo.set(mk, h); return h; };
  const hashStr0 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + str.length.toString(36); };
  // A photo is only swapped for a short "idb:id" pointer once the IndexedDB write is CONFIRMED.
  // Until then (or if this browser cannot keep IndexedDB at all) the picture stays inside the saved state.
  const imgPersisted = {};
  function packImgs(key, val) {
    if (key === 'img' && typeof val === 'string' && val.startsWith('data:')) {
      const id = hashStr(val);
      imgStore[id] = val;
      if (!imgPersisted[id]) {
        imgPersisted[id] = 0;
        idb.then((db) => {
          if (!db) return;
          try { const tx = db.transaction('a', 'readwrite'); tx.objectStore('a').put(val, 'img:' + id); tx.oncomplete = () => { imgPersisted[id] = 1; }; } catch (e) {}
        });
      }
      return imgPersisted[id] === 1 ? 'idb:' + id : val;
    }
    return val;
  }
  let assetsLoaded = false;
  const missingAssets = () => {
    const need = { img: [], aud: [] };
    if (typeof S === 'undefined' || !S || !Array.isArray(S.quizQs)) return need;
    S.quizQs.forEach((q) => {
      if (typeof q.img === 'string' && q.img.startsWith('idb:') && !imgStore[q.img.slice(4)]) need.img.push(q.img.slice(4));
      if (q.aud && !audioUrls[q.aud]) need.aud.push(q.aud);
    });
    (S.emojiSongs || []).forEach((x) => { if (x.aud && !audioUrls[x.aud] && !songFile(x) && !need.aud.includes(x.aud)) need.aud.push(x.aud); });
    return need;
  };
  /* Photos and songs that ship with the app as files never depend on this browser's storage. */
  const BAKED = Object.assign({ photos: {}, songs: {}, music: {} }, window.BAKED);
  const songFile = (x) => (x && !x.muted && BAKED.music[x.title]) || null;
  /* Fetched ahead of time. The game symbols go first; then the songs, one at a time, so 45 MB of music never holds up a picture or a phone. */
  const bakedUrls = {}, gamePics = {};
  const fetchUrl = async (file) => { const r = await fetch(file); if (!r.ok) throw new Error(file); return URL.createObjectURL(await r.blob()); };
  (async () => {
    await Promise.all(Object.keys(THUMBS).map(async (file) => {
      try { const im = new Image(); im.src = await fetchUrl(file); await im.decode(); gamePics[file] = im; sharpen(file, im.src); } catch (e) { /* the small one is shown */ }
    }));
    for (const b of [{ file: BAKED.opening }, ...BAKED.champions, ...Object.values(BAKED.music)]) {
      if (!bakedUrls[b.file]) try { bakedUrls[b.file] = await fetchUrl(b.file); } catch (e) { /* it plays from the network */ }
    }
  })();
  // The small symbol only stands in until the full picture is here.
  const sharpen = (file, url) => document.querySelectorAll('img').forEach((i) => { if (i.src === THUMBS[file]) i.src = url; });
  const gamePic = (file) => (gamePics[file] ? gamePics[file].src : THUMBS[file] || file);
  const bakedPhotoIds = new Set(Object.values(BAKED.photos));
  const qHash = (q) => hashStr0(String(q.q || '').replace(/\s+/g, ' ').trim().toLowerCase());
  const photoFile = (id) => 'assets/q-' + id + '.jpg';
  const isPtr = (v) => typeof v === 'string' && v.startsWith('idb:');
  // Point every photo at something that can be shown: the shipped file, else the copy kept in memory.
  function settleImgs() {
    if (typeof S === 'undefined' || !S || !Array.isArray(S.quizQs)) return false;
    let changed = false;
    S.quizQs.forEach((q) => {
      if (typeof q.img !== 'string') return;
      const id = isPtr(q.img) ? q.img.slice(4) : q.img.startsWith('data:') ? hashStr(q.img) : '';
      const to = id && bakedPhotoIds.has(id) ? photoFile(id) : isPtr(q.img) && imgStore[id] ? imgStore[id] : q.img;
      if (to !== q.img) { q.img = to; changed = true; }
    });
    return changed;
  }
  // Everything worth trying for one question's photo, best first.
  function photoSources(q) {
    const id = isPtr(q.img) ? q.img.slice(4) : '', byText = BAKED.photos[qHash(q)];
    return [isPtr(q.img) ? imgStore[id] : q.img, byText && photoFile(byText)].filter((x, i, a) => x && a.indexOf(x) === i);
  }
  function quizPhoto(q) {
    const list = photoSources(q), img = el('img', { alt: '' });
    let i = 0, laps = 0;
    const next = () => {
      if (i < list.length) { img.src = list[i++]; return; }
      img.removeAttribute('src'); // never show a broken-picture icon
      if (laps++ < 5) setTimeout(() => { if (img.isConnected) { list.splice(0, list.length, ...photoSources(q)); i = 0; next(); } }, 1500); // a network hiccup, or the host phone is still sending it
    };
    img.addEventListener('error', next);
    next();
    return img;
  }
  // Really open every photo and song, so the host can see before the night that all of them work.
  const media = { sig: '', busy: false, total: 0, missing: [] };
  const opens = (src) => new Promise((res) => { const im = new Image(); const t = setTimeout(() => res(false), 8000); im.onload = () => { clearTimeout(t); res(im.naturalWidth > 0); }; im.onerror = () => { clearTimeout(t); res(false); }; im.src = src; });
  async function checkMedia() {
    if (!assetsLoaded || media.busy) return;
    const list = S.quizQs, sig = JSON.stringify(list.map((q) => [q.type, qHash(q), isPtr(q.img) ? q.img + !!imgStore[q.img.slice(4)] : hashStr(q.img || ''), q.aud, !!audioUrls[q.aud]]));
    const songs = S.emojiSongs || [], esig = JSON.stringify(songs.map((x) => [x.title, x.aud, !!audioUrls[x.aud], !!x.muted]));
    if (sig + esig === media.sig) return;
    media.busy = true;
    const missing = []; let total = 0;
    for (let n = 0; n < list.length; n++) {
      const q = list[n];
      if (q.type === 'image') { total++; let ok = false; for (const src of photoSources(q)) if (await opens(src)) { ok = true; break; } if (!ok) missing.push('question ' + (n + 1)); }
      if (q.type === 'music' && q.aud) { total++; if (!audioUrls[q.aud]) missing.push('question ' + (n + 1)); }
    }
    for (let n = 0; n < songs.length; n++) {
      const x = songs[n], f = songFile(x);
      if (!x.aud && !f) continue;
      total++;
      let ok = !!(x.aud && audioUrls[x.aud]) || !!(f && bakedUrls[f.file]);
      if (!ok && f) ok = await fetch(f.file, { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
      if (!ok) missing.push('EmojiMedia song ' + (n + 1));
    }
    Object.assign(media, { sig: missing.length ? '' : sig + esig, busy: false, total, missing });
    broadcast();
  }
  setInterval(() => checkMedia().catch(() => { media.busy = false; }), 5000);
  async function loadBaked() {
    await Promise.all(missingAssets().aud.map(async (id) => { try { const r = await fetch('assets/s-' + id + '.wav'); if (r.ok) addUrl(id, await r.arrayBuffer()); } catch (e) {} }));
  }
  function resolveImgs() {
    if (!settleImgs()) return;
    broadcast();
    if (S.stage === 'quiz' && S.quiz && S.quiz.phase !== 'intro') show('quiz', false);
  }
  // Storage may be empty, broken or never answer at all (Safari does that): the quiz must be ready in every case.
  function mediaReady() { loadBaked().then(() => { resolveImgs(); assetsLoaded = true; broadcast(); checkMedia().catch(() => { media.busy = false; }); }); }
  setTimeout(() => { if (!assetsLoaded) mediaReady(); }, 3000);
  const loadIdb = (db) => new Promise((res) => {
    if (!db) return res();
    try {
      const r = db.transaction('a').objectStore('a').openCursor();
      r.onerror = () => res();
      r.onsuccess = () => {
        const c = r.result; if (!c) return res();
        const k = String(c.key);
        if (k.startsWith('img:')) { imgStore[k.slice(4)] = c.value; imgPersisted[k.slice(4)] = 1; } else addUrl(c.key, c.value);
        c.continue();
      };
    } catch (e) { res(); }
  });
  idb.then(loadIdb).then(() => setTimeout(mediaReady, 0));
  function storeAudio(id, buf) {
    if (!/^[a-z0-9]{6,24}$/.test(String(id || '')) || !buf || !(buf.byteLength > 1000 && buf.byteLength < 24e6)) return;
    addUrl(id, buf);
    idb.then((db) => { if (db) db.transaction('a', 'readwrite').objectStore('a').put(buf, id); });
  }
  // Songs arrive in small numbered parts. Each one is confirmed, so a dropped link only pauses the upload.
  const parts = new Map(); // id -> { total, got: [] }
  function audPart(m, reply) {
    const id = String(m.id || ''), n = Number(m.n), total = Number(m.total);
    if (!/^[a-z0-9]{6,24}$/.test(id) || !(total > 0 && total <= 400) || !(n >= 0 && n < total) || !m.data) return;
    const finish = () => {
      const x = m.song && S.emojiSongs[m.song.i];
      if (x && (x.aud !== id || x.from !== m.song.from)) { x.aud = id; delete x.muted; x.from = Math.max(0, Math.min(3600, Number(m.song.from) || 0)); commit(); }
      reply({ id, next: total, done: true });
    };
    if (audioUrls[id]) return finish();
    let p = parts.get(id);
    if (!p || p.total !== total) { p = { total, got: new Array(total) }; parts.set(id, p); }
    p.got[n] = new Uint8Array(m.data).slice();
    let next = 0; while (next < total && p.got[next]) next++;
    if (next < total) return reply({ id, next });
    const all = new Uint8Array(p.got.reduce((a, c) => a + c.length, 0));
    let at = 0; p.got.forEach((c) => { all.set(c, at); at += c.length; });
    parts.delete(id);
    storeAudio(id, all.buffer);
    if (audioUrls[id]) finish(); else reply({ id, next: 0, failed: true });
  }
  function stopAudio() { if (audioEl) { try { audioEl.pause(); } catch (e) {} audioEl = null; } }
  // EmojiMedia: the real song plays on the results, from the second the host chose, until the next song starts.
  function playSong(x) {
    stopAudio();
    const file = songFile(x);
    const src = x && ((x.aud && audioUrls[x.aud]) || (file && (bakedUrls[file.file] || file.file)));
    if (!src) return;
    const a = new Audio(src), from = Math.max(0, Number(x.from != null ? x.from : file && file.from) || 0);
    const start = () => { a.currentTime = from < a.duration ? from : 0; a.play().catch(() => {}); };
    a.addEventListener('loadedmetadata', start, { once: true });
    a.addEventListener('ended', start);
    audioEl = a;
  }
  // The champions' song: starts with the reveal, goes on over the final table, until the host stops it or leaves the podium.
  let champAudio = null, champTimer = 0;
  function stopChampions() {
    clearTimeout(champTimer);
    if (champAudio) { champAudio.pause(); champAudio = null; }
    S.song = false;
  }
  function playChampions(delay = 0) {
    stopChampions();
    const { file, from } = BAKED.champions[S.champPick] || BAKED.champions[0], a = new Audio(bakedUrls[file] || file);
    const start = () => { a.currentTime = from; if (!S.codes) a.play().catch(() => {}); };
    a.preload = 'auto';
    a.addEventListener('loadedmetadata', () => { a.currentTime = from; }, { once: true });
    a.addEventListener('ended', start);
    a.addEventListener('error', () => { if (champAudio === a) { stopChampions(); commit(); sounds.fanfareLong(); } }); // no song: the old fanfare
    champAudio = a; S.song = true;
    champTimer = setTimeout(() => { if (a.readyState) start(); else a.addEventListener('loadedmetadata', start, { once: true }); }, delay);
    commit();
  }
  /* Music from the end of the countdown until the first game starts: the opening song, then the Christmas songs.
     Quieter once people talk and the draw has its own sounds. S.opened = the countdown ran out in front of everyone. */
  const PARTY = { countdown: 1, gameon: 1, roster: .5, drawing: .3, teams: .5, captains: .5, entrance: .25 };
  const party = { audio: null, opening: false, i: 0, errors: 0, fade: 0 };
  const partyVol = () => (S.partyOff || S.inTest || S.rounds.length || S.round >= 0 || (S.stage === 'countdown' && !(S.opened && S.kickoff <= now())) ? 0 : PARTY[S.stage] || 0);
  function fadeParty(to, done) {
    clearInterval(party.fade);
    const a = party.audio, from = a.volume, t0 = performance.now();
    party.fade = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / 1200);
      a.volume = from + (to - from) * k;
      if (k === 1) { clearInterval(party.fade); if (done) done(); }
    }, 50);
  }
  function partySong() {
    const file = party.opening ? BAKED.opening : BAKED.party[party.i % BAKED.party.length], a = new Audio(bakedUrls[file] || file);
    const next = () => { if (party.audio !== a) return; if (party.opening) party.opening = false; else party.i++; partySong(); };
    a.volume = partyVol();
    a.addEventListener('playing', () => { party.errors = 0; });
    a.addEventListener('ended', next);
    a.addEventListener('error', () => { if (++party.errors <= BAKED.party.length) next(); else if (party.audio === a) party.audio = null; });
    party.audio = a;
    if (!S.codes) a.play().catch(() => {});
  }
  function syncParty() {
    const vol = partyVol(), a = party.audio;
    if (!vol) { if (a) fadeParty(0, () => { a.pause(); if (party.audio === a) party.audio = null; }); return; }
    if (!a) { party.opening = S.stage === 'countdown' || S.stage === 'gameon'; partySong(); return; }
    if (S.codes) { a.pause(); return; }
    if (a.paused) a.play().catch(() => {}); // after a pause, or the first tap on a reloaded TV
    fadeParty(vol);
  }
  function playQ(Q) {
    stopAudio();
    const baked = Q.aud && BAKED.songs[qHash(Q)], src = Q.aud && (audioUrls[Q.aud] || (baked && 'assets/s-' + baked + '.wav'));
    if (src) { audioEl = new Audio(src); audioEl.loop = true; /* only the host stops it (Next) */ audioEl.play().catch(() => {}); }
    else sounds.playTune(Q.tune);
  }
  const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  async function makeBackup(have) { // have: song ids the phone already holds, so they are not sent again
    const audio = {};
    for (const Q of S.quizQs.concat(S.emojiSongs || [])) if (Q.aud && audioUrls[Q.aud] && !audio[Q.aud] && !(have || []).includes(Q.aud)) { try { audio[Q.aud] = b64(await (await fetch(audioUrls[Q.aud])).arrayBuffer()); } catch (e) {} }
    return { app: 'christmas-games', v: 1, at: new Date().toISOString(), quizQs: S.quizQs, audio, players: S.players, games: S.games, charades: S.charades, charadesRev: S.charadesRev, pts: S.pts || {}, emojiSongs: S.emojiSongs, songsRev: S.songsRev, themes: S.themes.map((n, i) => n + ' | ' + (S.themeGames[i] || n)), teamCount: S.teamCount };
  }
  function restoreBackup(d) {
    if (!d || d.app !== 'christmas-games') return;
    Object.entries(d.audio || {}).forEach(([id, str]) => { try { const bin = atob(str); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); storeAudio(id, u.buffer); } catch (e) {} });
    const l = cleanQuiz(d.quizQs); if (l.length) S.quizQs = l;
    if (Array.isArray(d.players) && !S.draw) S.players = d.players.map((x) => String(x).trim()).filter(Boolean).slice(0, 40);
    if (Array.isArray(d.charades) && d.charades.length && (d.charadesRev || 0) >= CONFIG.charadesRev) S.charades = d.charades.map((x) => String(x).slice(0, 160)).slice(0, 20);
    if (d.pts) { S.pts = XG.points.clean(d.pts); XG.points.apply(S.pts); }
    if (Array.isArray(d.emojiSongs) && d.emojiSongs.length) { S.emojiSongs = d.emojiSongs.slice(0, 40); S.songsRev = d.songsRev; addNewSongs(S); }
    if (Array.isArray(d.themes) && d.themes.length) { const p = parseThemes(d.themes); S.themes = p.th; S.themeGames = p.gm; }
    if (Array.isArray(d.games) && !S.rounds.length) S.games = d.games.map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
    commit();
  }
  // A copy of the questions that survives new rooms and resets (same browser).
  function defaultQs() {
    try { const g = JSON.parse(localStorage.getItem('xg2-quizqs')); const l = cleanQuiz(g); if (l.length) return l; } catch (e) {}
    // No copy yet: rescue the questions from the most used older room saved in this browser.
    try {
      let best = null, bestSeq = -1;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith('xg2-tv-')) continue;
        const o = JSON.parse(localStorage.getItem(k));
        if (o && Array.isArray(o.quizQs) && o.quizQs.length && (o.seq || 0) > bestSeq) { best = o; bestSeq = o.seq || 0; }
      }
      if (best) { const l = cleanQuiz(best.quizQs); if (l.length) return l; }
    } catch (e) {}
    return cleanQuiz(CONFIG.quiz);
  }
  let lastQsCopy = '';
  function copyQs() { try { const j = JSON.stringify(S.quizQs, packImgs); if (j !== lastQsCopy && j !== JSON.stringify(cleanQuiz(CONFIG.quiz))) { localStorage.setItem('xg2-quizqs', j); lastQsCopy = j; } } catch (e) {} }
  function cleanQuiz(list) {
    const out = [];
    (Array.isArray(list) ? list : []).slice(0, 60).forEach((x) => {
      if (!x || !QTYPES.includes(x.type)) return;
      const q = { type: x.type, q: String(x.q || '').trim().slice(0, 240), bonus: !!x.bonus };
      if (!q.q) return;
      if (x.type === 'text') {
        q.answers = (Array.isArray(x.answers) ? x.answers : []).map((a) => String(a).trim().slice(0, 60)).filter(Boolean).slice(0, 10);
        if (!q.answers.length) return;
      } else {
        q.options = (Array.isArray(x.options) ? x.options : []).map((a) => String(a).trim().slice(0, 80)).slice(0, 6);
        if (x.type === 'order') x.correct = 0;
        q.correct = Number(x.correct);
        if (x.multi && Array.isArray(x.corrects)) {
          q.corrects = [...new Set(x.corrects.map(Number))].filter((i) => i >= 0 && i < q.options.length).sort();
          if (q.corrects.length) { q.multi = true; q.correct = q.corrects[0]; }
        }
        if (q.options.length < 2 || q.options.some((a) => !a) || !(q.correct >= 0 && q.correct < q.options.length)) return;
      }
      if (x.type === 'image') {
        const img = String(x.img || '');
        if (!(/^assets\/[a-z0-9._-]+$/i.test(img) || /^idb:[a-z0-9]+$/.test(img) || (/^data:image\/(jpeg|png|webp);base64,/.test(img) && img.length < 900000))) return;
        q.img = img;
      }
      if (x.type === 'music') { q.tune = XG.TUNES[x.tune] ? x.tune : 'silent'; if (/^[a-z0-9]{6,24}$/.test(String(x.aud || ''))) q.aud = x.aud; }
      out.push(q);
    });
    return out;
  }
  // Themes are written "Theme | Game name". The theme is what gets picked, the game is what is then played.
  const parseThemes = (lines) => { const th = [], gm = []; lines.forEach((s) => { const [a, b] = String(s).split('|'); const n = (a || '').trim().slice(0, 40); if (n) { th.push(n); gm.push(((b || '').trim() || n).slice(0, 40)); } }); return { th: th.slice(0, 8), gm: gm.slice(0, 8) }; };
  /* The first start copies the questions, names, songs and point values V1 has in this browser. */
  const SEED = 'xg2-seed';
  const seed = () => { try { return JSON.parse(localStorage.getItem(SEED)) || {}; } catch (e) { return {}; } };
  function copyFromV1() {
    const d = V1COPY.tvData(); if (!d) return null;
    try {
      if (d.quizQs) localStorage.setItem('xg2-quizqs', JSON.stringify(d.quizQs));
      localStorage.setItem('xg2-music', JSON.stringify(d.music || {}));
      localStorage.setItem(SEED, JSON.stringify(Object.assign({}, d, { quizQs: undefined, music: undefined })));
    } catch (e) { console.warn('copy failed', e); }
    return d;
  }
  if (!localStorage.getItem(SEED)) copyFromV1();
  // The parts of the state that are the host's own work, not tonight's scores.
  const KEEP = ['champPick', 'players', 'emojiSongs', 'themes', 'themeGames', 'charades', 'charadesRev', 'pts', 'teamCount', 'lang', 'fx'];
  // Songs added to config.js after a night was saved join it once; a song the host deletes later stays deleted.
  function addNewSongs(o) {
    const have = o.songsRev || 1;
    (CONFIG.emojiSongs || []).forEach((c) => { if ((c.rev || 1) > have && !o.emojiSongs.some((x) => x.title === c.title)) o.emojiSongs.push(JSON.parse(JSON.stringify(c))); });
    o.songsRev = CONFIG.songsRev;
  }
  function withKept(o, from) {
    KEEP.forEach((k) => { if (from[k] !== undefined && from[k] !== null) o[k] = JSON.parse(JSON.stringify(from[k])); });
    if (Array.isArray(from.emojiSongs)) { o.songsRev = from.songsRev; addNewSongs(o); }
    o.timedAdded = true;
    o.games = [CONFIG.quizName].concat((o.themeGames || []).filter((g, i, a) => g && a.indexOf(g) === i && g !== CONFIG.quizName));
    return o;
  }
  async function importV1() {
    const d = copyFromV1(); if (!d) return;
    if (S.rounds.length || S.draw) { const games = S.games; withKept(S, d); S.games = games; } else withKept(S, d);
    S.quizQs = defaultQs(); XG.points.apply(S.pts);
    S.emojiSongs.forEach((x) => { const m = (d.music || {})[x.title]; if (m && !x.aud) Object.assign(x, m); });
    const db = await idb; await V1COPY.copyStore('xg-audio', 'a', db, true);
    await loadIdb(db); commit(); show(S.stage, false);
  }
  function freshState() {
    return withKept({
      v: 1,
      stage: 'countdown',
      kickoff: kickoffFrom(CONFIG.defaultKickoff),
      kickoffSet: false,
      players: CONFIG.players.slice(),
      games: CONFIG.games.slice(),
      teamCount: [2, 3, 4].includes(CONFIG.teamCount) ? CONFIG.teamCount : 4,
      teams: [],
      draw: null,          // { order:[{name, team}], startedAt }
      round: -1,           // index into games of the current/last round
      rounds: [],          // [{ game, scores:[...] }]
      podium: 0,           // reveal step
      themes: parseThemes(CONFIG.themes).th,
      themeGames: parseThemes(CONFIG.themes).gm,
      themesUsed: [],
      th: null,            // theme pick: { pick: index or -1 }
      pickedFor: -1,       // game index whose theme is already picked
      emojiSongs: JSON.parse(JSON.stringify(CONFIG.emojiSongs || [])),
      songsRev: CONFIG.songsRev,
      charades: (CONFIG.charades || []).slice(), charadesRev: CONFIG.charadesRev,
      emoji: null,         // { idx, phase: intro|play|buzzed|reveal|board, startAt, dur, buzz, out, gained, scores, winner, pausedLeft }
      quizQs: defaultQs(),
      quiz: null,          // { idx, phase: intro|q|reveal|done, startAt, dur, answers, gained, scores }
      seq: 0,
    }, seed());
  }
  let S;
  try { S = JSON.parse(localStorage.getItem(SAVE_KEY)) || freshState(); } catch (e) { S = freshState(); }
  if (!S || S.v !== 1) S = freshState();
  XG.points.apply(S.pts);
  // Placeholder theme/game names from an older build are replaced by the real ones in config.js (once, before any theme game was played).
  if (Array.isArray(S.themes) && (S.themes.some((n) => /^Theme \d/.test(n)) || (S.themeGames || []).some((n) => /^Game \d/.test(n))) && (S.rounds || []).length <= 1) {
    const p = parseThemes(CONFIG.themes); S.themes = p.th; S.themeGames = p.gm;
    S.games = [CONFIG.quizName || (CONFIG.games || [])[0]].concat(p.gm).filter(Boolean);
  }
  // Songs saved before lyrics existed get them from config.js (matched by title).
  if (Array.isArray(S.emojiSongs)) S.emojiSongs.forEach((x) => { const c = (CONFIG.emojiSongs || []).find((y) => y.title === x.title); if (c && !x.lyrics && c.lyrics) x.lyrics = c.lyrics; if (c && c.pairs && !(x.pairs && x.pairs.length)) x.pairs = c.pairs; });
  if (!Array.isArray(S.quizQs) || JSON.stringify(S.quizQs) === JSON.stringify(cleanQuiz(CONFIG.quiz))) S.quizQs = defaultQs();
  const OLD_SAMPLE = 'Agnė|Tomas|Rūta|Mindaugas|Eglė|Darius|Ieva|Paulius|Gabija|Lukas|Vilma|Kęstutis';
  if (Array.isArray(S.players) && S.players.join('|') === OLD_SAMPLE && !S.draw) S.players = CONFIG.players.slice();
  // The quiz round is recognised by name, ignoring capitals, accents and punctuation ("Quiz" and "(š)Protmūšis" both count).
  const normName = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const isQuizName = (g) => { const n = normName(g); return n === normName(CONFIG.quizName) || n === 'quiz'; };
  const isTurnsName = (g) => normName(g) === normName(CONFIG.turnsName || 'Rėk Muč Pūstukas');
  const isMathName = (g) => normName(g) === normName(CONFIG.mathName || 'SkaičOK');
  const isTilesName = (g) => normName(g) === normName(CONFIG.tilesName || 'Kalėdų eilutė');
  const isEmojiName = (g) => normName(g) === normName(CONFIG.emojiName || 'EmojiMedia');
  const symbolFor = (g) => (CONFIG.gameSymbols || {})[normName(g)] || '';
  if (Array.isArray(S.games)) S.games = S.games.map((g) => (isQuizName(g) ? CONFIG.quizName : g));
  if (!S.rounds.length && Array.isArray(S.games) && !S.games.some(isQuizName)) S.games.unshift(CONFIG.quizName);
  if (S.quiz === undefined) S.quiz = null;
  if (!Array.isArray(S.emojiSongs)) S.emojiSongs = JSON.parse(JSON.stringify(CONFIG.emojiSongs || []));
  if ((S.emojiSongs.length === 2 && /On Fire/.test(S.emojiSongs[0].title)) || (S.emojiSongs.length === 6 && !S.emojiSongs.some((x) => x.mult) && /Sisters on Wire/.test(S.emojiSongs[0].title))) S.emojiSongs = JSON.parse(JSON.stringify(CONFIG.emojiSongs || [])); // replace the old placeholders
  addNewSongs(S);
  if (S.emoji === undefined) S.emoji = null;
  // A new link starts a new room: give its songs the music this TV already has.
  (() => { let m = {}; try { m = JSON.parse(localStorage.getItem('xg2-music')) || {}; } catch (e) {}
    try { // music saved before this copy existed lives in the older rooms
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k || !k.startsWith('xg2-tv-')) continue; const o = JSON.parse(localStorage.getItem(k)); ((o && o.emojiSongs) || []).forEach((x) => { if (x.aud && !m[x.title]) m[x.title] = { aud: x.aud, from: x.from || 0 }; }); }
    } catch (e) {}
    S.emojiSongs.forEach((x) => { if (!x.aud && m[x.title]) Object.assign(x, m[x.title]); });
  })();
  if (S.turns === undefined) S.turns = null;
  if (S.turns && S.turns.order) { const T = S.turns, tot = (S.teams || []).map(() => 0); T.order.forEach((ti, k) => { tot[ti] += T.pts[k] || 0; }); S.turns = { phase: T.phase, pts: tot }; } // saved by an older build
  if (S.clock === undefined) S.clock = null;
  if (!Array.isArray(S.charades) || (S.charadesRev || 0) < CONFIG.charadesRev) { S.charades = (CONFIG.charades || []).slice(); S.charadesRev = CONFIG.charadesRev; }
  if (S.math === undefined) S.math = null;
  if (!Array.isArray(S.adj)) S.adj = [];
  if (S.tiles === undefined) S.tiles = null;
  if (!Array.isArray(S.themes)) { S.themes = parseThemes(CONFIG.themes).th; S.themeGames = parseThemes(CONFIG.themes).gm; }
  if (!Array.isArray(S.themeGames) || S.themeGames.length !== S.themes.length) S.themeGames = S.themes.slice();
  if (!Array.isArray(S.themesUsed)) S.themesUsed = [];
  if (typeof S.pickedFor !== 'number') S.pickedFor = -1;
  // The eating game got its real name after v74: rename it in nights already saved.
  (() => {
    const old = 'Valgymo iššūkis', fix = (g) => (g === old ? CONFIG.eatName : g);
    if (Array.isArray(S.games)) S.games = S.games.map(fix);
    if (Array.isArray(S.themeGames)) S.themeGames.forEach((g, i) => { if (g === old) { S.themeGames[i] = CONFIG.eatName; if (S.themes[i] === 'Skanėstai') S.themes[i] = 'Maistas'; } });
    (S.rounds || []).forEach((r) => { r.game = fix(r.game); });
  })();
  // Saved nights from before the two timed games get them once.
  if (!S.timedAdded) {
    S.timedAdded = true;
    const p = parseThemes(CONFIG.themes);
    p.gm.forEach((g, i) => {
      if (![CONFIG.charadesName, CONFIG.eatName].includes(g) || !Array.isArray(S.themeGames) || S.themeGames.includes(g)) return;
      S.themes.push(p.th[i]); S.themeGames.push(g);
      if (!S.games.includes(g)) S.games.push(g);
    });
  }
  if (S.th === undefined) S.th = null;
  if (S.th) delete S.th.closed; // the TV was reloaded behind the curtain
  if (!BAKED.champions[S.champPick]) S.champPick = 0;
  S.song = false; // music never survives a reload
  if (S.stage === 'drawing' && !(S.draw && Array.isArray(S.draw.queue))) { S.stage = 'roster'; S.draw = null; }
  const MUSIC = 'xg2-music';
  const savedMusic = () => { try { return JSON.parse(localStorage.getItem(MUSIC)) || {}; } catch (e) { return {}; } };
  function copyMusic() {
    try {
      const m = savedMusic(); let changed = false;
      (S.emojiSongs || []).forEach((x) => { if (x.aud && (!m[x.title] || m[x.title].aud !== x.aud || m[x.title].from !== x.from)) { m[x.title] = { aud: x.aud, from: x.from || 0 }; changed = true; } });
      if (changed) localStorage.setItem(MUSIC, JSON.stringify(m));
    } catch (e) {}
  }
  const forgetMusic = (title) => { try { const m = savedMusic(); delete m[title]; localStorage.setItem(MUSIC, JSON.stringify(m)); } catch (e) {} };
  function save() { copyMusic(); copyQs(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S, packImgs)); } catch (e) { console.warn('save failed', e); } }

  function makeTeams(n) {
    return TEAM_DEFAULTS.slice(0, n).map((d, i) => ({
      id: i, symbol: d.symbol, color: d.color, name: STR.team(SYMBOLS[d.symbol].label),
      members: [], key: XG.randomCode(10), ready: false,
    }));
  }
  const teamColor = (t) => COLORS[t.color].hex;
  const totals = () => S.teams.map((t, i) => S.rounds.reduce((a, r) => a + (r.scores[i] || 0), 0));
  const rawLeaders = () => { const tot = totals(); const mx = Math.max(...tot); return tot.map((v, i) => i).filter((i) => tot[i] === mx); };
  const leaders = () => (S.stage === 'theme' && S.th && S.th.chooser != null ? [S.th.chooser] : rawLeaders());

  /* ---------------- transport ---------------- */
  const clients = new Map(); // peerId -> {role, team}
  const handled = new Set(); // numbers of the commands already done: a phone repeats a command when the link dropped before our answer
  const connected = () => S.teams.map((t, i) => [...clients.values()].some((c) => c.role === 'captain' && c.team === i));
  function linkChanged() { if (S.codes) renderCodes(true); clients.forEach((c, id) => { if (c.role === 'host') host.send(id, { t: 'state', s: stateFor(c) }); }); }
  function stateFor(c) {
    // The questions can hold photos of several MB. Captains never get them, the host only when they changed.
    const own = c && c.role === 'host', s = JSON.parse(JSON.stringify(S, (k, v) => (k === 'quizQs' || (!own && k === 'emojiSongs') ? undefined : v)));
    if (own) { const qs = JSON.stringify(S.quizQs); if (c.qs !== qs) { c.qs = qs; s.quizQs = JSON.parse(qs); } }
    if (!c || c.role !== 'host') s.teams.forEach((t) => delete t.key);
    if (c && c.role === 'host') s.media = assetsLoaded ? { total: media.total, missing: media.missing, short: S.quizQs.map((q, i) => (q.type === 'music' && q.aud && audioSecs[q.aud] <= 31 ? i + 1 : 0)).filter(Boolean) } : null;
    if (c && c.role === 'host') s.need = assetsLoaded ? missingAssets() : { img: [], aud: [] };
    if (c && c.role === 'host') s.qsDefault = JSON.stringify(S.quizQs) === JSON.stringify(cleanQuiz(CONFIG.quiz));
    if (c && c.role === 'host') { s.conn = connected(); s.lite = lite(); }
    if (s.testBackup) { s.inTest = true; delete s.testBackup; }
    s.now = now();
    s.ver = XG.VERSION;
    s.leaders = leaders();
    if (!c || c.role !== 'host') { delete s.quizQs; delete s.quiz; delete s.emojiSongs; delete s.emoji; delete s.math; delete s.tiles; delete s.clock; delete s.charades; s.kz = tilesView(c ? c.team : -1); delete s.testBackup; s.mz = mathView(c ? c.team : -1); s.qz = quizView(c ? c.team : -1); s.ez = emojiView(c ? c.team : -1); }
    return s;
  }
  function quizView(ti) {
    const q = S.quiz;
    if (!q || S.stage !== 'quiz') return null;
    const Q = S.quizQs[q.idx];
    const v = { paused: !!S.codes, phase: q.phase, idx: q.idx, total: S.quizQs.length, count: S.quizQs.length, dur: q.dur, name: S.teams[ti] ? S.teams[ti].name : '' };
    if (Q && (q.phase === 'q' || q.phase === 'reveal' || q.phase === 'board')) {
      v.type = Q.type; v.q = Q.q; v.bonus = !!Q.bonus; v.options = Q.type === 'text' ? null : Q.type === 'order' ? (q.perm || []).map((i) => Q.options[i]) : Q.options; v.multi = !!Q.multi; if (Q.type === 'order') v.perm = q.perm; v.startAt = q.startAt;
      const a = q.answers[ti];
      v.answered = !!a; v.mine = a ? a.a : null;
    }
    if (q.phase === 'reveal' || q.phase === 'board') {
      v.correct = Q.type === 'text' ? Q.answers[0] : Q.correct;
      v.correctText = Q.type === 'text' ? Q.answers[0] : Q.type === 'order' ? Q.options.join(' → ') : Q.multi ? Q.corrects.map((i) => Q.options[i]).join(', ') : Q.options[Q.correct];
      v.gained = q.gained[ti] || 0; v.ok = (q.gained[ti] || 0) > 0; v.total = q.scores[ti] || 0;
    }
    return v;
  }
  function broadcast() {
    if (window.I18N) I18N.set(S.lang || 'lt');
    clients.forEach((c, id) => host.send(id, { t: 'state', s: stateFor(c) }));
  }
  const host = XG.createHost(ROOM, {
    onStatus(st) {
      const box = $('#status');
      if (st === 'online') box.classList.add('hidden');
      else { box.textContent = st === 'taken' ? 'Waiting for the old TV tab to close…' : 'Reconnecting…'; box.classList.remove('hidden'); }
    },
    onConnect() {},
    onDisconnect(id) { const c = clients.get(id); clients.delete(id); if (c && c.role === 'captain') linkChanged(); },
    onMessage(id, m) {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') {
        if (m.role === 'host' && m.key === HOST_KEY) clients.set(id, { role: 'host' });
        else if (m.role === 'captain' && S.teams[m.team] && S.teams[m.team].key === m.key) clients.set(id, { role: 'captain', team: m.team });
        else { host.send(id, { t: 'denied' }); return; }
        host.send(id, { t: 'state', s: stateFor(clients.get(id)) });
        if (m.role === 'captain') linkChanged();
        return;
      }
      const c = clients.get(id);
      if (!c) return;
      if (c.role === 'host' && m.c === 'audPart') { audPart(m, (r) => host.send(id, Object.assign({ t: 'audAck' }, r))); return; }
      if (c.role === 'host' && m.c === 'backupReq') { makeBackup(m.auto ? m.have : null).then((data) => host.send(id, { t: 'backup', data, auto: !!m.auto, force: !!m.force })); return; }
      if (m.n) {
        if (handled.has(m.n)) { host.send(id, { t: 'ack', n: m.n }); return; }
        handled.add(m.n);
        if (handled.size > 600) handled.delete(handled.values().next().value);
      }
      try {
        if (c.role === 'host') hostCmd(m);
        else if (c.role === 'captain') captainCmd(c.team, m);
      } finally { if (m.n) host.send(id, { t: 'ack', n: m.n }); } // after the new state, so the phone already shows it
    },
  });
  setInterval(() => clients.forEach((c, id) => host.send(id, { t: 'ping', now: now() })), 3000);

  function commit() { settleImgs(); S.seq++; save(); broadcast(); }

  /* ---------------- applause / boo pop-up ---------------- */
  const REACTS = {
    clap: { emoji: '👏', text: 'Aplodismentai!', src: 'assets/applause.mp3', ms: 6000 },
    boo: { emoji: '👎', text: 'Booooooo…', src: 'assets/boo.mp3', ms: 5000 },
  };
  Object.values(REACTS).forEach((r) => { r.audio = new Audio(`${r.src}?v=${XG.VERSION}`); r.audio.preload = 'auto'; });
  let reactTimer = 0;
  function react(kind) {
    const r = REACTS[kind], box = $('#react');
    if (!r || !box) return;
    clearTimeout(reactTimer);
    Object.values(REACTS).forEach((x) => { x.audio.pause(); x.audio.currentTime = 0; });
    const clap = kind === 'clap', emo = el('div', { class: 'rx-emoji' }, ...[0, 1, 2].map(() => el('span', {}, r.emoji)));
    box.replaceChildren(...(clap ? [beam(-100, 800), beam(1220, 800)] : []), glow(clap ? '#FFC861' : '#C62B1D', 960, 480, 1300, clap ? .55 : .5), emo, fitW(tx(r.text, (clap ? 'fo' : 'iv') + ' c', 96, 520, 1728, 300, 260)));
    box.className = kind;
    if (clap) confetti.burst('#E6B54F', false);
    r.audio.play().catch(() => {});
    box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    [...emo.children].forEach((x, i) => x.animate(clap ? [{ transform: 'scale(1)' }, { transform: 'scale(1.16) rotate(-8deg)' }, { transform: 'scale(1)' }] : [{ transform: 'translateY(0)' }, { transform: 'translateY(20px)' }, { transform: 'translateY(0)' }], { duration: clap ? 420 : 900, delay: i * 120, iterations: Infinity }));
    reactTimer = setTimeout(() => { box.className = 'hidden'; box.replaceChildren(); }, r.ms);
  }

  /* ---------------- commands ---------------- */
  function hostCmd(m) {
    if (curtain && /Next$|Start$|^goto$|^undoRound$|^reset$|^endTest$/.test(m.c)) curtain.hurry(); // the host has moved on: nothing may run behind a closed curtain
    switch (m.c) {
      case 'setKickoff':
        if (!/^\d{1,2}:\d{2}$/.test(m.hhmm || '')) return;
        S.kickoff = kickoffFrom(m.hhmm); S.kickoffSet = true; S.opened = false; S.partyOff = false;
        if (S.stage === 'countdown') { zeroed = false; show('countdown'); }
        commit(); break;
      case 'startGames':
        if (S.stage !== 'countdown') return;
        S.kickoff = Math.min(S.kickoff, now());
        if (!S.opened) S.partyOff = false; // music stopped in an earlier try must not silence the real start
        go('gameon', { cascade: true }); break;
      case 'setPlayers':
        if (!Array.isArray(m.players)) return;
        S.players = m.players.map((s) => String(s).trim()).filter(Boolean).slice(0, 40);
        if (S.stage === 'roster') renderRoster();
        commit(); break;
      case 'setGames':
        if (!Array.isArray(m.games)) return;
        S.games = m.games.map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
        commit(); break;
      case 'setThemes':
        if (!Array.isArray(m.themes)) return;
        { const p = parseThemes(m.themes); S.themes = p.th; S.themeGames = p.gm; }
        // The game list follows the themes: the quiz first, then one game per theme (picks overwrite these names).
        { const played = S.rounds.length; const keep = S.games.slice(0, Math.max(1, played)); const rest = S.themeGames.filter((g) => !keep.includes(g)); S.games = keep.concat(rest).slice(0, 30); }
        commit(); break;
      case 'pickTheme': pickTheme('host', m.i); break;
      case 'setEmojiSongs': { if (!Array.isArray(m.songs)) return; const had = S.emojiSongs || []; S.emojiSongs = m.songs.map((x) => ({ emoji: String((x && x.emoji) || '').trim().slice(0, 200), title: String((x && x.title) || '').trim().slice(0, 100), lyrics: String((x && x.lyrics) || '').trim().slice(0, 500), pairs: cleanPairs(x && x.pairs), mult: Math.min(5, Math.max(1, Number(x && x.mult) || 1)) })).filter((x) => x.emoji && x.title).slice(0, 40).map((x) => { const o = had.find((y) => y.title === x.title) || had.find((y) => y.emoji === x.emoji); if (o) { if (o.aud) x.aud = o.aud; if (o.from != null) x.from = o.from; if (o.muted) x.muted = true; } return x; }); commit(); break; }
      case 'emojiMusic': { const x = S.emojiSongs[m.i]; if (!x) return; if (/^[a-z0-9]{6,24}$/.test(String(m.aud || ''))) { x.aud = m.aud; delete x.muted; } else if (m.aud === null) { delete x.aud; x.muted = true; forgetMusic(x.title); } else delete x.muted; x.from = Math.max(0, Math.min(3600, Number(m.from) || 0)); commit(); break; }
      case 'adjustPts': adjustPts(m.team, m.d); break;
      case 'tilesNext': tilesNext(); break;
      case 'tilesEnd': tilesReveal(); break;
      case 'mathNext': mathNext(); break;
      case 'react': react(m.kind); break;
      case 'turnNext': turnNext(); break;
      case 'turnPts': turnPts(m.i, m.d, m.v); break;
      case 'setPoints': { S.pts = XG.points.clean(m.pts); XG.points.apply(S.pts); commit(); if (['clock', 'math', 'tiles'].includes(S.stage)) show(S.stage, false); break; }
      case 'setCharades': { if (!Array.isArray(m.list)) return; S.charades = m.list.map((x) => String(x || '').trim().slice(0, 160)).filter(Boolean).slice(0, 20); commit(); if (S.stage === 'clock') show('clock', false); break; }
      case 'clockNext': clockNext(m.mode); break;
      case 'clockBack': clockBack(); break;
      case 'clockStart': clockStart(); break;
      case 'clockStop': clockStop(!!m.ok, m.i); break;
      case 'clockUndo': clockUndo(m.i); break;
      case 'clockRedo': clockRedo(); break;
      case 'emojiNext': emojiNext(); break;
      case 'emojiJudge': emojiJudge(!!m.ok); break;
      case 'emojiGiveUp': emojiReveal(null); break;
      case 'setLang': if (m.l === 'en' || m.l === 'lt') { S.lang = m.l; commit(); } break;
      case 'setTeamCount':
        if (![2, 3, 4].includes(m.n)) return;
        if (S.teams.length && S.stage !== 'roster' && S.stage !== 'countdown' && S.stage !== 'gameon') return;
        S.teamCount = m.n; commit(); break;
      case 'importV1': importV1(); break;
      case 'updateTv': XG.liveVersion().then((v) => { if (v && v !== XG.VERSION) XG.bust(v); }).catch(() => {}); break;
      case 'setFx': S.fx = ['low', 'full'].includes(m.v) ? m.v : null; setLite(); commit(); break;
      case 'randomTheme': { const free = S.themes.map((n, i) => i).filter((i) => S.themes[i] && !S.themesUsed.includes(i)); if (free.length) pickTheme('host', shuffle(free)[0]); break; }
      case 'themeAgain': themeAgain(); break;
      case 'mathStop': if (S.stage === 'math' && S.math && S.math.phase === 'play' && !S.codes) mathOver(); break;
      case 'tilesAgain': tilesAgain(); break;
      case 'tilesRepeat': tilesRepeat(); break;
      case 'stopSong': stopAudio(); break;
      case 'fanfare': if (S.stage === 'podium') { if (!S.song) sounds.fanfareLong(); confetti.burst(teamColor(ranking()[0].t), true); } break;
      case 'partyMusic': S.partyOff = !m.on; commit(); syncParty(); break;
      case 'champSong': if (S.stage === 'podium' && S.podium >= S.teams.length && !S.codes) { if (m.on) playChampions(); else { stopChampions(); commit(); } } break;
      case 'champPick': // the host picked a song: it plays at once if the champions are already on the TV
        if (!BAKED.champions[m.i]) return;
        if (S.song && S.champPick === m.i) return;
        S.champPick = m.i;
        if (S.stage === 'podium' && S.podium >= S.teams.length && !S.codes) playChampions(); else commit();
        break;
      case 'champsAgain': if (S.stage === 'podium') { S.podium = S.teams.length; commit(); renderPodium(true); } break;
      case 'turnAll': { const T = S.turns, d = Math.round(Number(m.d) || 0); if (S.stage !== 'turns' || !T || T.phase !== 'play' || S.codes) return; T.pts = S.teams.map((t, i) => Math.max(-999, Math.min(999, (T.pts[i] || 0) + d))); commit(); show('turns', false); sounds.medium(); break; }
      case 'showCodes': if (S.teams.length && !S.codes) { stopAudio(); if (champAudio) champAudio.pause(); S.codes = now(); syncParty(); commit(); renderCodes(); } break;
      case 'hideCodes': hideCodes(); break;
      case 'showRoster': go('roster'); break;
      case 'startDraw': startDraw(); break;
      case 'drawAll': drawAll(); break;
      case 'testGame': testGame(m.name); break;
      case 'testThemes': testThemes(); break;
      case 'endTest': endTest(); break;
      case 'spin': spin(); break;
      case 'nextPlayer': nextPlayer(); break;
      case 'entrance': startEntrance(); break;
      case 'entranceNext': if (S.stage === 'entrance' && m.at === S.ent) entranceStep(); break;
      case 'startRound': startRound(); break;
      case 'endNight': endNight(); break;
      case 'resumeNight': if (S.ended) { S.ended = false; go('standings'); } break;
      case 'saveScores': saveScores(m.scores); break;
      case 'quizNext': quizNext(); break;
      case 'quizReveal': quizReveal(); break;
      case 'quizRepeat': quizRepeat(); break;
      case 'quizReplay': { const Q = S.quiz && S.quizQs[S.quiz.idx]; if (Q && Q.type === 'music' && S.quiz.phase === 'q') playQ(Q); break; }
      case 'setQuizQs': { const list = cleanQuiz(m.questions); if (!list.length && !(Array.isArray(m.questions) && !m.questions.length)) return; S.quizQs = list; commit(); break; }
      case 'quizSet': { const l = cleanQuiz([m.item]); if (!l.length) return; const i = Number(m.i); if (i >= 0 && i < S.quizQs.length) S.quizQs[i] = l[0]; else S.quizQs.push(l[0]); commit(); break; }
      case 'restore': restoreBackup(m.data); break;
      case 'quizAssets': {
        const imgs = m.imgs || {}, auds = m.audio || {};
        Object.entries(imgs).forEach(([id, v]) => { if (typeof v === 'string' && v.startsWith('data:image/') && v.length < 900000 && hashStr(v) === id && !imgStore[id]) imgStore[id] = v; });
        Object.entries(auds).forEach(([id, str]) => { if (!audioUrls[id]) { try { const bin = atob(str); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); storeAudio(id, u.buffer); } catch (e) {} } });
        resolveImgs(); save(); break;
      }
      case 'quizAudio': storeAudio(m.id, m.buf); break;
      case 'quizDel': { const i = Number(m.i); if (i >= 0 && i < S.quizQs.length) { S.quizQs.splice(i, 1); commit(); } break; }
      case 'quizMove': { const i = Number(m.i), j = i + (m.dir < 0 ? -1 : 1); if (i >= 0 && j >= 0 && i < S.quizQs.length && j < S.quizQs.length) { [S.quizQs[i], S.quizQs[j]] = [S.quizQs[j], S.quizQs[i]]; commit(); } break; }
      case 'resetQuizQs': S.quizQs = cleanQuiz(CONFIG.quiz); commit(); break;
      case 'startPodium': startPodium(); break;
      case 'revealNext': if (S.stage === 'podium') podiumStep(); break;
      case 'goto': gotoStage(m.stage); break;
      case 'undoRound':
        if (S.rounds.length) { S.rounds.pop(); S.round = S.rounds.length - 1; commit(); if (S.stage === 'results' || S.stage === 'standings') go('standings'); }
        break;
      case 'reset': { const o = $('#codes'); if (o) o.remove(); } { const was = S; S = withKept(freshState(), was); S.quizQs = was.quizQs; } zeroed = false; save(); show('countdown'); broadcast(); break;
    }
  }
  /* Captain codes overlay: pauses the game, shows every team's QR again */
  function hideCodes() {
    if (!S.codes) return;
    const gap = Math.max(0, now() - S.codes);
    if (S.quiz && S.quiz.phase === 'q') S.quiz.startAt += gap;
    if (S.emoji && S.emoji.phase === 'play') S.emoji.startAt += gap;
    if (S.math && S.math.phase === 'play') S.math.startAt += gap;
    if (S.tiles && S.tiles.phase === 'build') S.tiles.startAt += gap;
    if (S.tiles && S.tiles.phase === 'watch') S.tiles.watchAt += gap;
    if (S.clock && S.clock.phase === 'run') S.clock.startAt += gap;
    S.codes = 0;
    if (champAudio) champAudio.play().catch(() => {});
    syncParty();
    commit();
    if (S.quiz && S.quiz.phase === 'q' && S.teams.every((t, i) => S.quiz.answers[i])) setTimeout(quizReveal, 600);
    const o = $('#codes'); if (o) { o.classList.remove('on'); setTimeout(() => o.remove(), 700); }
  }
  function captainCmd(ti, m) {
    const t = S.teams[ti];
    if (!t) return;
    if (m.c === 'answer') { quizAnswer(ti, m.a); return; }
    if (m.c === 'pickTheme') { pickTheme(ti, m.i); return; }
    if (m.c === 'buzz') { if (m.i == null || (S.emoji && S.emoji.idx === m.i)) emojiBuzz(ti); return; } // a late press must not count for the next song
    if (m.c === 'mathAns') { mathAns(ti, m.v, m.q); return; }
    if (m.c === 'tilesSend') { if (m.r == null || (S.tiles && S.tiles.r === m.r)) tilesSend(ti, m.row); return; }
    if (m.c === 'setTeam') {
      if (typeof m.name === 'string') t.name = m.name.trim().slice(0, 22) || t.name;
      if (m.color && COLORS[m.color] && !S.teams.some((o) => o !== t && o.color === m.color)) t.color = m.color;
      if (m.symbol && SYMBOLS[m.symbol] && !S.teams.some((o) => o !== t && o.symbol === m.symbol)) t.symbol = m.symbol;
      if (m.ready) t.ready = true;
      if (m.ready === false) t.ready = false;
      if (S.stage === 'captains') renderCaptains(ti);
      if (S.stage === 'entrance') show('entrance', false);
      if (m.ready) sounds.pop();
      commit();
    }
  }
  function gotoStage(st) {
    const ok = ['countdown', 'gameon', 'roster', 'teams', 'captains', 'intro', 'results', 'standings', 'final'];
    if (!ok.includes(st)) return;
    if ((st === 'teams' || st === 'captains') && !S.teams.length) return;
    if ((st === 'intro') && S.round < 0) return;
    if ((st === 'results') && !S.rounds.length) return;
    if (st === 'final') { S.podium = S.teams.length; go('podium'); return; }
    if (st === 'standings' && lastDone()) { startPodium(); return; }
    if (st === 'countdown') zeroed = false;
    go(st);
  }

  /* ---------------- flow ---------------- */
  let autoTimer = null;
  function go(stageName, opt = {}) {
    clearTimeout(autoTimer);
    S.stage = stageName;
    commit();
    if (!partyVol() || stageName === 'gameon') syncParty(); // the opening song starts with the host's tap; at the first game the music fades out under the falling tiles
    const swap = () => show(S.stage, true); // S.stage: the host may have moved on while the tiles were falling
    if (stageName === 'theme') drape(swap, S.rounds.length + 1, opt.then);
    else if (opt.cascade && justPicked()) grow(swap);
    else if (opt.cascade && curtained()) drape(swap, S.round + 1);
    else if (opt.cascade) cascade(swap, stripFor(stageName));
    else show(stageName, true);
  }
  // From the second game on, games are announced by the curtain instead of the falling tiles (and in every test of a single game).
  const curtained = () => S.round >= 1 || (!!S.testBackup && S.round === 0);
  /* The teams come on stage one by one. S.ent: 0 the lights go down, 1..n a team, n + 1 everyone together. */
  function startEntrance() {
    if (!S.teams.length || S.codes || !['captains', 'entrance'].includes(S.stage)) return;
    S.ent = 0; go('entrance'); sounds.drumroll(2); armEntrance();
  }
  function entranceStep() {
    if (S.stage !== 'entrance' || S.codes || S.ent > S.teams.length) return;
    S.ent++; commit(); show('entrance', true);
    if (S.ent > S.teams.length) sounds.fanfareLong(); else { sounds.whoosh(); setTimeout(() => { if (S.stage === 'entrance') sounds.horn(); }, 650); }
    armEntrance();
  }
  function armEntrance() {
    clearTimeout(autoTimer);
    if (S.ent > S.teams.length) return; // everyone is on stage: the host starts the first game
    autoTimer = setTimeout(function r() { if (S.codes) { autoTimer = setTimeout(r, 1000); return; } entranceStep(); }, S.ent ? 4500 : 2800);
  }
  const stripFor = (st) => st === 'gameon' || st === 'intro';

  function shuffle(a) {
    a = a.slice();
    const r = new Uint32Array(a.length); crypto.getRandomValues(r);
    for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // The captains come first. Every spin picks one of the smallest teams, so they land in different teams.
  function drawOrder() {
    const key = (x) => String(x).trim().toLowerCase(), names = (CONFIG.captains || []).map(key);
    const first = names.map((c) => S.players.find((p) => key(p) === c)).filter(Boolean);
    return first.concat(shuffle(S.players.filter((p) => !first.includes(p))));
  }
  function startDraw() {
    if (!S.players.length) return;
    if (!['roster', 'gameon', 'countdown', 'teams', 'drawing'].includes(S.stage)) return;
    S.teams = makeTeams(S.teamCount);
    S.draw = { queue: drawOrder(), idx: 0, spin: null };
    S.rounds = []; S.round = -1;
    go('drawing');
  }
  // The player taps the host phone: pick a team (always one of the smallest, so teams stay even).
  function spin() {
    const d = S.draw;
    if (S.stage !== 'drawing' || !d || d.spin || d.idx >= d.queue.length) return;
    const counts = S.teams.map((t) => t.members.length);
    const min = Math.min(...counts);
    const team = shuffle(S.teams.map((t, i) => i).filter((i) => counts[i] === min))[0];
    const plan = XG.spinPlan(S.teams.length, team);
    d.spin = { team, at: now() + 350, total: plan.total };
    S.teams[team].members.push(d.queue[d.idx]);
    commit();
    playSpin();
  }
  // Testing shortcut: place every remaining player at once, keeping teams even.
  function drawAll() {
    if (S.stage === 'drawing' && S.draw && S.draw.spin) return;
    if (S.stage !== 'drawing' || !S.draw) { startDraw(); if (!S.draw) return; }
    const d = S.draw;
    for (; d.idx < d.queue.length; d.idx++) {
      const counts = S.teams.map((t) => t.members.length);
      const min = Math.min(...counts);
      const team = shuffle(S.teams.map((t, i) => i).filter((i) => counts[i] === min))[0];
      S.teams[team].members.push(d.queue[d.idx]);
    }
    finishDraw();
  }
  function nextPlayer() {
    const d = S.draw;
    if (S.stage !== 'drawing' || !d || !d.spin) return;
    if (now() < d.spin.at + d.spin.total) return;
    d.idx++; d.spin = null;
    if (d.idx >= d.queue.length) { finishDraw(); return; }
    commit();
    renderDrawPlayer(true);
  }
  function finishDraw() {
    go('teams');
    setTimeout(() => sounds.fanfareLong(), 400);
    autoTimer = setTimeout(function r() { if (S.codes) { autoTimer = setTimeout(r, 1000); return; } if (S.stage === 'teams') go('captains', { cascade: true }); }, 10000);
  }
  /* Test one game on its own: borrows the state, then endTest puts everything back. */
  const TEST_KEYS = ['games', 'rounds', 'round', 'teams', 'pickedFor', 'themesUsed', 'stage', 'th', 'quiz', 'emoji', 'turns', 'clock', 'math', 'tiles', 'podium', 'draw', 'ended'];
  function borrowNight() {
    if (!S.testBackup) { const b = {}; TEST_KEYS.forEach((k) => { b[k] = JSON.parse(JSON.stringify(S[k] === undefined ? null : S[k])); }); S.testBackup = b; }
    if (!S.teams.length || S.teams.some((x) => !x.ready)) { S.teams = makeTeams(S.teamCount); S.teams.forEach((x, i) => { x.ready = true; x.members = shuffle(S.players).filter((p, k) => k % S.teams.length === i); }); }
    clearTimeout(autoTimer);
    S.ended = false; S.rounds = []; S.round = -1; S.pickedFor = -1; S.themesUsed = []; S.th = null; S.quiz = null; S.emoji = null; S.turns = null; S.clock = null; S.math = null; S.tiles = null;
  }
  function testGame(name) {
    if (!name || S.codes) return;
    borrowNight();
    S.games = [name];
    startRound();
  }
  // Only the theme pick: as if the quiz had just ended. A team whose phone is connected leads, so its captain can pick.
  function testThemes() {
    if (S.codes) return;
    const on = connected(), lead = Math.max(0, on.findIndex(Boolean));
    borrowNight();
    S.games = [CONFIG.quizName].concat(S.themes.map((n, i) => S.themeGames[i] || n));
    S.rounds = [{ game: CONFIG.quizName, scores: S.teams.map((x, i) => (i === lead ? 20 : 10)), at: now() }];
    S.round = 0; S.pickedFor = 0;
    startRound();
  }
  function endTest() {
    const b = S.testBackup; if (!b) return;
    TEST_KEYS.forEach((k) => { S[k] = b[k]; });
    S.testBackup = null;
    clearTimeout(autoTimer);
    const o = $('#codes'); if (o) o.remove();
    go(S.stage === 'drawing' || !S.stage ? 'countdown' : S.stage);
  }

  function startRound() {
    if (!S.teams.length) return;
    const next = S.rounds.length; // the next unplayed game
    if (next >= S.games.length) return;
    S.ended = false;
    if (S.round !== next) S.adj = S.teams.map(() => 0);
    if (S.rounds.length >= 1 && S.pickedFor !== next && S.themes.some((n, i) => n && !S.themesUsed.includes(i))) { startTheme(); return; }
    if (isQuizName(S.games[next]) && S.quizQs.length) { startQuiz(); return; }
    if (isEmojiName(S.games[next]) && S.emojiSongs.length) { startEmoji(); return; }
    if (isTurnsName(S.games[next])) { startTurns(); return; }
    if (clockKind(S.games[next])) { startClock(clockKind(S.games[next])); return; }
    if (isMathName(S.games[next]) && (CONFIG.mathQs || []).length) { startMath(); return; }
    if (isTilesName(S.games[next])) { startTiles(); return; }
    S.round = next;
    go('intro', { cascade: true });
  }
  /* Theme pick: after each game the leading team chooses the next game from the themes. */
  function startTheme() {
    if (S.stage === 'theme' && S.th && S.th.pick < 0) return; // a double tap must not draw another captain
    const rl = rawLeaders();
    // closed: the captain can pick once the curtain has opened on the themes
    const th = S.th = { pick: -1, chooser: rl[Math.floor(Math.random() * rl.length)], closed: true };
    go('theme', { then: () => { delete th.closed; if (S.th === th) commit(); } });
  }
  function pickTheme(who, i) {
    i = Number(i);
    if (S.stage !== 'theme' || !S.th || S.th.closed || S.th.pick >= 0 || S.codes) return;
    if (!(i >= 0 && i < S.themes.length) || !S.themes[i] || S.themesUsed.includes(i)) return;
    if (who !== 'host' && !leaders().includes(who)) return;
    const next = S.rounds.length;
    S.themesUsed.push(i); S.th.pick = i; S.th.by = who;
    S.games[next] = S.themeGames[i] || S.themes[i]; S.pickedFor = next;
    commit(); show('theme', false);
    sounds.softBell(); setTimeout(() => sounds.medium(), 150);
    playPicked();
  }
  // The picked door lights up for a moment, then its symbol grows into the game's screen.
  function playPicked() {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(function r() { if (S.codes) { autoTimer = setTimeout(r, 1000); return; } if (S.stage === 'theme') startRound(); }, 1300);
  }
  const justPicked = () => !!(current && current.dataset.s === 'theme' && S.th && S.th.pick >= 0 && S.pickedFor === S.round);
  // The pick was a mistake: until the game has started, the doors can open again and the theme is free.
  function themeAgain() {
    const next = S.rounds.length;
    const waiting = S.stage === 'intro' || (S[S.stage] && S[S.stage].phase === 'intro');
    if (!S.th || S.th.pick < 0 || S.codes || S.pickedFor !== next || !(S.stage === 'theme' || waiting)) return;
    clearTimeout(autoTimer);
    if (curtain) curtain.hurry();
    S.stage = 'theme'; S.round = next - 1; S.quiz = S.emoji = S.turns = S.clock = S.math = S.tiles = null;
    S.themesUsed = S.themesUsed.filter((i) => i !== S.th.pick);
    S.th.pick = -1; delete S.th.by; S.pickedFor = next - 1;
    commit(); show('theme', true); sounds.softBell();
  }
  /* Host penalties / bonuses for the current game (e.g. cheating). Applied when the round is saved, or straight to the saved round. */
  function adjustPts(ti, d) {
    ti = Number(ti); d = Math.round(Number(d) || 0);
    if (!S.teams[ti] || !d) return;
    while (S.adj.length < S.teams.length) S.adj.push(0);
    S.adj[ti] += d;
    if (S.round >= 0 && S.rounds.length > S.round) S.rounds[S.round].scores[ti] += d;
    commit(); sounds.tick();
    if (['results', 'standings', 'final'].includes(S.stage)) show(S.stage, false);
  }

  // note: a line under each score on the results screen, such as the number of right sums
  function saveScores(scores, note) {
    if (!Array.isArray(scores) || S.round < 0) return;
    const clean = S.teams.map((t, i) => Math.max(-9999, Math.min(99999, Math.round(Number(scores[i]) || 0) + (S.rounds.length > S.round ? 0 : (S.adj[i] || 0)))));
    const entry = { game: S.games[S.round] || '', scores: clean, at: now(), note: note || (S.rounds[S.round] || {}).note };
    if (S.rounds.length > S.round) S.rounds[S.round] = entry; else S.rounds.push(entry);
    go('results');
    // After the last game there are no standings: the round results lead straight into the podium.
    autoTimer = setTimeout(function r() { if (S.codes) { autoTimer = setTimeout(r, 1000); return; } if (S.stage === 'results') { if (lastDone()) startPodium(); else go('standings'); } }, 10000);
  }
  const lastDone = () => !!S.ended || S.rounds.length >= S.games.length;
  // The host can stop after any finished game; a game still in progress is dropped.
  function endNight() { if (!S.rounds.length || S.codes) return; S.ended = true; stopAudio(); startPodium(); }
  function startPodium() { clearTimeout(autoTimer); S.podium = 0; go('podium'); podiumStep(); }
  function podiumStep() {
    S.podium = Math.min(S.podium + 1, S.teams.length + 1);
    commit();
    renderPodium(true);
  }

  /* ---------------- rendering ---------------- */
  const screens = $('#screens');
  let current = null;
  let runId = 0;
  function show(name, animate) {
    if (name !== 'emoji' && name !== 'quiz') stopAudio();
    if (champAudio && (name !== 'podium' || S.podium < S.teams.length)) { stopChampions(); commit(); }
    clearDrawTimers();
    if (flying) flying();
    if (name === S.stage) syncParty();
    if (name !== 'podium') confetti.stop();
    const sec = el('section', { class: 'screen', 'data-s': name });
    const old = current;
    current = sec;
    screens.append(sec);
    const r = renderers[name];
    if (r) r(sec, animate);
    if (S.codes && $('#codes')) screens.append($('#codes')); // the pause screen stays on top
    $('#bg').classList.toggle('stage', sec.dataset.bg === 'stage');
    document.body.dataset.stage = name;
    snow.run(name === 'countdown' || name === 'gameon' || name === 'roster');
    // The same screen with a new number: swap at once. A new screen: fade over.
    if (!animate && old && old.dataset.s === name) { sec.classList.add('on', 'now'); old.remove(); return; }
    const id = ++runId;
    requestAnimationFrame(() => requestAnimationFrame(() => sec.classList.add('on')));
    setTimeout(() => sec.classList.add('on'), 200); // a tab in the background gets no frames
    if (old) { old.classList.remove('on', 'now'); setTimeout(() => old.remove(), 500); }
  }


  const renderers = {};

  /* ---------------- velvet stage: building blocks ---------------- */
  const px = (x, y, w, h) => `left:${x}px;top:${y}px;` + (w != null ? `width:${w}px;` : '') + (h != null ? `height:${h}px;` : '');
  // One line of text in a fixed box. cls: iv (ivory serif), fo (gold serif), sn (sans), dim, gold, c (centred), r (right)
  const tx = (text, cls, x, y, w, h, size) => el('div', { class: 'x ' + cls, style: px(x, y, w, h) + `line-height:${h}px;font-size:${size}px` }, text);
  // Text is measured once it is laid out, and again when the fonts arrive (they are wider than the stand-ins).
  let fontsIn = false;
  const fontsReady = Promise.all([...document.fonts].map((f) => f.load().catch(() => {}))).then(() => { fontsIn = true; });
  const measure = (f) => requestAnimationFrame(() => { f(); if (!fontsIn) fontsReady.then(f); });
  const fitW = (node) => { measure(() => { const w = node.clientWidth; if (node.scrollWidth > w + 1) node.style.fontSize = Math.floor(parseFloat(node.style.fontSize) * w / node.scrollWidth) + 'px'; }); return node; };
  // Several lines: shrink until the text itself (not its box, which grows with it) fits the height.
  const textH = (node) => { const h = node.style.height; node.style.height = 'auto'; const v = node.scrollHeight; node.style.height = h; return v; };
  const tooBig = (node, max) => textH(node) > max + 2 || node.scrollWidth > node.clientWidth + 1;
  const sizeOf = (node) => parseFloat(getComputedStyle(node).fontSize);
  const fitH = (node, max, min) => {
    measure(() => {
      // Whole words first; only a word that is too long even at the smallest size may break.
      const top = sizeOf(node), low = min || 24, size = (s) => { node.style.fontSize = s + 'px'; };
      for (const wrap of ['normal', '']) { node.style.overflowWrap = wrap; for (let s = top; s >= low; s -= 2) { size(s); if (!tooBig(node, max)) return; } }
    });
    return node;
  };
  // Answers share one size: on one line each if a slightly smaller size allows it, otherwise wrapped between words.
  const fitAll = (nodes, max, min) => measure(() => {
    if (!nodes.length) return;
    const base = sizeOf(nodes[0]), set = (s, ws) => nodes.forEach((n) => { n.style.fontSize = s + 'px'; n.style.whiteSpace = ws; n.style.overflowWrap = 'normal'; }), fits = () => !nodes.some((n) => tooBig(n, max(n)));
    for (let s = base; s >= base * .8; s -= 2) { set(s, 'nowrap'); if (fits()) return; }
    for (const wrap of ['normal', '']) for (let s = base; s >= min; s -= 2) { set(s, ''); nodes.forEach((n) => { n.style.overflowWrap = wrap; }); if (fits()) return; }
  });
  const fmtN = (n) => (Math.abs(n) >= 1000 ? String(n).replace(/(\d)(?=(\d{3})+$)/g, '$1\u00a0') : String(n)).replace('-', '−');
  const plus = (n) => (n > 0 ? '+' : '') + fmtN(n);
  // The display font has no fixed-width figures, so every digit of a running clock gets its own box.
  const digits = (node, str) => { if (node.dataset.v === str) return; node.dataset.v = str; node.replaceChildren(...[...str].map((c) => el('i', { class: /\d/.test(c) ? 'd' : c === ':' ? 'p' : 'q' }, c))); };
  const num = (str, cls, x, y, w, h, size) => { const n = el('div', { class: 'x num ' + cls, style: px(x, y, w, h) + `line-height:${h}px;font-size:${size}px` }); digits(n, str); return n; };
  const symImg = (t) => el('img', { src: symbolImg(t.symbol, t.color), alt: '' });
  const glow = (color, x, y, s, o) => el('div', { class: 'glow', style: px(x - s / 2, y - s / 2, s, s) + `--g:${color};opacity:${o == null ? .5 : o}` });
  let curtain = null; // while the curtain moves: { hurry }
  // round: the number shown on the closed curtain. then: called once the stage is in view.
  function drape(swap, round, then) {
    const after = then || (() => {});
    if (cascading) { swap(); after(); return; }
    const label = el('div', { class: 'clabel' }, beam(410, 1100, 1000), tx(STR.roundN(round), 'iv c big', 96, 282, 1728, 296, 260));
    const old = current && current.querySelector('.cframe'), hung = old && (current.dataset.s === 'theme' ? 'narrow' : 'open');
    cascading = true;
    curtain = CURTAIN.run({ box: cas, label, narrow: S.stage === 'theme', from: hung, swap: () => { swap(); if (hung) old.remove(); }, done: () => { cascading = false; curtain = null; after(); },
      sound: (at) => { if (at === 'closed') sounds.drumroll(1.7); else { sounds.whoosh(); if (at === 'open') setTimeout(() => sounds.horn(), 350); } } });
    if (curtain) { if (hung) old.style.visibility = 'hidden'; } // the moving curtain takes over from the hanging one
    else { cascading = false; cascade(() => { swap(); setTimeout(after, 1500); }); }
  }
  /* The picked theme's symbol flies out of its door and becomes the big symbol of the game's screen; then the name rises. */
  let flying = null, growing = false; // flying: takes the symbol out of the air
  const boxOf = (img) => { // the picture itself, without the empty space around it, in stage pixels
    const k = 1920 / screens.getBoundingClientRect().width, o = screens.getBoundingClientRect(), r = img.getBoundingClientRect(), f = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight), w = img.naturalWidth * f, h = img.naturalHeight * f;
    return { x: (r.left + r.width / 2 - o.left) * k, y: (r.top + r.height / 2 - o.top) * k, w: w * k, h: h * k };
  };
  function grow(swap) {
    const img = current.querySelector('.door.chosen img');
    if (!img || !img.naturalWidth) { swap(); return; }
    const a = boxOf(img), doors = current;
    growing = true; swap(); growing = false;
    doors.classList.add('on', 'left'); // its curtain stays until the new one has faded in over it
    const to = current.querySelector('.gsym img');
    if (!to) return;
    img.style.visibility = 'hidden'; current.classList.add('grown');
    const land = () => { if (flying !== land) return; flying = null; fly.remove(); to.style.visibility = ''; }, fly = el('img', { class: 'fly', src: to.src, alt: '' });
    flying = land; to.style.visibility = 'hidden';
    const start = () => {
      if (flying !== land) return;
      const b = boxOf(to);
      fly.style.cssText = px(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h); cas.append(fly);
      const move = (x, y, k) => `translate(${x - b.x}px, ${y - b.y}px) scale(${k})`, k0 = a.h / b.h;
      fly.animate([{ transform: move(a.x, a.y, k0) }, { transform: move(a.x, a.y - 24, k0 * 1.12), offset: .2, easing: 'cubic-bezier(.5, 0, .2, 1)' }, { transform: move(b.x, b.y, 1.05), offset: .82, easing: 'ease-out' }, { transform: 'none' }], { duration: 1150, fill: 'both' });
      setTimeout(land, 1150);
    };
    to.decode().then(start, land);
    sounds.whoosh(); setTimeout(() => sounds.horn(), 850);
  }
  const beam = (x, w, h) => el('div', { class: 'beam', style: px(x, 0, w, h || 960) });
  const pool = (x, y, w, h) => el('div', { class: 'pool', style: px(x - w / 2, y - h / 2, w, h) });
  const foot = (text, cls) => tx(text, 'sn c foot ' + (cls || ''), 96, 944, 1728, 48, 34);
  const title = (text, y, size) => fitW(tx(text, 'iv c', 96, y || 64, 1728, 96, size || 84));
  function hang(t, cx, y, h, cls) {
    const hk = XG.HOOK[t.symbol] || [.5, .03];
    return el('div', { class: 'hb ' + (cls || ''), style: `left:${cx}px;top:${y}px;height:${h}px;transform-origin:${hk[0] * 100}% ${-y}px` },
      el('div', { class: 'cord', style: `left:${hk[0] * 100}%;top:${-y - 60}px;height:${y + 60 + h * hk[1]}px` }), symImg(t));
  }
  /* Garland: 20 bulbs in four swags. The number of lit bulbs is the clock. */
  const BULBS = 20;
  function garland(lit) {
    const g = el('div', { class: 'garland' });
    const y = (x) => { const t = ((x + 0.001) % 480) / 480; return 8 + 34 * 4 * t * (1 - t); };
    let d = 'M0 8'; for (let k = 0; k < 4; k++) d += ` Q${k * 480 + 240} 76 ${k * 480 + 480} 8`;
    g.append(el('div', { html: `<svg width="1920" height="60" viewBox="0 0 1920 60" style="position:absolute;left:0;top:0;overflow:visible"><path d="${d}" fill="none" stroke="#04150B" stroke-width="5"/></svg>` }));
    for (let i = 0; i < BULBS; i++) { const x = 48 + i * 96; g.append(el('i', { class: 'bulb', style: `left:${x}px;top:${y(x).toFixed(0)}px;transition-delay:${(i % 5) * 20}ms` }, el('b'), el('u'))); }
    setLit(g, lit == null ? BULBS : lit);
    return g;
  }
  function setLit(g, n) { if (!g || g.dataset.n === String(n)) return; g.dataset.n = n; g.querySelectorAll('.bulb').forEach((b, i) => b.classList.toggle('on', i < n)); }
  const litFor = (msLeft, durS) => Math.max(0, Math.min(BULBS, Math.ceil(BULBS * msLeft / (durS * 1000))));
  const strip = () => { const s = el('div', { class: 'strip' }); for (let i = 0; i < 12; i++) { const t = el('div', { class: 't' }); t.style.backgroundImage = tileUrl[TILE_ORDER[i % TILE_ORDER.length]]; if (i >= 10) t.style.transform = 'rotate(90deg)'; s.append(t); } return s; };
  /* Cards hang from a brass rail, always the same size and gaps. fill(card, team, i) adds what is inside. */
  function rack(y, h, fill, animate) {
    const n = S.teams.length, x0 = Math.round((1920 - (n * 408 + (n - 1) * 32)) / 2);
    const box = el('div', { class: 'rack' }, el('div', { class: 'rail', style: px(96, y - 34, 1728, 8) }));
    S.teams.forEach((t, i) => {
      const c = el('div', { class: 'pq hc' + (animate ? ' drop' : ''), 'data-t': i, style: px(x0 + i * 440, y, 408, h) + `--tc:${teamColor(t)};animation-delay:${i * 90}ms` },
        ...[83, 323].map((x) => el('div', { class: 'cord s', style: `left:${x + 1}px;top:-30px;height:54px` })), ...[83, 323].map((x) => el('div', { class: 'eye', style: `left:${x - 6}px;top:16px` })));
      fill(c, t, i); box.append(c);
    });
    return box;
  }
  const cSym = (c, t, y, h, lit) => { if (lit) c.append(glow(teamColor(t), 204, y + h / 2, 420, .55)); c.append(el('div', { class: 'csym', style: `top:${y}px;height:${h}px` }, symImg(t))); };
  // Names can take two lines; the space for both is always kept.
  const cName = (c, t, y) => c.append(fitH(el('div', { class: 'cnm', style: `top:${y}px` }, el('span', {}, t.name)), 84, 24));
  // Who holds the team's phone. Only the captains named in config.js; a team without one shows nothing.
  const cCaptain = (c, t, y) => { const who = t.members.find(XG.isCaptain); if (who) c.append(fitW(el('div', { class: 'ccap', style: `top:${y}px;font-size:28px` }, el('span', {}, STR.captain), ' ', el('b', { 'data-raw': '' }, who)))); };
  /* Teams along the bottom: who has answered, who still thinks */
  function statusBar(info) {
    return el('div', { class: 'sbar n' + S.teams.length }, ...S.teams.map((t, i) => { const o = info(t, i); return el('div', { class: 'sb' + (o.on ? ' on' : '') + (o.big ? ' big' : ''), style: `--tc:${teamColor(t)}` }, el('div', { class: 'sbs' }, el('div', { class: 'glow' }), symImg(t)), el('div', { class: 'sbt' }, fitH(el('span', {}, t.name), 78, 22), el('em', { class: o.gold === false ? '' : o.on ? 'gold' : '' }, o.txt))); }));
  }
  const an = (sec, animate) => { if (animate) sec.classList.add('an'); };
  /* Every game opens the same way: three beams, its velvet symbol, its name */
  function nameScreen(sec, name, caption, animate) {
    an(sec, animate); sec.dataset.bg = 'stage';
    // The name sits in the exact middle of the screen, with the symbol centred behind it.
    const src = symbolFor(name), wide = /skaicok/.test(src);
    const cur = curtained();
    sec.append(beam(70, 900), beam(950, 900), beam(410, 1100), pool(960, 940, 1240, 150), glow('#D9A441', 960, 540, 1100, .38),
      src ? el('div', { class: 'gsym', style: wide ? 'top:290px;height:500px' : 'top:160px;height:760px' }, el('img', { src: gamePic(src), alt: '' })) : '',
      tx(STR.roundOf(S.round + 1, S.games.length), 'sn c', 200, cur ? 88 : 62, 1520, 48, 34), fitW(tx(name, 'iv c big rise', cur ? 168 : 96, 380, cur ? 1584 : 1728, 320, 290)), caption ? fitW(tx(caption, 'sn c', cur ? 192 : 96, 960, cur ? 1536 : 1728, 48, 34)) : '', cur ? CURTAIN.frame(false, growing) : '');
  }
  /* Results: symbols hang at different heights, the winner highest and in the light */
  function results(sec, scores, o, animate) {
    an(sec, animate); sec.dataset.bg = 'stage';
    const idx = S.teams.map((t, i) => i).sort((a, b) => scores[b] - scores[a]), n = idx.length;
    const cols = { 4: [330, 750, 1170, 1590], 3: [430, 960, 1490], 2: [620, 1300], 1: [960] }[n], ys = n === 4 ? [40, 128, 208, 280] : n === 3 ? [40, 148, 248] : [40, 180];
    let place = 0, last = null;
    idx.forEach((i, k) => {
      if (scores[i] !== last) { place = k + 1; last = scores[i]; }
      const t = S.teams[i], win = place === 1 && scores[i] > 0, x = cols[k], y = ys[place - 1], delay = (n - 1 - k) * 260;
      if (win) sec.append(beam(x - 310, 620), glow('#D9A441', x, y + 150, 560, .5));
      const h = hang(t, x, y, 272, animate ? 'fall' : 'sway'); h.style.setProperty('--d', delay + 'ms'); sec.append(h);
      const sc = tx('0', (win ? 'fo' : 'iv') + ' c', x - 210, y + 284, 420, win ? 152 : 128, win ? 152 : 120);
      sec.append(sc, fitW(tx(t.name, 'sn c', x - 206, y + (win ? 448 : 424), 412, 48, 34)), tx(o.sub ? o.sub(i) : STR.place(place), 'sn c dim', x - 206, y + (win ? 496 : 472), 412, 42, 30));
      if (animate) countUp(sc, scores[i], 1200, 300 + delay, o.plus); else sc.textContent = o.plus ? plus(scores[i]) : fmtN(scores[i]);
    });
    sec.append(fitW(tx(o.title, 'iv', 96, 924, 1100, 84, 72)), tx(o.right || '', 'sn r', 1024, 950, 800, 45, 32));
  }
  function countUp(node, to, dur, delay, withPlus) {
    const start = performance.now() + delay;
    const step = (t) => {
      const p = Math.max(0, Math.min(1, (t - start) / dur)), v = Math.round(to * (1 - Math.pow(1 - p, 3)));
      node.textContent = withPlus ? plus(v) : fmtN(v);
      if (p < 1 && node.isConnected) requestAnimationFrame(step); else node.textContent = withPlus ? plus(to) : fmtN(to);
    };
    requestAnimationFrame(step);
  }
  const TICK = '<svg viewBox="0 0 58 44" fill="none"><path d="M6 24l15 14L52 6" stroke="#0B2A17" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const clockStr = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  /* ---------------- countdown ---------------- */
  let zeroed = false, lastShown = '';
  renderers.countdown = (sec) => {
    sec.dataset.bg = 'wall';
    const g = (label, x, w, id) => [tx(label, 'sn c cap', x, 150, w, 40, 28), num('00', 'iv', x, 196, w, 400, 380)].map((n, k) => { if (k) n.id = id; return n; });
    const colon = (x) => el('div', { class: 'colon', style: px(x, 196, 92, 400) }, el('i'), el('i'));
    const fish = hang({ symbol: 'fish', color: 'leaf' }, 1592, 417, 507, 'sway slow');
    sec.append(garland(0), glow('#D9A441', 1592, 700, 900, .22), ...g(STR.hours, 88, 420, 'cdH'), colon(508), ...g(STR.minutes, 600, 420, 'cdM'), colon(1020), ...g(STR.seconds, 1112, 420, 'cdS'), strip(), fish,
      el('div', { class: 'x iv', id: 'cdCaption', style: px(96, 664, 1180, 73) + 'line-height:73px;font-size:64px' }));
    lastShown = ''; tick();
  };
  function tick() {
    if (S.stage !== 'countdown' || !current || current.dataset.s !== 'countdown') return;
    const total = Math.ceil(Math.max(0, S.kickoff - now()) / 1000), h = Math.min(99, Math.floor(total / 3600)), m = Math.floor(total / 60) % 60, s = total % 60;
    const key = `${h}:${m}:${s}`;
    if (key === lastShown) return;
    lastShown = key;
    [['cdH', h], ['cdM', m], ['cdS', s]].forEach(([id, v]) => { const n = document.getElementById(id); if (n) digits(n, String(v).padStart(2, '0')); });
    setLit(current.querySelector('.garland'), Math.max(0, BULBS - Math.ceil(total / 300)));
    const d = new Date(S.kickoff), cap = $('#cdCaption');
    if (cap) { const t = STR.kickoffCaption(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); if (cap.dataset.v !== t) { cap.dataset.v = t; cap.textContent = t; } }
    if (total === 0 && !zeroed) {
      zeroed = true; setTimeout(() => sounds.softBell(), 600);
      if (now() - S.kickoff < 120e3) { S.opened = true; commit(); syncParty(); } else broadcast(); // not when an old countdown is only shown again
    } else if (total > 0 && total <= 10) sounds.tickSoft();
  }
  setInterval(tick, 200);

  renderers.gameon = (sec, animate) => {
    an(sec, animate); sec.dataset.bg = 'wall';
    sec.append(garland(), beam(210, 1500, 920), glow('#D9A441', 960, 480, 1300, .35), tx(CONFIG.eventEyebrow, 'sn c', 0, 232, 1920, 53, 38), fitW(tx(CONFIG.eventName, 'fo c big rise', 96, 288, 1728, 390, 340)),
      tx(CONFIG.edition.toUpperCase(), 'sn c cap', 0, 706, 1920, 50, 36), strip());
  };
  /* ---------------- the teams come on stage ---------------- */
  // A stage light in the team's colour. Pale pink light looks grey, so the star's team gets a stronger pink.
  const lightHex = (t) => (t.color === 'blush' ? '#EE5F8A' : teamColor(t));
  const teamLight = (t, x, turn, w, h) => el('div', { class: 'tlight', style: px(x - w / 2, -130, w, h) + `--c:${lightHex(t)};--r:${turn}deg` });
  renderers.entrance = (sec, animate) => {
    an(sec, animate); sec.dataset.bg = 'stage';
    const n = S.teams.length, at = S.ent || 0, dark = el('div', { class: 'edark' });
    if (!at) { sec.append(dark, el('div', { class: 'esearch' }, beam(410, 1100, 1160)), pool(960, 950, 900, 170), fitW(tx(STR.meetTeams, 'iv c big rise', 96, 430, 1728, 200, 168))); return; }
    if (at > n) {
      S.teams.forEach((t, i) => {
        const cx = { 4: [330, 750, 1170, 1590], 3: [430, 960, 1490], 2: [620, 1300] }[n][i];
        sec.append(teamLight(t, cx, 0, 760, 1060), glow(lightHex(t), cx, 390, 620, .4), hang(t, cx, i % 3 ? 200 : 236, 290, animate ? 'fall' : 'sway'), fitH(el('div', { class: 'enm', style: px(cx - 200, 546, 400, 92) }, el('span', {}, t.name)), 92, 24));
      });
      sec.append(fitW(tx(STR.gamesBegin, 'fo c big rise', 96, 690, 1728, 200, 168)));
      return;
    }
    const t = S.teams[at - 1];
    sec.append(dark, teamLight(t, 40, -43, 1000, 1540), teamLight(t, 1880, 43, 1000, 1540), beam(410, 1100, 940), glow(lightHex(t), 960, 350, 1250, .5), pool(960, 960, 1300, 190),
      tx(STR.teamOf(at, n), 'sn', 96, 84, 600, 48, 34), hang(t, 960, 96, 500, animate ? 'fall' : 'sway'), fitW(tx(t.name, 'fo c big rise', 96, 624, 1728, 250, 220)),
      fitH(el('div', { class: 'emem', style: px(160, 896, 1600, 116) }, el('span', { 'data-raw': '' }, t.members.join('  ·  '))), 116, 28));
  };
  renderers.intro = (sec, animate) => nameScreen(sec, S.games[S.round] || '', '', animate);

  /* ---------------- players and the draw ---------------- */
  function renderRoster() {
    if (!current || current.dataset.s !== 'roster') return;
    const box = current.querySelector('.roster');
    box.className = 'roster' + (S.players.length > 24 ? ' xs' : S.players.length > 15 ? ' sm' : '');
    box.replaceChildren(...S.players.map((p) => el('div', { class: 'pq chip' }, p)));
  }
  renderers.roster = (sec, animate) => {
    an(sec, animate); sec.dataset.bg = 'wall';
    sec.append(title(STR.whoIsPlaying, 84, 112), el('div', { class: 'roster' }), foot(STR.waitingForDraw, 'dim'));
    const was = current; current = sec; renderRoster(); current = was || sec;
  };
  // The stage is on the left; every team waits on the right with the names drawn so far.
  const DRAW_X = 480;
  renderers.drawing = (sec) => {
    sec.dataset.bg = 'stage';
    sec.append(beam(DRAW_X - 470, 940), pool(DRAW_X, 900, 680, 110), el('div', { class: 'glow drglow', style: px(DRAW_X - 400, 260, 800, 800) }));
    const c = el('div', { class: 'dr-stage' });
    S.teams.forEach((t, i) => c.append(el('img', { class: 'dr-img', 'data-i': i, src: symbolImg(t.symbol, t.color), alt: '' })));
    sec.append(c, tx('', 'sn c dim dr-n', 96, 62, 768, 46, 32), el('div', { class: 'x iv c dr-name' }), tx('', 'sn c dr-q', 96, 344, 768, 50, 36), el('div', { class: 'x iv c dr-team' }), tx('', 'sn c dr-foot', 96, 934, 768, 92, 32));
    const n = S.teams.length, gap = 24, h = (840 - gap * (n - 1)) / n;
    S.teams.forEach((t, i) => sec.append(el('div', { class: `pq dteam n${n}`, 'data-i': i, style: px(908, 96 + i * (h + gap), 916, h) + `--g:${teamColor(t)}` }, el('div', { class: 'dsym' }, symImg(t)), el('div', { class: 'dlist' }, fitW(el('div', { class: 'dnm', style: 'font-size:' + (t.members.length ? 28 : 36) + 'px' }, t.name)), el('div', { class: 'dmem' })))));
    renderDrawPlayer(false, sec);
  };
  let idleTimer = null, spinTimers = [];
  function clearDrawTimers() { clearInterval(idleTimer); spinTimers.forEach(clearTimeout); spinTimers = []; }
  function drawFace(sec, i) {
    sec.querySelectorAll('.dr-img').forEach((im) => im.classList.toggle('on', Number(im.dataset.i) === i));
    const spinning = !!(S.draw && S.draw.spin); // the gold frame only jumps while the draw is on
    sec.querySelectorAll('.dteam').forEach((r) => r.classList.toggle('lit', spinning && Number(r.dataset.i) === i));
    const g = sec.querySelector('.drglow'); if (S.teams[i]) g.style.setProperty('--g', teamColor(S.teams[i]));
  }
  // Everyone drawn so far. A player who is still spinning is not shown yet: that would give the team away.
  function drawLists(sec, landed) {
    const d = S.draw, n = S.teams.length, room = (840 - 24 * (n - 1)) / n - (n === 2 ? 56 : 46) - 36;
    sec.querySelectorAll('.dteam').forEach((r, i) => {
      const mine = d.spin && d.spin.team === i, names = mine && !landed ? S.teams[i].members.slice(0, -1) : S.teams[i].members, box = r.querySelector('.dmem');
      r.classList.toggle('won', !!(mine && landed));
      r.querySelector('.dnm').style.fontSize = (names.length ? 28 : 36) + 'px'; fitW(r.querySelector('.dnm'));
      box.style.fontSize = { 4: 36, 3: 40, 2: 44 }[n] + 'px';
      box.replaceChildren(...names.map((m, k) => el('span', { class: mine && landed && k === names.length - 1 ? 'new' : '' }, m)));
      if (names.length) fitH(box, room, 22);
    });
  }
  const setText = (sec, q, t) => { const n = sec.querySelector(q); if (n) n.textContent = t; };
  function renderDrawPlayer(animate, sec = current) {
    if (!sec || sec.dataset.s !== 'drawing' || !S.draw) return;
    clearDrawTimers();
    const d = S.draw, nm = sec.querySelector('.dr-name');
    nm.textContent = d.queue[d.idx] || ''; nm.style.cssText = px(116, 106, 728, 240) + 'line-height:240px;font-size:200px'; fitW(nm);
    setText(sec, '.dr-n', STR.playerOf(d.idx + 1, d.queue.length));
    if (animate) { nm.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1.04)', offset: .7 }, { opacity: 1, transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' }); sounds.pop(); }
    sec.classList.remove('landed'); setText(sec, '.dr-q', STR.whichTeam); drawLists(sec, false);
    if (d.spin) { if (now() >= d.spin.at + d.spin.total) land(sec, false); else playSpin(sec); return; }
    let k = 0; drawFace(sec, k); // idle: the symbols change slowly until the player taps the phone
    idleTimer = setInterval(() => { k = (k + 1) % S.teams.length; drawFace(sec, k); }, 800);
    setText(sec, '.dr-foot', STR.tapToSpin);
  }
  function playSpin(sec = current) {
    if (!sec || sec.dataset.s !== 'drawing') return;
    clearDrawTimers();
    const d = S.draw, plan = XG.spinPlan(S.teams.length, d.spin.team), base = d.spin.at - now();
    setText(sec, '.dr-foot', '');
    plan.times.forEach((t, k) => {
      spinTimers.push(setTimeout(() => {
        drawFace(sec, plan.idx[k]);
        const img = sec.querySelector('.dr-img.on');
        if (img) img.animate([{ transform: 'translateX(-50%) scale(.92)' }, { transform: 'translateX(-50%)' }], { duration: 120 });
        sounds.clack(k / plan.times.length);
      }, Math.max(0, base + t)));
    });
    spinTimers.push(setTimeout(() => land(sec, true), Math.max(0, base + plan.total + 60)));
  }
  // The player's name flies from the stage into the team's list.
  function flyName(sec) {
    requestAnimationFrame(() => {
      const from = sec.querySelector('.dr-name'), to = sec.querySelector('.dmem .new'); if (!to) return;
      const k = sec.getBoundingClientRect().width / 1920 || 1, a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const x = (a.left + a.width / 2 - b.left - b.width / 2) / k, y = (a.top + a.height / 2 - b.top - b.height / 2) / k;
      to.animate([{ opacity: 0, transform: `translate(${x}px, ${y}px) scale(2.4)` }, { opacity: 1, offset: .25 }, { opacity: 1, transform: 'none' }], { duration: 800, delay: 250, fill: 'backwards', easing: 'cubic-bezier(.5, 0, .2, 1)' });
    });
  }
  function land(sec, animate) {
    const d = S.draw; if (!d || !d.spin) return;
    const t = S.teams[d.spin.team];
    drawFace(sec, d.spin.team); sec.classList.add('landed');
    setText(sec, '.dr-q', STR.playsIn); setText(sec, '.dr-foot', ''); drawLists(sec, true);
    const tag = sec.querySelector('.dr-team'); tag.textContent = t.name; tag.style.cssText = px(96, 910, 768, 92) + 'line-height:92px;font-size:64px'; fitW(tag);
    if (!animate) return;
    const img = sec.querySelector('.dr-img.on');
    if (img) img.animate([{ transform: 'translateX(-50%) scale(1)' }, { transform: 'translateX(-50%) scale(1.14)' }, { transform: 'translateX(-50%) scale(1)' }], { duration: 600, easing: 'cubic-bezier(.34,1.56,.64,1)' });
    tag.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' });
    flyName(sec);
    sounds.softBell(); setTimeout(() => sounds.medium(), 120);
  }

  /* ---------------- teams and captains ---------------- */
  renderers.teams = (sec, animate) => {
    sec.dataset.bg = 'wall';
    const most = Math.max(1, ...S.teams.map((t) => t.members.length)), row = most > 5 ? 46 : 56, h = Math.max(600, 356 + most * row + 32);
    sec.append(glow('#D9A441', 960, 560, 1500, .16), title(STR.teamsSet, 72, 96), rack(248, h, (c, t) => {
      cSym(c, t, 44, 180, true); cName(c, t, 238);
      c.append(el('div', { class: 'mem', style: `line-height:${row}px;font-size:${most > 5 ? 28 : 32}px` }, ...t.members.map((m) => fitW(el('div', { style: `font-size:${most > 5 ? 28 : 32}px` }, m)))));
    }, animate));
    if (248 + h < 930) sec.append(foot(STR.goodLuck, 'gold'));
  };
  function captainUrl(i) {
    const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
    return `${base}captain.html#r=${ROOM}&t=${i}&k=${S.teams[i].key}`;
  }
  const codeInto = (c, i, label, cls) => c.append(el('div', { class: 'qr', html: XG.qrSvg(captainUrl(i)) }), el('div', { class: 'clbl ' + (cls || ''), style: 'top:610px' }, label));
  renderers.captains = (sec, animate) => {
    sec.dataset.bg = 'wall';
    const n = S.teams.filter((t) => t.ready).length, all = n === S.teams.length;
    sec.append(glow('#D9A441', 960, 560, 1500, .16), title(all ? STR.everyoneReady : n ? STR.gettingReady : STR.captainSetup), rack(224, 680, (c, t, i) => {
      cSym(c, t, 32, 132, t.ready); cName(c, t, 168); cCaptain(c, t, 262);
      if (t.ready) c.append(el('div', { class: 'seal', html: TICK }), el('div', { class: 'clbl gold', style: 'top:528px;font-size:32px' }, STR.ready));
      else codeInto(c, i, STR.scanToCustomize);
    }, animate), foot(all ? STR.startsSoon : STR.teamsReady(n, S.teams.length)));
  };
  function renderCaptains(i) {
    if (!current || current.dataset.s !== 'captains') return;
    show('captains', false);
    const c = S.teams[i].ready && current.querySelector(`.hc[data-t="${i}"] .seal`);
    if (c) c.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 450, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  }

  /* ---------------- round results, standings ---------------- */
  // „1 taškas, 2 taškai, 10 taškų“: the noun follows the number
  const ptsLabel = (n) => { if (!window.I18N || window.I18N.lang !== 'lt') return Math.abs(n) === 1 ? 'point' : 'points'; const a = Math.abs(n), d = a % 10, h = a % 100; return d === 0 || (h > 10 && h < 20) ? 'taškų' : d === 1 ? 'taškas' : 'taškai'; };
  renderers.results = (sec, animate) => {
    const r = S.rounds[S.round] || S.rounds[S.rounds.length - 1]; if (!r) return;
    results(sec, r.scores, { plus: true, title: STR.roundResults(S.rounds.indexOf(r) + 1), right: r.game, sub: r.note ? (i) => `${r.note[i]} ${STR.mathRight}` : null }, animate);
    if (animate) setTimeout(() => sounds.big(), 300);
  };
  renderers.standings = (sec, animate) => {
    an(sec, animate); sec.dataset.bg = 'wall';
    const tot = totals(), last = S.rounds[S.rounds.length - 1], gain = (i) => (last ? last.scores[i] || 0 : 0), prev = tot.map((v, i) => v - gain(i));
    const n = S.teams.length, gapY = n === 4 ? 200 : 232, top0 = n === 4 ? 232 : n === 3 ? 268 : 340, lead = Math.max(...tot), max = Math.max(1, lead);
    const wFor = (v) => 96 + Math.max(0, v) / max * 896;
    sec.append(tx(STR.overallStandings, 'iv', 96, 72, 1000, 100, 88), tx(STR.afterRound(S.rounds.length, S.games.length), 'sn r', 1024, 112, 800, 45, 32));
    const dims = S.teams.map(() => []); // everything that belongs to one team, to dim it while two others race
    const rows = S.teams.map((t, i) => {
      const y = top0 + i * gapY, tiles = el('div', { class: 'ltiles' });
      for (let k = 0; k < 8; k++) { const ti = el('i'); ti.style.backgroundImage = tileUrl[['leaf', 'quarter', 'wreath', 'diagonal', 'halfmoon', 'arcs', 'sparkle', 'gift', 'sprigs', 'snowflake'][(k + 1 + i * 3) % 10]]; tiles.append(ti); }
      const g = glow('#FFC861', 508, y + 80, 380, 0), orn = el('div', { class: 'orn', style: `top:${y - 18}px` }, symImg(t)), clip = el('div', { class: 'lclip' }, tiles);
      const sc = tx(fmtN(animate ? prev[i] : tot[i]), 'iv r lsc', 1524, y + 4, 300, 104, 96), d = tx(plus(gain(i)), 'sn r gold ldl', 1524, y + 106, 300, 42, 30);
      dims[i] = [fitH(el('div', { class: 'lnm', style: px(96, y, 356, 160) }, el('span', {}, t.name)), 160, 24), el('div', { class: 'niche lane', style: px(472, y, 1072, 160) }, ...[...Array(6)].map((_, k) => el('u', { style: `left:${(k + 1) * 144 + 72}px` })), clip), g, orn, sc, d];
      sec.append(...dims[i]);
      const at = (v) => { const w = wFor(v); clip.style.width = w + 'px'; orn.style.transform = g.style.transform = `translateX(${w - 36}px)`; };
      at(animate ? prev[i] : tot[i]);
      return { i, at, sc, d, g, orn };
    });
    const crown = () => rows.forEach((r) => { if (tot[r.i] === lead && lead > 0) { r.sc.classList.replace('iv', 'fo'); r.g.style.opacity = .6; r.orn.classList.add('lead'); } });
    if (!animate || !last) { rows.forEach((r) => r.d.classList.add('show')); crown(); return; }
    // Ornaments move one at a time: lowest round score first, highest last. A team that takes the lead always goes last.
    const next = newLeader(prev, tot);
    let delay = 1100;
    rows.filter((r) => r.i !== next).sort((a, b) => gain(a.i) - gain(b.i)).forEach((r) => {
      setTimeout(() => { if (!sec.isConnected) return; r.at(tot[r.i]); countUpFrom(r.sc, prev[r.i], tot[r.i], 1000); r.d.classList.add('show'); gain(r.i) > 0 ? sounds.medium() : sounds.tick(); }, delay);
      delay += 1400;
    });
    if (next < 0) { setTimeout(() => { if (sec.isConnected) crown(); }, delay); return; }
    const then = (ms, f) => setTimeout(() => { if (sec.isConnected) f(); }, delay += ms);
    const r = rows[next], rival = rows.filter((x) => x !== r).sort((a, b) => tot[b.i] - tot[a.i])[0], level = Math.max(prev[next], tot[rival.i]);
    then(0, () => { // neck and neck: the two race in the light, the rest goes dark
      sec.classList.add('duel'); [r, rival].forEach((x) => dims[x.i].forEach((n) => n.classList.add('lit')));
      r.at(level); countUpFrom(r.sc, prev[next], level, 1000); sounds.drumroll(2.1);
    });
    then(2100, () => { sec.append(leaderShot(S.teams[next], S.teams[rival.i], tot[next])); sounds.whoosh(); });
    then(450, () => sounds.horn());
    then(3900, () => { // back to the table
      const shot = sec.querySelector('.shot'); if (shot) { shot.classList.add('out'); setTimeout(() => shot.remove(), 600); }
      sec.classList.remove('duel'); r.at(tot[next]); countUpFrom(r.sc, level, tot[next], 700); r.d.classList.add('show'); sounds.medium();
    });
    then(1000, crown);
  };
  // The one team that has just passed everybody else, or -1. The first game has no leader to pass.
  function newLeader(prev, tot) {
    const was = Math.max(...prev), top = Math.max(...tot), first = tot.indexOf(top);
    return S.rounds.length < 2 || top <= 0 || tot.lastIndexOf(top) !== first || prev[first] === was ? -1 : first;
  }
  /* The camera in the lane: the new leader runs past the old one. */
  const LOOKS_LEFT = ['fish', 'goat', 'pig'];
  function leaderShot(t, old, score) {
    const tiles = el('div', { class: 'shtiles' });
    for (let k = 0; k < 9; k++) { const i = el('i'); i.style.backgroundImage = tileUrl[TILE_ORDER[(k * 3 + 1) % TILE_ORDER.length]]; tiles.append(i); }
    return el('div', { class: 'shot' }, el('div', { class: 'niche shlane' }, tiles), el('div', { class: 'shold' }, symImg(old)), el('div', { class: 'shdark' }), beam(330, 1260, 940), glow('#FFC861', 960, 360, 1100, .45),
      el('div', { class: 'shnew' + (LOOKS_LEFT.includes(t.symbol) ? ' turn' : '') }, symImg(t)), fitW(tx(STR.newLeaders, 'fo c big shrise', 96, 690, 1728, 230, 200)),
      fitW(el('div', { class: 'x sn c shrise late', style: px(96, 938, 1728, 62) + 'line-height:62px;font-size:44px' }, el('b', { 'data-raw': '' }, t.name), ' · ', el('span', {}, `${fmtN(score)} ${ptsLabel(score)}`))));
  }
  function countUpFrom(node, a, b, dur) { const t0 = performance.now(); const f = (t) => { const p = Math.min(1, Math.max(0, (t - t0) / dur)); node.textContent = fmtN(Math.round(a + (b - a) * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }

  /* ---------------- theme pick: advent-calendar doors ---------------- */
  renderers.theme = (sec, animate) => {
    an(sec, animate);
    const th = S.th || { pick: -1 }, lead = leaders().map((i) => S.teams[i]).filter(Boolean)[0], art = (i) => symbolFor(S.themeGames[i] || S.themes[i]);
    const pic = (i, cls) => (art(i) ? el('img', { src: gamePic(art(i)), alt: '', class: cls || '' }) : el('b', {}, String(i + 1)));
    sec.dataset.bg = 'wall';
    if (th.pick >= 0) sec.classList.add('tpick');
    const n = S.themes.length, cols = n > 6 ? 4 : n > 4 ? 3 : 2, w = cols === 4 ? 372 : 408, x0 = (1920 - (cols * w + (cols - 1) * 32)) / 2;
    sec.append(CURTAIN.frame(true), fitW(tx(STR.themeTitle, 'iv', 168, 92, 1000, 105, 88)));
    if (lead) sec.append(el('div', { class: 'who', style: `--tc:${teamColor(lead)}` }, el('div', { class: 'whos' }, el('div', { class: 'glow' }), symImg(lead)), el('div', {}, fitW(el('span', { style: 'font-size:36px' }, lead.name)), el('em', {}, STR.themeChoosing))));
    S.themes.forEach((name, i) => {
      const chosen = i === th.pick, used = !chosen && S.themesUsed.includes(i);
      sec.append(el('div', { class: 'door' + (used ? ' used' : '') + (chosen ? ' chosen' : ''), style: px(x0 + (i % cols) * (w + 32), 260 + Math.floor(i / cols) * 384, w, 352) + `animation-delay:${i * 70}ms` },
        el('div', { class: 'din' }, used ? '' : el('div', { class: 'glow' }), pic(i)), el('div', { class: 'shelf' }, fitH(el('span', { style: 'font-size:30px' }, name), 72, 20)), used ? '' : el('i', { class: 'bulb on', style: `left:${w / 2}px;top:-14px` }, el('b'), el('u'))));
    });
  };

  /* ---------------- quiz ---------------- */
  const worthNow = (Q, q) => { const left = Math.min(CONFIG.quizDuration || 20, Math.max(0, Math.floor(q.dur - (now() - q.startAt) / 1000))); return ((CONFIG.quizBase ?? 20) + Math.round(left * (CONFIG.quizPerSecond ?? 1))) * (Q.bonus ? 2 : 1); };
  const doing = { text: 'typing…', order: 'sorting…' };
  const quizStatus = () => { const q = S.quiz, Q = S.quizQs[q.idx], rv = q.phase === 'reveal'; return statusBar((t, i) => { const g = q.gained[i] || 0; return rv ? { on: g > 0, big: true, txt: plus(g) } : { on: !!q.answers[i], txt: q.answers[i] ? 'answered' : doing[Q.type] || 'thinking…' }; }); };
  function updateQuizChips() {
    if (!current || current.dataset.s !== 'quiz' || !S.quiz || S.quiz.phase !== 'q') return;
    const old = current.querySelector('.sbar'); if (old) old.replaceWith(quizStatus());
  }
  let lastQLeft = -1;
  function quizTick() {
    const q = S.quiz;
    if (S.stage !== 'quiz' || !q || q.phase !== 'q' || S.codes) return;
    const ms = q.startAt + q.dur * 1000 - now();
    if (ms <= 0) { quizReveal(); return; }
    const left = Math.ceil(ms / 1000);
    if (left === lastQLeft || !current) return;
    lastQLeft = left;
    const n = current.querySelector('.qnum'); if (n) { digits(n, String(left)); n.classList.toggle('low', left <= 5); }
    const w = current.querySelector('.qworth'); if (w) w.textContent = STR.worth(worthNow(S.quizQs[q.idx], q));
    setLit(current.querySelector('.garland'), litFor(ms, q.dur));
    if (left <= 5) sounds.tickSoft();
  }
  setInterval(quizTick, 150);
  const OPT = [['#1CA851', '#0C5A2A', 0], ['#C62B1D', '#6E130B', 1], ['#ECADBF', '#A5647A', 0], ['#D9A441', '#7F5B1B', 0], ['#A3D8D0', '#5C948B', 0], ['#5B96C9', '#2F5F8C', 0]];
  const letter = (k, label) => el('b', { class: 'enamel', style: `--c:${OPT[k][0]};--e:${OPT[k][1]};color:${OPT[k][2] ? '#F2EFE6' : '#0B2A17'}` }, label || 'ABCDEF'[k]);
  renderers.quiz = (sec, animate) => {
    const q = S.quiz; if (!q) return;
    if (q.phase === 'intro' || q.phase === 'done') { nameScreen(sec, S.games[S.round] || CONFIG.quizName, STR.quizIntro(S.quizQs.length, CONFIG.quizDuration || 20), animate); return; }
    if (q.phase === 'board') { results(sec, q.scores, { title: STR.quizBoardEyebrow(q.idx + 1, S.quizQs.length), right: S.games[S.round] || '' }, animate); return; }
    an(sec, animate);
    const Q = S.quizQs[q.idx], rv = q.phase === 'reveal', ms = Math.max(0, q.startAt + q.dur * 1000 - now()), left = Math.ceil(ms / 1000), text = Q.type === 'text';
    lastQLeft = -1;
    sec.dataset.bg = text ? 'stage' : 'wall';
    sec.append(garland(rv ? BULBS : litFor(ms, q.dur)));
    if (text) {
      if (rv) {
        sec.append(glow('#D9A441', 960, 360, 1300, .45), tx(STR.quizAnswer, 'sn c', 0, 150, 1920, 50, 36), fitW(tx(Q.answers[0], 'fo c rise', 96, 204, 1728, 280, 240)));
        const nT = S.teams.length, x0 = (1920 - (nT * 408 + (nT - 1) * 32)) / 2;
        S.teams.forEach((t, i) => { const a = q.answers[i], g = q.gained[i] || 0; const c = el('div', { class: 'pq hc' + (g > 0 ? '' : ' off'), style: px(x0 + i * 440, 548, 408, 440) }); cSym(c, t, 28, 120, g > 0); cName(c, t, 158); c.append(fitH(el('div', { class: 'typed' }, el('span', {}, a ? `„${a.a}“` : '–')), 100, 26), tx(plus(g), (g > 0 ? 'fo' : 'iv') + ' c', 0, 344, 408, 76, 72)); sec.append(c); });
        return;
      }
      if (Q.bonus) sec.append(el('div', { class: 'tag c', style: 'top:140px;height:88px;font-size:40px;line-height:88px;padding:0 56px' }, STR.dbl));
      sec.append(glow('#D9A441', 960, 420, 1300, .35), fitH(el('div', { class: 'x iv c qbig', style: px(240, 252, 1440) + 'height:264px' }, el('span', {}, Q.q)), 264, 44), num(String(left), 'iv c qnum', 0, 540, 1920, 210, 200), tx(STR.quizTyped, 'sn c', 0, 762, 1920, 48, 34), quizStatus());
      return;
    }
    const eb = STR.quizQ(q.idx + 1, S.quizQs.length) + (Q.multi ? ' · ' + STR.quizMulti : '') + (Q.type === 'order' ? ' · ' + STR.quizOrder : '') + (Q.bonus ? ' · ' + STR.dblLow : '');
    sec.append(tx(eb, 'sn dim', 96, 146, 1300, 42, 30), fitH(el('div', { class: 'x iv qtext', style: px(96, 200, rv ? 1728 : 1264) }, Q.q), Q.multi && !rv ? 156 : 224, 36));
    if (!rv) sec.append(num(String(left), 'iv r qnum', 1400, 140, 424, 220, 230), Q.multi ? tx(STR.multiWorth(CONFIG.multiRight ?? 10, CONFIG.multiWrong ?? 5), 'sn r gold', 1024, 366, 800, 42, 30) : tx(STR.worth(worthNow(Q, q)), 'sn r gold qworth', 1200, 366, 624, 42, 30));
    const side = Q.type === 'image' || Q.type === 'music', n = Q.options.length;
    if (side) {
      const box = el('div', { class: 'niche qside', style: px(96, 448, 560, 400) }, el('div', { class: 'glow' }));
      if (Q.type === 'image') box.append(quizPhoto(Q)); else box.append(wave(17, rv));
      sec.append(box);
    }
    const X = side ? 696 : 96, W = side ? 1128 : 1728, cols = side ? (n > 4 ? 2 : 1) : n > 4 ? 3 : 2, nr = Math.ceil(n / cols), gx = 32, gy = side ? 12 : 32, H = side ? Math.floor((400 - gy * (nr - 1)) / nr) : nr > 2 ? 112 : 160, w = (W - gx * (cols - 1)) / cols;
    const order = Q.type === 'order', seq = order ? (rv ? Q.options.map((o, i) => i) : q.perm || Q.options.map((o, i) => i)) : Q.options.map((o, i) => i);
    const y0 = 448 + (side || nr > 1 ? 0 : 96);
    const spans = seq.map((k) => el('span', {}, Q.options[k]));
    seq.forEach((k, pos) => {
      const right = rv && (order || (Q.multi ? Q.corrects.includes(k) : k === Q.correct)), picks = rv && !order ? S.teams.filter((t, i) => q.answers[i] && (Q.multi ? q.answers[i].a.includes(k) : q.answers[i].a === k)) : [];
      const small = H < 120, stack = w < 700, who = picks.length ? el('div', { class: 'picks' }, ...picks.map(symImg)) : '', tick = right && !order ? el('div', { class: 'tick', html: TICK }) : '';
      if (stack && who && tick) who.append(tick);
      const o = el('div', { class: 'pq opt' + (small ? ' sm' : '') + (order && !rv ? ' plain' : '') + (rv ? (right ? (order ? ' ord' : ' right') : ' off') : ''), style: px(X + (pos % cols) * (w + gx), y0 + Math.floor(pos / cols) * (H + gy), w, H) + `animation-delay:${120 + pos * 70}ms` },
        order ? (rv ? el('b', { class: 'fo' }, String(pos + 1)) : '') : letter(k), ...(stack && who ? [el('div', { class: 'stack' }, spans[pos], who)] : [spans[pos], who]), stack && who ? '' : tick);
      sec.append(o);
    });
    // In narrow cards the teams that picked an answer stand under it, so the answer keeps its width.
    const under = spans.filter((x) => x.parentNode.matches('.stack'));
    fitAll(under, () => H * .92 - 48, 20); fitAll(spans.filter((x) => !under.includes(x)), () => H * .88, 20);
    sec.append(quizStatus());
  };
  const wave = (n, still) => el('div', { class: 'wave' + (still ? ' still' : '') }, ...Array.from({ length: n }, (_, k) => el('i', { style: `height:${40 + Math.round(Math.abs(Math.sin(k * 1.7) * 150) + (k % 3) * 14)}px;animation-delay:-${(k * .23).toFixed(2)}s` })));

  /* ---------------- EmojiMedia ---------------- */
  const songParts = (t) => { const p = String(t || '').split(/\s+[–-]\s+/); return p.length > 1 ? [p.slice(1).join(' – '), p[0]] : [String(t || ''), '']; };
  renderers.emoji = (sec, animate) => {
    const E = S.emoji; if (!E) return;
    const n = S.emojiSongs.length, song = S.emojiSongs[E.idx], pts = (CONFIG.emojiRight ?? 20) * emMult();
    if (E.phase === 'intro') { nameScreen(sec, CONFIG.emojiName || 'EmojiMedia', STR.emojiIntro(n, E.dur), animate); return; }
    an(sec, animate);
    if (E.phase === 'reveal') {
      sec.dataset.bg = 'stage';
      const w = E.winner, pairs = song && Array.isArray(song.pairs) ? song.pairs : [], total = pairs.reduce((s, l) => s + l.length, 0), shown = E.rv == null ? total : E.rv, done = shown >= total, [name, artist] = songParts(song && song.title);
      sec.append(glow('#D9A441', 960, 420, 1400, .4), tx(done ? STR.emojiWas : STR.emojiSong(E.idx + 1, n), 'sn c', 0, 66, 1920, 48, 34));
      if (done) sec.append(fitW(tx(name, 'iv c rise', 96, 112, 1728, 168, 140)), tx(artist, 'sn c dim', 96, 288, 1728, 50, 36)); else sec.append(tx(STR.emojiLyrics, 'iv c', 96, 130, 1728, 130, 104));
      if (total) {
        let idx = 0; const r = pairs.length, H = r === 1 ? 320 : Math.floor((470 - 16 * (r - 1)) / r);
        sec.append(el('div', { class: 'lrows r' + Math.min(4, r) + (r > 1 ? ' many' : ''), style: `--h:${H}px` }, ...pairs.map((ln) => el('div', { class: 'lrow' }, ...ln.map(([em, wd]) => { const on = idx < shown, nw = idx === shown - 1 && !done; idx++; return el('div', { class: 'pq lcard' + (on ? ' on' : '') + (nw ? ' new' : '') }, el('div', { class: 'lem' }, em), el('div', { class: 'lw' }, on ? wd : wd.replace(/[^\s]/g, '·'))); })))));
        requestAnimationFrame(() => sec.querySelectorAll('.lrow').forEach((row) => { if (row.scrollWidth > 1730) row.style.zoom = 1728 / row.scrollWidth; }));
      } else if (song && song.lyrics) sec.append(fitH(el('div', { class: 'x iv c lyr', style: px(200, 372, 1520) + 'font-size:64px' }, song.lyrics), 440, 32));
      if (done) sec.append(w != null ? el('div', { class: 'winner', style: `--tc:${teamColor(S.teams[w])}` }, el('div', { class: 'sbs' }, el('div', { class: 'glow' }), symImg(S.teams[w])), el('div', {}, el('span', {}, S.teams[w].name), el('b', { class: 'fo' }, `+${pts} ${ptsLabel(pts)}`))) : tx(STR.emojiNobody, 'sn c dim', 0, 936, 1920, 48, 34));
      return;
    }
    const ms = emojiLeftMs(), left = Math.ceil(ms / 1000);
    if (E.phase === 'buzzed') {
      const t = S.teams[E.buzz]; sec.dataset.bg = 'stage'; sec.classList.add('an');
      sec.append(beam(310, 1300), glow(teamColor(t), 960, 360, 900, .45), tx(STR.emojiSong(E.idx + 1, n), 'sn', 96, 84, 600, 48, 34), num(clockStr(left), 'iv r', 1424, 72, 400, 82, 72), el('div', { class: 'bigsym', style: 'top:96px;height:500px' }, symImg(t)),
        fitW(tx(STR.emojiBuzzed(t.name), 'fo c rise', 96, 610, 1728, 230, 200)), el('div', { class: 'niche again' }, fitH(el('span', {}, song ? song.emoji : ''), 100, 28)));
      return;
    }
    sec.dataset.bg = 'wall';
    sec.append(garland(litFor(ms, E.dur)), tx(STR.emojiSong(E.idx + 1, n), 'sn', 96, 116, 600, 48, 34), el('div', { class: 'niche cpill', style: px(790, 96, 340, 130) }, num(clockStr(left), 'iv c', 0, 12, 340, 106, 92)),
      emMult() > 1 ? el('div', { class: 'tag', style: 'right:96px;top:104px;height:78px;line-height:78px;font-size:36px;padding:0 44px' }, emMult() === 2 ? STR.dbl : emMult() === 3 ? STR.tpl : '×' + emMult()) : tx(`+${pts} ${ptsLabel(pts)}`, 'sn r gold', 1424, 116, 400, 48, 34),
      el('div', { class: 'niche emwin', style: px(240, 256, 1440, 440) }, el('div', { class: 'glow' }), fitH(el('div', { class: 'emtext' }, song ? song.emoji : ''), 380, 56)), tx(STR.emojiPlayCaption, 'sn c', 0, 744, 1920, 48, 34),
      statusBar((t, i) => (E.out.includes(i) ? { on: false, txt: 'sits out' } : { on: true, txt: 'listening' })));
    sec.querySelector('.cpill .num').id = 'emtime';
  };

  /* ---------------- live points (Rėk Muč Pūstukas) ---------------- */
  renderers.turns = (sec, animate) => {
    const T = S.turns, name = S.games[S.round] || ''; if (!T) return;
    if (T.phase === 'intro') { nameScreen(sec, name, STR.turnsAll, animate); return; }
    sec.dataset.bg = 'wall';
    const tot = turnTotals(), top = Math.max(...tot);
    sec.append(glow('#D9A441', 960, 560, 1500, .16), title(name), rack(224, 640, (c, t, i) => { const win = top > 0 && tot[i] === top; cSym(c, t, 44, 200, win); cName(c, t, 256); c.append(fitW(tx(fmtN(tot[i]), (win ? 'fo' : 'iv') + ' c pt', 16, 384, 376, 190, 170))); }, animate), foot(STR.turnsAll));
    const was = renderers.turns.last; renderers.turns.last = tot.slice();
    if (!animate && was) sec.querySelectorAll('.pt').forEach((n, i) => { if (was[i] !== tot[i]) n.animate([{ transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 350, easing: 'cubic-bezier(.2,.8,.2,1)' }); });
  };

  /* ---------------- SkaičOK ---------------- */
  renderers.math = (sec, animate) => {
    const M = S.math, name = S.games[S.round] || ''; if (!M) return;
    if (M.phase === 'intro') { nameScreen(sec, name, STR.mathIntro(M.dur, mathPts()), animate); return; }
    const sc = mathScores();
    if (M.phase === 'done') { results(sec, sc, { plus: true, title: STR.mathDone, right: name, sub: (i) => `${M.correct[i]} ${STR.mathRight}` }, animate); return; }
    sec.dataset.bg = 'wall';
    const left = M.phase === 'play' ? Math.ceil(mathLeftMs() / 1000) : M.dur, top = Math.max(...M.correct), clock = num(clockStr(left), 'iv c' + (left <= 5 ? ' low' : ''), 0, 84, 1920, 187, 170); clock.id = 'mtime';
    sec.append(glow('#D9A441', 960, 180, 1100, .22), clock, rack(336, 620, (c, t, i) => { const win = top > 0 && M.correct[i] === top; cSym(c, t, 44, 170, win); cName(c, t, 226); c.append(tx(String(M.correct[i]), (win ? 'fo' : 'iv') + ' c pt', 16, 316, 376, 210, 190), el('div', { class: 'clbl gold', style: 'top:530px;font-size:32px' }, `${sc[i]} ${ptsLabel(sc[i])}`)); }, animate));
    const was = renderers.math.last; renderers.math.last = M.correct.slice();
    if (!animate && was) sec.querySelectorAll('.pt').forEach((n, i) => { if (was[i] !== M.correct[i]) n.animate([{ transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 300 }); });
  };

  /* ---------------- Kalėdų eilutė ---------------- */
  const tileBox = (k, x, y, s, cls) => el('div', { class: 'tl ' + (cls || ''), style: px(x, y, s, s) + `background-image:${XG.tileUrl[PAL[k]]}` });
  const slotBox = (x, y, s, txt) => el('div', { class: 'niche slot', style: px(x, y, s, s) + `line-height:${s}px;font-size:${Math.round(s * .4)}px` }, txt || '');
  renderers.tiles = (sec, animate) => {
    const T = S.tiles, name = S.games[S.round] || ''; if (!T) return;
    if (T.phase === 'intro') { nameScreen(sec, name, STR.tilesIntro(T.seqs.map((s) => s.length)), animate); return; }
    if (T.phase === 'board') { results(sec, T.scores, { title: STR.tilesAfter(T.r + 1, T.seqs.length), right: name }, animate); return; }
    const seq = T.seqs[T.r], n = seq.length;
    if (T.phase === 'watch') {
      an(sec, animate); sec.dataset.bg = 'stage';
      const gap = n > 5 ? 32 : 60, s = Math.min(340, Math.floor((1728 - gap * (n - 1)) / n)), x0 = (1920 - (n * s + (n - 1) * gap)) / 2, y = 570 - s / 2;
      sec.append(glow('#D9A441', 960, 560, 1400, .4), tx(STR.tilesRound(T.r + 1, T.seqs.length), 'sn c', 0, 74, 1920, 48, 34), tx(STR.tilesWatch, 'iv c', 96, 122, 1728, 105, 92),
        ...seq.map((k, i) => (i < T.shown ? tileBox(k, x0 + i * (s + gap), y, s, i === T.shown - 1 ? 'newest' : '') : slotBox(x0 + i * (s + gap), y, s))), tx(STR.nOf(T.shown, n), 'sn c gold', 0, 832, 1920, 56, 40));
      return;
    }
    if (T.phase === 'build') {
      an(sec, animate); sec.dataset.bg = 'wall';
      const s = Math.min(240, Math.floor((1728 - 28 * (n - 1)) / n)), x0 = (1920 - (n * s + (n - 1) * 28)) / 2, left = Math.ceil(tilesLeftMs() / 1000), clock = num(clockStr(left), 'iv c', 0, 566, 1920, 231, 210); clock.id = 'ktime';
      sec.append(garland(litFor(tilesLeftMs(), T.dur)), title(STR.tilesBuild, 130), ...seq.map((k, i) => slotBox(x0 + i * (s + 28), 280 + (240 - s) / 2, s, String(i + 1))), clock, statusBar((t, i) => (T.sent[i] ? { on: true, txt: 'sent' } : { on: false, txt: 'building…' })));
      return;
    }
    an(sec, animate); sec.dataset.bg = 'wall';
    const s = Math.min(172, Math.floor((1090 - 20 * (n - 1)) / n)), nT = S.teams.length, rs = Math.min(120, Math.floor((760 - 14 * (n - 1)) / n)), best = Math.max(...T.gained), y0 = nT === 4 ? 290 : nT === 3 ? 330 : 400;
    sec.append(tx(STR.tilesAnswer, 'iv', 96, 92, 620, 96, 84), ...seq.map((k, i) => tileBox(k, 1824 - (n - i) * s - (n - 1 - i) * 20, 64 + (172 - s) / 2, s)));
    S.teams.forEach((t, i) => {
      const row = T.sent[i] || [], win = best > 0 && T.gained[i] === best;
      sec.append(el('div', { class: 'pq krow', style: px(96, y0 + i * 184, 1728, 160) + `animation-delay:${i * 90}ms` }, el('div', { class: 'ksym' }, symImg(t)), fitH(el('div', { class: 'knm' }, el('span', {}, t.name)), 130, 26),
        ...seq.map((v, k) => (row[k] != null ? tileBox(row[k], 640 + k * (rs + 14), (160 - rs) / 2, rs, row[k] === v ? 'ok' : 'no') : slotBox(640 + k * (rs + 14), (160 - rs) / 2, rs))), tx(plus(T.gained[i] || 0), (win ? 'fo' : 'iv') + ' r', 1400, 26, 280, 108, 92)));
    });
  };

  /* ---------------- timed games ---------------- */
  let clockSec = -1;
  function clockPaint(sec) {
    const C = S.clock, node = sec && sec.querySelector('.ctime');
    if (!node || !C || (C.phase !== 'run' && C.phase !== 'ready')) return;
    const ms = C.phase === 'run' ? clockMs() : 0;
    if (C.kind === 'eat') { digits(node, mmss(ms, true)); return; }
    const left = Math.max(0, clockLimit() - ms);
    digits(node, mmss(left));
    const note = sec.querySelector('.cnote');
    if (note && C.phase === 'run') { const t = STR.clockNow(CONFIG.charadesPoints + charadesBonus(ms)); if (note.dataset.v !== t) { note.dataset.v = t; note.textContent = t; } }
    const s = Math.ceil(left / 1000);
    if (C.phase === 'run' && !S.codes && s !== clockSec) { clockSec = s; node.classList.toggle('low', s <= 10); if (s > 0 && s <= 10) sounds.tickSoft(); if (s === 0) sounds.big(); }
  }
  setInterval(() => { if (S.stage === 'clock') clockPaint(current); }, 100);
  renderers.clock = (sec, animate) => {
    const C = S.clock; if (!C) return;
    const game = S.games[S.round] || '', eat = C.kind === 'eat', sc = clockScores(), list = CONFIG.eatPoints.slice(0, S.teams.length);
    if (C.phase === 'intro') { nameScreen(sec, game, eat ? STR.clockFastest(list[0], list.slice(1).join(', ')) : STR.charadesIntro(CONFIG.charadesMinutes, CONFIG.charadesPoints, CONFIG.charadesPerMinute), animate); return; }
    const placeOf = (o) => 1 + C.res.filter((p) => p && p.ok && eatTenths(p.ms) < eatTenths(o.ms)).length;
    if (C.mode === 'all') {
      sec.dataset.bg = 'wall';
      const clock = num(C.phase === 'done' ? mmss(Math.max(...C.res.map((o) => o.ms)), true) : mmss(C.phase === 'run' ? clockMs() : 0, true), 'iv c ctime', 0, 56, 1920, 275, 250);
      sec.append(glow('#D9A441', 960, 200, 1100, .22), clock, rack(400, 540, (c, t, i) => {
        const o = C.res[i]; cSym(c, t, 44, 200, !o ? C.phase === 'run' : placeOf(o) === 1); cName(c, t, 256);
        if (o) c.append(num(precise(o.ms), (placeOf(o) === 1 ? 'fo' : 'iv') + ' c', 8, 350, 392, 122, 96), el('div', { class: 'clbl' + (placeOf(o) === 1 ? ' gold' : ''), style: 'top:474px;font-size:32px' }, STR.place(placeOf(o))));
        else c.append(el('div', { class: 'clbl', style: 'top:400px;font-size:36px' }, C.phase === 'run' ? STR.eating : STR.mathReady));
      }, animate));
      return;
    }
    an(sec, animate); sec.dataset.bg = 'stage';
    const t = S.teams[C.idx], r = C.res[C.idx], done = C.phase === 'done';
    const bar = statusBar((x, i) => { const o = C.res[i]; if (o) return { on: i === C.idx || o.ok, txt: eat ? (o.ok ? precise(o.ms) : STR.clockDnf) : plus(sc[i]) }; return i === C.idx ? { on: true, txt: C.phase === 'ready' ? STR.mathReady : eat ? 'eating…' : 'acting' } : { on: false, txt: 'waiting' }; });
    if (done) {
      const task = !eat ? (S.charades || [])[C.idx] : '';
      sec.append(glow('#D9A441', 960, 420, 1400, .42), tx(eat ? `${t.name} · ${r.ok ? STR.clockFinished : STR.clockDnf}` : `${t.name} · ${r.ok ? STR.clockGuessed(mmss(r.ms, true)) : STR.clockMissed}`, 'sn c', 96, 84, 1728, 56, 40));
      if (task) sec.append(fitH(el('div', { class: 'x iv c qbig rise', style: px(150, 176, 1620) + 'height:300px;font-size:116px' }, el('span', {}, task)), 300, 48), tx(plus(sc[C.idx]), (r.ok ? 'fo' : 'iv') + ' c', 0, 500, 1920, 260, 230));
      else sec.append(num(eat ? (r.ok ? precise(r.ms) : '–') : plus(sc[C.idx]), 'fo c rise', 0, 280, 1920, 420, 360));
      sec.append(tx(eat ? STR.clockFastest(list[0], list.slice(1).join(', ')) : r.ok ? STR.clockBreakdown(CONFIG.charadesPoints, charadesBonus(r.ms)) : '', 'sn c', 96, 772, 1728, 48, 34), bar);
      return;
    }
    sec.append(beam(210, 1500), glow(teamColor(t), 300, 480, 620, .5), tx(STR.turnOf(C.idx + 1, S.teams.length), 'sn', 96, 76, 800, 48, 34), el('div', { class: 'bigsym', style: 'left:300px;top:330px;height:300px' }, symImg(t)),
      fitH(el('div', { class: 'x sn c tnm', style: px(60, 652, 480) + 'font-size:44px' }, t.name), 130, 30), num('0:00', 'iv c ctime', 560, 220, 1264, 470, 420),
      tx(C.phase === 'ready' ? STR.mathReady : eat ? STR.clockFastest(list[0], list.slice(1).join(', ')) : '', eat ? 'sn c gold cnote' : 'fo c cnote', 560, 700, 1264, 76, eat ? 34 : 60), bar);
    clockPaint(sec);
  };

  /* ---------------- podium ---------------- */
  function ranking() { const tot = totals(); return S.teams.map((t, i) => i).sort((a, b) => tot[b] - tot[a]).map((i) => ({ i, t: S.teams[i], score: tot[i] })); }
  renderers.podium = (sec) => { renderPodium(false, sec); };
  function renderPodium(animate, into) {
    if (!into && animate) { // a new place: a fresh screen, so the last one can fade out
      if (!current || current.dataset.s !== 'podium') return;
      podiumAnimate = true; show('podium', true); podiumAnimate = false; return;
    }
    const sec = into || current; if (!sec || sec.dataset.s !== 'podium') return;
    drawPodium(sec, podiumAnimate);
  }
  let podiumAnimate = false;
  function drawPodium(sec, animate) {
    an(sec, animate); sec.dataset.bg = 'stage';
    const rank = ranking(), n = rank.length, step = S.podium, pl = (k) => 1 + rank.filter((r) => r.score > rank[k].score).length;
    if (step <= 0) { sec.append(title(STR.finalResults, 460, 120)); return; }
    if (step < n) {
      const k = n - step, { t, score } = rank[k];
      sec.append(beam(360, 1200), glow(teamColor(t), 960, 380, 900, .4), hang(t, 960, 150, 460, animate ? 'fall' : 'sway'), tx(STR.finalResults, 'sn', 96, 76, 700, 48, 34), tx(STR.place(pl(k)), 'sn c gold', 0, 650, 1920, 62, 44), fitW(tx(t.name, 'iv c rise', 96, 704, 1728, 176, 150)), tx(`${fmtN(score)} ${ptsLabel(score)}`, 'sn c', 0, 906, 1920, 56, 40));
      if (animate) { sounds.drumroll(1.2); setTimeout(() => sounds.medium(), 1200); }
      return;
    }
    if (step === n) {
      const { t, score } = rank[0], slots = { 4: [400, 1370, 1684], 3: [400, 1520], 2: [400], 1: [] }[n];
      sec.append(el('div', { class: 'rays' }), glow('#FFC861', 960, 400, 1100, .55), tx(STR.champions, 'sn c', 460, 58, 1000, 62, 44));
      rank.slice(1).forEach((r, k) => { const x = slots[k]; sec.append(hang(r.t, x, k === 0 ? 292 : 250, 240, 'sway'), el('div', { class: 'after', style: px(x - 160, k === 0 ? 556 : 514, 320) }, fitH(el('div', { class: 'tnm' }, r.t.name), 84, 24), el('div', { class: 'sn dim' }, `${STR.place(pl(k + 1))} · ${fmtN(r.score)}`))); });
      sec.append(el('div', { class: 'bigsym champ', style: 'top:148px;height:500px' }, symImg(t)), fitW(tx(t.name, 'fo c rise', 96, 664, 1728, 246, 216)), el('div', { class: 'tag c iv', style: 'top:944px;height:72px;line-height:72px;font-size:34px;padding:0 44px' }, `${fmtN(score)} ${ptsLabel(score)}`));
      if (animate) { sounds.drumroll(1.2); playChampions(1200); setTimeout(() => { confetti.burst(teamColor(t), true); }, 1200); } else confetti.burst(teamColor(t), true);
      return;
    }
    sec.append(glow('#D9A441', 960, 420, 1500, .3), tx(STR.finalStandings, 'iv', 96, 64, 1100, 105, 92), tx(CONFIG.edition.toUpperCase(), 'sn r cap', 1224, 112, 600, 42, 30));
    const y0 = n === 4 ? 220 : n === 3 ? 270 : 340;
    rank.forEach(({ t, score }, k) => sec.append(el('div', { class: 'pq frow' + (k === 0 ? ' win' : ''), style: px(96, y0 + k * 172, 1728, 148) + `animation-delay:${k * 110}ms` }, el('b', {}, String(pl(k))), el('div', { class: 'fsym' }, symImg(t)), fitH(el('div', { class: 'fnm' }, t.name), 130, 28), el('em', {}, fmtN(score)))));
    sec.append(foot(STR.newChampion));
    if (animate) { if (!S.song) sounds.jingleBells(); confetti.burst(teamColor(rank[0].t), false); }
  }

  /* ---------------- pause with captain codes ---------------- */
  function renderCodes(quiet) {
    const old = $('#codes');
    if (!S.codes) { if (old) old.remove(); return; }
    const on = connected(), sec = el('section', { id: 'codes', class: 'screen on' });
    sec.append(title(STR.paused), rack(224, 680, (c, t, i) => { cSym(c, t, 32, 132, on[i]); cName(c, t, 168); cCaptain(c, t, 262); codeInto(c, i, on[i] ? STR.connectedNow : STR.scanToReconnect, on[i] ? 'gold' : ''); }, !quiet), foot(STR.pausedFoot));
    if (old) old.replaceWith(sec); else screens.append(sec);
    if (!quiet) sounds.pop();
  }

  /* ---------------- effects: a slow TV gets a calmer picture ---------------- */
  const lite = () => document.body.classList.contains('lite');
  function setLite() { document.body.classList.toggle('lite', S.fx === 'low' || (S.fx !== 'full' && autoLite)); }
  let autoLite = false;
  setTimeout(() => { // measure how smooth this TV really is
    let n = 0, t0 = performance.now(), bad = 0;
    const f = (t) => { n++; if (t - t0 >= 2000) { const fps = n * 1000 / (t - t0); if (!document.hidden) bad = fps < 24 ? bad + 1 : 0; if (bad >= 3) { autoLite = true; setLite(); return; } n = 0; t0 = t; } requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }, 5000);

  /* Countdown */

  /* Game on + Game intro */

  /* Roster + drawing */

  /* Team cards */

  /* Captain setup */

  /* Round results */
  // „1 taškas, 2 taškai, 10 taškų“: the noun follows the number
  // One card per team, best first. Used for round results and for every points screen inside a game.

  /* Overall standings: tile race */

  /* Theme pick */


  /* ---------------- SkaičOK: all teams solve the same sums at the same time ---------------- */
  const mathPts = () => CONFIG.mathPts ?? 5;
  const mathScores = () => S.teams.map((t, i) => ((S.math && S.math.correct[i]) || 0) * mathPts());
  const mathLeftMs = () => { const M = S.math; return Math.max(0, M.startAt + M.dur * 1000 - now()); };
  const mathQ = (i) => { const qs = CONFIG.mathQs || []; return qs[S.math.q[i] % qs.length]; };
  function mathView(ti) {
    const M = S.math;
    if (!M || S.stage !== 'math' || !S.teams[ti]) return null;
    return { phase: M.phase, startAt: M.startAt, dur: M.dur, q: M.q[ti] || 0, qt: mathQ(ti).q, correct: M.correct[ti] || 0, last: M.last[ti] || null, pts: mathPts(), paused: !!S.codes };
  }
  function startMath() {
    S.round = S.rounds.length;
    S.math = { phase: 'intro', startAt: 0, dur: CONFIG.mathDuration || 60, q: S.teams.map(() => 0), correct: S.teams.map(() => 0), last: S.teams.map(() => null) };
    go('math', { cascade: true });
  }
  function mathNext() {
    const M = S.math;
    if (S.stage !== 'math' || !M || S.codes) return;
    if (M.phase === 'intro' || M.phase === 'ready') { M.phase = 'play'; M.startAt = now(); }
    else if (M.phase === 'done') { mathSave(); return; }
    else return;
    commit(); show('math', true); sounds.softBell();
  }
  function mathAns(ti, v, q) {
    const M = S.math;
    if (S.stage !== 'math' || !M || M.phase !== 'play' || S.codes || q !== M.q[ti] || mathLeftMs() <= 0) return;
    const n = Number(String(v).replace(',', '.').replace(/\s/g, ''));
    const ok = Number.isFinite(n) && Math.abs(n - mathQ(ti).a) < 1e-9;
    if (ok) { M.correct[ti]++; sounds.pop(); } else sounds.tick();
    M.q[ti]++; M.last[ti] = { ok, n: M.q[ti] };
    commit(); show('math', false);
  }
  // Straight to the round results: the points are shown once, with the number of right sums under them.
  const mathSave = () => saveScores(mathScores(), S.math.correct.slice());
  function mathOver() { S.math.phase = 'done'; mathSave(); }
  let lastMLeft = -1;
  setInterval(() => {
    const M = S.math;
    if (S.stage !== 'math' || !M || M.phase !== 'play' || S.codes) return;
    const ms = mathLeftMs();
    if (ms <= 0) { mathOver(); return; }
    const left = Math.ceil(ms / 1000);
    if (left !== lastMLeft) {
      lastMLeft = left;
      const p = current && current.querySelector('#mtime');
      if (p) { digits(p, clockStr(left)); p.classList.toggle('low', left <= 5); }
      if (left <= 5) sounds.tickSoft();
    }
  }, 150);

  /* ---------------- Kalėdų eilutė: remember a row of tiles, rebuild it on the phones ---------------- */
  const PAL = ['wreath', 'diagonal', 'halfmoon', 'arcs', 'sparkle', 'gift', 'sprigs', 'snowflake'];
  const tlenAt = (r) => (CONFIG.tilesLens || [3, 4, 5, 6, 8])[Math.max(0, r)] || 5;
  const tlen = () => (S.tiles && S.tiles.seqs[S.tiles.r] ? S.tiles.seqs[S.tiles.r].length : tlenAt(0));
  const tsz = (n) => Math.min(232, Math.floor((1728 - 32 * (n - 1)) / n));
  const tileEl = (k, cls) => el('div', { class: 'tl ' + (cls || ''), style: `background-image:${XG.tileUrl[PAL[k]]}` });
  function tilesLeftMs() { const T = S.tiles; return Math.max(0, T.startAt + T.dur * 1000 - now()); }
  function tilesScoreRow(row, seq) { let ok = 0; seq.forEach((v, i) => { if (row && row[i] === v) ok++; }); return { ok, pts: ok * (CONFIG.tilesPoints ?? 5) + (ok === seq.length ? ((CONFIG.tilesBonusByLen || {})[seq.length] ?? CONFIG.tilesBonus ?? 0) : 0) }; }
  function tilesView(ti) {
    const T = S.tiles;
    if (!T || S.stage !== 'tiles' || !S.teams[ti]) return null;
    const v = { phase: T.phase, r: T.r, rounds: T.seqs.length, lens: T.seqs.map((s) => s.length), len: T.seqs[Math.max(0, T.r)].length, shown: T.shown, startAt: T.startAt, dur: T.dur, sent: !!T.sent[ti], paused: !!S.codes, gained: T.gained[ti] || 0, score: T.scores[ti] || 0, pal: PAL.length };
    if (T.sent[ti]) v.row = T.sent[ti];
    if (T.phase === 'reveal' || T.phase === 'board') v.seq = T.seqs[T.r];
    return v;
  }
  function makeSeq(len) { const idx = shuffle(PAL.map((p, i) => i)); return idx.slice(0, Math.min(len, PAL.length)); }
  function startTiles() {
    S.round = S.rounds.length;
    const lens = CONFIG.tilesLens || [3, 4, 5, 6, 8];
    S.tiles = { phase: 'intro', r: -1, seqs: lens.map(makeSeq), shown: 0, watchAt: 0, startAt: 0, dur: CONFIG.tilesDur || 30, sent: S.teams.map(() => null), gained: S.teams.map(() => 0), scores: S.teams.map(() => 0) };
    go('tiles', { cascade: true });
  }
  function tilesNext() {
    const T = S.tiles;
    if (S.stage !== 'tiles' || !T || S.codes) return;
    if (T.phase === 'reveal' && T.r + 1 >= T.seqs.length) { saveScores(T.scores.slice()); return; } // the last round: results once, not the points first
    if (T.phase === 'reveal') { T.phase = 'board'; commit(); show('tiles', true); sounds.softBell(); setTimeout(() => sounds.medium(), 200); return; }
    if (T.phase === 'board' && T.r + 1 >= T.seqs.length) { saveScores(T.scores.slice()); return; }
    if (T.phase === 'watch' || T.phase === 'build') return;
    T.r++; T.phase = 'watch'; T.shown = 0; T.watchAt = now(); T.sent = S.teams.map(() => null); T.sentAt = {}; T.gained = S.teams.map(() => 0);
    commit(); show('tiles', true); sounds.softBell();
  }
  // Host: show the same tiles again from the first one (someone was not looking).
  function tilesAgain() {
    const T = S.tiles; if (S.stage !== 'tiles' || !T || S.codes || !['watch', 'build'].includes(T.phase)) return;
    Object.assign(T, { phase: 'watch', shown: 0, watchAt: now(), sent: S.teams.map(() => null), sentAt: {} });
    commit(); show('tiles', true); sounds.softBell();
  }
  // Host: play this round again. Its points are taken back and new tiles are dealt, because everyone has seen these.
  function tilesRepeat() {
    const T = S.tiles; if (S.stage !== 'tiles' || !T || S.codes || !['reveal', 'board'].includes(T.phase)) return;
    T.scores = T.scores.map((v, i) => v - (T.gained[i] || 0)); T.gained = S.teams.map(() => 0);
    T.seqs[T.r] = makeSeq(T.seqs[T.r].length);
    Object.assign(T, { phase: 'watch', shown: 0, watchAt: now(), sent: S.teams.map(() => null), sentAt: {} });
    commit(); show('tiles', true); sounds.softBell();
  }
  function tilesSend(ti, row) {
    const T = S.tiles;
    if (S.stage !== 'tiles' || !T || T.phase !== 'build' || S.codes || !S.teams[ti] || T.sent[ti]) return;
    if (!Array.isArray(row)) return;
    const clean = row.map(Number).filter((v, i, a) => Number.isInteger(v) && v >= 0 && v < PAL.length && a.indexOf(v) === i).slice(0, T.seqs[T.r].length);
    T.sent[ti] = clean; (T.sentAt = T.sentAt || {})[ti] = now(); sounds.pop();
    commit(); show('tiles', false);
    if (S.teams.every((x, i) => T.sent[i])) setTimeout(tilesReveal, 700);
  }
  function tilesReveal() {
    const T = S.tiles;
    if (S.stage !== 'tiles' || !T || T.phase !== 'build') return;
    const seq = T.seqs[T.r];
    S.teams.forEach((t, i) => { const sr = tilesScoreRow(T.sent[i], seq); const sp = sr.ok === seq.length && T.sentAt && T.sentAt[i] ? Math.round(Math.max(0, Math.floor(T.dur - (T.sentAt[i] - T.startAt) / 1000)) * (CONFIG.tilesPerSecond ?? 1)) : 0; const g = sr.pts + sp; T.gained[i] = g; T.scores[i] += g; });
    T.phase = 'reveal'; commit(); show('tiles', true); sounds.fanfare ? sounds.fanfare() : sounds.medium();
  }
  let lastKLeft = -1;
  setInterval(() => {
    const T = S.tiles;
    if (S.stage !== 'tiles' || !T || S.codes) return;
    if (T.phase === 'watch') {
      const w = CONFIG.tilesWatchMs || 1500, n = T.seqs[T.r].length;
      const shown = Math.min(n, 1 + Math.floor((now() - T.watchAt) / w));
      if (shown !== T.shown) { T.shown = shown; commit(); show('tiles', false); sounds.pop(); }
      if (T.shown >= n && now() - T.watchAt >= (n + 1) * w) { T.phase = 'build'; T.startAt = now(); T.dur = CONFIG.tilesDur || 30; commit(); show('tiles', true); sounds.softBell(); }
    } else if (T.phase === 'build') {
      const ms = tilesLeftMs();
      if (ms <= 0) { tilesReveal(); return; }
      const left = Math.ceil(ms / 1000);
      if (left !== lastKLeft) { lastKLeft = left; const p = current && current.querySelector('#ktime'); if (p) { digits(p, clockStr(left)); p.classList.toggle('low', left <= 5); } setLit(current && current.querySelector('.garland'), litFor(ms, T.dur)); if (left <= 5) sounds.tickSoft(); }
    }
  }, 150);

  /* ---------------- Live shout game (Rėk Muč Pūstukas): everyone plays at once, host adds points to any team ---------------- */
  const turnTotals = () => { const T = S.turns; return S.teams.map((t, i) => (T && T.pts[i]) || 0); };
  function startTurns() {
    S.round = S.rounds.length;
    S.turns = { phase: 'intro', pts: S.teams.map(() => 0) };
    go('turns', { cascade: true });
  }
  function turnNext() {
    const T = S.turns;
    if (S.stage !== 'turns' || !T || S.codes) return;
    if (T.phase !== 'intro') { saveScores(turnTotals()); return; }
    T.phase = 'play';
    commit(); show('turns', true); sounds.softBell();
  }
  // add: a quick +/- tap; set: a typed total
  function turnPts(i, add, set) {
    const T = S.turns;
    if (S.stage !== 'turns' || !T || T.phase !== 'play' || !(i >= 0 && i < S.teams.length)) return;
    const v = set != null ? Number(set) || 0 : (T.pts[i] || 0) + (Number(add) || 0);
    T.pts[i] = Math.max(-999, Math.min(999, Math.round(v)));
    commit(); show('turns', false);
    if (add > 0) sounds.tick();
  }

  /* ---------------- Timed games: Šarados MAX counts down, the eating challenge counts up ---------------- */
  const clockKind = (g) => (normName(g) === normName(CONFIG.charadesName) ? 'charades' : normName(g) === normName(CONFIG.eatName) ? 'eat' : '');
  const clockLimit = () => (CONFIG.charadesMinutes || 5) * 60000;
  const clockMs = () => { const C = S.clock; return C.phase === 'run' ? Math.max(0, (S.codes || now()) - C.startAt) : (C.res[C.idx] || {}).ms || 0; };
  const charadesBonus = (ms) => Math.max(0, Math.ceil((clockLimit() - ms) / 60000)) * CONFIG.charadesPerMinute;
  const eatTenths = (ms) => Math.floor(ms / 100);
  function clockScores() {
    const C = S.clock;
    return S.teams.map((x, i) => {
      const r = C.res[i];
      if (!r || !r.ok) return 0;
      if (C.kind === 'charades') return CONFIG.charadesPoints + charadesBonus(r.ms);
      const faster = C.res.filter((o) => o && o.ok && eatTenths(o.ms) < eatTenths(r.ms)).length;
      return CONFIG.eatPoints[faster] || 0;
    });
  }
  const mmss = (ms, up) => { const t = up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const precise = (ms) => `${mmss(ms, true)}.${eatTenths(ms) % 10}`;
  // The display font has no fixed-width figures, so every digit gets its own box.
  function startClock(kind) {
    S.round = S.rounds.length;
    S.clock = { kind, idx: 0, phase: 'intro', startAt: 0, res: [] };
    go('clock', { cascade: true });
  }
  const clockOn = (phase) => S.stage === 'clock' && S.clock && !S.codes && (!phase || S.clock.phase === phase);
  function clockNext(mode) {
    if (!clockOn()) return;
    const C = S.clock;
    if (C.phase === 'intro') { C.mode = C.kind === 'eat' && mode === 'all' ? 'all' : 'turns'; C.res = []; C.idx = 0; C.phase = 'ready'; }
    else if (C.mode === 'all') { if (C.phase !== 'run' && C.phase !== 'done') return; saveScores(clockScores()); return; }
    else if (C.phase === 'done' && C.idx + 1 < S.teams.length) { C.idx++; C.phase = 'ready'; }
    else if (C.phase === 'done' || C.phase === 'board') { saveScores(clockScores()); return; } // 'board' only exists in a game saved by v75
    else return;
    commit(); show('clock', true); sounds.softBell();
  }
  function clockStart() {
    if (!clockOn('ready')) return;
    S.clock.phase = 'run'; S.clock.startAt = now();
    commit(); show('clock', false); sounds.medium();
  }
  function clockBack() { // wrong way of playing picked: back to the choice, before anyone has a time
    if (!clockOn('ready') || S.clock.res.some(Boolean)) return;
    S.clock.phase = 'intro'; commit(); show('clock', false);
  }
  function clockStop(ok, i) {
    if (!clockOn('run')) return;
    const C = S.clock;
    if (C.mode === 'all') { // one Done per team, the clock runs until the last one
      if (!(i >= 0 && i < S.teams.length) || C.res[i]) return;
      C.res[i] = { ms: Math.max(0, now() - C.startAt), ok: true };
      if (S.teams.every((t, k) => C.res[k])) C.phase = 'done';
      commit(); show('clock', false); sounds.medium(); return;
    }
    C.res[C.idx] = { ms: Math.max(0, now() - C.startAt), ok };
    C.phase = 'done';
    commit(); show('clock', true);
    if (ok) sounds.medium(); else sounds.softBell();
  }
  function clockUndo(i) { // pressed by mistake: the time carries on as if nothing happened
    if (S.clock && S.clock.mode === 'all') { const C = S.clock; if (!clockOn() || !C.res[i]) return; C.res[i] = null; C.phase = 'run'; commit(); show('clock', false); return; }
    if (!clockOn('done')) return;
    const C = S.clock; C.res[C.idx] = null; C.phase = 'run';
    commit(); show('clock', false);
  }
  function clockRedo() {
    if (!clockOn() || !['run', 'done'].includes(S.clock.phase)) return;
    const C = S.clock; C.res[C.idx] = null; C.phase = 'ready';
    commit(); show('clock', false);
  }

  /* ---------------- EmojiMedia: guess the song from emoji lyrics ---------------- */
  const EM = () => S.emoji;
  const emojiLeftMs = () => { const E = EM(); return E.phase === 'buzzed' ? E.pausedLeft : Math.max(0, E.startAt + E.dur * 1000 - now()); };
  function emojiView(ti) {
    const E = S.emoji;
    if (!E || S.stage !== 'emoji') return null;
    const v = { paused: !!S.codes, phase: E.phase, idx: E.idx, total: S.emojiSongs.length, mult: emMult(), startAt: E.startAt, dur: E.dur, pausedLeft: E.pausedLeft, buzzed: E.buzz, mine: E.buzz === ti, out: E.out.includes(ti), gained: E.gained[ti] || 0, score: E.scores[ti] || 0 };
    if (E.buzz != null && S.teams[E.buzz]) v.buzzName = S.teams[E.buzz].name;
    if ((E.phase === 'reveal' || E.phase === 'board') && S.emojiSongs[E.idx]) v.title = S.emojiSongs[E.idx].title;
    return v;
  }
  function startEmoji() {
    S.round = S.rounds.length;
    S.emoji = { idx: -1, phase: 'intro', startAt: 0, dur: CONFIG.emojiDuration || 60, buzz: null, out: [], gained: [], scores: S.teams.map(() => 0), winner: null, pausedLeft: 0 };
    go('emoji', { cascade: true });
  }
  function emojiNext() {
    const E = S.emoji;
    if (S.stage !== 'emoji' || !E || S.codes) return;
    // no points screen between songs: the answer goes straight to the next song ('board' only exists in a game saved by an older build)
    if (E.phase === 'reveal' || E.phase === 'board') { stopAudio(); if (E.idx + 1 >= S.emojiSongs.length) { saveScores(E.scores.slice()); return; } }
    if (E.phase === 'play' || E.phase === 'buzzed') return;
    E.idx++; E.phase = 'play'; E.startAt = now(); E.dur = CONFIG.emojiDuration || 60; E.buzz = null; E.out = []; E.gained = S.teams.map(() => 0); E.winner = null; E.pausedLeft = 0;
    commit(); show('emoji', true); sounds.softBell();
  }
  function emojiBuzz(ti) {
    const E = S.emoji;
    if (S.stage !== 'emoji' || !E || E.phase !== 'play' || E.buzz != null || E.out.includes(ti) || S.codes || !S.teams[ti]) return;
    E.pausedLeft = emojiLeftMs();
    if (E.pausedLeft <= 0) return;
    E.buzz = ti; E.phase = 'buzzed';
    commit(); show('emoji', false); sounds.pop(); setTimeout(() => sounds.medium(), 120);
  }
  function emMult() { const m = S.emoji && S.emojiSongs[S.emoji.idx] ? Number(S.emojiSongs[S.emoji.idx].mult) : 1; return m > 1 ? m : 1; }
  function emojiJudge(ok) {
    const E = S.emoji;
    if (S.stage !== 'emoji' || !E || E.phase !== 'buzzed') return;
    const ti = E.buzz;
    if (ok) {
      const p = (CONFIG.emojiRight ?? 20) * emMult(); E.gained[ti] = (E.gained[ti] || 0) + p; E.scores[ti] += p;
      emojiReveal(ti); return;
    }
    const p = (CONFIG.emojiWrong ?? 10) * emMult(); E.gained[ti] = (E.gained[ti] || 0) - p; E.scores[ti] -= p;
    E.out.push(ti); E.buzz = null; sounds.tick();
    if (E.out.length >= S.teams.length) { emojiReveal(null); return; }
    E.phase = 'play'; E.startAt = now() - (E.dur * 1000 - E.pausedLeft);
    commit(); show('emoji', false);
  }
  const cleanPairs = (p) => (Array.isArray(p) ? p.slice(0, 8).map((l) => (Array.isArray(l) ? l.slice(0, 10).map((x) => [String((x && x[0]) || '').slice(0, 40), String((x && x[1]) || '').slice(0, 40)]).filter((x) => x[0] || x[1]) : [])).filter((l) => l.length) : []);
  function emojiReveal(ti) {
    const E = S.emoji;
    if (S.stage !== 'emoji' || !E || (E.phase !== 'play' && E.phase !== 'buzzed')) return;
    E.phase = 'reveal'; E.winner = ti; E.buzz = null; E.rv = 0;
    commit(); show('emoji', true);
    playSong(S.emojiSongs[E.idx]);
    if (ti != null) { sounds.softBell(); setTimeout(() => sounds.medium(), 150); confetti.burst(teamColor(S.teams[ti]), false); } else sounds.tick();
  }
  setInterval(() => {
    const E = S.emoji, song = E && S.emojiSongs[E.idx];
    if (S.stage !== 'emoji' || !E || E.phase !== 'reveal' || S.codes || !song || !song.pairs || !song.pairs.length) return;
    const total = song.pairs.reduce((s, l) => s + l.length, 0);
    if (E.rv == null || E.rv >= total) return;
    if (now() - (E.rvAt || 0) < 600) return;
    E.rvAt = now(); E.rv++; commit(); if (!audioEl) sounds.pop();
    const cards = current ? current.querySelectorAll('.lcard') : [];
    if (E.rv >= total || cards.length !== total) { show('emoji', false); return; }
    const flat = song.pairs.flat();
    cards.forEach((c, i) => {
      c.classList.toggle('on', i < E.rv); c.classList.toggle('new', i === E.rv - 1);
      c.querySelector('.lw').textContent = i < E.rv ? flat[i][1] : flat[i][1].replace(/[^\s]/g, '·');
    });
  }, 120);
  let lastEmLeft = -1;
  function emojiTick() {
    const E = S.emoji;
    if (S.stage !== 'emoji' || !E || E.phase !== 'play' || S.codes) return;
    const ms = emojiLeftMs();
    if (ms <= 0) { emojiReveal(null); return; }
    const left = Math.ceil(ms / 1000);
    if (left !== lastEmLeft) {
      lastEmLeft = left; setLit(current && current.querySelector('.garland'), litFor(ms, E.dur));
      const p = current && current.querySelector('#emtime');
      if (p) { digits(p, clockStr(left)); p.classList.toggle('low', left <= 5); }
      if (left <= 5) sounds.tickSoft();
    }
  }
  setInterval(emojiTick, 150);

  /* Podium */

  /* ---------------- quiz ---------------- */
  const normAns = (x) => String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function startQuiz() {
    if (!S.teams.length || !S.quizQs.length) return;
    S.round = S.rounds.length;
    S.quiz = { idx: -1, phase: 'intro', startAt: 0, dur: CONFIG.quizDuration || 20, answers: {}, gained: [], scores: S.teams.map(() => 0) };
    go('quiz', { cascade: true });
  }
  function quizNext() {
    const q = S.quiz;
    if (S.stage !== 'quiz' || !q || q.phase === 'q' || q.phase === 'done' || S.codes) return;
    stopAudio();
    if (q.phase === 'reveal' && q.idx + 1 >= S.quizQs.length) { finishQuiz(); return; }
    // Points so far after questions 5 and 10 (CONFIG.quizBoardAfter), then carry on. The last question leads to the results.
    if (q.phase === 'reveal' && CONFIG.quizBoardAfter.includes(q.idx + 1) && q.idx + 1 < S.quizQs.length) {
      q.phase = 'board'; commit(); show('quiz', true); sounds.softBell(); setTimeout(() => sounds.medium(), 200); return;
    }
    q.idx++; q.phase = 'q'; q.startAt = now(); q.answers = {}; q.gained = [];
    const Qn = S.quizQs[q.idx];
    q.dur = Qn && Qn.type === 'music' ? (CONFIG.quizMusicDuration || 40) : Qn && Qn.type === 'order' ? (CONFIG.quizOrderDuration || 30) : (CONFIG.quizDuration || 20);
    q.perm = null;
    if (Qn && Qn.type === 'order') {
      const ids = Qn.options.map((o, i) => i);
      let p;
      do { p = shuffle(ids); } while (p.every((v, i) => v === i));
      q.perm = p;
    }
    commit();
    show('quiz', true);
    const Q = S.quizQs[q.idx];
    if (Q.type === 'music') setTimeout(() => { if (S.quiz && S.quiz.idx === q.idx && S.quiz.phase === 'q') playQ(Q); }, 700);
    else sounds.pop();
  }
  // Host safety net: run the current question again (answers cleared, points from it taken back).
  function quizRepeat() {
    const q = S.quiz;
    if (S.stage !== 'quiz' || !q || (q.phase !== 'q' && q.phase !== 'reveal') || S.codes) return;
    if (q.phase === 'reveal') q.scores = q.scores.map((v, i) => v - (q.gained[i] || 0));
    q.phase = 'q'; q.startAt = now(); q.answers = {}; q.gained = [];
    const Q = S.quizQs[q.idx];
    q.dur = Q.type === 'music' ? (CONFIG.quizMusicDuration || 40) : Q.type === 'order' ? (CONFIG.quizOrderDuration || 30) : (CONFIG.quizDuration || 20);
    commit();
    show('quiz', true);
    if (Q.type === 'music') setTimeout(() => { if (S.quiz === q && q.phase === 'q') playQ(Q); }, 700); else sounds.pop();
  }
  function quizAnswer(ti, a) {
    const q = S.quiz;
    if (S.stage !== 'quiz' || !q || q.phase !== 'q' || q.answers[ti] || S.codes) return;
    if (now() > q.startAt + q.dur * 1000 + 1500) return;
    const Q = S.quizQs[q.idx];
    if (Q.type === 'text') a = String(a == null ? '' : a).trim().slice(0, 60);
    else if (Q.type === 'order') {
      if (!Array.isArray(a) || !q.perm) return;
      a = a.map(Number);
      if (a.length !== Q.options.length || [...a].sort().some((v, i) => v !== i)) return;
    } else if (Q.multi) {
      if (!Array.isArray(a)) return;
      a = [...new Set(a.map(Number))].filter((i) => i >= 0 && i < Q.options.length).sort();
      if (!a.length) return;
    } else { a = Number(a); if (!(a >= 0 && a < Q.options.length)) return; }
    if (a === '') return;
    q.answers[ti] = { a, at: Math.min(now(), q.startAt + q.dur * 1000) };
    commit();
    sounds.tickSoft();
    updateQuizChips();
    const at = q.idx, from = q.startAt; // only this question: the host may already have moved on
    if (S.teams.every((t, i) => q.answers[i])) setTimeout(() => { if (S.quiz === q && q.phase === 'q' && q.idx === at && q.startAt === from) quizReveal(); }, 1000);
  }
  function quizReveal() {
    const q = S.quiz;
    if (S.stage !== 'quiz' || !q || q.phase !== 'q' || S.codes) return;
    const Q = S.quizQs[q.idx];
    S.teams.forEach((t, i) => {
      const a = q.answers[i];
      if (Q.multi) {
        // Several right answers: +10 per right option ticked, -5 per wrong one, never below 0.
        let pts = 0;
        if (a) a.a.forEach((k) => { pts += Q.corrects.includes(k) ? (CONFIG.multiRight ?? 10) : -(CONFIG.multiWrong ?? 5); });
        pts = Math.max(0, pts); if (Q.bonus) pts *= 2;
        q.gained[i] = pts; q.scores[i] += pts; return;
      }
      let ok = false;
      if (a) ok = Q.type === 'text' ? Q.answers.some((x) => normAns(x) === normAns(a.a)) : Q.type === 'order' ? a.a.every((v, i) => v === i) : Q.multi ? JSON.stringify(a.a) === JSON.stringify(Q.corrects) : a.a === Q.correct;
      if (ok) {
        const left = Math.min(CONFIG.quizDuration || 20, Math.max(0, Math.floor(q.dur - (a.at - q.startAt) / 1000)));
        let pts = (CONFIG.quizBase ?? 20) + Math.round(left * (CONFIG.quizPerSecond ?? 1));
        if (Q.bonus) pts *= 2;
        q.gained[i] = pts; q.scores[i] += pts;
      } else q.gained[i] = 0;
    });
    q.phase = 'reveal';
    commit();
    show('quiz', true);
    setTimeout(() => (q.gained.some((g) => g > 0) ? (sounds.softBell(), setTimeout(() => sounds.medium(), 150)) : sounds.tick()), 350);
  }
  function finishQuiz() {
    const q = S.quiz;
    q.phase = 'done';
    saveScores(q.scores.slice());
  }


  /* ---------------- tile cascade ---------------- */
  const cas = $('#cascade');
  function seeded(seed) { let x = seed; return () => (x = (x * 16807) % 2147483647) / 2147483647; }
  let cascading = false;
  function cascade(swap, keepStrip) {
    if (cascading) { swap(); return; }
    cascading = true;
    snow.frozen = true;
    const rnd = seeded(20261225);
    const abstract = ['quarter', 'diagonal', 'halfmoon', 'arcs', 'leaf', 'wreath'];
    const icons = ['sparkle', 'gift', 'sprigs', 'snowflake'];
    const cols = 12, rows = 7, top = 1080 - rows * 160;
    const cx = 960, cy = 540;
    const tiles = [];
    cas.replaceChildren();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const fromBottom = rows - 1 - r;
        let kind, rot;
        if (fromBottom === 0) { kind = TILE_ORDER[c % 10]; rot = c >= 10 ? 90 : 0; }
        else { kind = rnd() < 0.78 ? abstract[Math.floor(rnd() * abstract.length)] : icons[Math.floor(rnd() * icons.length)]; rot = Math.floor(rnd() * 4) * 90; }
        const t = el('div', { class: 'tile' });
        t.style.left = c * 160 + 'px'; t.style.top = top + r * 160 + 'px';
        t.style.backgroundImage = tileUrl[kind];
        t.style.transform = `rotate(${rot}deg)`;
        t.style.opacity = '0';
        cas.append(t);
        const dx = (c * 160 + 80 - cx) / 1.6, dy = top + r * 160 + 80 - cy;
        tiles.push({ t, c, fromBottom, rot, dist: Math.sqrt(dx * dx + dy * dy) });
      }
    }
    // Wave rises: bottom-left to top-right.
    let lastClack = 0, maxDelay = 0;
    tiles.forEach((o) => {
      const delay = (o.c * 0.55 + o.fromBottom) * 40;
      maxDelay = Math.max(maxDelay, delay);
      const tilt = (o.c + o.fromBottom) % 2 ? 14 : -14;
      o.t.animate([
        { opacity: 0, transform: `rotate(${o.rot + tilt}deg) scale(.4)` },
        { opacity: 1, transform: `rotate(${o.rot}deg) scale(1)` },
      ], { duration: 520, delay, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'forwards' });
      setTimeout(() => {
        const n = performance.now();
        if (n - lastClack > 40) { lastClack = n; sounds.clack(delay / 900); }
      }, delay);
    });
    const covered = maxDelay + 520;
    setTimeout(() => sounds.whoosh(), covered - 150);
    setTimeout(() => {
      swap();
      setTimeout(() => {
        // Reveal: shrink out radially from the centre.
        const maxD = Math.max(...tiles.map((o) => o.dist));
        tiles.forEach((o) => {
          if (keepStrip && o.fromBottom === 0) return;
          const delay = (o.dist / maxD) * 450;
          o.t.animate([
            { opacity: 1, transform: `rotate(${o.rot}deg) scale(1)` },
            { opacity: 0, transform: `rotate(${o.rot + 10}deg) scale(0)` },
          ], { duration: 420, delay, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
        });
        setTimeout(() => sounds.horn(), 250);
        setTimeout(() => { cas.replaceChildren(); cascading = false; snow.frozen = false; }, 1000);
      }, 600);
    }, covered);
  }

  /* ---------------- confetti ---------------- */
  const confetti = (() => {
    const cv = $('#confetti');
    const ctx = cv.getContext('2d');
    let parts = [], trickle = 0, running = false, palette = [];
    const rand = (a, b) => a + Math.random() * (b - a);
    function add(x, y, vx, vy) {
      parts.push({ x, y, vx, vy, w: rand(10, 18), h: rand(14, 26), rot: rand(0, 6.28), vr: rand(-6, 6), flip: rand(0, 6.28), vf: rand(4, 10),
        c: palette[Math.floor(Math.random() * palette.length)], round: Math.random() < .25, sway: rand(0, 6.28) });
    }
    function burst(color, big) {
      palette = [color, color, '#F2EFE6', '#E6B54F', '#C62B1D', '#1CA851', '#ECADBF'];
      const n = big ? 160 : 70;
      for (let i = 0; i < n; i++) {
        add(rand(-20, 60), rand(1000, 1100), rand(380, 900), rand(-1500, -900));      // left cannon
        add(rand(1860, 1940), rand(1000, 1100), rand(-900, -380), rand(-1500, -900));  // right cannon
      }
      if (big) for (let i = 0; i < 140; i++) add(rand(0, 1920), rand(-600, -20), rand(-60, 60), rand(80, 240)); // rain
      trickle = big ? 9 : 0;
      if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    }
    function stop() { trickle = 0; }
    let last = 0, acc = 0;
    function frame(t) {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      if (trickle) { acc += dt * trickle; while (acc > 1) { acc--; add(rand(0, 1920), -30, rand(-40, 40), rand(120, 220)); } }
      ctx.clearRect(0, 0, 1920, 1080);
      parts = parts.filter((p) => p.y < 1140);
      for (const p of parts) {
        p.vy += 900 * dt; // gravity
        p.vx *= Math.pow(0.35, dt); p.vy = Math.min(p.vy, 260 + p.w * 4); // air drag, flutter speed
        p.sway += dt * 3;
        p.x += (p.vx + Math.sin(p.sway) * 40) * dt; p.y += p.vy * dt;
        p.rot += p.vr * dt; p.flip += p.vf * dt;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.flip));
        ctx.fillStyle = p.c;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 6.28); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (parts.length || trickle) requestAnimationFrame(frame); else { running = false; ctx.clearRect(0, 0, 1920, 1080); }
    }
    return { burst, stop };
  })();

  /* ---------------- snow ---------------- */
  const snow = { frozen: false, on: false, run() {} };
  (() => {
    const cv = $('#snow');
    const ctx = cv.getContext('2d');
    const layers = [
      { n: 56, r: [1.6, 2.8], a: 0.33, speed: 14, blur: 0 },
      { n: 27, r: [4, 6.5], a: 0.44, speed: 30, blur: 1 },
      { n: 5, r: [12, 17], a: 0.22, speed: 60, blur: 8 },
    ];
    // Pre-render soft flake sprites so the TV browser never blurs per frame.
    const sprite = (rad, blur, a) => {
      const s = Math.ceil(rad * 2 + blur * 4 + 4);
      const c = document.createElement('canvas'); c.width = c.height = s;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, rad + blur * 2);
      const inner = blur ? Math.max(0, rad - blur) / (rad + blur * 2) : rad / (rad + 0.6);
      grd.addColorStop(0, `rgba(242,240,229,${a})`);
      grd.addColorStop(Math.min(.98, inner), `rgba(242,240,229,${a})`);
      grd.addColorStop(1, 'rgba(242,240,229,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
      return c;
    };
    const flakes = [];
    layers.forEach((L, li) => {
      for (let i = 0; i < L.n; i++) {
        const r = L.r[0] + Math.random() * (L.r[1] - L.r[0]);
        flakes.push({ L, li, x: Math.random() * 1920, y: Math.random() * 1080, r, img: sprite(r, L.blur, L.a), ph: Math.random() * 6.28, sw: 8 + Math.random() * 18 });
      }
    });
    let last = performance.now();
    function frame(t) {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      ctx.clearRect(0, 0, 1920, 1080);
      for (const f of flakes) {
        if (!snow.frozen) {
          f.y += f.L.speed * dt;
          f.ph += dt * 0.6;
          if (f.y > 1100) { f.y = -30; f.x = Math.random() * 1920; }
        }
        const x = f.x + Math.sin(f.ph) * f.sw;
        ctx.drawImage(f.img, x - f.img.width / 2, f.y - f.img.height / 2);
      }
      if (snow.on) requestAnimationFrame(frame); else ctx.clearRect(0, 0, 1920, 1080);
    }
    snow.run = (on) => { on = on && !lite(); if (on && !snow.on) { snow.on = true; last = performance.now(); requestAnimationFrame(frame); } else if (!on) snow.on = false; };
  })();

  /* ---------------- start ---------------- */
  $('#tapFish').src = 'assets/fish.webp';
  $('#tapEyebrow').textContent = CONFIG.eventEyebrow;
  $('#tapTitle').textContent = STR.startTv;
  $('#tapSub').textContent = STR.startTvSub;
  function begin() {
    const ov = $('#tapStart');
    if (ov.classList.contains('hidden')) return;
    XG.unlockAudio();
    ov.classList.add('hidden');
    syncParty();
  }
  $('#tapStart').addEventListener('click', begin);
  addEventListener('keydown', begin);

  // Resume where we left off (no animations on reload).
  const resumeStage = S.stage;
  if (resumeStage === 'countdown' && S.kickoff <= now()) zeroed = true;
  setLite();
  show(resumeStage, false);
  if (resumeStage === 'entrance') armEntrance();
  if (resumeStage === 'theme' && S.th && S.th.pick >= 0) playPicked();

  // Test hook for the headless checks.
  if (S.codes) setTimeout(renderCodes, 300);

  /* The TV updates itself: when a newer build is published it reloads (only between games, state is kept). */
  setInterval(async () => {
    try {
      if (['quiz', 'emoji', 'math', 'tiles', 'turns', 'clock', 'theme', 'drawing', 'podium', 'entrance'].includes(S.stage) || S.codes) return;
      const v = await XG.liveVersion();
      if (v && v !== XG.VERSION) XG.bust(v);
    } catch (e) { /* offline: try again later */ }
  }, 45000);

  window.__xg = { get S() { return S; }, hostCmd, captainCmd, show, cascade, media, audioUrls, imgStore };
})();
