/* Christmas games · host phone (admin). One primary button per stage. */
(() => {
  const { $, el, COLORS } = XG;
  const { fmtN, plus, digits, num, clock, sym, hero, row, ranked, status, seal, garland, setLit, buzz, symbolFor } = PH;
  const P = XG.hashParams();
  const ROOM = (P.r || '').toUpperCase();
  const KEY = P.k || '';
  const app = $('#view');
  if (!ROOM || !KEY) { app.append(el('div', { class: 'view mid' }, el('h1', {}, 'This link is missing its room code'), el('p', {}, 'Open the start page again.'))); return; }

  let S = null;        // last TV state
  let skew = 0;        // TV clock minus phone clock
  let local = null;    // local screen override: 'kickoff' | 'scores' | 'menu' | 'setup' | null
  let draft = null;    // score entry draft
  let headText = ['Host control', ''], back = null, ticker = null; // the link reports its status before the rest is set up
  let online = false;

  /* The admin phone keeps its own copy of the questions, songs and names, so a wiped TV browser can be refilled. */
  const PK = 'xg2-host-backup';
  /* Online backup: a private GitHub repo (repo name + token stay on this phone only). */
  const GH = 'xg2-gh';
  const ghCfg = () => { try { const c = JSON.parse(localStorage.getItem(GH)); return c && c.repo && c.token ? c : null; } catch (e) { return null; } };
  const ghHeaders = (c, raw) => ({ Authorization: 'Bearer ' + c.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' });
  const ghUrl = (c) => `https://api.github.com/repos/${c.repo}/contents/quiz-backup-v2.json`;
  const b64u = (str) => { const u = new TextEncoder().encode(str); let o = ''; for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(o); };
  const ghNote = (t) => { try { localStorage.setItem('xg2-gh-last', t); } catch (e) {} };
  async function ghPush(data) {
    const c = ghCfg(); if (!c) return;
    try {
      let sha;
      const g = await fetch(ghUrl(c), { headers: ghHeaders(c) });
      if (g.ok) sha = (await g.json()).sha; else if (g.status !== 404) throw new Error('read ' + g.status);
      const r = await fetch(ghUrl(c), { method: 'PUT', headers: ghHeaders(c), body: JSON.stringify({ message: 'Quiz backup ' + new Date().toISOString(), content: b64u(JSON.stringify(data)), sha }) });
      if (!r.ok) throw new Error('save ' + r.status);
      ghNote('Saved online at ' + new Date().toLocaleTimeString());
      return true;
    } catch (e) { ghNote('Online backup failed: ' + e.message); return false; }
  }
  async function ghPull() {
    const c = ghCfg(); if (!c) return null;
    try { const r = await fetch(ghUrl(c), { headers: ghHeaders(c, true) }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; }
  }
  let ghTimer = 0;
  function savePhoneCopy(data) {
    if (ghCfg()) { clearTimeout(ghTimer); ghTimer = setTimeout(() => ghPush(data), 6000); }
    saveLocalCopy(data);
  }
  // The phone's copy lives in IndexedDB (localStorage is too small for photos and songs).
  const hdb = new Promise((res) => { try { const r = indexedDB.open('xg2-host', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } }).then(async (db) => {
    // First start of V2 on this phone: copy the songs, photos and questions V1 keeps here (V1 is not changed).
    if (db && !localStorage.getItem('xg2-host-copied')) await copyV1(db, false);
    return db;
  });
  async function copyV1(db, overwrite) {
    await V1COPY.copyStore('xg-host', 'k', db, overwrite);
    try {
      const m = localStorage.getItem('xg-host-music');
      if (m && (overwrite || !localStorage.getItem('xg2-host-music'))) localStorage.setItem('xg2-host-music', m);
      localStorage.setItem('xg2-host-copied', '1');
    } catch (e) {}
  }
  let copyCache = null;
  const hashMemo = new Map();
  const hashStr = (str) => { const mk = str.length + ':' + str.slice(60, 120) + str.slice(-60); if (hashMemo.has(mk)) return hashMemo.get(mk); const h = hashStr0(str); hashMemo.set(mk, h); return h; };
  const hashStr0 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + str.length.toString(36); };
  const imgCache = {};   // id -> data URL: the phone keeps every photo too, and hands it back to a TV that lost it
  const audCache = {};   // id -> base64 clip
  function learnAssets(qs, audio) {
    (qs || []).forEach((q) => { if (typeof q.img === 'string' && q.img.startsWith('data:image/')) { const id = hashStr(q.img); if (!imgCache[id]) { imgCache[id] = q.img; hdb.then((db) => { if (db) db.transaction('k', 'readwrite').objectStore('k').put(q.img, 'img:' + id); }); } } });
    Object.entries(audio || {}).forEach(([id, b]) => { if (!audCache[id]) { audCache[id] = b; hdb.then((db) => { if (db) db.transaction('k', 'readwrite').objectStore('k').put(b, 'aud:' + id); }); } });
  }
  hdb.then((db) => { if (!db) return; const r = db.transaction('k').objectStore('k').openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return; const k = String(c.key); if (k.startsWith('img:')) imgCache[k.slice(4)] = c.value; else if (k.startsWith('aud:')) audCache[k.slice(4)] = c.value; c.continue(); }; });
  const bufB64 = (buf) => { const u = new Uint8Array(buf); let o = ''; for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(o); };
  function restoreTv(data) { learnAssets(data.quizQs, data.audio); cmd('restore', { data: Object.assign({}, data, { audio: {}, images: undefined, copies: undefined, note: undefined, leftOut: undefined }) }); }
  /* Song uploads: sent in parts, each confirmed by the TV. They resume after any reconnect, and after the page is reopened. */
  const PART = 64 * 1024;
  const uploads = new Map(); // id -> { buf, song, total, next, cur, heard }
  const b64Buf = (b) => Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0)).buffer;
  const pend = (f) => hdb.then((db) => { if (db) f(db.transaction('k', 'readwrite').objectStore('k')); });
  function queueUpload(id, buf, song) {
    if (song) uploads.forEach((u, k) => { if (u.song && u.song.i === song.i && k !== id) { uploads.delete(k); pend((s) => s.delete('pend:' + k)); } });
    uploads.set(id, { buf, song, total: Math.ceil(buf.byteLength / PART), next: 0, cur: 0, heard: Date.now() });
    pend((s) => s.put(song || false, 'pend:' + id));
    pump(); banner();
  }
  function pump() {
    const first = uploads.entries().next().value;
    if (!first || !client.ready()) return;
    const [id, u] = first;
    if (Date.now() - u.heard > 4000) { u.cur = u.next; u.heard = Date.now(); } // no answer: send again from what the TV has
    while (u.cur < u.total && u.cur < u.next + 4) {
      if (!client.sendQuiet({ t: 'cmd', c: 'audPart', id, n: u.cur, total: u.total, song: u.song, data: u.buf.slice(u.cur * PART, (u.cur + 1) * PART) })) return;
      u.cur++;
    }
  }
  function onAck(m) {
    const u = uploads.get(m.id); if (!u) return;
    u.heard = Date.now();
    if (m.failed) { uploads.delete(m.id); pend((s) => s.delete('pend:' + m.id)); banner(); alert('The TV could not save that song. Please try it again.'); return; }
    if (m.done) { uploads.delete(m.id); pend((s) => s.delete('pend:' + m.id)); banner('Song saved on the TV ✓'); if (local === 'emusic') render(true); mirrorQs(); }
    else if (m.next > u.next) { u.next = m.next; u.cur = Math.max(u.cur, m.next); banner(); }
    pump();
  }
  const percent = (u) => Math.floor((u.next / u.total) * 100);
  let bannerT = 0;
  function banner(done) {
    let b = $('#upbar');
    if (!b) { b = el('div', { id: 'upbar' }); document.body.append(b); }
    clearTimeout(bannerT);
    const u = uploads.values().next().value;
    b.style.display = u || done ? 'block' : 'none';
    b.textContent = u ? `Sending song to the TV… ${percent(u)}%${uploads.size > 1 ? ` (${uploads.size} songs left)` : ''}. Keep this page open.` : done || '';
    if (!u && done) bannerT = setTimeout(() => { b.style.display = 'none'; }, 3000);
  }
  setInterval(pump, 300);
  // Unfinished uploads from before the page was closed carry on.
  setTimeout(() => hdb.then((db) => { if (!db) return; const r = db.transaction('k').objectStore('k').openCursor(IDBKeyRange.bound('pend:', 'pend:~')); r.onsuccess = () => { const c = r.result; if (!c) return; const id = String(c.key).slice(5), song = c.value || null; const g = db.transaction('k').objectStore('k').get('aud:' + id); g.onsuccess = () => { if (g.result && !uploads.has(id)) queueUpload(id, b64Buf(g.result), song); }; c.continue(); }; }), 500);
  const MUSIC = 'xg2-host-music';
  const phoneMusic = () => { try { return JSON.parse(localStorage.getItem(MUSIC)) || {}; } catch (e) { return {}; } };
  const setPhoneMusic = (m) => { try { localStorage.setItem(MUSIC, JSON.stringify(m)); } catch (e) {} };
  const offered = new Set();
  function syncMusic() {
    if (!S || !S.emojiSongs) return;
    const m = phoneMusic(), old = phoneCopy();
    ((old && old.emojiSongs) || []).forEach((x) => { if (x.aud && !m[x.title]) m[x.title] = { aud: x.aud, from: x.from || 0 }; });
    S.emojiSongs.forEach((x, i) => {
      if (x.aud) { m[x.title] = { aud: x.aud, from: x.from || 0 }; return; }
      if (songFile(x)) return;
      const k = m[x.title];
      if (k && audCache[k.aud] && !uploads.has(k.aud) && !offered.has(k.aud)) { offered.add(k.aud); queueUpload(k.aud, b64Buf(audCache[k.aud]), { i, from: k.from }); }
    });
    setPhoneMusic(m);
  }
  let lastNeed = '';
  function answerNeeds() {
    if (!S || !S.need) return;
    const n = S.need; if (!n.img.length && !n.aud.length) return;
    const key = JSON.stringify(n) + Object.keys(imgCache).length + Object.keys(audCache).length;
    if (key === lastNeed) return; lastNeed = key;
    n.aud.forEach((id) => { if (audCache[id] && !uploads.has(id)) queueUpload(id, b64Buf(audCache[id]), null); });
    const imgs = {};
    n.img.forEach((id) => { if (imgCache[id]) imgs[id] = imgCache[id]; });
    if (Object.keys(imgs).length) cmd('quizAssets', { imgs });
  }
  const copyReady = hdb.then((db) => new Promise((res) => {
    const legacy = () => { try { return JSON.parse(localStorage.getItem(PK)); } catch (e) { return null; } };
    if (!db) { copyCache = legacy(); return res(); }
    const g = db.transaction('k').objectStore('k').get('backup'); g.onsuccess = () => { copyCache = g.result || legacy(); if (copyCache) learnAssets(copyCache.quizQs, copyCache.audio); res(); }; g.onerror = () => { copyCache = legacy(); res(); };
  }));
  function saveLocalCopy(data) {
    copyCache = data; learnAssets(data.quizQs, data.audio);
    hdb.then((db) => { if (db) db.transaction('k', 'readwrite').objectStore('k').put(data, 'backup'); });
  }
  const phoneCopy = () => copyCache;
  let mirrorSig = '', mirrorT = 0, autoRestored = false;
  function mirrorQs() {
    if (!S || !S.quizQs) return;
    copyReady.then(mirrorQs2);
  }
  function mirrorQs2() {
    if (!S || !S.quizQs) return;
    const pc = phoneCopy();
    if (S.qsDefault && pc && pc.quizQs && pc.quizQs.length && !autoRestored) { autoRestored = true; restoreTv(pc); return; }
    if (S.qsDefault && !pc && ghCfg() && !autoRestored) { autoRestored = true; ghPull().then((d) => { if (d && d.quizQs && d.quizQs.length) restoreTv(d); }); return; }
    const sig = JSON.stringify([S.quizQs, S.players, S.games, S.emojiSongs, S.charades]);
    if (sig === mirrorSig || S.qsDefault) return;
    mirrorSig = sig; clearTimeout(mirrorT); mirrorT = setTimeout(() => cmd('backupReq', { auto: true, have: Object.keys(audCache) }), 2500);
  }
  const client = XG.createClient(ROOM, {
    onStatus(st) { online = st === 'online'; paintHead(); if (!S) connecting(st); },
    onOpen() { client.send({ t: 'hello', role: 'host', key: KEY }); },
    onMessage(m) {
      if (m.t === 'backup' && m.auto) { if (S && S.qsDefault && !m.force) return; (m.data.quizQs || []).concat(m.data.emojiSongs || []).forEach((x) => { if (x.aud && !m.data.audio[x.aud] && audCache[x.aud]) m.data.audio[x.aud] = audCache[x.aud]; }); savePhoneCopy(m.data); return; }
      if (m.t === 'state') { XG.checkVersion(m.s.ver); if (!m.s.quizQs) m.s.quizQs = S ? S.quizQs : []; S = m.s; PH.keepPictures(S); XG.points.apply(S.pts); learnAssets(S.quizQs); copyReady.then(() => { syncMusic(); answerNeeds(); }); mirrorQs(); skew = m.s.now - Date.now(); render(); }
      if (m.t === 'audAck') onAck(m);
      if (m.t === 'ping') skew = m.now - Date.now();
      if (m.t === 'denied') { app.replaceChildren(el('div', { class: 'view mid' }, el('h1', {}, 'The TV did not accept this link'), el('p', {}, 'Use the host link that was made together with the TV link.'))); }
    },
  });
  // The TV confirms every command. One sent during a drop goes out again when the link is back; if a save still fails, say so.
  const SAVES = /^(set|quizSet|quizDel|quizMove|quizAssets|emojiMusic|restore)/;
  const waiting = new Set();
  const cmd = (c, extra = {}) => {
    const msg = { t: 'cmd', c, ...extra };
    if (navigator.vibrate) navigator.vibrate(15);
    if (c === 'backupReq') { client.send(msg); return; } // asked for again by itself
    const adds = /^(adjustPts|turnPts|turnAll|react)$/.test(c), save = SAVES.test(c);
    if (!adds && !save) { if (waiting.has(c)) return; waiting.add(c); } // "Next" tapped three times during a drop is one Next
    client.sure(msg, () => waiting.delete(c), () => { waiting.delete(c); if (save) alert('Not saved: no connection to the TV. Please try again.'); });
  };
  // applause and boo: shown with their sound on the TV, from any screen
  [['clapBtn', 'clap'], ['booBtn', 'boo']].forEach(([id, kind]) => $('#' + id).addEventListener('click', () => {
    if (!online) return alert('No connection to the TV yet.');
    cmd('react', { kind });
  }));
  $('#menuBtn').addEventListener('click', () => { menuSub = null; back = null; local = 'menu'; render(true); });

  const tvNow = () => Date.now() + skew;
  const hhmm = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const remaining = () => S ? Math.max(0, S.kickoff - tvNow()) : 0;
  const ORD = ['1st', '2nd', '3rd', '4th'];
  const totals = () => S.teams.map((t, i) => S.rounds.reduce((a, r) => a + (r.scores[i] || 0), 0));

  /* ---------------- frame ---------------- */
  function paintHead() {
    $('#hT').textContent = headText[0];
    const s = $('#hS'); s.textContent = online ? headText[1] || 'TV connected' : 'TV not connected';
    s.classList.toggle('lost', !online);
  }
  /* A TV that was opened before the last update keeps the old screens until it reloads, so say it here. */
  let liveVer = null;
  const upd = el('div', { class: 'upd', hidden: 'hidden' }, el('span', {}), el('button', { onclick: () => { if (confirm('The TV reloads and the game carries on where it is. Press OK on the TV afterwards.')) cmd('updateTv'); } }, 'Update'));
  $('#top').after(upd);
  function paintUpdate() {
    const old = !!(S && online && liveVer && Number(S.ver) < Number(liveVer)), able = old && Number(S.ver) >= 4;
    upd.hidden = !old; upd.lastChild.hidden = !able;
    if (old) upd.firstChild.textContent = able ? 'The TV shows an older version.' : 'The TV shows an older version. Reload its page once.';
  }
  const checkLive = async () => { try { liveVer = await XG.liveVersion(); } catch (e) { /* offline: try again later */ } paintUpdate(); };
  checkLive(); setInterval(checkLive, 60000);
  // One place decides what an open editor returns to: the menu it came from, or the running game.
  const open = (name, from) => () => { back = from || null; local = name; ptsDraft = null; render(true); };
  const leave = () => { const b = back; back = null; local = b; render(true); };
  const btn = (label, fn, cls) => el('button', { class: 'btn ' + (cls || ''), onclick: fn }, label);
  const sure = (q, fn) => () => { if (confirm(q)) fn(); };
  const pause = ['Pause', () => cmd('showCodes')];
  // The Christmas songs that play from the title screen until the first game
  const tunes = () => (S.rounds.length || S.round >= 0 || S.inTest ? null : [S.partyOff ? 'Play the music' : 'Stop the music', () => cmd('partyMusic', { on: S.partyOff ? 1 : 0 })]);
  /* A screen of the running night: one gold button on top, the quiet ones below it.
     quiet = rows of [label, action]; tick() is called five times a second. */
  // A picked game that has not started yet can still be swapped for another theme.
  const repick = () => S && !S.codes && S.th && S.th.pick >= 0 && S.round > 0 && S.pickedFor === S.round && S.rounds.length === S.round && (S.stage === 'intro' || !!(S[S.stage] && S[S.stage].phase === 'intro'));
  function live({ head, title, sub, body = [], quiet = [], red, primary, note, next, light, tick, wide }) {
    headText = head; paintHead(); document.body.classList.remove('editing');
    const v = el('div', { class: 'view' + (wide ? ' wide' : '') });
    if (light != null) v.append(garland(light));
    if (title) v.append(el('h1', {}, title));
    if (sub) v.append(el('p', { class: 'sub' }, sub));
    body.forEach((x) => x && v.append(x));
    const a = el('div', { class: 'actions' });
    if (note) a.append(el('p', { class: 'note' }, note));
    if (next) a.append(next);
    if (repick()) quiet = quiet.concat([[['Choose another theme', sure('Go back to the themes and pick another one?', () => cmd('themeAgain'))]]]);
    if (primary) a.append(el('button', { class: 'btn foil', disabled: primary[2] ? 'disabled' : null, onclick: primary[1] }, primary[0]));
    if (red) a.append(btn(red[0], red[1], 'red'));
    quiet.filter((r) => r && r.length).forEach((r) => a.append(el('div', { class: 'pair' }, ...r.filter(Boolean).map(([l, f]) => btn(l, f, 'quiet')))));
    v.append(a);
    ticker = tick ? () => tick(v) : null; if (ticker) ticker();
    return v;
  }
  /* A page opened from the menu: a round close button, a small line and the title on top. */
  function screen({ eyebrow, title, body, extra, primary, onPrimary, disabled, secondary, onSecondary, onClose, extraLink }) {
    document.body.classList.add('editing'); ticker = null;
    const close = /^(Back|Cancel|Close)$/.test(secondary || '');
    const v = el('div', { class: 'view page' }, el('div', { class: 'ptop' }, el('button', { class: 'rnd', 'aria-label': 'Close', html: '<svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>', onclick: onClose || (close ? onSecondary : leave) }), el('div', {}, el('small', {}, eyebrow || ''), el('h1', {}, title || '')), el('i')));
    if (body) v.append(el('p', { class: 'sub' }, body));
    (extra || []).forEach((x) => x && v.append(x));
    const a = el('div', { class: 'actions' });
    if (primary) a.append(el('button', { class: 'btn foil', disabled: disabled ? 'disabled' : null, onclick: onPrimary }, primary));
    if (secondary && !close) a.append(btn(secondary, onSecondary, 'quiet'));
    if (extraLink) a.append(btn(extraLink[0], extraLink[1], 'quiet'));
    if (a.children.length) v.append(a);
    return v;
  }

  let lastKey = '';
  const songKey = () => [S.champPick, S.song, champsOn()].join();
  function render(force) {
    if (!S) return;
    // An open page keeps what is being typed; the points page and the codes follow the TV.
    if (local && !force) { if (local === 'adjust' && lastKey !== S.seq) { lastKey = S.seq; paintTotals(); } if (local === 'champsongs' && lastKey !== songKey()) { render(true); lastKey = songKey(); } return; }
    const key = JSON.stringify([local, S.seq, S.stage, S.conn, remaining() === 0, spinPhase()]);
    if (!force && key === lastKey) return;
    lastKey = key;
    const y = scrollY, same = app.dataset.at === (local || S.stage);
    paintUpdate();
    const v = build();
    app.dataset.at = local || S.stage;
    app.replaceChildren(v);
    scrollTo(0, same ? y : 0);
  }
  setInterval(() => { if (!S) return; if (ticker && !(local && document.body.classList.contains('editing'))) ticker(); render(); }, 200);
  function connecting(st) {
    headText = ['Host control', '']; $('#hT').textContent = headText[0]; $('#hS').textContent = st === 'notv' ? 'The TV is not answering' : 'Connecting…';
    app.replaceChildren(el('div', { class: 'view' }, el('h1', {}, st === 'notv' ? 'Looking for the TV…' : 'Connecting to the TV…'), el('p', { class: 'sub' }, 'Open the V2 page on the TV first. Then this phone finds it by itself.'), hero('assets/star.webp', '#D9A441', 'faint'), el('div', { class: 'actions' }, el('a', { class: 'btn quiet', href: 'v2/backup.html' }, 'Save the quiz without the TV'))));
  }

  /* ---------------- captain codes ---------------- */
  const captainUrl = (i) => `${location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')}captain.html#r=${ROOM}&t=${i}&k=${S.teams[i].key}`;
  function pausedScreen() {
    return live({
      head: ['Game paused', 'Codes are on the TV'], title: 'Take your time', sub: 'The clock and the song are stopped.',
      body: [el('div', { class: 'rows' }, ...S.teams.map((t, i) => row(t, S.conn && S.conn[i] ? 'Connected' : 'Lost', { word: 1, on: S.conn && S.conn[i] })))],
      quiet: [[['Codes on this phone', open('links')]]], primary: ['Hide codes and continue', () => cmd('hideCodes')],
    });
  }
  let codeIdx = 0;
  function linksScreen() {
    codeIdx %= S.teams.length;
    const t = S.teams[codeIdx], url = captainUrl(codeIdx);
    const copy = (e) => { const b = e.target, done = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy the link'; }, 1500); }, ask = () => prompt('Copy this link', url); if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, ask); else ask(); };
    return screen({ eyebrow: 'Captain code', title: t.name,
      extra: [el('div', { class: 'codesym', style: `--g:${PH.hex(t)}` }, sym(t)), el('div', { class: 'qr', html: XG.qrSvg(url) }), el('p', { class: 'sub' }, 'The captain scans this from your phone.')],
      secondary: 'Copy the link', onSecondary: copy, primary: `Next team: ${S.teams[(codeIdx + 1) % S.teams.length].name}`, onPrimary: () => { codeIdx++; render(true); } });
  }

  /* ---------------- the night ---------------- */
  const PAGES = { links: () => linksScreen(), champsongs: () => championSongs(), menu: () => menu(), adjust: () => adjustScreen(), kickoff: () => kickoffEditor(), setup: () => setupEditor(), emojisongs: () => emojiEditor(), charades: () => charadesEditor(), points: () => pointsEditor(), emusic: () => musicList(), emusicedit: () => musicEdit(), quizlist: () => quizList(), quizpaste: () => quizPaste(), ghsetup: () => ghSetup(), backupfile: () => backupFile(), quizedit: () => quizEdit() };
  const gameHead = () => [S.games[S.round] || '', S.inTest ? 'Test game' : `Round ${S.round + 1} of ${S.games.length}`];
  const gameHero = () => hero(symbolFor(S.games[S.round]));
  const firstGame = () => [`Start ${S.games[0] || 'the first game'}`, () => cmd('startRound')];
  const allSyms = () => el('div', { class: 'syms' }, ...(S.teams.length ? S.teams : [['fish', 'leaf'], ['tree', 'berry'], ['star', 'blush'], ['goat', 'gold']].slice(0, S.teamCount).map(([symbol, color]) => ({ symbol, color }))).map((t) => el('div', { style: `--g:${PH.hex(t)}` }, sym(t))));
  const clockNum = () => { const n = num('0:00', 'big'); n.id = 'tk'; return n; };
  const setClock = (v, ms, up) => digits(v.querySelector('#tk'), clock(Math.max(0, ms), up));
  const secret = (label, ...kids) => el('div', { class: 'secret' }, el('small', {}, label), ...kids);
  const theirAnswer = (label, title) => { const p = String(title || '').split(/\s+[–-]\s+/); return secret(label, el('strong', {}, p.length > 1 ? p.slice(1).join(' – ') : title), p.length > 1 ? el('span', {}, p[0]) : null); };

  function build() {
    if (local && PAGES[local]) return PAGES[local]();
    if (S.codes) return pausedScreen();
    if (local === 'scores') return scoreEntry();
    const st = S.stage, more = S.rounds.length < S.games.length;
    if (st === 'countdown') {
      if (remaining() === 0) return live({ head: ['Before the games', ''], title: 'It is time!', sub: 'The countdown is over. Start when everyone is by the TV.', body: [allSyms()], quiet: [[['Change the time', open('kickoff')], S.opened && tunes()].filter(Boolean)], primary: ['Start the games', () => cmd('startGames')] });
      return live({ head: ['Before the games', ''], title: 'Countdown running', sub: `The TV counts down to ${hhmm(S.kickoff)}.`,
        body: [(() => { const n = num('00:00:00', 'big long'); n.id = 'tk'; return n; })(), hero('assets/fish.webp', '#1CA851')],
        tick: (v) => { const t = Math.ceil(remaining() / 1000); digits(v.querySelector('#tk'), [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((x) => String(x).padStart(2, '0')).join(':')); },
        quiet: [[['Change the time', open('kickoff')]]], primary: ['Start now', sure('Skip the countdown and start the games now?', () => cmd('startGames'))] });
    }
    if (st === 'gameon') return live({ head: ['Games are open', ''], title: 'Here we go!', sub: 'The title stays on the TV until you continue.', body: [allSyms()], quiet: [[tunes()]].filter((r) => r[0]), primary: ['Continue', () => cmd('showRoster')] });
    if (st === 'roster') {
      const n = S.players.length, each = (k) => (n % k ? `${Math.floor(n / k)} or ${Math.ceil(n / k)} each` : `${n / k} each`);
      return live({ head: [`${n} players`, 'Names are on the TV'], title: 'How many teams?', sub: 'The draw splits the players evenly.',
        body: [el('div', { class: 'counts' }, ...[2, 3, 4].map((k) => el('button', { class: S.teamCount === k ? 'on' : '', onclick: () => cmd('setTeamCount', { n: k }) }, el('b', {}, String(k)), el('span', {}, each(k))))), allSyms()],
        quiet: [[['Edit names', open('setup')], ['Draw all at once', sure('Place everyone in a team at once, without the spin?', () => cmd('drawAll'))]], [tunes()].filter(Boolean)],
        primary: ['Start the draw', () => cmd('startDraw'), n < S.teamCount] });
    }
    if (st === 'drawing') return drawScreen();
    if (st === 'teams') return live({ head: ['Teams are set', 'Teams are on the TV'], title: 'Teams are set!', sub: 'The captain codes come next by themselves.',
      body: [el('div', { class: 'rows' }, ...S.teams.map((t) => row(t, null, { sub: t.members.join(', ') })))],
      quiet: [[['Draw again', sure('Draw the teams again from the start?', () => cmd('startDraw'))], tunes()]], primary: ['Show the captain codes', () => cmd('goto', { stage: 'captains' })] });
    if (st === 'captains') {
      const r = S.teams.filter((t) => t.ready).length, all = r === S.teams.length;
      return live({ head: ['Captain codes', `${r} of ${S.teams.length} teams ready`], title: all ? 'Everyone is ready' : 'Captains, scan', sub: all ? 'Next, each team comes on stage. Then the games start.' : 'One phone per team. They name the team and pick its colour and symbol.',
        body: [el('div', { class: 'rows' }, ...S.teams.map((t) => row(t, t.ready ? 'Ready' : 'Waiting', { word: 1, on: t.ready })))],
        quiet: [[['Codes on this phone', open('links')], tunes()]], primary: ['Present the teams', all ? () => cmd('entrance') : sure('Not every captain is ready. Present the teams anyway?', () => cmd('entrance'))] });
    }
    if (st === 'entrance') {
      const n = S.teams.length, at = S.ent || 0, last = at > n, t = S.teams[at - 1];
      return live({ head: ['Team entrance', last ? 'Ready to start' : at ? `Team ${at} of ${n}` : 'The lights go down'], title: last ? 'All teams are on stage' : t ? t.name : 'Meet the teams', sub: last ? 'Start the first game when everyone is ready.' : 'The teams come on stage by themselves.',
        body: [t && !last ? hero(XG.symbolImg(t.symbol, t.color), PH.hex(t)) : allSyms()],
        quiet: [last ? [['Show it again', () => cmd('entrance')]] : [['Skip, start the first game', firstGame()[1]]], [tunes()].filter(Boolean)].filter((r) => r.length), primary: last ? firstGame() : ['Next team', () => cmd('entranceNext', { at })] });
    }
    if (st === 'quiz') return quizScreen();
    if (st === 'emoji' && S.emoji) return emojiScreen();
    if (st === 'turns' && S.turns) return turnsScreen();
    if (st === 'clock' && S.clock) return clockScreen();
    if (st === 'math' && S.math) return mathScreen();
    if (st === 'tiles' && S.tiles) return tilesScreen();
    if (st === 'intro') return live({ head: gameHead(), title: 'Game is on', sub: 'A live game. When it ends, tap who came where.', body: [gameHero()], quiet: [[pause]], primary: ['Give the places', () => { draft = S.teams.map(() => null); local = 'scores'; render(true); }] });
    if (st === 'theme' && S.th) return themeScreen();
    const doneHead = `Round ${S.rounds.length} of ${S.games.length} done`;
    const fix = ['Fix points', open('adjust')], end = !S.inTest && S.rounds.length >= 6 && more ? ['End the night', endNight] : null;
    if (st === 'results' && S.rounds.length) return live({ head: [S.inTest ? 'Test game' : doneHead, 'Results are on the TV'], title: 'Round results', body: [ranked(S.teams, S.rounds[S.rounds.length - 1].scores, { plus: true })],
      quiet: [[fix, end]], primary: more ? ['Show the standings', () => cmd('goto', { stage: 'standings' })] : S.inTest ? ['Exit the test', endTest] : ['Go to the podium', () => cmd('startPodium')] });
    if (st === 'standings' && S.rounds.length) {
      const lead = (S.leaders || []).map((i) => S.teams[i] && S.teams[i].name).filter(Boolean), pick = more && S.themes.some((n, i) => n && !S.themesUsed.includes(i));
      return live({ head: [doneHead, more ? `${S.games.length - S.rounds.length} ${S.games.length - S.rounds.length === 1 ? 'game' : 'games'} to go` : 'That was the last game'], title: 'Standings', body: [ranked(S.teams, totals())],
        note: pick ? (lead.length > 1 ? 'It is a tie, so the app picks which captain chooses the next theme.' : `${lead[0]} lead, so their captain picks the next theme.`) : null,
        quiet: [[fix, end]], primary: more ? [pick ? 'Start the theme pick' : 'Start the next game', () => cmd('startRound')] : ['Go to the podium', () => cmd('startPodium')] });
    }
    if (st === 'podium') return podiumScreen();
    return live({ head: ['Host control', ''], title: 'Connected', sub: 'Open the menu to show something on the TV.' });
  }
  const endTest = () => { cmd('endTest'); local = null; menuSub = null; render(true); };

  function themeScreen() {
    const th = S.th, name = (S.leaders || []).map((i) => S.teams[i] && S.teams[i].name).filter(Boolean)[0] || 'The leader', head = ['Next theme', S.inTest ? 'Test' : `Round ${S.rounds.length + 1} of ${S.games.length}`], exit = S.inTest && ['Exit the test', endTest];
    const game = (i) => (S.themeGames || [])[i] || S.themes[i];
    if (th.pick >= 0) return live({ head, title: S.themes[th.pick], sub: `The game is ${game(th.pick)}.`, body: [el('div', { class: 'door' }, hero(symbolFor(game(th.pick))))] });
    if (th.closed) return live({ head, title: `${name} picks next`, sub: 'The curtain is opening on the themes.', body: [allSyms()] });
    return live({ head, title: `${name} is choosing`, sub: 'Or tap a theme to pick for them.',
      body: [el('div', { class: 'themes' }, ...S.themes.map((n, i) => { const used = S.themesUsed.includes(i), src = symbolFor(game(i)); return el('button', { class: used ? 'used' : '', disabled: used ? 'disabled' : null, onclick: sure(`Pick "${n}" for ${name}?`, () => cmd('pickTheme', { i })) }, src ? el('img', { src: PH.thumb(src), alt: '' }) : null, el('span', {}, n)); }))],
      quiet: [[['Pick a random theme', () => cmd('randomTheme')], exit].filter(Boolean)] });
  }
  /* The champions' song: pick it before the reveal, or change it while it plays */
  const SONGS = (window.BAKED || {}).champions || [];
  const champSong = () => SONGS[S.champPick] || SONGS[0];
  const champsOn = () => S.stage === 'podium' && S.podium >= S.teams.length;
  const songButtons = (state) => el('div', { class: 'items' }, ...SONGS.map((x, i) => item(x.title, () => cmd('champPick', { i }), x.by + state(x, i), 'song' + (x === champSong() ? ' gold' : ''))));
  function championSongs() {
    const now = SONGS.indexOf(champSong()), live = champsOn();
    return screen({ eyebrow: 'Podium', title: 'Champions’ song', body: live ? 'Tap a song to play it now.' : 'Tap a song. It starts when the champions are revealed.',
      extra: [songButtons((x, i) => (i !== now ? '' : live ? (S.song ? ' · playing' : ' · stopped') : ' · chosen'))],
      secondary: live && S.song ? 'Stop the music' : null, onSecondary: () => cmd('champSong', { on: 0 }), primary: 'Done', onPrimary: leave });
  }
  function podiumScreen() {
    const n = S.teams.length, step = S.podium, tot = totals(), rank = S.teams.map((t, i) => i).sort((a, b) => tot[b] - tot[a]), pl = PH.places(tot);
    const on = S.ended ? ['Carry on with the games', () => cmd('resumeNight')] : null;
    const song = S.song ? ['Stop the music', () => cmd('champSong', { on: 0 })] : ['Play the song', () => cmd('champSong', { on: 1 })], pick = ['Change song', open('champsongs')];
    if (step > n) return live({ head: ['The night is over', `${S.rounds.length} of ${S.games.length} games played`], title: 'That’s a wrap!', sub: 'Merry Christmas!', body: [ranked(S.teams, tot)], quiet: [[song, pick], [on]].filter((r) => r[0]), primary: ['Show the champions again', () => cmd('champsAgain')] });
    if (step === n) { const t = S.teams[rank[0]]; return live({ head: ['Champions', S.song ? 'Music is playing' : 'Music is off'], title: `${t.name} won!`, sub: 'Let them enjoy it. The confetti keeps falling.', body: [hero(XG.symbolImg(t.symbol, t.color), PH.hex(t))], quiet: [[song, pick]], primary: ['Show the final table', () => cmd('revealNext')] }); }
    // The last screen before the champions: the host picks their song right here.
    if (step === n - 1) return live({ head: ['Final podium', step ? `${ORD[pl[rank[1]] - 1]} place is on the TV` : ''], title: 'Pick the champions’ song', sub: 'It starts when you reveal the champions.',
      body: [songButtons(() => '')], quiet: [[on]].filter((r) => r[0]), primary: ['Reveal the champions', () => cmd('revealNext')] });
    return live({ head: ['Final podium', `${ORD[pl[rank[n - step]] - 1]} place is on the TV`], title: 'Build the suspense', sub: 'Each tap reveals the next team.',
      body: [el('div', { class: 'rows' }, ...rank.map((i, k) => (k >= n - step ? row(S.teams[i], fmtN(tot[i])) : el('div', { class: 'row hid' }, el('em', {}, String(k + 1)), el('div', { class: 'rt' }, el('b', { class: k === n - step - 1 ? 'gold' : '' }, k === n - step - 1 ? 'Next to reveal' : 'Hidden'))))))],
      quiet: [[on]].filter((r) => r[0]), primary: [`Reveal ${ORD[n - step - 1]} place`, () => cmd('revealNext')] });
  }

  function spinPhase() {
    const d = S && S.draw;
    if (!S || S.stage !== 'drawing' || !d) return '';
    if (!d.spin) return 'idle';
    return tvNow() < d.spin.at + d.spin.total ? 'spin' : 'landed';
  }
  let phoneTimers = [];
  function drawScreen() {
    phoneTimers.forEach((t) => { clearTimeout(t); clearInterval(t); }); phoneTimers = [];
    const d = S.draw, again = ['Start the draw', () => cmd('startDraw')];
    if (!d || !Array.isArray(d.queue)) return live({ head: ['Team draw', ''], title: 'Draw teams', sub: 'Start the draw again.', primary: again });
    const name = d.queue[d.idx] || '', phase = spinPhase(), n = S.teams.length, landed = phase === 'landed', last = d.idx >= d.queue.length - 1;
    const imgs = S.teams.map((t) => sym(t));
    const pad = el('button', { class: 'pad ' + phase }, el('div', { class: 'padin' }, ...imgs), el('span', {}, landed ? S.teams[d.spin.team].name : phase === 'idle' ? 'Tap to spin' : ''));
    const face = (i) => { imgs.forEach((im, k) => im.classList.toggle('on', k === i)); pad.style.setProperty('--g', PH.hex(S.teams[i])); };
    if (phase === 'idle') {
      let k = 0; face(0);
      phoneTimers.push(setInterval(() => { k = (k + 1) % n; face(k); }, 450));
      pad.addEventListener('click', () => { XG.unlockAudio(); pad.classList.remove('idle'); pad.lastChild.textContent = ''; cmd('spin'); }, { once: true });
    } else {
      const plan = XG.spinPlan(n, d.spin.team), base = d.spin.at - tvNow();
      if (landed) face(d.spin.team);
      else {
        face(plan.idx[0]);
        plan.times.forEach((t, k) => phoneTimers.push(setTimeout(() => { face(plan.idx[k]); try { XG.sounds.clack(k / plan.times.length); } catch (e) {} }, Math.max(0, base + t))));
        phoneTimers.push(setTimeout(() => { buzz([40, 40, 80]); render(true); }, Math.max(0, base + plan.total + 80)));
      }
    }
    return live({ head: ['Team draw', `Player ${d.idx + 1} of ${d.queue.length}`], title: name, sub: landed ? `plays in the team` : phase === 'spin' ? 'Which team will it be?' : `${XG.isCaptain(name) ? 'Team captain. ' : ''}Hold the phone out to ${name}.`, body: [pad],
      quiet: phase === 'idle' ? [[['Draw the rest', sure('Place all remaining players at once?', () => cmd('drawAll'))], tunes()]] : [],
      primary: landed ? [last ? 'Show the teams' : `Next: ${d.queue[d.idx + 1]}`, () => cmd('nextPlayer')] : null });
  }

  /* ---------------- quiz ---------------- */
  // What the next question is, so the host can say a few words before starting it. Only on this phone.
  const NEXT_LABELS = { choice: 'One right answer', music: 'Song', image: 'Picture', text: 'Type the answer', order: 'Put in order' };
  const nextQuestion = (i) => { const Q = S.quizQs[i]; return Q ? el('div', { class: 'nextup' }, el('small', {}, [`Next: ${Q.multi ? 'Several right answers' : NEXT_LABELS[Q.type]}`, Q.bonus && 'double points'].filter(Boolean).join(' · ')), el('p', { class: Q.q.length > 100 ? 'long' : '' }, Q.q)) : null; };
  function quizScreen() {
    const q = S.quiz; if (!q) return live({ head: gameHead(), title: 'Quiz' });
    const n = S.quizQs.length;
    if (q.phase === 'intro' || q.phase === 'done') return live({ head: gameHead(), title: `${n} questions`, sub: `A right answer is ${CONFIG.quizBase} points plus ${CONFIG.quizPerSecond} for every second left.`, body: [gameHero()], quiet: [[['Edit questions', open('quizlist')]]], next: nextQuestion(0), primary: ['Start question 1', () => cmd('quizNext')] });
    const Q = S.quizQs[q.idx], head = Q.bonus ? 'Bonus question' : `Question ${q.idx + 1} of ${n}`, last = q.idx + 1 >= n;
    const again = (s) => ['Repeat this question', sure(s, () => cmd('quizRepeat'))];
    if (q.phase === 'q') {
      const doing = { text: 'Typing', order: 'Sorting' }[Q.type] || 'Thinking', sent = S.teams.filter((t, i) => q.answers[i]).length;
      const answer = Q.type === 'text' ? secret('Only you see this', el('b', {}, Q.answers[0])) : Q.type === 'order' ? secret('Right order, only you see this', el('b', {}, Q.options.join(', ')))
        : Q.multi ? secret('Right answers, only you see this', el('b', {}, Q.corrects.map((i) => Q.options[i]).join(', '))) : el('div', { class: 'secret one' }, el('i', { class: 'en c' + Q.correct }, 'ABCDEF'[Q.correct]), el('div', {}, el('small', {}, 'Only you see this'), el('b', {}, Q.options[Q.correct])));
      return live({ head: [head, `${sent} of ${S.teams.length} teams answered`], light: 1, body: [(() => { const x = num('0', 'big'); x.id = 'tk'; return x; })(), el('p', { class: 'gold tl', id: 'worth' }), answer, status(S.teams, (t, i) => ({ on: !!q.answers[i], txt: q.answers[i] ? 'Sent' : doing }))],
        tick: (v) => {
          const ms = Math.max(0, q.startAt + q.dur * 1000 - tvNow()), left = Math.min(CONFIG.quizDuration || 20, Math.floor(ms / 1000));
          digits(v.querySelector('#tk'), String(Math.ceil(ms / 1000))); setLit(v.querySelector('.garland'), ms / (q.dur * 1000));
          const w = v.querySelector('#worth'), t = Q.multi ? 'seconds left' : `seconds left · now worth +${(CONFIG.quizBase + Math.round(left * CONFIG.quizPerSecond)) * (Q.bonus ? 2 : 1)}`; if (w.textContent !== t) w.textContent = t;
        },
        quiet: [[['Repeat', sure('Run this question again from the start?', () => cmd('quizRepeat'))], Q.type === 'music' ? ['Replay', () => cmd('quizReplay')] : null, pause].filter(Boolean)], primary: ['Show the answer', () => cmd('quizReveal')] });
    }
    if (q.phase === 'board') return live({ head: ['Points so far', 'They are on the TV'], title: `After question ${q.idx + 1} of ${n}`, body: [ranked(S.teams, S.teams.map((t, i) => q.scores[i] || 0))], quiet: [[pause]], next: nextQuestion(q.idx + 1), primary: [`Start question ${q.idx + 2}`, () => cmd('quizNext')] });
    const ans = Q.type === 'text' ? Q.answers[0] : Q.type === 'order' ? 'The right order' : Q.multi ? Q.corrects.map((i) => Q.options[i]).join(', ') : Q.options[Q.correct], got = S.teams.filter((t, i) => (q.gained[i] || 0) > 0).length, toBoard = CONFIG.quizBoardAfter.includes(q.idx + 1);
    return live({ head: [head, 'The answer is on the TV'], title: ans, sub: `${got} of ${S.teams.length} teams got it`, body: [ranked(S.teams, S.teams.map((t, i) => q.gained[i] || 0), { plus: true, win: false })],
      quiet: [[again('Run this question again? Its points are taken back first.')]], next: last || toBoard ? null : nextQuestion(q.idx + 1), primary: [last ? 'Show the round results' : toBoard ? 'Show the points so far' : 'Next question', () => cmd('quizNext')] });
  }

  /* ---------------- EmojiMedia ---------------- */
  function emojiScreen() {
    const E = S.emoji, n = S.emojiSongs.length, song = S.emojiSongs[E.idx], mult = (song && song.mult) || 1, right = CONFIG.emojiRight * mult, wrong = CONFIG.emojiWrong * mult, head = `Song ${E.idx + 1} of ${n}`;
    const left = () => (E.phase === 'buzzed' ? E.pausedLeft : Math.max(0, E.startAt + E.dur * 1000 - tvNow()));
    if (E.phase === 'intro') return live({ head: gameHead(), title: `${n} songs in emoji`, sub: `The first captain to press gets to answer. Right +${CONFIG.emojiRight}, wrong −${CONFIG.emojiWrong}.`, body: [gameHero()], quiet: [[['Songs', open('emojisongs')], ['Music', open('emusic')]]], primary: ['Start song 1', () => cmd('emojiNext')] });
    if (E.phase === 'play') return live({ head: [head, mult > 1 ? `Points count ${mult} times` : 'Nobody pressed yet'], light: 1, body: [clockNum(), el('p', { class: 'gold tl' }, 'Captains are thinking'), theirAnswer('Only you see this', song && song.title), status(S.teams, (t, i) => ({ on: !E.out.includes(i), txt: E.out.includes(i) ? 'Out' : 'Listening' }))],
      tick: (v) => { setClock(v, left()); setLit(v.querySelector('.garland'), left() / (E.dur * 1000)); }, quiet: [[pause]], primary: ['Nobody knows, show it', () => cmd('emojiGiveUp')] });
    if (E.phase === 'buzzed') { const t = S.teams[E.buzz]; return live({ head: [head, `Clock is paused at ${clock(left())}`], body: [hero(XG.symbolImg(t.symbol, t.color), PH.hex(t), 'short'), el('h1', {}, `${t.name} pressed first`), theirAnswer('They should say', song && song.title), el('p', { class: 'ask' }, 'Did they get it?')], red: [`Wrong −${wrong}`, () => cmd('emojiJudge', { ok: false })], primary: [`Correct +${right}`, () => cmd('emojiJudge', { ok: true })] }); }
    const last = E.idx + 1 >= n, p = String((song && song.title) || '').split(/\s+[–-]\s+/);
    return live({ head: [head, 'The song is playing'], title: p.length > 1 ? p.slice(1).join(' – ') : p[0], sub: p.length > 1 ? p[0] : '', body: [ranked(S.teams, S.teams.map((t, i) => (E.gained || [])[i] || 0), { plus: true, win: false })], note: 'It plays until you stop it or start the next song.',
      quiet: [[['Stop the song', () => cmd('stopSong')]]], primary: [last ? 'Show the round results' : `Start song ${E.idx + 2}`, () => cmd('emojiNext')] });
  }

  /* ---------------- live games ---------------- */
  // Games scored by hand: tap who came where, or type any number.
  function scoreEntry() {
    const PL = [200, 140, 80, 40];
    const rows = S.teams.map((t, i) => {
      const inp = el('input', { type: 'number', inputmode: 'numeric', value: draft[i] == null ? '' : String(draft[i]), placeholder: '0', 'aria-label': `Points for ${t.name}` });
      const chips = S.teams.map((x, k) => el('button', { class: 'chip', onclick: () => { draft[i] = draft[i] === PL[k] ? null : PL[k]; inp.value = draft[i] == null ? '' : draft[i]; buzz(8); paint(); } }, ORD[k]));
      const paint = () => chips.forEach((c, k) => c.classList.toggle('on', draft[i] === PL[k]));
      inp.addEventListener('input', () => { draft[i] = inp.value === '' ? null : parseInt(inp.value, 10) || 0; paint(); });
      inp.addEventListener('focus', () => inp.select()); paint();
      return el('div', { class: 'tcard' }, el('div', { class: 'th' }, sym(t), el('b', {}, t.name), inp), el('div', { class: 'chips' }, ...chips));
    });
    return live({ head: gameHead(), title: 'Who came where?', sub: 'Tap a place, or tap the number and type.', body: [...rows, btn('Back', () => { local = null; render(true); }, 'quiet slim end')],
      primary: ['Save results', () => { const none = S.teams.filter((t, i) => draft[i] == null).map((t) => t.name); if (none.length && !confirm(`No points for ${none.join(', ')}. Save anyway?`)) return; cmd('saveScores', { scores: draft.map((x) => x || 0) }); local = null; render(true); }] });
  }
  function turnsScreen() {
    const T = S.turns;
    if (T.phase === 'intro') return live({ head: gameHead(), title: 'All teams at once', sub: 'You give points whenever a team earns them. The TV updates at once.', body: [gameHero()], primary: ['Start the game', () => cmd('turnNext')] });
    return live({ head: gameHead(), title: 'Give points', sub: XG.points.placeHint(S.teams.length), body: S.teams.map((t, i) => {
      const inp = el('input', { type: 'number', inputmode: 'numeric', value: String(T.pts[i] || 0), 'aria-label': `Points for ${t.name}` });
      inp.addEventListener('change', () => cmd('turnPts', { i, v: parseInt(inp.value, 10) || 0 })); inp.addEventListener('focus', () => inp.select());
      return el('div', { class: 'tcard' }, el('div', { class: 'th' }, sym(t), el('b', {}, t.name), inp), el('div', { class: 'chips' }, ...[-5, -1, 1, 5].map((d) => el('button', { class: 'chip' + (d > 0 ? ' up' : ''), 'aria-label': `${plus(d)} ${t.name}`, onclick: () => cmd('turnPts', { i, d }) }, plus(d)))));
    }), quiet: [[['+5 for every team', () => cmd('turnAll', { d: 5 })], pause]], primary: ['End the game', sure('End the game and show the results?', () => cmd('turnNext'))] });
  }

  /* ---------------- SkaičOK ---------------- */
  function mathScreen() {
    const M = S.math, right = S.teams.map((t, i) => M.correct[i] || 0);
    if (M.phase === 'intro' || M.phase === 'ready') return live({ head: gameHead(), title: 'One minute of sums', sub: 'Every captain gets the same sums on their own phone.', body: [gameHero()], primary: ['Start the minute', () => cmd('mathNext')] });
    if (M.phase === 'play') return live({ head: [S.games[S.round] || '', 'Everyone is solving'], light: 1, body: [clockNum(), el('div', { class: 'rows' }, ...S.teams.map((t, i) => i).sort((a, b) => right[b] - right[a]).map((i) => row(S.teams[i], `${right[i]} right`, { word: 1, on: 1 })))],
      tick: (v) => { const ms = M.startAt + M.dur * 1000 - tvNow(); setClock(v, ms); setLit(v.querySelector('.garland'), ms / (M.dur * 1000)); }, quiet: [[pause]], primary: ['Stop the clock now', sure('Stop the minute early?', () => cmd('mathStop'))] });
    return live({ head: [S.games[S.round] || '', 'Points are on the TV'], title: 'Time is up', body: [ranked(S.teams, right.map((r) => r * CONFIG.mathPts), { plus: true })], primary: ['Show the round results', () => cmd('mathNext')] });
  }

  /* ---------------- Kalėdų eilutė ---------------- */
  const PAL = ['wreath', 'diagonal', 'halfmoon', 'arcs', 'sparkle', 'gift', 'sprigs', 'snowflake'];
  const tileRow = (seq, shown) => el('div', { class: 'tiles n' + seq.length }, ...seq.map((k, i) => el('i', { class: shown != null && i >= shown ? 'dim' : '', style: `background-image:${XG.tileUrl[PAL[k]]}` })));
  function tilesScreen() {
    const T = S.tiles, N = T.seqs.length, name = S.games[S.round] || '', seq = T.seqs[Math.max(0, T.r)], round = `Round ${T.r + 1} of ${N}`;
    if (T.phase === 'intro') return live({ head: gameHead(), title: 'Remember the row', sub: `${N} rounds with ${Math.min(...CONFIG.tilesLens)} to ${Math.max(...CONFIG.tilesLens)} tiles. A full row adds bonus and speed points.`, body: [gameHero()], primary: ['Start round 1', () => cmd('tilesNext')] });
    if (T.phase === 'watch') return live({ head: [name, round], title: 'Tiles are appearing', sub: 'Everyone watches the TV. Nothing to press now.', body: [el('div', { class: 'fill' }, tileRow(seq, T.shown))], quiet: [[['Show them again', () => cmd('tilesAgain')]], [pause]] });
    if (T.phase === 'build') return live({ head: [name, `${T.sent.filter(Boolean).length} of ${S.teams.length} rows sent`], light: 1, body: [clockNum(), el('p', { class: 'tl' }, 'Right order, only you see this'), tileRow(seq), status(S.teams, (t, i) => ({ on: !!T.sent[i], txt: T.sent[i] ? 'Sent' : 'Building' }))],
      tick: (v) => { const ms = T.startAt + T.dur * 1000 - tvNow(); setClock(v, ms); setLit(v.querySelector('.garland'), ms / (T.dur * 1000)); }, quiet: [[['Show again', sure('Show the tiles again? Rows already sent are cleared.', () => cmd('tilesAgain'))], pause]], primary: ['Show the right order', () => cmd('tilesEnd')] });
    const again = ['Repeat this round', sure('Play this round again? Its points are taken back and new tiles come.', () => cmd('tilesRepeat'))], gained = S.teams.map((t, i) => T.gained[i] || 0);
    if (T.phase === 'reveal') { const full = S.teams.filter((t, i) => T.sent[i] && seq.every((v, k) => T.sent[i][k] === v)).length; return live({ head: [name, round], title: full ? `${full === 1 ? '1 team' : full + ' teams'} got the full row` : 'Nobody got the full row', body: [ranked(S.teams, gained, { plus: true, win: false })], quiet: [[again]], primary: [T.r + 1 < N ? 'Show the points' : 'Show the results', () => cmd('tilesNext')] }); }
    const last = T.r + 1 >= N;
    return live({ head: [name, 'Points are on the TV'], title: `After round ${T.r + 1} of ${N}`, body: [ranked(S.teams, T.scores)], quiet: [[again]], primary: [last ? 'Show the round results' : `Start round ${T.r + 2}`, () => cmd('tilesNext')] });
  }

  /* ---------------- timed games ---------------- */
  const tenth = (ms) => `${clock(ms, true)}.${Math.floor(ms / 100) % 10}`;
  let eatMode = 'all';
  function clockScreen() {
    const C = S.clock, eat = C.kind === 'eat', n = S.teams.length, limit = CONFIG.charadesMinutes * 60000, run = () => Math.max(0, tvNow() - C.startAt);
    const bonus = (ms) => Math.max(0, Math.ceil((limit - ms) / 60000)) * CONFIG.charadesPerMinute;
    if (C.phase === 'intro' && eat) {
      const card = (k, imgs, t, s) => el('button', { class: 'choice' + (eatMode === k ? ' on' : ''), onclick: () => { eatMode = k; render(true); } }, el('div', {}, ...imgs), el('b', {}, t), el('span', {}, s));
      return live({ head: gameHead(), title: 'How do you play?', sub: `The fastest team gets ${CONFIG.eatPoints[0]} points, then ${CONFIG.eatPoints.slice(1, n).join(', ')}.`, body: [card('all', S.teams.map((t) => sym(t)), 'All teams at once', 'One clock. Tap Done when a team finishes.'), card('turns', [sym(S.teams[0])], 'One team at a time', 'Each team gets its own clock.')], primary: ['Get ready', () => cmd('clockNext', { mode: eatMode })] });
    }
    if (C.phase === 'intro') return live({ head: gameHead(), title: 'One turn per team', sub: 'You see the task here. Show it to the actor, then start the clock.', body: [gameHero()], quiet: [[['Edit the tasks', open('charades')]]], note: (S.charades || []).length < n ? `Only ${(S.charades || []).length} tasks for ${n} teams. Add one more.` : null, primary: [`First team: ${S.teams[0].name}`, () => cmd('clockNext')] });
    if (C.mode === 'all') return eatTogether(C, run);
    const t = S.teams[C.idx], r = C.res[C.idx], head = [t.name, `Team ${C.idx + 1} of ${n}`], text = !eat && (S.charades || [])[C.idx];
    const task = text ? el('div', { class: 'secret task' }, el('small', {}, 'Their task, keep it hidden'), el('strong', {}, text)) : hero(XG.symbolImg(t.symbol, t.color), PH.hex(t));
    const redo = ['Start again', sure(`Throw away this time and start ${t.name} again?`, () => cmd('clockRedo'))];
    if (C.phase === 'ready') return live({ head, title: `${t.name}, get ready`, sub: 'The clock starts on the TV.', body: [task], quiet: [[eat && !C.res.length ? ['Change how to play', () => cmd('clockBack')] : null, pause].filter(Boolean)], primary: ['Start the clock', () => cmd('clockStart')] });
    if (C.phase === 'run') return live({ head, body: [clockNum(), el('p', { class: 'gold tl', id: 'worth' }), task],
      tick: (v) => { const ms = run(); setClock(v, eat ? ms : limit - ms, eat); v.querySelector('#worth').textContent = eat ? 'Tap Done the moment they finish' : `Now worth +${CONFIG.charadesPoints + bonus(ms)}`; },
      quiet: [[redo, pause]], red: [eat ? 'Did not finish' : 'Did not guess', sure(`${t.name} gets 0 for this game?`, () => cmd('clockStop', { ok: false }))], primary: [eat ? 'Done' : 'Correct answer', () => { cmd('clockStop', { ok: true }); buzz(30); }] });
    const last = C.idx + 1 >= n;
    return live({ head, body: [el('div', { class: 'fill' }, r.ok ? seal() : el('div', { class: 'zero' }, '0'), el('div', { class: 'win fo' }, !r.ok ? '0 points' : eat ? tenth(r.ms) : `+${CONFIG.charadesPoints + bonus(r.ms)} points`), el('p', {}, !r.ok ? (eat ? 'Did not finish' : 'Not guessed') : eat ? 'Finished' : `Guessed in ${clock(r.ms, true)}`))],
      quiet: [[['Tapped by mistake, keep going', () => cmd('clockUndo')]], [redo]], primary: [last ? 'Show the round results' : `Next team: ${S.teams[C.idx + 1].name}`, () => cmd('clockNext')] });
  }
  function eatTogether(C, run) {
    const n = S.teams.length, done = C.res.filter(Boolean).length, name = S.games[S.round] || '', place = (o) => 1 + C.res.filter((p) => p && Math.floor(p.ms / 100) < Math.floor(o.ms / 100)).length;
    if (C.phase === 'ready') return live({ head: gameHead(), title: 'All teams at once', sub: 'Start when everyone has their plate.', body: [allSyms()], quiet: [[['Change', () => cmd('clockBack')], pause]], primary: ['Start the clock', () => cmd('clockStart')] });
    const small = (l, cls, f) => el('button', { class: 'sm ' + cls, onclick: f }, l);
    const finish = () => { if (done < n && !confirm(`${n - done === 1 ? '1 team has' : n - done + ' teams have'} not finished and will get 0. Show the results?`)) return; cmd('clockNext'); };
    return live({ head: [name, done ? `${done} of ${n} finished` : 'Nobody has finished'], body: [clockNum(), el('div', { class: 'rows' }, ...S.teams.map((t, i) => { const o = C.res[i]; return row(t, o ? small('Undo', 'quiet', () => cmd('clockUndo', { i })) : small('Done', 'ivb', () => { cmd('clockStop', { ok: true, i }); buzz(30); }), { sub: o ? `${ORD[place(o) - 1]} · ${tenth(o.ms)}` : null }); }))],
      tick: (v) => setClock(v, C.phase === 'done' ? Math.max(...C.res.map((o) => o.ms)) : run(), true), quiet: C.phase === 'done' ? [] : [[pause], ...(done === n ? [] : [[['Stop, show the results', finish]]])], primary: C.phase === 'done' ? ['Show the results', () => cmd('clockNext')] : null });
  }

  /* ---------------- menu pages ---------------- */
  const endNight = () => { if (confirm(`End the night after ${S.rounds.length} games? The TV goes straight to the podium.`)) { cmd('endNight'); local = null; menuSub = null; render(true); } };
  const adjShown = (i) => (S.rounds.length ? totals()[i] : 0) + (S.rounds.length > S.round ? 0 : (S.adj && S.adj[i]) || 0);
  function paintTotals() { document.querySelectorAll('[data-tot]').forEach((n) => { n.textContent = fmtN(adjShown(Number(n.dataset.tot))); }); }
  function adjustScreen() {
    const saved = S.rounds.length > S.round;
    return screen({ eyebrow: 'Host control', title: 'Fix points', body: saved ? 'The saved round changes at once.' : 'Added to this game when it is saved.',
      extra: S.teams.map((t, i) => el('div', { class: 'tcard' }, el('div', { class: 'th' }, sym(t), el('b', {}, t.name), el('em', { 'data-tot': String(i) }, fmtN(adjShown(i)))),
        el('div', { class: 'chips six' }, ...[-10, -5, -1, 1, 5, 10].map((d) => el('button', { class: 'chip' + (d > 0 ? ' up' : ''), 'aria-label': `${plus(d)} ${t.name}`, onclick: () => cmd('adjustPts', { team: i, d }) }, plus(d)))))),
      primary: 'Done', onPrimary: leave });
  }
  function kickoffEditor() {
    let [h, m] = hhmm(S.kickoff).split(':').map(Number);
    const save = btn('', () => { cmd('setKickoff', { hhmm: `${h}:${String(m).padStart(2, '0')}` }); leave(); }, 'foil');
    const label = () => { save.textContent = `Save ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
    const wheel = (n, get, set) => {
      const w = el('div', { class: 'wheel' }, el('i'), ...Array.from({ length: n }, (_, k) => el('b', { onclick: () => w.scrollTo({ top: k * 72, behavior: 'smooth' }) }, String(k).padStart(2, '0'))), el('i'));
      const mark = () => { const k = Math.max(0, Math.min(n - 1, Math.round(w.scrollTop / 72))); w.querySelectorAll('b').forEach((b, i) => b.classList.toggle('on', i === k)); return k; };
      w.addEventListener('scroll', () => { const k = mark(); if (k !== get()) { set(k); label(); } });
      w.go = (k) => { w.scrollTop = k * 72; mark(); };
      requestAnimationFrame(() => w.go(get()));
      return w;
    };
    const hw = wheel(24, () => h, (v) => { h = v; }), mw = wheel(60, () => m, (v) => { m = v; });
    label();
    const inMin = (min) => btn(`In ${min} min`, () => { const d = new Date(tvNow() + min * 60e3 + 30e3), a = d.getHours(), b = d.getMinutes(); hw.go(a); mw.go(b); h = a; m = b; label(); }, 'quiet');
    const v = screen({ eyebrow: 'Set up', title: 'Start time', body: 'The TV counts down to this time.', extra: [el('div', { class: 'wheels' }, el('div', {}, hw, el('span', {}, 'Hour')), el('div', { class: 'wcol' }, el('u'), el('u')), el('div', {}, mw, el('span', {}, 'Minutes'))), el('div', { class: 'pair' }, inMin(15), inMin(30), inMin(60))] });
    v.append(el('div', { class: 'actions' }, save));
    return v;
  }
  const chev = '<svg viewBox="0 0 12 20"><path d="M2 2l8 8-8 8" fill="none" stroke="#EBCB84" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const item = (label, fn, sub, cls) => el('button', { class: 'item ' + (cls || ''), onclick: fn }, el('div', {}, el('b', {}, label), sub ? el('span', {}, sub) : null), el('i', { html: chev }));
  function quizList() {
    const list = el('div', { class: 'rows drag' });
    const draw = () => list.replaceChildren(...S.quizQs.map((Q, i) => {
      const grip = el('i', { class: 'grip' }), r = el('div', { class: 'qrow' }, el('em', {}, String(i + 1)), el('button', { onclick: () => { qdraft = JSON.parse(JSON.stringify(Q)); qdraftIdx = i; local = 'quizedit'; render(true); } }, el('b', {}, Q.q), el('span', {}, (Q.multi ? 'Several answers' : TYPE_LABELS[Q.type]) + (Q.bonus ? ' · double points' : ''))), grip);
      grip.addEventListener('pointerdown', (e) => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId);
        const kids = [...list.children], y0 = e.clientY + scrollY, box = kids.map((k) => k.getBoundingClientRect()), step = box[i].height + 12, mid = (b) => b.top + b.height / 2; let to = i; r.classList.add('drag');
        const move = (ev) => { const dy = ev.clientY + scrollY - y0; if (ev.clientY < 110) scrollBy(0, -9); else if (ev.clientY > innerHeight - 110) scrollBy(0, 9); r.style.transform = `translateY(${dy}px)`; to = kids.filter((k, j) => k !== r && (j < i ? mid(box[j]) < box[i].top + dy : mid(box[j]) < box[i].bottom + dy)).length; kids.forEach((k, j) => { if (k !== r) k.style.transform = i < j && j <= to ? `translateY(${-step}px)` : to <= j && j < i ? `translateY(${step}px)` : ''; }); };
        const up = () => { grip.removeEventListener('pointermove', move); const l = S.quizQs; for (let k = i; k !== to; k += to > i ? 1 : -1) { const dir = to > i ? 1 : -1; [l[k], l[k + dir]] = [l[k + dir], l[k]]; cmd('quizMove', { i: k, dir }); } draw(); };
        grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up, { once: true }); grip.addEventListener('pointercancel', up, { once: true });
      });
      return r;
    }));
    draw();
    return screen({ eyebrow: `${S.quizQs.length} ${S.quizQs.length === 1 ? 'question' : 'questions'}, saved`, title: 'Quiz questions', body: 'Tap to edit. Drag the dots to change the order.', extra: [list],
      secondary: 'Paste many questions', onSecondary: () => { local = 'quizpaste'; render(true); },
      primary: 'Add a question', onPrimary: () => { qdraft = { type: 'choice', q: '', options: ['', '', '', '', '', ''], correct: 0 }; qdraftIdx = -1; local = 'quizedit'; render(true); } });
  }
  let menuSub = null;
  function menu() {
    const show = (stage) => () => { cmd('goto', { stage }); local = null; menuSub = null; render(true); };
    const sub = (k) => () => { menuSub = k; render(true); scrollTo(0, 0); }; // every list starts at its top
    const run = (c, extra) => () => { cmd(c, extra); local = null; menuSub = null; render(true); };
    const op = (l) => open(l, 'menu');
    const M = S.media, bad = M && M.missing && M.missing.length, mediaLine = !M ? 'Checking the photos and songs…' : bad ? `Photo or song missing in question ${M.missing.join(', ')}` : '✓ All photos and songs are ready';
    let title = 'Menu', items = [];
    if (menuSub === 'setup') { title = 'Set up'; items = [
      item('Start time', op('kickoff'), `Starts at ${hhmm(S.kickoff)}`), item('Players and themes', op('setup'), `${S.players.length} players, ${S.themes.length} themes`), item('Quiz questions', op('quizlist'), `${S.quizQs.length} questions, all saved`),
      item('EmojiMedia songs', op('emojisongs'), `${S.emojiSongs.length} songs`), item('EmojiMedia music', op('emusic'), `${S.emojiSongs.filter((x) => x.aud || songFile(x)).length} of ${S.emojiSongs.length} songs have music`),
      item('Šarados MAX tasks', op('charades'), `${(S.charades || []).length} tasks${(S.charades || []).length < S.teamCount ? ', one per team is needed' : ''}`),
      item('Champions’ song', op('champsongs'), champSong().title)];
    } else if (menuSub === 'backup') { title = 'Backup'; items = [
      item('Copy everything from V1 again', async () => { if (!confirm('Replace the V2 questions, songs, names and points with the ones in V1? V1 itself is not changed.')) return; await copyV1(await hdb, true); cmd('importV1'); alert('Copied from V1.'); location.reload(); }, 'Questions, songs, names and points'),
      item('Download a backup file', op('backupfile'), 'Works with the TV off too'),
item('Restore from a file', restoreFile, 'Choose all parts together'),
      item('Restore the copy on this phone', () => { const pc = phoneCopy(); if (!pc) return alert('No copy on this phone yet.'); if (confirm(`Restore ${pc.quizQs.length} questions saved on this phone?`)) { restoreTv(pc); alert('Restored.'); } }, phoneCopy() ? `${phoneCopy().quizQs.length} questions saved here` : 'No copy yet'),
      item('Online backup', op('ghsetup'), ghCfg() ? localStorage.getItem('xg2-gh-last') || 'On' : 'Not set up'),
      ghCfg() ? item('Restore the online backup', async () => { const d = await ghPull(); if (!d || !d.quizQs) return alert('Could not read the online backup.'); if (confirm(`Restore ${d.quizQs.length} questions from the online backup?`)) { restoreTv(d); alert('Restored.'); } }) : null];
    } else if (menuSub === 'test') { title = 'Test one part';
      const teams = S.teams.length ? 'the current teams' : 'quick test teams';
      items = [item('Theme pick', sure(`Test only the theme pick with ${teams}? Your night is saved and comes back after the test.`, run('testThemes')), 'Curtain, themes, the pick and the game reveal', 'gold'), ...[CONFIG.quizName, ...(S.themeGames || []), ...(S.games || [])].filter((n, i, a) => n && a.indexOf(n) === i).map((n) => item(n, sure(`Start "${n}" on its own with ${teams}? Your night is saved and comes back after the test.`, run('testGame', { name: n }))))];
    } else if (menuSub === 'tv') { title = 'Show on the TV'; items = [item('Countdown', show('countdown')), item('Player names', show('roster')), S.teams.length && item('Teams', show('teams')), S.teams.length && item('Captain codes', show('captains')), S.round >= 0 && item('Name of the current game', show('intro')), S.rounds.length && item('Last round results', show('results')), S.rounds.length && item('Overall standings', show('standings')), S.rounds.length && item('Champions', show('final'))];
    } else if (menuSub === 'careful') { title = 'Careful'; items = [!S.inTest && S.stage !== 'podium' && S.rounds.length && S.rounds.length < S.games.length && item('End the night now', endNight, 'Goes straight to the podium'), S.rounds.length && item('Remove the last saved round', sure('Remove the last saved round?', run('undoRound')), `${S.rounds[S.rounds.length - 1].game}`), item('Reset the whole night', sure('Reset the whole night? Teams and scores are deleted. Questions and names stay.', run('reset')), 'Deletes teams and scores', 'warn')];
    } else {
      const fx = S.fx === 'low' ? 'Light' : S.fx === 'full' ? 'Full' : 'Automatic';
      items = [S.inTest && item('Exit the test', endTest, 'Your night comes back', 'gold'),
        S.teams.length && item(S.codes ? 'Hide captain codes' : 'Show captain codes', run(S.codes ? 'hideCodes' : 'showCodes'), S.codes ? 'The game continues' : 'Pauses the game'), S.teams.length && item('Captain codes on this phone', op('links')),
        S.teams.length && item('Add or take points', op('adjust'), 'Someone cheated? Fix it here'), item('Points for each game', op('points'), 'Change what every game is worth'),
        item(`Language: ${S.lang === 'en' ? 'English' : 'Lietuvių'}`, () => { cmd('setLang', { l: S.lang === 'en' ? 'lt' : 'en' }); setTimeout(() => { if (local === 'menu') render(true); }, 400); }, `Tap to switch the TV to ${S.lang === 'en' ? 'Lithuanian' : 'English'}`),
        item(`TV effects: ${fx}`, () => { cmd('setFx', { v: S.fx === 'low' ? 'full' : S.fx === 'full' ? 'auto' : 'low' }); setTimeout(() => { if (local === 'menu') render(true); }, 400); }, S.lite ? 'Light now: no snow, no swinging' : 'Choose Light if the TV is slow'),
        item('Show on the TV', sub('tv')), item('Test the themes or one game', sub('test')), item('Set up', sub('setup'), bad ? mediaLine : null, bad ? 'warn' : ''), item('Backup', sub('backup'), mediaLine), item('Careful', sub('careful'), null, 'warn')];
    }
    return screen({ eyebrow: menuSub ? 'Menu' : 'Host control', title, extra: [el('div', { class: 'items' }, ...items.filter(Boolean))], secondary: 'Close', onSecondary: () => { if (menuSub) menuSub = null; else local = null; render(true); } });
  }

  function restoreFile() {
    const f = document.createElement('input'); f.type = 'file'; f.multiple = true; f.accept = '.json,.txt,application/json,text/plain';
    f.onchange = async () => {
      const r = XGBackup.join(await XGBackup.read(f.files));
      if (!r) return alert('That file is not a backup.');
      const gap = r.missing.length ? ` Part ${r.missing.join(', ')} of the backup is not chosen, so something will be missing.` : '';
      if (!r.data) { learnAssets([], r.audio); lastNeed = ''; answerNeeds(); alert('The songs are on this phone now. The TV gets the ones it needs.' + gap); return; }
      if (confirm('Replace the questions with this backup?' + gap)) { restoreTv(r.data); alert('Restored.'); }
    };
    f.click();
  }
  // What the TV last told this phone, plus the songs kept here. Never the built-in sample questions of an empty TV.
  function backupFile() {
    const box = el('div', {}, el('p', { class: 'sub' }, 'Getting the files ready…'));
    const live = S.qsDefault || !S.quizQs.length ? null : { quizQs: S.quizQs, players: S.players, games: S.inTest ? undefined : S.games, charades: S.charades, charadesRev: S.charadesRev, pts: S.pts || {}, emojiSongs: S.emojiSongs, songsRev: S.songsRev, themes: S.themes, themeGames: S.themeGames, teamCount: S.teamCount, audio: Object.assign({}, audCache) };
    XGBackup.panel(live).then((p) => box.replaceChildren(p));
    return screen({ eyebrow: 'Backup', title: 'Save your quiz', body: 'The files are made on this phone. Send them to Claude to keep them safe.', extra: [box], secondary: 'Close', onSecondary: leave });
  }

  function ghSetup() {
    const c = ghCfg() || {};
    const repo = el('input', { class: 'qin', placeholder: 'your-name/christmas-games-backup', value: c.repo || '', autocapitalize: 'off', autocomplete: 'off' });
    const tok = el('input', { class: 'qin', placeholder: 'Token (starts with github_pat_)', value: c.token || '', type: 'password', autocapitalize: 'off', autocomplete: 'off' });
    const st = el('div', { class: 'info' }, localStorage.getItem('xg2-gh-last') || 'Not saved online yet.');
    return screen({ center: false, eyebrow: 'Backup', title: 'Online backup',
      body: 'Questions, songs and names are saved to your private GitHub repo after every change.',
      extra: [el('label', { class: 'lbl' }, 'Private repo (owner/name)'), repo, el('label', { class: 'lbl' }, 'Access token (stays on this phone)'), tok, st],
      primary: 'Save and test', onPrimary: async () => {
        const r = repo.value.trim().replace(/^https?:\/\/github.com\//, '').replace(/\/$/, ''), t = tok.value.trim();
        if (!/^[\w.-]+\/[\w.-]+$/.test(r) || !t) return alert('Enter the repo as owner/name and paste the token.');
        localStorage.setItem(GH, JSON.stringify({ repo: r, token: t }));
        st.textContent = 'Testing…';
        try {
          const g = await fetch(`https://api.github.com/repos/${r}`, { headers: ghHeaders({ token: t }) });
          if (!g.ok) throw new Error('repo ' + g.status);
          const j = await g.json();
          if (!j.private) { st.textContent = 'This repo is public. Make it private first.'; localStorage.removeItem(GH); return; }
          if (!(j.permissions && j.permissions.push)) throw new Error('token cannot write');
        } catch (e) { st.textContent = 'Could not use that repo or token: ' + e.message; return; }
        st.textContent = 'Connected. Saving the full backup…';
        cmd('backupReq', { auto: true, force: true });
        setTimeout(() => { st.textContent = localStorage.getItem('xg2-gh-last') || 'Saving…'; }, 6000 + 4000);
      },
      secondary: 'Back', onSecondary: () => { local = 'menu'; render(true); } });
  }

  /* ---------- quiz: paste many questions ---------- */
  function parseQuestions(text) {
    const out = [];
    text.split(/\n\s*\n/).forEach((blk) => {
      const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) return;
      let q = lines.shift(), bonus = false, order = false;
      if (/^bonus:/i.test(q)) { bonus = true; q = q.replace(/^bonus:\s*/i, ''); }
      if (/^order:/i.test(q)) { order = true; q = q.replace(/^order:\s*/i, ''); }
      if (/^answers?:/i.test(lines[0])) { out.push({ type: 'text', q, bonus, answers: lines[0].replace(/^answers?:\s*/i, '').split('|').map((x) => x.trim()).filter(Boolean) }); return; }
      const opts = lines.slice(0, 6).map((l) => l.replace(/^(\*?\s*)[A-Fa-f][).]\s+/, '$1'));
      if (order) { out.push({ type: 'order', q, bonus, options: opts.map((o) => o.replace(/^\*\s*/, '')), correct: 0 }); return; }
      const corr = []; const clean = opts.map((o, i) => { if (o.startsWith('*')) { corr.push(i); return o.slice(1).trim(); } return o; });
      if (!corr.length) return;
      const it = { type: 'choice', q, bonus, options: clean, correct: corr[0] };
      if (corr.length > 1) { it.multi = true; it.corrects = corr; }
      out.push(it);
    });
    return out;
  }
  function quizPaste() {
    const ta = el('textarea', { style: 'min-height:320px', placeholder: 'Which country started the Christmas tree tradition?\nGermany *\nFrance\nItaly\n\nbonus: Surname of the miser in A Christmas Carol?\nanswer: Scrooge\n\norder: Put in order\nFirst\nSecond\nThird' });
    const info = el('div', { class: 'info' }, 'One question per block, blocks separated by an empty line. Put * after the right answer (or before it). Several * means several right answers. Start the first line with "bonus:" or "order:" when needed. For typed questions write "answer: one | another".');
    return screen({ center: false, eyebrow: 'Quiz', title: 'Paste questions', extra: [info, ta],
      primary: 'Import', onPrimary: () => {
        const items = parseQuestions(ta.value.replace(/\s\*\s*$/gm, (m) => ' *').replace(/^(.*\S)\s*\*$/gm, '*$1'));
        if (!items.length) return alert('No questions found. Check the format above.');
        items.forEach((it) => { S.quizQs.push(it); cmd('quizSet', { i: -1, item: it }); });
        alert(`${items.length} questions added.`); local = 'quizlist'; render(true);
      },
      secondary: 'Back', onSecondary: () => { local = 'quizlist'; render(true); } });
  }

  /* ---------- quiz: question editor ---------- */
  let qdraft = null, qdraftIdx = -1;
  const TYPE_LABELS = { choice: 'Simple', music: 'Music', image: 'Image', text: 'Typed', order: 'Order' };
  // Cut a clip out of any audio file: mono, 22 kHz, 16-bit WAV (about 44 KB per second).
  async function clipAudio(file, start, len) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const src = await ac.decodeAudioData(await file.arrayBuffer());
    ac.close && ac.close();
    start = Math.max(0, Math.min(start, Math.max(0, src.duration - 1)));
    if (!len) len = Math.min(360, src.duration - start); // 0 = the whole song (up to 6 min)
    len = Math.min(len, src.duration - start);
    const rate = len > 120 ? 16000 : 22050;
    const off = new OfflineAudioContext(1, Math.max(1, Math.floor(len * rate)), rate);
    const node = off.createBufferSource(); node.buffer = src; node.connect(off.destination); node.start(0, start, len);
    const out = (await off.startRendering()).getChannelData(0);
    const fade = Math.floor(rate * 0.05);
    const buf = new ArrayBuffer(44 + out.length * 2); const v = new DataView(buf);
    const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + out.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, out.length * 2, true);
    for (let i = 0; i < out.length; i++) { let x = out[i]; if (i < fade) x *= i / fade; else if (i > out.length - fade) x *= (out.length - i) / fade; v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true); }
    return buf;
  }
  function compressImage(file, cb) {
    const r = new FileReader();
    r.onload = () => {
      const im = new Image();
      im.onload = () => {
        const sc = Math.min(1, 720 / Math.max(im.width, im.height));
        const c = document.createElement('canvas'); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/jpeg', 0.72));
      };
      im.onerror = () => cb(null);
      im.src = r.result;
    };
    r.readAsDataURL(file);
  }
  function quizEdit() {
    const d = qdraft;
    const redraw = () => render(true);
    const types = el('div', { class: 'seg', style: 'margin-top:16px;flex-wrap:wrap' }, ...Object.entries(TYPE_LABELS).map(([k, l]) => el('button', { class: d.type === k ? 'on' : '', onclick: () => {
      d.type = k;
      if (k === 'text') { d.answers = d.answers || ['']; } else { d.options = d.options && d.options.length ? d.options : ['', '', '', '', '', '']; while (d.options.length < 6) d.options.push(''); d.correct = d.correct || 0; }
      if (k === 'music') d.tune = d.tune || 'silent';
      redraw();
    } }, l)));
    const qa = el('textarea', { style: 'min-height:96px', placeholder: 'The question' }); qa.value = d.q || '';
    qa.addEventListener('input', () => { d.q = qa.value; });
    const parts = [types, el('label', { class: 'lbl' }, 'Question'), qa];
    if (d.type === 'text') {
      const aa = el('textarea', { style: 'min-height:90px', placeholder: 'One accepted answer per line' }); aa.value = (d.answers || []).join('\n');
      aa.addEventListener('input', () => { d.answers = aa.value.split('\n'); });
      parts.push(el('label', { class: 'lbl' }, 'Accepted answers (capitals and accents are ignored)'), aa);
    } else {
      if (d.type !== 'order') parts.push(el('label', { class: 'qcheck' }, el('input', { type: 'checkbox', checked: d.multi ? 'checked' : null, onchange: (e) => { d.multi = e.target.checked; d.corrects = [d.correct || 0]; redraw(); } }), 'Several answers are correct'));
      parts.push(el('label', { class: 'lbl' }, d.type === 'order' ? 'Type the items in the CORRECT order. Teams see them shuffled' : d.multi ? 'Answers. Tap every letter that is right' : 'Answers. Tap the letter of the right one'));
      for (let k = 0; k < 6; k++) {
        const inp = el('input', { class: 'qin', placeholder: `Answer ${'ABCDEF'[k]}`, value: (d.options || [])[k] || '' });
        inp.addEventListener('input', () => { d.options[k] = inp.value; });
        parts.push(el('div', { class: 'qopt-row' }, d.type === 'order' ? el('div', { class: 'qpick on', style: 'pointer-events:none' }, String(k + 1)) : el('button', { class: 'qpick' + ((d.multi ? (d.corrects || [d.correct]).includes(k) : d.correct === k) ? ' on' : ''), onclick: () => { if (d.multi) { const c = new Set(d.corrects || [d.correct]); if (c.has(k)) c.delete(k); else c.add(k); d.corrects = [...c]; d.correct = d.corrects[0] == null ? 0 : d.corrects[0]; } else d.correct = k; redraw(); } }, 'ABCDEF'[k]), inp));
      }
    }
    if (d.type === 'image') {
      const file = el('input', { type: 'file', accept: 'image/*', style: 'display:none' });
      file.addEventListener('change', () => { if (file.files[0]) compressImage(file.files[0], (url) => { if (url) { d.img = url; redraw(); } else alert('That image could not be read.'); }); });
      parts.push(el('label', { class: 'lbl' }, 'Picture'), d.img ? el('img', { src: d.img, class: 'qpreview', alt: '' }) : null,
        el('button', { class: 'btn quiet', onclick: () => file.click() }, d.img ? 'Choose another picture' : 'Choose a picture'), file);
    }
    if (d.type === 'music') {
      const sel = el('select', { class: 'qin' }, ...XG.TUNE_LIST.map(([k, n]) => el('option', { value: k, selected: d.tune === k ? 'selected' : null }, n)));
      sel.addEventListener('change', () => { d.tune = sel.value; });
      parts.push(el('label', { class: 'lbl' }, 'Built-in melody'), sel);
      const info = el('div', { class: 'info' }, d.aud ? 'Your song is saved for this question.' : 'No song uploaded yet.');
      const file = el('input', { type: 'file', accept: 'audio/*', style: 'display:none' });
      const startIn = el('input', { class: 'qin', type: 'number', min: '0', value: String(d.start || 0), style: 'max-width:120px' });
      const lenSel = el('select', { class: 'qin', style: 'max-width:140px' }, ...[[0, 'Whole song'], [10, '10 s'], [20, '20 s'], [30, '30 s']].map(([n, l]) => el('option', { value: n, selected: (d.len === undefined ? 0 : d.len) === n ? 'selected' : null }, l)));
      file.addEventListener('change', async () => {
        const f = file.files[0]; if (!f) return;
        info.textContent = 'Preparing the clip…';
        try {
          const buf = await clipAudio(f, Number(startIn.value) || 0, Number(lenSel.value) || 0);
          d._buf = buf; d.aud = d.aud && d._buf ? d.aud : null; d.audNew = true; d.start = Number(startIn.value) || 0; d.len = Number(lenSel.value) || 0;
          const secs = Math.round((buf.byteLength - 44) / (new DataView(buf).getUint32(28, true))); info.textContent = `Ready: ${f.name}, ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} long (${d.len ? d.len + ' s clip' : 'whole song'}). Save the question to keep it.`;
          const u = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })); const a = new Audio(u); a.play().catch(() => {}); setTimeout(() => a.pause(), 3000);
        } catch (err) { info.textContent = 'That file could not be read. Try an mp3, m4a or wav.'; }
      });
      parts.push(el('label', { class: 'lbl' }, 'Your own song'), el('div', { style: 'display:flex;gap:12px;align-items:center' }, el('span', { class: 'info' }, 'Start at (s)'), startIn, lenSel),
        el('button', { class: 'btn quiet', onclick: () => file.click() }, d.aud || d._buf ? 'Choose another song' : 'Choose a song'), file, info);
    }
    const bonus = el('label', { class: 'qcheck' }, el('input', { type: 'checkbox', checked: d.bonus ? 'checked' : null, onchange: (e) => { d.bonus = e.target.checked; } }), 'Bonus question: double points');
    parts.push(bonus);
    return screen({
      center: false, eyebrow: qdraftIdx < 0 ? 'New question' : `Question ${qdraftIdx + 1}`, title: qdraftIdx < 0 ? 'Add a question' : 'Edit question', extra: parts,
      primary: 'Save question', onPrimary: () => {
        const item = { type: d.type, q: (d.q || '').trim(), bonus: !!d.bonus };
        if (!item.q) return alert('Type the question first.');
        if (d.type === 'text') {
          item.answers = (d.answers || []).map((x) => x.trim()).filter(Boolean);
          if (!item.answers.length) return alert('Add at least one accepted answer.');
        } else {
          const opts = (d.options || []).map((x) => (x || '').trim());
          const keep = opts.map((x, i) => i).filter((i) => opts[i]);
          if (keep.length < 2) return alert('Add at least two answers.');
          if (d.type === 'order') {
            if (keep.length < 2) return alert('Add at least two items.');
            item.options = keep.map((i) => opts[i]); item.correct = 0;
          } else if (!d.multi && !opts[d.correct]) return alert('Tap the letter of the right answer.');
          if (d.type === 'order') { /* saved above */ } else if (d.multi) {
            const cs = (d.corrects || []).filter((i) => opts[i]).map((i) => keep.indexOf(i));
            if (!cs.length) return alert('Tap the letters of the right answers.');
            item.multi = true; item.corrects = cs; item.correct = cs[0]; item.options = keep.map((i) => opts[i]);
          } else { item.options = keep.map((i) => opts[i]); item.correct = keep.indexOf(d.correct); }
        }
        if (d.type === 'image') { if (!d.img) return alert('Choose a picture.'); item.img = d.img; }
        if (d.type === 'music') {
          item.tune = d.tune || 'silent';
          if (d._buf) { const id = Math.random().toString(36).slice(2, 12).padEnd(8, 'x'); learnAssets([], { [id]: bufB64(d._buf) }); queueUpload(id, d._buf, null); item.aud = id; }
          else if (d.aud) item.aud = d.aud;
        }
        if (qdraftIdx < 0) S.quizQs.push(item); else S.quizQs[qdraftIdx] = item;
        cmd('quizSet', { i: qdraftIdx, item }); local = 'quizlist'; render(true);
      },
      secondary: qdraftIdx < 0 ? 'Back' : 'Delete this question',
      onClose: () => { local = 'quizlist'; render(true); },
      onSecondary: () => { if (qdraftIdx < 0) { local = 'quizlist'; render(true); } else if (confirm('Delete this question?')) { S.quizQs.splice(qdraftIdx, 1); cmd('quizDel', { i: qdraftIdx }); local = 'quizlist'; render(true); } },
    });
  }
  function emojiEditor() {
    const ta = el('textarea', { spellcheck: 'false', style: 'min-height:340px' });
    ta.value = S.emojiSongs.map((s) => s.emoji + '\n= ' + s.title + (s.mult > 1 ? ' x' + s.mult : '') + (s.pairs && s.pairs.length ? '\n' + s.pairs.map((l) => '> ' + l.map((p) => (p[0] === p[1] ? p[0] : p[0] + ' ' + p[1])).join(' | ')).join('\n') : s.lyrics ? '\n' + s.lyrics.split('\n').map((l) => '> ' + l).join('\n') : '')).join('\n\n');
    return screen({
      center: false, eyebrow: 'EmojiMedia', title: 'Songs',
      body: 'One song per block, blocks separated by an empty line. The emoji lines first, then a line starting with = and the answer. Add x2 or x3 at the end of that line for multiplied points. Optional: lyrics on lines starting with >. Pair each emoji with its word like  > 🔥 Sušildyk | 🌚 tamsią  (one lyric line per > line).',
      extra: [ta],
      primary: 'Save songs', onPrimary: () => {
        const songs = ta.value.split(/\n\s*\n/).map((b) => { const all = b.split('\n').map((x) => x.trim()).filter(Boolean); const ly = all.filter((x) => x.startsWith('>')).map((x) => x.replace(/^>\s*/, '')); const isPair = (x) => x.includes('|') || /^[\p{Extended_Pictographic}(＆]/u.test(x); const pairs = ly.every(isPair) && ly.length ? ly.map((x) => x.split('|').map((s) => s.trim()).filter(Boolean).map((s) => { const i = s.search(/\s/); return i < 0 ? [s, s] : [s.slice(0, i), s.slice(i + 1).trim()]; })) : []; const lyrics = pairs.length ? pairs.map((l) => l.map((p) => p[1]).join(' ')).join('\n') : ly.join('\n'); const lines = all.filter((x) => !x.startsWith('>')); const ti = lines.findIndex((x) => x.startsWith('=')); if (ti < 0) return null; let t = lines[ti].replace(/^=\s*/, ''); let mult = 1; const mm = t.match(/\s+[x×](\d)$/i); if (mm) { mult = +mm[1]; t = t.slice(0, mm.index); } return { emoji: lines.filter((x, i) => i !== ti).join('\n'), title: t, lyrics, pairs, mult }; }).filter(Boolean);
        cmd('setEmojiSongs', { songs }); leave();
      },
      secondary: 'Cancel', onSecondary: () => { leave(); },
    });
  }

  function charadesEditor() {
    const ta = el('textarea', { spellcheck: 'false', style: 'min-height:260px' });
    ta.value = (S.charades || []).join('\n');
    return screen({
      center: false, eyebrow: CONFIG.charadesName, title: 'Tasks',
      body: 'One task per line. The first line is for the first team, the second for the second, and so on. The TV shows it after their turn.',
      extra: [ta],
      primary: 'Save tasks', onPrimary: () => { cmd('setCharades', { list: ta.value.split('\n').map((x) => x.trim()).filter(Boolean) }); leave(); },
      secondary: 'Cancel', onSecondary: () => { leave(); },
    });
  }

  const songFile = (x) => (x && !x.muted && ((window.BAKED || {}).music || {})[x.title]) || null;
  const startOf = (x) => (x.from != null ? x.from : songFile(x) ? songFile(x).from : 0);
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  let musicIdx = 0, preview = null;
  const stopPreview = () => { if (preview) { preview.pause(); preview = null; } };
  function musicList() {
    const list = el('div', { class: 'list' });
    S.emojiSongs.forEach((x, i) => { const up = [...uploads.values()].find((u) => u.song && u.song.i === i); list.append(el('button', { onclick: () => { musicIdx = i; local = 'emusicedit'; render(true); } },
      up ? `⏳  ${x.title}  (sending…)` : `${x.aud || songFile(x) ? '♪' : '+'}  ${x.title}${x.aud || songFile(x) ? `  (from ${mmss(startOf(x))})` : ''}`)); });
    return screen({ center: false, eyebrow: 'EmojiMedia', title: 'Music', body: 'The song plays on the TV when the answer is shown, until the next song starts. Tap a song to add its music.', extra: [list],
      secondary: 'Back', onSecondary: leave });
  }
  function musicEdit() {
    const x = S.emojiSongs[musicIdx];
    if (!x) return musicList();
    let buf = null;
    const info = el('div', { class: 'info' }, x.aud ? 'A song is saved.' : songFile(x) ? 'This song is built into the app.' : 'No song yet.');
    const file = el('input', { type: 'file', accept: 'audio/*', style: 'display:none' });
    const from = el('input', { class: 'qin', type: 'number', min: '0', inputmode: 'numeric', value: String(startOf(x)), style: 'max-width:120px' });
    const at = () => Math.max(0, Number(from.value) || 0);
    const hint = el('span', { class: 'info' }, `= ${mmss(at())}`);
    from.addEventListener('input', () => { hint.textContent = `= ${mmss(at())}`; });
    file.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return;
      stopPreview(); info.textContent = 'Preparing the song…';
      try {
        buf = await clipAudio(f, 0, 0);
        const secs = Math.round((buf.byteLength - 44) / new DataView(buf).getUint32(28, true));
        info.textContent = `Ready: ${f.name}, ${mmss(secs)} long. Save to keep it.`;
      } catch (e) { info.textContent = 'That file could not be read. Try an mp3, m4a or wav.'; }
    });
    const listen = () => {
      stopPreview();
      const bytes = buf || (x.aud && audCache[x.aud] && Uint8Array.from(atob(audCache[x.aud]), (c) => c.charCodeAt(0)));
      const file_ = !bytes && songFile(x);
      if (!bytes && !file_) return alert(x.aud ? 'This phone has no copy of the song. Choose it again to listen here.' : 'Choose a song first.');
      const a = new Audio(bytes ? URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })) : file_.file);
      a.addEventListener('loadedmetadata', () => { if (at() >= a.duration) return alert(`The song is only ${mmss(a.duration)} long.`); a.currentTime = at(); }, { once: true });
      a.play().catch(() => {}); // inside the tap, so the phone allows the sound
      preview = a;
    };
    const ghost = (label, f) => el('button', { class: 'btn quiet', onclick: f }, label);
    return screen({ center: false, eyebrow: `Song ${musicIdx + 1}`, title: x.title, extra: [
      ghost(x.aud || songFile(x) ? 'Choose another song' : 'Choose a song', () => file.click()), file, info,
      el('label', { class: 'lbl' }, 'Start from second'), el('div', { style: 'display:flex;gap:12px;align-items:center' }, from, hint),
      ghost('▶  Listen from there', listen), ghost('■  Stop', stopPreview),
      x.aud || songFile(x) ? ghost('Remove the song', () => { if (!confirm('Remove this song?')) return; stopPreview(); uploads.forEach((u, k) => { if (u.song && u.song.i === musicIdx) { uploads.delete(k); pend((s) => s.delete('pend:' + k)); } }); banner(); delete x.aud; x.muted = true; const pm = phoneMusic(); delete pm[x.title]; setPhoneMusic(pm); cmd('emojiMusic', { i: musicIdx, aud: null }); local = 'emusic'; render(true); }) : null,
    ],
      primary: 'Save', onPrimary: () => {
        stopPreview();
        let aud = x.aud;
        if (buf) { aud = Math.random().toString(36).slice(2, 12).padEnd(8, 'x'); learnAssets([], { [aud]: bufB64(buf) }); queueUpload(aud, buf, { i: musicIdx, from: at() }); }
        if (!aud && !songFile(x)) return alert('Choose a song first.');
        x.aud = aud; x.from = at();
        if (uploads.has(aud)) uploads.get(aud).song = { i: musicIdx, from: x.from }; else cmd('emojiMusic', { i: musicIdx, aud, from: x.from });
        local = 'emusic'; render(true);
      },
      secondary: 'Back', onSecondary: () => { stopPreview(); local = 'emusic'; render(true); } });
  }

  function setupEditor() {
    const pl = el('textarea', { spellcheck: 'false' }); pl.value = S.players.join('\n');
    const gm = el('textarea', { spellcheck: 'false' }); gm.value = S.games.join('\n');
    const th = el('textarea', { spellcheck: 'false' }); th.value = (S.themes || []).map((n, i) => n + ' | ' + ((S.themeGames || [])[i] || n)).join('\n');
    return screen({
      center: false, eyebrow: 'Set up', title: 'Players and themes',
      body: 'The quiz is always first. After it, the leading team picks a theme and that theme\'s game is played.',
      extra: [el('label', { class: 'lbl' }, 'Players'), pl, el('label', { class: 'lbl' }, 'Themes, one per line: Theme | Game name'), th],
      primary: 'Save', onPrimary: () => {
        cmd('setPlayers', { players: pl.value.split('\n') });
        cmd('setThemes', { themes: th.value.split('\n') });
        leave();
      },
      secondary: 'Cancel', onSecondary: () => { leave(); },
    });
  }

  /* One screen with every game's scoring: what counts, the most a team can get, and editable values. */
  let ptsDraft = null;
  function pointsEditor() {
    const d = ptsDraft || (ptsDraft = XG.points.values());
    const quizMax = () => (S.quizQs || []).reduce((sum, q) => sum + (q.multi ? (q.corrects || []).length * d.multiRight : d.quizBase + Math.round((CONFIG.quizDuration || 20) * d.quizPerSecond)) * (q.bonus ? 2 : 1), 0);
    const emojiMax = () => (S.emojiSongs || []).reduce((sum, x) => sum + d.emojiRight * (Number(x.mult) > 1 ? Number(x.mult) : 1), 0);
    const lens = CONFIG.tilesLens || [];
    const tilesMax = () => lens.reduce((sum, n) => sum + n * d.tilesPoints + (d['tb' + n] || 0) + Math.round(((CONFIG.tilesDur || 30) - 1) * d.tilesPerSecond), 0);
    const hand = 'You give them. ' + XG.points.placeHint(S.teams.length) + '.';
    const games = [
      [CONFIG.quizName, quizMax, 'Faster answers earn more. The bonus question counts double.', [['Right answer', 'quizBase'], ['Per second left', 'quizPerSecond'], ['Multi: each right', 'multiRight'], ['Multi: wrong takes off', 'multiWrong']]],
      ['Twerk IT OUT', null, hand],
      ['Pita Beer Pong\'as', null, hand],
      [CONFIG.emojiName, emojiMax, 'Some songs count 2 or 3 times.', [['Right answer', 'emojiRight'], ['Wrong takes off', 'emojiWrong']]],
      [CONFIG.turnsName, null, hand],
      [CONFIG.mathName, () => (CONFIG.mathQs || []).length * d.mathPts, `${CONFIG.mathDuration || 60} seconds. Max means all ${(CONFIG.mathQs || []).length} solved.`, [['Each right answer', 'mathPts']]],
      [CONFIG.tilesName, tilesMax, `Rounds of ${lens.join(', ')} tiles. A full row adds a bonus and speed points.`, [['Each right tile', 'tilesPoints'], ['Full row, per second left', 'tilesPerSecond']].concat([...new Set(lens)].filter((n) => ('tb' + n) in d).map((n) => [`Full row of ${n}`, 'tb' + n]))],
      [CONFIG.charadesName, () => d.charadesPoints + CONFIG.charadesMinutes * d.charadesPerMinute, `${CONFIG.charadesMinutes} minutes per team. Not guessed gets 0.`, [['Guessed', 'charadesPoints'], ['Per minute left', 'charadesPerMinute']]],
      [CONFIG.eatName, () => Math.max(d.eat1, d.eat2, d.eat3, d.eat4), 'By finishing time. Unfinished gets 0.', [['1st place', 'eat1'], ['2nd place', 'eat2'], ['3rd place', 'eat3'], ['4th place', 'eat4']]],
    ];
    const cards = [];
    const maxes = [];
    games.forEach(([name, max, how, fields]) => {
      const m = el('div', { class: 'pmax' });
      const paint = () => { m.textContent = max ? `Max ${Math.round(max())}` : 'No limit'; };
      paint(); maxes.push(paint);
      const card = el('div', { class: 'tcard pcard' }, el('div', { class: 'phead' }, el('div', { class: 'pgame' }, name), m), el('div', { class: 'phow' }, how));
      (fields || []).forEach(([label, k]) => {
        const input = el('input', { class: 'pin', type: 'number', inputmode: 'decimal', min: '0', max: '999', step: /PerSecond/.test(k) ? '0.5' : '1', value: String(d[k]), 'aria-label': `${name}: ${label}` });
        input.addEventListener('input', () => { d[k] = Math.min(999, Math.max(0, Number(input.value) || 0)); maxes.forEach((f) => f()); });
        card.append(el('label', { class: 'pfield' }, el('span', {}, label), input));
      });
      cards.push(card);
    });
    return screen({ eyebrow: 'Host control', title: 'Points', body: 'Tap a number to change it. “Max” is the most one team can get.', extra: cards,
      secondary: 'Fill in the agreed points', onSecondary: () => { XG.points.apply({}); ptsDraft = XG.points.values(); XG.points.apply(S.pts); render(true); },
      primary: 'Save points', onPrimary: () => { XG.points.apply(d); cmd('setPoints', { pts: d }); ptsDraft = null; leave(); } });
  }

  connecting('connecting');
})();
