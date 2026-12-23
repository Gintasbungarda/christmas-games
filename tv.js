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
  const SAVE_KEY = 'xg-tv-' + ROOM;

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
  const idb = new Promise((res) => { try { const r = indexedDB.open('xg-audio', 1); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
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
  const bakedUrls = {}; // fetched ahead of time, so a song starts instantly on the night
  setTimeout(() => Object.values(BAKED.music).forEach((b) => fetch(b.file).then((r) => (r.ok ? r.blob() : null)).then((bl) => { if (bl) bakedUrls[b.file] = URL.createObjectURL(bl); }).catch(() => {})), 2000);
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
  idb.then((db) => {
    if (!db) { setTimeout(mediaReady, 0); return; }
    try {
      const r = db.transaction('a').objectStore('a').openCursor();
      r.onerror = () => mediaReady();
      r.onsuccess = () => {
        const c = r.result;
        if (!c) { setTimeout(mediaReady, 0); return; }
        const k = String(c.key);
        if (k.startsWith('img:')) { imgStore[k.slice(4)] = c.value; imgPersisted[k.slice(4)] = 1; } else addUrl(c.key, c.value);
        c.continue();
      };
    } catch (e) { setTimeout(mediaReady, 0); }
  });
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
    return { app: 'christmas-games', v: 1, at: new Date().toISOString(), quizQs: S.quizQs, audio, players: S.players, games: S.games, charades: S.charades, charadesRev: S.charadesRev, pts: S.pts || {}, emojiSongs: S.emojiSongs, themes: S.themes.map((n, i) => n + ' | ' + (S.themeGames[i] || n)), teamCount: S.teamCount };
  }
  function restoreBackup(d) {
    if (!d || d.app !== 'christmas-games') return;
    Object.entries(d.audio || {}).forEach(([id, str]) => { try { const bin = atob(str); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); storeAudio(id, u.buffer); } catch (e) {} });
    const l = cleanQuiz(d.quizQs); if (l.length) S.quizQs = l;
    if (Array.isArray(d.players) && !S.draw) S.players = d.players.map((x) => String(x).trim()).filter(Boolean).slice(0, 40);
    if (Array.isArray(d.charades) && d.charades.length && (d.charadesRev || 0) >= CONFIG.charadesRev) S.charades = d.charades.map((x) => String(x).slice(0, 160)).slice(0, 20);
    if (d.pts) { S.pts = XG.points.clean(d.pts); XG.points.apply(S.pts); }
    if (Array.isArray(d.emojiSongs) && d.emojiSongs.length) S.emojiSongs = d.emojiSongs.slice(0, 40);
    if (Array.isArray(d.themes) && d.themes.length) { const p = parseThemes(d.themes); S.themes = p.th; S.themeGames = p.gm; }
    if (Array.isArray(d.games) && !S.rounds.length) S.games = d.games.map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
    commit();
  }
  // A copy of the questions that survives new rooms and resets (same browser).
  function defaultQs() {
    try { const g = JSON.parse(localStorage.getItem('xg-quizqs')); const l = cleanQuiz(g); if (l.length) return l; } catch (e) {}
    // No copy yet: rescue the questions from the most used older room saved in this browser.
    try {
      let best = null, bestSeq = -1;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith('xg-tv-')) continue;
        const o = JSON.parse(localStorage.getItem(k));
        if (o && Array.isArray(o.quizQs) && o.quizQs.length && (o.seq || 0) > bestSeq) { best = o; bestSeq = o.seq || 0; }
      }
      if (best) { const l = cleanQuiz(best.quizQs); if (l.length) return l; }
    } catch (e) {}
    return cleanQuiz(CONFIG.quiz);
  }
  let lastQsCopy = '';
  function copyQs() { try { const j = JSON.stringify(S.quizQs, packImgs); if (j !== lastQsCopy && j !== JSON.stringify(cleanQuiz(CONFIG.quiz))) { localStorage.setItem('xg-quizqs', j); lastQsCopy = j; } } catch (e) {} }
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
  function freshState() {
    return {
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
      charades: (CONFIG.charades || []).slice(), charadesRev: CONFIG.charadesRev,
      emoji: null,         // { idx, phase: intro|play|buzzed|reveal|board, startAt, dur, buzz, out, gained, scores, winner, pausedLeft }
      quizQs: defaultQs(),
      quiz: null,          // { idx, phase: intro|q|reveal|done, startAt, dur, answers, gained, scores }
      seq: 0,
    };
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
  if (S.emoji === undefined) S.emoji = null;
  // A new link starts a new room: give its songs the music this TV already has.
  (() => { let m = {}; try { m = JSON.parse(localStorage.getItem('xg-music')) || {}; } catch (e) {}
    try { // music saved before this copy existed lives in the older rooms
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k || !k.startsWith('xg-tv-')) continue; const o = JSON.parse(localStorage.getItem(k)); ((o && o.emojiSongs) || []).forEach((x) => { if (x.aud && !m[x.title]) m[x.title] = { aud: x.aud, from: x.from || 0 }; }); }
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
  if (S.stage === 'drawing' && !(S.draw && Array.isArray(S.draw.queue))) { S.stage = 'roster'; S.draw = null; }
  const MUSIC = 'xg-music';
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
  function stateFor(c) {
    const s = JSON.parse(JSON.stringify(S));
    if (!c || c.role !== 'host') s.teams.forEach((t) => delete t.key);
    if (c && c.role === 'host') s.media = assetsLoaded ? { total: media.total, missing: media.missing, short: S.quizQs.map((q, i) => (q.type === 'music' && q.aud && audioSecs[q.aud] <= 31 ? i + 1 : 0)).filter(Boolean) } : null;
    if (c && c.role === 'host') s.need = assetsLoaded ? missingAssets() : { img: [], aud: [] };
    if (c && c.role === 'host') s.qsDefault = JSON.stringify(S.quizQs) === JSON.stringify(cleanQuiz(CONFIG.quiz));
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
    const v = { paused: !!S.codes, phase: q.phase, idx: q.idx, total: S.quizQs.length, dur: q.dur, name: S.teams[ti] ? S.teams[ti].name : '' };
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
    onDisconnect(id) { clients.delete(id); },
    onMessage(id, m) {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') {
        if (m.role === 'host' && m.key === HOST_KEY) clients.set(id, { role: 'host' });
        else if (m.role === 'captain' && S.teams[m.team] && S.teams[m.team].key === m.key) clients.set(id, { role: 'captain', team: m.team });
        else { host.send(id, { t: 'denied' }); return; }
        host.send(id, { t: 'state', s: stateFor(clients.get(id)) });
        return;
      }
      const c = clients.get(id);
      if (!c) return;
      if (c.role === 'host' && m.c === 'audPart') { audPart(m, (r) => host.send(id, Object.assign({ t: 'audAck' }, r))); return; }
      if (c.role === 'host' && m.c === 'backupReq') { makeBackup(m.auto ? m.have : null).then((data) => host.send(id, { t: 'backup', data, auto: !!m.auto, force: !!m.force })); return; }
      if (c.role === 'host') hostCmd(m);
      else if (c.role === 'captain') captainCmd(c.team, m);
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
    const card = el('div', { class: 'rx-card ' + kind }, el('div', { class: 'rx-emoji' }, ...[0, 1, 2].map(() => el('span', {}, r.emoji))), el('div', { class: 'rx-text' }, r.text));
    box.replaceChildren(card); box.classList.remove('hidden');
    r.audio.play().catch(() => {});
    card.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    [...card.querySelectorAll('.rx-emoji span')].forEach((s, i) => s.animate(kind === 'clap' ? [{ transform: 'scale(1)' }, { transform: 'scale(1.18) rotate(-8deg)' }, { transform: 'scale(1)' }] : [{ transform: 'translateY(0)' }, { transform: 'translateY(20px)' }, { transform: 'translateY(0)' }], { duration: kind === 'clap' ? 420 : 900, delay: i * 120, iterations: Infinity }));
    reactTimer = setTimeout(() => { box.classList.add('hidden'); box.replaceChildren(); }, r.ms);
  }

  /* ---------------- commands ---------------- */
  function hostCmd(m) {
    switch (m.c) {
      case 'setKickoff':
        if (!/^\d{1,2}:\d{2}$/.test(m.hhmm || '')) return;
        S.kickoff = kickoffFrom(m.hhmm); S.kickoffSet = true;
        if (S.stage === 'countdown') { zeroed = false; show('countdown'); }
        commit(); break;
      case 'startGames':
        if (S.stage !== 'countdown') return;
        S.kickoff = Math.min(S.kickoff, now());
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
      case 'showCodes': if (S.teams.length && !S.codes) { stopAudio(); S.codes = now(); commit(); renderCodes(); } break;
      case 'hideCodes': hideCodes(); break;
      case 'showRoster': go('roster'); break;
      case 'startDraw': startDraw(); break;
      case 'drawAll': drawAll(); break;
      case 'testGame': testGame(m.name); break;
      case 'endTest': endTest(); break;
      case 'spin': spin(); break;
      case 'nextPlayer': nextPlayer(); break;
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
      case 'reset': { const o = $('#codes'); if (o) o.remove(); } const pts = S.pts; S = freshState(); S.pts = pts; zeroed = false; save(); show('countdown'); broadcast(); break;
    }
  }
  /* Captain codes overlay: pauses the game, shows every team's QR again */
  function renderCodes() {
    const old = $('#codes'); if (old) old.remove();
    if (!S.codes) return;
    const sec = el('section', { id: 'codes', class: 'screen on' });
    const row = el('div', { class: 'cards', style: 'top:250px' });
    S.teams.forEach((t, i) => {
      const slot = el('div', { class: 'slotbox' }, el('div', { class: 'qr', html: XG.qrSvg(captainUrl(i)) }), el('div', { class: 'scanlbl' }, STR.scanToReconnect));
      const c = teamCard(t, i, { after: [slot] });
      c.style.height = '672px';
      row.append(c);
    });
    sec.append(heading(STR.paused, STR.captainCodes), row, foot(STR.pausedFoot));
    screens.append(sec);
    sounds.pop();
  }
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
    commit();
    if (S.quiz && S.quiz.phase === 'q' && S.teams.every((t, i) => S.quiz.answers[i])) setTimeout(quizReveal, 600);
    const o = $('#codes'); if (o) { o.classList.remove('on'); setTimeout(() => o.remove(), 700); }
  }
  function captainCmd(ti, m) {
    const t = S.teams[ti];
    if (!t) return;
    if (m.c === 'answer') { quizAnswer(ti, m.a); return; }
    if (m.c === 'pickTheme') { pickTheme(ti, m.i); return; }
    if (m.c === 'buzz') { emojiBuzz(ti); return; }
    if (m.c === 'mathAns') { mathAns(ti, m.v, m.q); return; }
    if (m.c === 'tilesSend') { tilesSend(ti, m.row); return; }
    if (m.c === 'setTeam') {
      if (typeof m.name === 'string') t.name = m.name.trim().slice(0, 22) || t.name;
      if (m.color && COLORS[m.color] && !S.teams.some((o) => o !== t && o.color === m.color)) t.color = m.color;
      if (m.symbol && SYMBOLS[m.symbol] && !S.teams.some((o) => o !== t && o.symbol === m.symbol)) t.symbol = m.symbol;
      if (m.ready) t.ready = true;
      if (m.ready === false) t.ready = false;
      if (S.stage === 'captains') renderCaptains(ti);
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
    if (opt.cascade) cascade(() => show(S.stage, true), stripFor(stageName)); // S.stage: the host may have moved on while the tiles were falling
    else show(stageName, true);
    if (stageName === 'gameon') autoTimer = setTimeout(function r() { if (S.codes) { autoTimer = setTimeout(r, 1000); return; } if (S.stage === 'gameon') go('roster'); }, 7000);
  }
  const stripFor = (st) => st === 'gameon' || st === 'intro';

  function shuffle(a) {
    a = a.slice();
    const r = new Uint32Array(a.length); crypto.getRandomValues(r);
    for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function startDraw() {
    if (!S.players.length) return;
    if (!['roster', 'gameon', 'countdown', 'teams', 'drawing'].includes(S.stage)) return;
    S.teams = makeTeams(S.teamCount);
    S.draw = { queue: shuffle(S.players), idx: 0, spin: null };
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
  function testGame(name) {
    if (!name || S.codes) return;
    if (!S.testBackup) { const b = {}; TEST_KEYS.forEach((k) => { b[k] = JSON.parse(JSON.stringify(S[k] === undefined ? null : S[k])); }); S.testBackup = b; }
    if (!S.teams.length || S.teams.some((x) => !x.ready)) { S.teams = makeTeams(S.teamCount); S.teams.forEach((x, i) => { x.ready = true; x.members = shuffle(S.players).filter((p, k) => k % S.teams.length === i); }); }
    S.games = [name]; S.ended = false; S.rounds = []; S.round = -1; S.pickedFor = -1; S.themesUsed = []; S.th = null; S.quiz = null; S.emoji = null; S.turns = null; S.clock = null; S.math = null; S.tiles = null;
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
    const rl = rawLeaders();
    S.th = { pick: -1, chooser: rl[Math.floor(Math.random() * rl.length)] };
    go('theme');
    sounds.softBell(); setTimeout(() => sounds.medium(), 200);
  }
  function pickTheme(who, i) {
    i = Number(i);
    if (S.stage !== 'theme' || !S.th || S.th.pick >= 0 || S.codes) return;
    if (!(i >= 0 && i < S.themes.length) || !S.themes[i] || S.themesUsed.includes(i)) return;
    if (who !== 'host' && !leaders().includes(who)) return;
    const next = S.rounds.length;
    S.themesUsed.push(i); S.th.pick = i; S.th.by = who;
    S.games[next] = S.themeGames[i] || S.themes[i]; S.pickedFor = next;
    commit(); show('theme', true);
    sounds.softBell(); setTimeout(() => sounds.medium(), 150);
    autoTimer = setTimeout(function r() { if (S.codes) { autoTimer = setTimeout(r, 1000); return; } if (S.stage === 'theme') startRound(); }, 3500);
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

  function saveScores(scores) {
    if (!Array.isArray(scores) || S.round < 0) return;
    const clean = S.teams.map((t, i) => Math.max(-9999, Math.min(99999, Math.round(Number(scores[i]) || 0) + (S.rounds.length > S.round ? 0 : (S.adj[i] || 0)))));
    const entry = { game: S.games[S.round] || '', scores: clean, at: now() };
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
  const glowAt = { clock: [410, -120], tiles: [410, -120], turns: [410, -120], math: [410, -120], countdown: [1000, 260], gameon: [410, -120], intro: [410, -120], roster: [1250, -120], drawing: [410, 160], teams: [410, -200], captains: [410, -200], results: [410, -200], emoji: [410, 40], theme: [410, 40], standings: [410, 40], podium: [760, -200], quiz: [410, -120] };
  function show(name, animate) {
    if (name !== 'emoji' && name !== 'quiz') stopAudio();
    if (typeof clearDrawTimers === 'function') clearDrawTimers();
    if (typeof confetti !== 'undefined' && name !== 'podium') confetti.stop();
    const g = glowAt[name] || [1000, 260];
    $('#glow').style.left = g[0] + 'px'; $('#glow').style.top = g[1] + 'px';
    const sec = el('section', { class: 'screen', 'data-s': name });
    const old = current;
    current = sec;
    screens.append(sec);
    const r = renderers[name];
    if (r) r(sec, animate);
    requestAnimationFrame(() => requestAnimationFrame(() => sec.classList.add('on')));
    if (old) { old.classList.remove('on'); setTimeout(() => old.remove(), 700); }
    snow.frozen = false;
  }

  const strip = (n) => {
    const s = el('div', { class: 'strip' });
    for (let i = 0; i < n; i++) {
      const k = TILE_ORDER[i % TILE_ORDER.length];
      const t = el('div', { class: 't' });
      t.style.backgroundImage = tileUrl[k];
      if (i >= 10) t.style.transform = 'rotate(90deg)';
      s.append(t);
    }
    return s;
  };
  const heading = (eyebrow, title) => el('div', { class: 'heading' }, el('div', { class: 'eyebrow' }, eyebrow), el('div', { class: 'title' }, title));
  const foot = (text) => el('div', { class: 'foot caption' }, text);
  const mascotImg = (t) => el('img', { src: symbolImg(t.symbol, t.color), alt: '' });

  const renderers = {};

  /* Countdown */
  let zeroed = false;
  renderers.countdown = (sec) => {
    const group = (label, id) => el('div', { class: 'cd-group' },
      el('div', { class: 'eyebrow' }, label),
      el('div', { class: 'cd-digits', id }, el('div', { class: 'digit' }, el('span', {}, '0')), el('div', { class: 'digit' }, el('span', {}, '0'))));
    const colon = () => el('div', { class: 'colon' }, el('i'), el('i'));
    sec.append(
      el('div', { class: 'cd-timer' }, group(STR.hours, 'cdH'), colon(), group(STR.minutes, 'cdM'), colon(), group(STR.seconds, 'cdS')),
      el('div', { class: 'cd-caption caption', id: 'cdCaption' }),
      strip(10),
      el('div', { class: 'cd-fish' }, el('img', { src: 'assets/fish.webp', alt: '' })),
    );
    lastShown = '';
    tick();
  };
  let lastShown = '';
  function setDigits(id, v) {
    const s = String(v).padStart(2, '0');
    const box = document.getElementById(id);
    if (!box) return;
    box.children[0].firstChild.textContent = s[0];
    box.children[1].firstChild.textContent = s[1];
  }
  function tick() {
    if (S.stage === 'countdown' && current && current.dataset.s === 'countdown') {
      const left = Math.max(0, S.kickoff - now());
      const total = Math.ceil(left / 1000);
      const h = Math.min(99, Math.floor(total / 3600)), m = Math.floor(total / 60) % 60, s = total % 60;
      const key = `${h}:${m}:${s}`;
      if (key !== lastShown) {
        lastShown = key;
        setDigits('cdH', h); setDigits('cdM', m); setDigits('cdS', s);
        const d = new Date(S.kickoff);
        const cap = $('#cdCaption');
        if (cap) cap.textContent = STR.kickoffCaption(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
        if (total === 0 && !zeroed) {
          zeroed = true;
          snow.frozen = true;
          setTimeout(() => sounds.softBell(), 600);
          broadcast();
        } else if (total > 0 && total <= 10) sounds.tickSoft();
      }
    }
  }
  setInterval(tick, 200);

  /* Game on + Game intro */
  function fitHeadline(h) {
    requestAnimationFrame(() => {
      const max = 1600;
      const w = h.scrollWidth;
      if (w > max) h.style.fontSize = Math.floor(240 * max / w) + 'px';
    });
  }
  renderers.gameon = (sec, animate) => {
    const h = el('div', { class: 'headline' }, CONFIG.eventName);
    const msg = el('div', { class: 'message' }, el('div', { class: 'eyebrow' }, CONFIG.eventEyebrow), h, el('div', { class: 'caption' }, CONFIG.edition));
    sec.append(msg, strip(12));
    fitHeadline(h);
    if (animate) msg.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
  };
  renderers.intro = (sec, animate) => {
    const h = el('div', { class: 'headline' }, S.games[S.round] || '');
    const msg = el('div', { class: 'message' }, el('div', { class: 'eyebrow' }, STR.roundOf(S.round + 1, S.games.length)), h, el('div', { class: 'caption' }, STR.getReady));
    const sy = symbolFor(S.games[S.round]);
    if (sy) sec.append(el('img', { class: 'gsym', src: sy, alt: '' }));
    sec.append(msg, strip(12));
    fitHeadline(h);
    if (animate) msg.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
  };

  /* Roster + drawing */
  function rosterTop(n) {
    // Centre the chip block vertically a little when there are only a few rows.
    return 353;
  }
  function renderRoster() {
    if (!current || current.dataset.s !== 'roster') return;
    const box = current.querySelector('.roster');
    box.replaceChildren(...S.players.map((p) => el('div', { class: 'chip' }, p)));
  }
  renderers.roster = (sec) => {
    sec.append(heading(STR.gamesEyebrow, STR.whoIsPlaying), el('div', { class: 'roster', style: `top:${rosterTop()}px` }), foot(STR.waitingForDraw));
    sec.querySelector('.heading').style.top = '140px';
    current = sec; renderRoster();
  };
  renderers.drawing = (sec) => {
    const stageBox = el('div', { class: 'dr-stage' }, el('div', { class: 'dr-glow' }));
    S.teams.forEach((t, i) => stageBox.append(el('img', { class: 'dr-img', 'data-i': i, src: symbolImg(t.symbol, t.color), alt: '' })));
    sec.append(
      el('div', { class: 'dr-eyebrow eyebrow' }),
      el('div', { class: 'dr-name' }),
      stageBox,
      el('div', { class: 'dr-team' }),
      el('div', { class: 'dr-tally' }),
      foot(''));
    renderDrawPlayer(false, sec);
  };
  let idleTimer = null, spinTimers = [];
  function clearDrawTimers() { clearInterval(idleTimer); spinTimers.forEach(clearTimeout); spinTimers = []; }
  function drawFace(sec, i, label) {
    sec.querySelectorAll('.dr-img').forEach((im) => im.classList.toggle('on', Number(im.dataset.i) === i));
    const tl = sec.querySelector('.dr-team');
    if (label && S.teams[i]) { tl.textContent = S.teams[i].name; tl.style.setProperty('--tc', teamColor(S.teams[i])); tl.classList.add('show'); }
    else tl.classList.remove('show');
  }
  function renderTally(sec) {
    const d = S.draw;
    const pending = d && d.spin && now() < d.spin.at + d.spin.total ? d.spin.team : -1;
    sec.querySelector('.dr-tally').replaceChildren(...S.teams.map((t, i) => el('div', { class: 'tchip', style: `--tc:${teamColor(t)}` },
      el('i'), el('span', {}, t.name), el('b', {}, String(t.members.length - (i === pending ? 1 : 0))))));
  }
  function renderDrawPlayer(animate, sec = current) {
    if (!sec || sec.dataset.s !== 'drawing' || !S.draw) return;
    clearDrawTimers();
    const d = S.draw;
    const name = d.queue[d.idx] || '';
    sec.querySelector('.dr-eyebrow').textContent = STR.playerOf(d.idx + 1, d.queue.length);
    const nm = sec.querySelector('.dr-name');
    nm.textContent = name; nm.style.fontSize = '';
    requestAnimationFrame(() => { if (nm.scrollWidth > 1600) nm.style.fontSize = Math.floor(200 * 1600 / nm.scrollWidth) + 'px'; });
    if (animate) { nm.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1.04)', offset: .7 }, { opacity: 1, transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' }); sounds.pop(); }
    sec.classList.remove('landed');
    renderTally(sec);
    if (d.spin) {
      if (now() >= d.spin.at + d.spin.total) land(sec, false); else playSpin();
      return;
    }
    // Idle: the symbols drift slowly until the player taps the phone.
    sec.querySelector('.dr-stage').classList.add('idle');
    let k = 0;
    drawFace(sec, k, false);
    idleTimer = setInterval(() => { k = (k + 1) % S.teams.length; drawFace(sec, k, false); }, 800);
    sec.querySelector('.foot').textContent = STR.tapToSpin;
  }
  function playSpin() {
    const sec = current;
    if (!sec || sec.dataset.s !== 'drawing') return;
    clearDrawTimers();
    const d = S.draw;
    const plan = XG.spinPlan(S.teams.length, d.spin.team);
    sec.querySelector('.dr-stage').classList.remove('idle');
    sec.querySelector('.foot').textContent = '';
    const base = d.spin.at - now();
    plan.times.forEach((t, k) => {
      spinTimers.push(setTimeout(() => {
        drawFace(sec, plan.idx[k], true);
        const img = sec.querySelector('.dr-img.on');
        if (img) img.animate([{ transform: 'scale(.92)' }, { transform: 'none' }], { duration: 120 });
        sounds.clack(k / plan.times.length);
      }, Math.max(0, base + t)));
    });
    spinTimers.push(setTimeout(() => land(sec, true), Math.max(0, base + plan.total + 60)));
  }
  function land(sec, animate) {
    const d = S.draw;
    if (!d || !d.spin) return;
    const t = S.teams[d.spin.team];
    drawFace(sec, d.spin.team, true);
    sec.style.setProperty('--tc', teamColor(t));
    sec.classList.add('landed');
    sec.querySelector('.foot').textContent = STR.pickedTo(d.queue[d.idx], t.name);
    renderTally(sec);
    if (animate) {
      const img = sec.querySelector('.dr-img.on');
      if (img) img.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 600, easing: 'cubic-bezier(.34,1.56,.64,1)' });
      sounds.softBell(); setTimeout(() => sounds.medium(), 120);
      const chip = sec.querySelectorAll('.tchip')[d.spin.team];
      if (chip) chip.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 500, delay: 250 });
    }
  }

  /* Team cards */
  function cardsTop(cardH) { return Math.max(260, Math.round((1080 - cardH) / 2) - 10); }
  function teamCard(t, i, parts) {
    const c = el('div', { class: 'card', 'data-t': i, style: `--tc:${teamColor(t)}` });
    if (parts.place) c.append(parts.place);
    c.append(el('div', { class: 'dot' }), el('div', { class: 'mascot' }, mascotImg(t)), el('div', { class: 'tname' }, t.name));
    (parts.after || []).forEach((p) => c.append(p));
    return c;
  }
  renderers.teams = (sec, mode) => {
    const forming = mode === 'forming';
    const maxM = Math.max(1, ...S.teams.map((t) => t.members.length));
    const cardH = 32 + 14 + 20 + 170 + 20 + 80 + 20 + maxM * 54 - 10 + 32;
    const top0 = Math.max(240, Math.min(280, 1000 - cardH - 80)), sc = Math.min(1, (950 - top0) / cardH);
    const row = el('div', { class: 'cards', style: `top:${top0}px;` + (sc < 1 ? `transform:scale(${sc.toFixed(3)});transform-origin:50% 0` : '') });
    S.teams.forEach((t, i) => {
      const mem = el('div', { class: 'members' });
      for (let k = 0; k < maxM; k++) {
        const name = forming ? '' : (t.members[k] || '');
        mem.append(el('div', { class: 'member' + (name ? '' : ' slot'), style: !forming && !t.members[k] ? 'visibility:hidden' : '' }, name));
      }
      if (forming) Array.from(mem.children).forEach((m, k) => { if (k >= t.members.length) m.style.visibility = 'hidden'; });
      const c = teamCard(t, i, { after: [mem] });
      c.style.height = cardH + 'px';
      c.classList.add('enter'); c.style.animationDelay = i * 90 + 'ms';
      row.append(c);
    });
    sec.append(heading(STR.gamesEyebrow, forming ? STR.teamsForming : STR.teamsSet), row, foot(forming ? '' : STR.goodLuck));
  };

  /* Captain setup */
  function captainUrl(i) {
    const base = location.href.replace(/[^/]*$/, '');
    return `${base}captain.html#r=${ROOM}&t=${i}&k=${S.teams[i].key}`;
  }
  renderers.captains = (sec) => {
    const row = el('div', { class: 'cards', style: 'top:250px' });
    S.teams.forEach((t, i) => row.append(captainCard(t, i)));
    sec.append(heading(STR.gamesEyebrow, ''), row, foot(''));
    updateCaptainHeader(sec);
  };
  function captainCard(t, i, fresh) {
    const slot = el('div', { class: 'slotbox' });
    if (t.ready) slot.append(el('div', { class: 'badge' + (fresh ? ' in' : '') }, el('i'), STR.ready));
    else slot.append(el('div', { class: 'qr', html: XG.qrSvg(captainUrl(i)) }), el('div', { class: 'scanlbl' }, STR.scanToCustomize));
    const c = teamCard(t, i, { after: [slot] });
    c.style.height = '640px';
    return c;
  }
  function updateCaptainHeader(sec) {
    const n = S.teams.filter((t) => t.ready).length;
    sec.querySelector('.title').textContent = n === S.teams.length ? STR.everyoneReady : n ? STR.gettingReady : STR.captainSetup;
    sec.querySelector('.foot').textContent = STR.teamsReady(n, S.teams.length);
  }
  function renderCaptains(i) {
    if (!current || current.dataset.s !== 'captains') return;
    const old = current.querySelector(`.card[data-t="${i}"]`);
    if (old) old.replaceWith(captainCard(S.teams[i], i, true));
    updateCaptainHeader(current);
  }

  /* Round results */
  // „1 taškas, 2 taškai, 10 taškų“: the noun follows the number
  const ptsLabel = (n) => { if (!window.I18N || window.I18N.lang !== 'lt') return STR.points; const a = Math.abs(n), d = a % 10, h = a % 100; return d === 0 || (h > 10 && h < 20) ? 'taškų' : d === 1 ? 'taškas' : 'taškai'; };
  // One card per team, best first. Used for round results and for every points screen inside a game.
  function pointCards(sec, scores, eyebrow, title, footer) {
    const idx = S.teams.map((t, i) => i).sort((a, b) => scores[b] - scores[a]);
    const row = el('div', { class: 'cards', style: 'top:250px' });
    let place = 0, lastScore = null;
    idx.forEach((i, k) => {
      if (scores[i] !== lastScore) { place = k + 1; lastScore = scores[i]; }
      const t = S.teams[i];
      const score = el('div', { class: 'score' }, '0');
      const c = teamCard(t, i, {
        place: el('div', { class: 'place' + (place === 1 ? ' lead' : '') }, STR.place(place)),
        after: [score, el('div', { class: 'plabel' }, ptsLabel(scores[i]))],
      });
      c.style.height = '620px';
      c.classList.add('enter'); c.style.animationDelay = (idx.length - 1 - k) * 220 + 'ms';
      row.append(c);
      countUp(score, scores[i], 1200, 300 + (idx.length - 1 - k) * 220);
    });
    sec.append(heading(eyebrow, title), row, foot(footer));
  }
  renderers.results = (sec) => {
    const r = S.rounds[S.round] || S.rounds[S.rounds.length - 1];
    if (!r) return;
    pointCards(sec, r.scores, STR.roundResults(S.rounds.indexOf(r) + 1), r.game, lastDone() ? STR.championsSoon : STR.nextRoundSoon);
    setTimeout(() => sounds.big(), 300);
  };
  function countUp(node, to, dur, delay) {
    const start = performance.now() + delay;
    const step = (t) => {
      const p = Math.max(0, Math.min(1, (t - start) / dur));
      const e = 1 - Math.pow(1 - p, 3);
      node.textContent = Math.round(to * e);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* Overall standings: tile race */
  const TRACK_X = 400, TRACK_MAX = 1220;
  renderers.standings = (sec, animate, opts) => {
    opts = opts || {};
    const tot = opts.tot || totals();
    const last = opts.tot ? { scores: opts.gained || [] } : S.rounds[S.rounds.length - 1];
    const prev = tot.map((v, i) => v - (last ? last.scores[i] || 0 : 0));
    const max = Math.max(1, ...tot);
    const widthFor = (v) => 72 + Math.max(0, v) / max * (TRACK_MAX - 72);
    const n = S.teams.length;
    const gapY = n > 2 ? 184 : 200;
    const top0 = n > 2 ? 330 : 440;
    const lanes = el('div', { class: 'lanes' });
    const leaderScore = Math.max(...tot);
    const rows = S.teams.map((t, i) => {
      const tiles = el('div', { class: 'tiles' });
      for (let k = 0; k < 20; k++) { const ti = el('i'); ti.style.backgroundImage = tileUrl[['quarter', 'diagonal', 'arcs', 'leaf', 'halfmoon', 'sprigs', 'snowflake'][(k + i * 3) % 7]]; tiles.append(ti); }
      const track = el('div', { class: 'track' }, tiles);
      const token = el('div', { class: 'token' }, el('div', { class: 'lglow' }), el('div', { class: 'ring' }, mascotImg(t)),
        el('div', { class: 'tscore' }, String(animate ? prev[i] : tot[i])), el('div', { class: 'delta' }), el('div', { class: 'lead' }, STR.leading));
      const lane = el('div', { class: 'lane', style: `top:${top0 + i * gapY}px;--tc:${teamColor(t)}` },
        el('div', { class: 'lname' }, t.name), el('div', { class: 'rest' }), track,
        el('div', { class: 'prev', style: `left:${TRACK_X + widthFor(prev[i]) - 38}px` }), token);
      const w0 = animate ? widthFor(prev[i]) : widthFor(tot[i]);
      track.style.width = w0 + 'px';
      token.style.left = TRACK_X + w0 + 'px';
      if (!animate && tot[i] === leaderScore && leaderScore > 0) lane.classList.add('leader');
      lanes.append(lane);
      return { lane, track, token, i };
    });
    const afterN = S.rounds.length;
    sec.append(opts.eyebrow ? heading(opts.eyebrow, opts.title) : heading(STR.afterRound(afterN, S.games.length), STR.overallStandings), lanes);
    sec.querySelector('.heading').style.top = '64px';
    if (!animate || !last) return;
    // Tokens advance one at a time: lowest round score first, highest last.
    const order = rows.slice().sort((a, b) => (last.scores[a.i] || 0) - (last.scores[b.i] || 0));
    let delay = 1200;
    order.forEach(({ lane, track, token, i }) => {
      const d = last.scores[i] || 0;
      setTimeout(() => {
        const w = widthFor(tot[i]);
        const opts = { duration: 1100, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' };
        track.animate([{ width: track.style.width }, { width: w + 'px' }], opts);
        token.animate([{ left: token.style.left }, { left: TRACK_X + w + 'px' }], opts);
        track.style.width = w + 'px'; token.style.left = TRACK_X + w + 'px';
        countUp(token.querySelector('.tscore'), tot[i], 1100, 0);
        const delta = token.querySelector('.delta');
        delta.textContent = (d >= 0 ? '+' : '') + d;
        delta.classList.add('show');
        setTimeout(() => delta.classList.remove('show'), 7000);
        d > 0 ? sounds.medium() : sounds.tick();
      }, delay);
      delay += 1500;
    });
    setTimeout(() => {
      rows.forEach(({ lane, i }) => { if (tot[i] === leaderScore && leaderScore > 0) lane.classList.add('leader'); });
    }, delay);
  };

  /* Theme pick */
  let revealed = -1;
  renderers.theme = (sec, animate) => {
    const th = S.th || { pick: -1 };
    const chosen = th.pick >= 0;
    if (!chosen) revealed = -1;
    const lead = leaders().map((i) => S.teams[i]).filter(Boolean);
    sec.append(heading(chosen ? STR.themePicked : STR.themeEyebrow, chosen ? S.themes[th.pick] : STR.themeTitle));
    sec.querySelector('.heading').style.top = '64px';
    const who = el('div', { class: 'thlead' }, ...lead.map((t) => el('div', { class: 'thwho', style: `--tc:${teamColor(t)}` }, mascotImg(t), el('span', {}, t.name))), chosen ? null : el('em', {}, STR.themeChoosing));
    const grid = el('div', { class: 'thgrid' });
    S.themes.forEach((name, i) => {
      // a picked theme turns dark and stays that way on every later pick
      const used = S.themesUsed.includes(i) && i !== th.pick;
      const src = symbolFor(S.themeGames[i] || name);
      const tile = el('div', { class: 'thtile' + (used ? ' used' : '') + (i === th.pick ? ' pick' : '') },
        src ? el('img', { class: 'tsym', src, alt: '' }) : el('div', { class: 'tnum' }, String(i + 1)),
        el('div', { class: 'tname' }, name));
      if (i === th.pick) {
        const settle = () => { revealed = i; tile.classList.remove('pick'); tile.classList.add('used'); };
        if (revealed === i) settle(); else setTimeout(settle, 2200);
      }
      if (animate) tile.style.animationDelay = (i * 90) + 'ms';
      grid.append(tile);
    });
    if (S.themes.length > 6) grid.classList.add('many');
    sec.append(who, grid);
    if (chosen && lead.length) { /* highlight stays on the tile */ }
  };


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
    if (M.phase === 'intro') M.phase = 'ready';
    else if (M.phase === 'ready') { M.phase = 'play'; M.startAt = now(); }
    else if (M.phase === 'done') { saveScores(mathScores()); return; }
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
  renderers.math = (sec, animate) => {
    const M = S.math; if (!M) return;
    const sy = symbolFor(S.games[S.round]);
    if (M.phase === 'intro') {
      const h = el('div', { class: 'headline' }, S.games[S.round] || '');
      const msg = el('div', { class: 'message' }, el('div', { class: 'eyebrow' }, STR.roundOf(S.round + 1, S.games.length)), h, el('div', { class: 'caption' }, STR.mathIntro(M.dur, mathPts())));
      if (sy) sec.append(el('img', { class: 'gsym', src: sy, alt: '' }));
      sec.append(msg, strip(12)); fitHeadline(h);
      if (animate) msg.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      return;
    }
    const sc = mathScores(), left = Math.ceil(mathLeftMs() / 1000);
    const cards = el('div', { class: 'mcards' }, ...S.teams.map((t, i) => {
      let mid;
      if (M.phase === 'play') mid = el('div', { class: 'msum big' + (M.last[i] ? (M.last[i].ok ? ' ok' : ' no') : '') }, String(M.correct[i]));
      else if (M.phase === 'ready') mid = el('div', { class: 'msum small' }, STR.mathReady);
      else mid = el('div', { class: 'msum' }, '+' + sc[i]);
      return el('div', { class: 'mcard', style: `--tc:${teamColor(t)}` }, mascotImg(t), el('div', { class: 'mname' }, t.name), mid,
        el('div', { class: 'mcnt' }, M.phase === 'ready' ? '' : M.phase === 'play' ? `${sc[i]} points` : `${M.correct[i]} ${STR.mathRight}`));
    }));
    sec.append(el('div', { class: 'qhead eyebrow' }, M.phase === 'done' ? STR.mathDone : (S.games[S.round] || '')),
      el('div', { class: 'empill', id: 'mtime' }, M.phase === 'play' ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : `${Math.floor(M.dur / 60)}:${String(M.dur % 60).padStart(2, '0')}`), cards);
    if (animate) cards.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
  };
  let lastMLeft = -1;
  setInterval(() => {
    const M = S.math;
    if (S.stage !== 'math' || !M || M.phase !== 'play' || S.codes) return;
    const ms = mathLeftMs();
    if (ms <= 0) { M.phase = 'done'; commit(); show('math', true); sounds.fanfare ? sounds.fanfare() : sounds.medium(); return; }
    const left = Math.ceil(ms / 1000);
    if (left !== lastMLeft) {
      lastMLeft = left;
      const p = current && current.querySelector('#mtime');
      if (p) p.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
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
    if (T.phase === 'reveal') { T.phase = 'board'; commit(); show('tiles', true); sounds.softBell(); setTimeout(() => sounds.medium(), 200); return; }
    if (T.phase === 'board' && T.r + 1 >= T.seqs.length) { saveScores(T.scores.slice()); return; }
    if (T.phase === 'watch' || T.phase === 'build') return;
    T.r++; T.phase = 'watch'; T.shown = 0; T.watchAt = now(); T.sent = S.teams.map(() => null); T.sentAt = {}; T.gained = S.teams.map(() => 0);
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
  renderers.tiles = (sec, animate) => {
    const T = S.tiles; if (!T) return;
    const sy = symbolFor(S.games[S.round]);
    const n = T.r >= 0 ? T.seqs[T.r].length : tlenAt(0);
    if (T.phase === 'intro') {
      const h = el('div', { class: 'headline' }, S.games[S.round] || '');
      const msg = el('div', { class: 'message' }, el('div', { class: 'eyebrow' }, STR.roundOf(S.round + 1, S.games.length)), h, el('div', { class: 'caption' }, STR.tilesIntro(T.seqs.map((s) => s.length))));
      if (sy) sec.append(el('img', { class: 'gsym', src: sy, alt: '' }));
      sec.append(msg, strip(12)); fitHeadline(h);
      if (animate) msg.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      return;
    }
    const head = el('div', { class: 'qhead eyebrow' }, STR.tilesRound(T.r + 1, T.seqs.length));
    if (T.phase === 'board') {
      pointCards(sec, T.scores.slice(), STR.tilesRound(T.r + 1, T.seqs.length), STR.emojiPoints, '');
      return;
    }
    if (T.phase === 'watch') {
      const row = el('div', { class: 'ktiles', style: `--ts:${tsz(n)}px` }, ...Array.from({ length: n }, (_, i) => i < T.shown ? tileEl(T.seqs[T.r][i], i === T.shown - 1 ? 'newest' : '') : el('div', { class: 'kslot dashed' })));
      sec.append(head, el('div', { class: 'kcount' }, `${T.shown} / ${n}`), row, el('div', { class: 'kcap caption' }, '{ ' + STR.tilesWatch + ' }'));
      return;
    }
    if (T.phase === 'build') {
      const left = Math.ceil(tilesLeftMs() / 1000);
      const row = el('div', { class: 'ktiles', style: `--ts:${tsz(n)}px` }, ...Array.from({ length: n }, (_, i) => el('div', { class: 'kslot dashed' }, el('span', {}, String(i + 1)))));
      const chips = el('div', { class: 'emchips' }, ...S.teams.map((t, i) => el('div', { class: 'emchip', style: `--tc:${teamColor(t)}` }, mascotImg(t), el('span', {}, t.name), T.sent[i] ? el('em', { style: 'color:#8FE3AE' }, '✓ ' + STR.tilesReady) : null)));
      sec.append(head, el('div', { class: 'empill', id: 'ktime' }, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`), row, el('div', { class: 'kcap caption' }, '{ ' + STR.tilesBuild + ' }'), chips);
      return;
    }
    // reveal
    const seq = T.seqs[T.r];
    const ans = el('div', { class: 'kans' }, ...seq.map((k) => tileEl(k)));
    const rows = el('div', { class: 'krows' }, ...S.teams.map((t, i) => {
      const row = T.sent[i] || [];
      return el('div', { class: 'krow', style: `--tc:${teamColor(t)}` }, el('div', { class: 'kname' }, t.name),
        el('div', { class: 'kpicks' }, ...seq.map((v, k) => { const has = row[k] != null; const ok = row[k] === v; return has ? tileEl(row[k], ok ? 'ok' : 'no') : el('div', { class: 'kslot dashed no' }); })),
        el('div', { class: 'kpts' }, '+' + (T.gained[i] || 0)));
    }));
    sec.append(head, ans, rows);
  };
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
      if (left !== lastKLeft) { lastKLeft = left; const p = current && current.querySelector('#ktime'); if (p) p.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; if (left <= 5) sounds.tickSoft(); }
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
  renderers.turns = (sec, animate) => {
    const T = S.turns; if (!T) return;
    const sy = symbolFor(S.games[S.round]);
    if (T.phase === 'intro') {
      const h = el('div', { class: 'headline' }, S.games[S.round] || '');
      const msg = el('div', { class: 'message' }, el('div', { class: 'eyebrow' }, STR.roundOf(S.round + 1, S.games.length)), h, el('div', { class: 'caption' }, STR.turnsAll));
      if (sy) sec.append(el('img', { class: 'gsym', src: sy, alt: '' }));
      sec.append(msg, strip(12)); fitHeadline(h);
      if (animate) msg.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      return;
    }
    const tot = turnTotals(), top = Math.max(...tot);
    const cards = el('div', { class: 'rcards' }, ...S.teams.map((t, k) => el('div', { class: 'rcard' + (top > 0 && tot[k] === top ? ' lead' : ''), style: `--tc:${teamColor(t)}` },
      mascotImg(t), el('div', { class: 'rname' }, t.name), el('div', { class: 'rpts' }, String(tot[k])))));
    sec.append(heading(STR.turnsAll, S.games[S.round] || ''), cards);
    sec.querySelector('.heading').style.top = '64px';
    if (animate) [...cards.children].forEach((c, k) => c.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: k * 90, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' }));
  };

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
  const digits = (node, str) => { if (node.dataset.v === str) return; node.dataset.v = str; node.replaceChildren(...[...str].map((c) => el('i', { class: /\d/.test(c) ? 'd' : 'p' }, c))); };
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
  let clockSec = -1;
  function clockPaint(sec) {
    const C = S.clock, node = sec && sec.querySelector('.ctime');
    if (!node || !C || (C.phase !== 'run' && C.phase !== 'ready')) return;
    const ms = C.phase === 'run' ? clockMs() : 0;
    if (C.kind === 'eat') { digits(node, mmss(ms, true)); return; }
    const left = Math.max(0, clockLimit() - ms);
    digits(node, mmss(left));
    const note = sec.querySelector('.cnote');
    if (note && C.phase === 'run') { const txt = STR.clockNow(CONFIG.charadesPoints + charadesBonus(ms)); if (note.dataset.v !== txt) { note.dataset.v = txt; note.textContent = txt; } }
    const s = Math.ceil(left / 1000);
    if (C.phase === 'run' && !S.codes && s !== clockSec) { clockSec = s; if (s > 0 && s <= 10) sounds.tickSoft(); if (s === 0) sounds.big(); }
  }
  setInterval(() => { if (S.stage === 'clock') clockPaint(current); }, 100);
  renderers.clock = (sec, animate) => {
    const C = S.clock; if (!C) return;
    const game = S.games[S.round] || '', sy = symbolFor(game), list = CONFIG.eatPoints.join(' · ');
    if (C.phase === 'intro') {
      const h = el('div', { class: 'headline' }, game);
      const cap = C.kind === 'eat' ? STR.clockFastest(list) : STR.charadesIntro(CONFIG.charadesMinutes, CONFIG.charadesPoints, CONFIG.charadesPerMinute);
      const msg = el('div', { class: 'message' }, el('div', { class: 'eyebrow' }, STR.roundOf(S.round + 1, S.games.length)), h, el('div', { class: 'caption' }, cap));
      if (sy) sec.append(el('img', { class: 'gsym', src: sy, alt: '' }));
      sec.append(msg, strip(12)); fitHeadline(h);
      if (animate) msg.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      return;
    }
    if (sy) sec.append(el('img', { class: 'gsym wm', src: sy, alt: '' }));
    if (C.mode === 'all') {
      const sc = clockScores();
      const clock = el('div', { class: 'ctime all' });
      if (C.phase === 'done') { clock.classList.add('gold'); digits(clock, mmss(Math.max(...C.res.map((o) => o.ms)), true)); } else digits(clock, mmss(C.phase === 'run' ? clockMs() : 0, true));
      const cards = el('div', { class: 'ecards' }, ...S.teams.map((x, i) => {
        const o = C.res[i], place = o ? 1 + C.res.filter((p) => p && eatTenths(p.ms) < eatTenths(o.ms)).length : 0;
        return el('div', { class: 'rcard' + (place === 1 ? ' lead' : ''), style: `--tc:${teamColor(x)}` }, mascotImg(x), el('div', { class: 'rname' }, x.name),
          o ? el('div', { class: 'etime' }, precise(o.ms)) : el('div', { class: 'ewait' }, C.phase === 'run' ? STR.eating : STR.mathReady),
          o ? el('div', { class: 'eplace' }, STR.place(place)) : null);
      }));
      const head = heading(STR.turnsAll, game); head.style.top = '64px';
      sec.append(head, clock, cards);
      return;
    }
    const t = S.teams[C.idx], r = C.res[C.idx], eat = C.kind === 'eat';
    const done = C.phase === 'done';
    let head = `${game} · ${STR.turnOf(C.idx + 1, S.teams.length)}`, big = null, note = '';
    if (done) {
      if (eat) { head = `${game} · ${r.ok ? STR.clockFinished : STR.clockDnf}`; big = el('div', { class: 'ctime gold' }); digits(big, r.ok ? precise(r.ms) : '–'); note = STR.clockFastest(list); }
      else { head = `${game} · ${r.ok ? STR.clockGuessed(mmss(r.ms, true)) : STR.clockMissed}`; big = el('div', { class: 'ctime gold' }); digits(big, String(clockScores()[C.idx])); note = r.ok ? STR.clockBreakdown(CONFIG.charadesPoints, charadesBonus(r.ms)) : STR.clockPoints; }
    } else {
      big = el('div', { class: 'ctime' });
      note = C.phase === 'ready' ? STR.mathReady : eat ? STR.clockFastest(list) : '';
    }
    const foot = [];
    if (eat) { const last = C.res.slice(0, C.idx).map((o, i) => (o && o.ok ? { i, o } : null)).filter(Boolean); if (last.length) foot.push(el('div', { class: 'cfoot' }, ...last.map((x) => el('span', {}, el('span', {}, S.teams[x.i].name), el('b', {}, precise(x.o.ms)))))); }
    else {
      const sc = clockScores();
      foot.push(el('div', { class: 'emchips tight' }, ...S.teams.map((x, i) => el('div', { class: 'emchip' + (i === C.idx ? ' on' : ''), style: `--tc:${teamColor(x)}` }, mascotImg(x), el('span', {}, x.name), el('em', { style: 'color:var(--snow)' }, C.res[i] ? String(sc[i]) : '–')))));
    }
    const task = !eat && done ? (S.charades || [])[C.idx] : '';
    if (task) { // the reveal: what they were acting out is the main thing now
      const ans = el('div', { class: 'ctask' + (task.length > 80 ? ' long' : '') }, task);
      const pts = el('div', { class: 'cpts' }, STR.clockPts(clockScores()[C.idx]));
      sec.append(el('div', { class: 'qhead eyebrow' }, head), el('div', { class: 'cname', style: `color:color-mix(in srgb, ${teamColor(t)} 50%, #F2EFE6)` }, t.name),
        el('div', { class: 'canswer' }, el('div', { class: 'eyebrow' }, STR.clockAnswer), ans), pts, el('div', { class: 'cnote low' }, r.ok ? note : ''), ...foot);
      if (animate) ans.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      return;
    }
    sec.append(el('div', { class: 'qhead eyebrow' }, head), el('div', { class: 'cname', style: `color:color-mix(in srgb, ${teamColor(t)} 50%, #F2EFE6)` }, t.name), big, el('div', { class: 'cnote' }, note), ...foot);
    clockPaint(sec);
    if (animate && done) big.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
  };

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
  renderers.emoji = (sec, animate) => {
    const E = S.emoji; if (!E) return;
    const n = S.emojiSongs.length;
    const song = S.emojiSongs[E.idx];
    const sy = symbolFor(CONFIG.emojiName || 'EmojiMedia');
    if (E.phase === 'intro') {
      const h = el('div', { class: 'headline' }, CONFIG.emojiName || 'EmojiMedia');
      const msg = el('div', { class: 'message' }, el('div', { class: 'eyebrow' }, STR.roundOf(S.round + 1, S.games.length)), h, el('div', { class: 'caption' }, STR.emojiIntro(n, E.dur)));
      if (sy) sec.append(el('img', { class: 'gsym', src: sy, alt: '' }));
      sec.append(msg, strip(12)); fitHeadline(h);
      if (animate) msg.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      return;
    }
    if (E.phase === 'reveal') {
      if (sy) sec.append(el('img', { class: 'gsym rv', src: sy, alt: '' }));
      const w = E.winner;
      if (song && Array.isArray(song.pairs) && song.pairs.length) {
        const total = song.pairs.reduce((s, l) => s + l.length, 0), shown = E.rv == null ? total : E.rv, done = shown >= total;
        let idx = 0;
        const rows = el('div', { class: 'lrows' }, ...song.pairs.map((ln) => el('div', { class: 'lrow' }, ...ln.map(([em, w]) => {
          const on = idx < shown, isNew = idx === shown - 1 && !done; idx++;
          return el('div', { class: 'lcard' + (on ? ' on' : '') + (isNew ? ' new' : '') }, el('div', { class: 'lem' }, em), el('div', { class: 'lw' }, on ? w : w.replace(/[^\s]/g, '·')));
        }))));
        const w = E.winner;
        const winLine = el('div', { class: 'emline lwin' }, w != null ? `${S.teams[w].name} · +${(CONFIG.emojiRight ?? 20) * emMult()}` : STR.emojiNobody);
        sec.append(el('div', { class: 'qhead eyebrow' }, done ? STR.emojiWas : STR.emojiSong(E.idx + 1, n) + ' · ' + STR.emojiLyrics));
        if (done) sec.append(el('div', { class: 'ltitle' }, song.title));
        sec.append(rows, ...(done ? [winLine] : []));
        return;
      }
      const ly = song && song.lyrics ? song.lyrics : '';
      const winLine = el('div', { class: 'emline' }, w != null ? `${S.teams[w].name} · +${(CONFIG.emojiRight ?? 20) * emMult()}` : STR.emojiNobody);
      if (ly) sec.append(el('div', { class: 'emrev withly' }, el('div', { class: 'eyebrow' }, STR.emojiWas), el('div', { class: 'emtitle small' }, song.title), el('div', { class: 'emlyrics' + (ly.split('\n').length > 4 ? ' long' : '') }, ly), winLine));
      else sec.append(el('div', { class: 'emrev' }, el('div', { class: 'eyebrow' }, STR.emojiWas), el('div', { class: 'emtitle' }, song ? song.title : ''), winLine));
      return;
    }
    // play / buzzed
    const left = Math.ceil(emojiLeftMs() / 1000);
    const pill = el('div', { class: 'empill' + (E.phase === 'buzzed' ? ' held' : ''), id: 'emtime' }, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    const card = el('div', { class: 'emcard' }, el('div', { class: 'emtext' }, song ? song.emoji : ''));
    const chips = el('div', { class: 'emchips' }, ...S.teams.map((t, i) => {
      const buzzed = E.buzz === i, out = E.out.includes(i);
      return el('div', { class: 'emchip' + (buzzed ? ' on' : '') + (out ? ' out' : ''), style: `--tc:${teamColor(t)}` }, mascotImg(t), el('span', {}, t.name), out ? el('em', {}, STR.emojiOut) : null);
    }));
    sec.append(el('div', { class: 'qhead eyebrow' }, STR.emojiSong(E.idx + 1, n)), pill, card);
    if (emMult() > 1) sec.append(el('div', { class: 'embadge' }, emMult() === 2 ? STR.doublePoints : emMult() === 3 ? STR.triplePoints : '×' + emMult() + ' POINTS'));
    if (sy) sec.append(el('img', { class: 'gsym wm', src: sy, alt: '' }));
    if (E.phase === 'buzzed') sec.append(el('div', { class: 'embuzz' }, mascotImg(S.teams[E.buzz]), el('span', {}, STR.emojiBuzzed(S.teams[E.buzz].name))));
    else sec.append(el('div', { class: 'emcap caption' }, STR.emojiPlayCaption));
    sec.append(chips);
  };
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
      lastEmLeft = left;
      const p = current && current.querySelector('#emtime');
      if (p) p.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (left <= 5) sounds.tickSoft();
    }
  }
  setInterval(emojiTick, 150);

  /* Podium */
  function ranking() {
    const tot = totals();
    return S.teams.map((t, i) => i).sort((a, b) => tot[b] - tot[a]).map((i) => ({ i, t: S.teams[i], score: tot[i] }));
  }
  renderers.podium = (sec) => { renderPodium(false, sec); };
  function renderPodium(animate, sec) {
    sec = sec || current;
    if (!sec || sec.dataset.s !== 'podium') return;
    sec.replaceChildren();
    const rank = ranking();
    const n = rank.length;
    const step = S.podium;
    if (step <= 0) {
      sec.append(heading(STR.finalResults, ''), foot(''));
      return;
    }
    if (step <= n) {
      const place = n - step + 1; // 4th, 3rd, 2nd, 1st
      const { t, score } = rank[place - 1];
      const tc = teamColor(t);
      const conf = el('div', { class: 'confetti' });
      const count = 4 * step + (place === 1 ? 8 : 0);
      for (let k = 0; k < count; k++) {
        const sz = [8, 12, 16, 20][k % 4];
        const x = [300, 1600, 220, 1700, 420, 1500, 700, 1200, 150, 1770, 550, 1360, 900, 1020, 260, 1660, 120, 1800, 640, 1280, 380, 1540, 980, 820][k % 24];
        const y = [160, 190, 500, 460, 740, 740, 130, 130, 660, 620, 840, 840, 110, 840, 320, 320, 420, 240, 880, 900, 240, 560, 60, 70][k % 24];
        conf.append(el('i', { style: `left:${x}px;top:${y}px;width:${sz}px;height:${sz}px;background:${k % 3 === 0 ? tc : 'rgba(242,239,230,.8)'};opacity:${k % 3 === 0 ? .7 : .8};animation-delay:${-k * .37}s` }));
      }
      const body = el('div', { class: 'spot', style: `--tc:${tc}` },
        el('div', { class: 'halo' }), el('div', { class: 'ring' }), el('div', { class: 'rdot' }),
        el('div', { class: 'pmascot' }, mascotImg(t)),
        el('div', { class: 'pname' }, t.name),
        el('div', { class: 'pscore' }, String(score)),
        el('div', { class: 'plabel' }, ptsLabel(score)),
        conf);
      if (animate) Array.from(body.children).forEach((c, k) => { if (!c.classList.contains('confetti')) { c.classList.add('reveal'); c.style.animationDelay = (k * 70) + 'ms'; } });
      const titleEl = el('div', { class: 'spot' }, el('div', { class: 'ptitle' }, STR.placeTitle(place)));
      const eb = el('div', { class: 'heading' }, el('div', { class: 'eyebrow' }, STR.finalResults));
      sec.append(eb, body, titleEl, foot(place === 1 ? STR.champions : ''));
      if (animate) { sounds.drumroll(1.2); setTimeout(() => { if (place === 1) { sounds.fanfareLong(); confetti.burst(tc, true); } else sounds.medium(); }, 1200); }
      else if (place === 1) confetti.burst(tc, true);
      return;
    }
    // Final standings list
    const rows = el('div', { class: 'rows' });
    rank.forEach(({ t, score }, k) => {
      const r = el('div', { class: 'row' + (k === 0 ? ' win' : ''), style: `--tc:${teamColor(t)}` },
        el('div', { class: 'rank' }, String(k + 1)), el('div', { class: 'rm' }, mascotImg(t)),
        el('div', { class: 'rname' }, t.name), el('div', { class: 'rs' }, el('b', {}, String(score)), el('small', {}, ptsLabel(score))));
      if (animate) { r.classList.add('enter'); r.style.animationDelay = k * 120 + 'ms'; }
      rows.append(r);
    });
    const hd = heading(STR.finalResults, STR.finalStandings);
    hd.querySelector('.title').style.fontSize = '64px';
    sec.append(hd, rows, foot(STR.newChampion));
    rows.style.top = (n <= 2 ? 360 : 290) + 'px';
    if (animate) { sounds.jingleBells(); confetti.burst(teamColor(rank[0].t), false); }
  }

  /* ---------------- quiz ---------------- */
  const normAns = (x) => String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const OPT_COLORS = ['#1CA851', '#C62B1D', '#ECADBF', '#C9A45C', '#8FBBE3', '#B79AE0'];
  const OPT_INK = ['#0B2A17', '#F2EFE6', '#0B2A17', '#0B2A17', '#0B2A17', '#0B2A17'];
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
    // Standings table after question 5 (CONFIG.quizBoardAfter), then carry on.
    const ba = CONFIG.quizBoardAfter || 5;
    if (q.phase === 'reveal' && q.idx + 1 === ba && q.idx + 1 < S.quizQs.length) {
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
  function updateQuizChips() {
    if (!current || current.dataset.s !== 'quiz' || !S.quiz || S.quiz.phase !== 'q') return;
    current.querySelectorAll('.qchip').forEach((c) => c.classList.toggle('done', !!S.quiz.answers[c.dataset.t]));
  }
  let lastQLeft = -1;
  function quizTick() {
    const q = S.quiz;
    if (S.stage !== 'quiz' || !q || q.phase !== 'q' || S.codes) return;
    const msLeft = q.startAt + q.dur * 1000 - now();
    if (msLeft <= 0) { quizReveal(); return; }
    const left = Math.ceil(msLeft / 1000);
    if (left !== lastQLeft) {
      lastQLeft = left;
      const n = current && current.querySelector('.qnum');
      if (n) n.textContent = left;
      const ring = current && current.querySelector('.qtimer');
      if (ring) ring.classList.toggle('low', left <= 5);
      if (left <= 5) sounds.tickSoft();
    }
  }
  setInterval(quizTick, 150);

  renderers.quiz = (sec, animate) => {
    const q = S.quiz;
    if (!q) return;
    if (q.phase === 'intro' || q.phase === 'done') {
      const msg = el('div', { class: 'message' }, el('div', { class: 'eyebrow' }, STR.quizEyebrow(S.round + 1, S.games.length)),
        el('div', { class: 'headline' }, STR.quizTitle), el('div', { class: 'caption' }, STR.quizIntro(S.quizQs.length, q.dur)));
      if (symbolFor(CONFIG.quizName)) sec.append(el('img', { class: 'gsym', src: symbolFor(CONFIG.quizName), alt: '' }));
      sec.append(msg, strip(12));
      if (animate) msg.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      return;
    }
    if (q.phase === 'board') {
      pointCards(sec, q.scores.slice(), STR.quizBoardEyebrow(q.idx + 1, S.quizQs.length), STR.quizBoardTitle, '');
      return;
    }
    if (q.phase !== 'q' && q.phase !== 'reveal') stopAudio();
    const Q = S.quizQs[q.idx];
    const reveal = q.phase === 'reveal';
    sec.classList.add('quizsec');
    sec.append(el('div', { class: 'qhead eyebrow' }, (Q.bonus ? STR.quizBonus : STR.quizQ(q.idx + 1, S.quizQs.length)) + (Q.multi ? ' · ' + STR.quizMulti : '') + (Q.type === 'order' ? ' · ' + STR.quizOrder : '')));
    // Timer ring (top right)
    if (!reveal) {
      const left = Math.max(0, q.startAt + q.dur * 1000 - now());
      const ring = el('div', { class: 'qtimer' + (left <= 5000 ? ' low' : '') },
        el('svg', { viewBox: '0 0 120 120', html: '<circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg" style="animation-duration:' + q.dur + 's;animation-delay:-' + ((q.dur * 1000 - left) / 1000).toFixed(2) + 's"/>' }),
        el('div', { class: 'qnum' }, String(Math.ceil(left / 1000))));
      sec.append(ring);
      lastQLeft = -1;
    }
    sec.append(el('div', { class: 'qtext' + (Q.q.length > 90 ? ' long' : '') }, Q.q));
    const hasSide = Q.type === 'image' || Q.type === 'music';
    if (Q.type === 'text') {
      const box = el('div', { class: 'qtextbox' });
      if (!reveal) box.append(el('div', { class: 'caption pulse' }, STR.quizTyped));
      else {
        box.append(el('div', { class: 'eyebrow' }, STR.quizAnswer), el('div', { class: 'qcorrect' }, Q.answers[0]));
        const cards = el('div', { class: 'qanswers' });
        S.teams.forEach((t, i) => {
          const a = q.answers[i];
          const ok = (q.gained[i] || 0) > 0;
          cards.append(el('div', { class: 'qans' + (ok ? ' ok' : ''), style: `--tc:${teamColor(t)}` }, el('i'), el('span', { class: 'qn' }, t.name),
            el('span', { class: 'qa' }, a ? a.a : '—')));
        });
        box.append(cards);
      }
      sec.append(box);
    } else {
      if (hasSide) {
        const side = el('div', { class: 'qside' });
        if (Q.type === 'image') side.append(quizPhoto(Q));
        else {
          side.classList.add('music');
          side.append(el('div', { class: 'bars' + (reveal ? ' still' : '') }, ...Array.from({ length: 9 }, (_, k) => el('i', { style: `animation-delay:-${(k * .23).toFixed(2)}s` }))),
            el('div', { class: 'caption' }, '♪'));
        }
        sec.append(side);
      }
      const opts = el('div', { class: 'qopts' + (hasSide ? ' side' : '') + (Q.options.length > 4 ? ' n6' : '') });
      if (Q.type === 'order') {
        const seq = reveal ? Q.options.map((o, i) => i) : (q.perm || Q.options.map((o, i) => i));
        seq.forEach((k, pos) => opts.append(el('div', { class: 'qopt' + (reveal ? ' right' : '') },
          el('b', { style: `background:${OPT_COLORS[pos]};color:${OPT_INK[pos]}` }, reveal ? String(pos + 1) : 'ABCDEF'[pos]), el('span', {}, Q.options[k]), el('em', {}))));
      } else Q.options.forEach((o, k) => {
        const picks = reveal ? S.teams.filter((t, i) => q.answers[i] && (Q.multi ? q.answers[i].a.includes(k) : q.answers[i].a === k)) : [];
        opts.append(el('div', { class: 'qopt' + (reveal ? ((Q.multi ? Q.corrects.includes(k) : k === Q.correct) ? ' right' : ' dim') : '') },
          el('b', { style: `background:${OPT_COLORS[k]};color:${OPT_INK[k]}` }, 'ABCDEF'[k]),
          el('span', {}, o),
          el('em', {}, ...picks.map((t) => el('i', { style: `background:${teamColor(t)}` })))));
      });
      sec.append(opts);
    }
    const chips = el('div', { class: 'qchips' });
    S.teams.forEach((t, i) => {
      const g = q.gained[i] || 0;
      chips.append(el('div', { class: 'qchip' + (q.answers[i] && !reveal ? ' done' : '') + (reveal && g > 0 ? ' won' : ''), 'data-t': i, style: `--tc:${teamColor(t)}` },
        mascotImg(t), el('span', {}, t.name),
        reveal ? el('b', {}, '+' + g) : el('u', {}, '✓'),
        reveal ? el('small', {}, String(q.scores[i] || 0)) : null));
    });
    sec.append(chips);
  };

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
  const snow = { frozen: false };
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
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  })();

  /* ---------------- start ---------------- */
  $('#tapEyebrow').textContent = CONFIG.eventEyebrow;
  $('#tapTitle').textContent = STR.startTv;
  $('#tapSub').textContent = STR.startTvSub;
  function begin() {
    const ov = $('#tapStart');
    if (ov.classList.contains('hidden')) return;
    XG.unlockAudio();
    ov.classList.add('hidden');
  }
  $('#tapStart').addEventListener('click', begin);
  addEventListener('keydown', begin);

  // Resume where we left off (no animations on reload).
  const resumeStage = S.stage;
  if (resumeStage === 'countdown' && S.kickoff <= now()) zeroed = true;
  show(resumeStage, false);

  // Test hook for the headless checks.
  if (S.codes) setTimeout(renderCodes, 300);

  /* The TV updates itself: when a newer build is published it reloads (only between games, state is kept). */
  setInterval(async () => {
    try {
      if (['quiz', 'emoji', 'math', 'tiles', 'turns', 'clock', 'theme', 'drawing', 'podium'].includes(S.stage) || S.codes) return;
      const r = await fetch('shared.js?nc=' + Date.now(), { cache: 'no-store' });
      const m = /VERSION = '(\d+)'/.exec(await r.text());
      if (!m || m[1] === XG.VERSION) return;
      XG.bust(m[1]);
    } catch (e) { /* offline: try again later */ }
  }, 45000);

  window.__xg = { get S() { return S; }, hostCmd, captainCmd, show, cascade };
})();
