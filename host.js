/* Christmas games · host phone (admin). One primary button per stage. */
(() => {
  const { $, el, SYMBOLS, COLORS } = XG;
  const P = XG.hashParams();
  const ROOM = (P.r || '').toUpperCase();
  const KEY = P.k || '';
  const app = $('#view');
  if (!ROOM || !KEY) { app.append(el('div', { class: 'body' }, 'This link is missing its room code. Open the start page again.')); return; }

  let S = null;        // last TV state
  let skew = 0;        // TV clock minus phone clock
  let local = null;    // local screen override: 'kickoff' | 'scores' | 'menu' | 'setup' | null
  let draft = null;    // score entry draft
  let online = false;

  /* The admin phone keeps its own copy of the questions, songs and names, so a wiped TV browser can be refilled. */
  const PK = 'xg-host-backup';
  /* Online backup: a private GitHub repo (repo name + token stay on this phone only). */
  const GH = 'xg-gh';
  const ghCfg = () => { try { const c = JSON.parse(localStorage.getItem(GH)); return c && c.repo && c.token ? c : null; } catch (e) { return null; } };
  const ghHeaders = (c, raw) => ({ Authorization: 'Bearer ' + c.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' });
  const ghUrl = (c) => `https://api.github.com/repos/${c.repo}/contents/quiz-backup.json`;
  const b64u = (str) => { const u = new TextEncoder().encode(str); let o = ''; for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(o); };
  const ghNote = (t) => { try { localStorage.setItem('xg-gh-last', t); } catch (e) {} };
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
  const hdb = new Promise((res) => { try { const r = indexedDB.open('xg-host', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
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
  function restoreTv(data) { learnAssets(data.quizQs, data.audio); cmd('restore', { data: Object.assign({}, data, { audio: {} }) }); }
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
    if (!b) { b = el('div', { id: 'upbar', style: 'position:fixed;left:16px;right:16px;bottom:12px;z-index:50;padding:12px 16px;border-radius:14px;background:#F2EFE6;color:#0B2E10;font:600 14px/20px var(--sans);text-align:center;pointer-events:none' }); document.body.append(b); }
    clearTimeout(bannerT);
    const u = uploads.values().next().value;
    b.style.display = u || done ? 'block' : 'none';
    b.textContent = u ? `Sending song to the TV… ${percent(u)}%${uploads.size > 1 ? ` (${uploads.size} songs left)` : ''}. Keep this page open.` : done || '';
    if (!u && done) bannerT = setTimeout(() => { b.style.display = 'none'; }, 3000);
  }
  setInterval(pump, 300);
  // Unfinished uploads from before the page was closed carry on.
  setTimeout(() => hdb.then((db) => { if (!db) return; const r = db.transaction('k').objectStore('k').openCursor(IDBKeyRange.bound('pend:', 'pend:~')); r.onsuccess = () => { const c = r.result; if (!c) return; const id = String(c.key).slice(5), song = c.value || null; const g = db.transaction('k').objectStore('k').get('aud:' + id); g.onsuccess = () => { if (g.result && !uploads.has(id)) queueUpload(id, b64Buf(g.result), song); }; c.continue(); }; }), 500);
  const MUSIC = 'xg-host-music';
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
    onStatus(st) {
      online = st === 'online';
      const c = $('#conn');
      c.classList.toggle('on', online);
      c.lastChild.textContent = online ? 'TV' : st === 'notv' ? 'No TV' : '…';
      c.title = online ? 'TV connected' : 'Connecting to the TV';
    },
    onOpen() { client.send({ t: 'hello', role: 'host', key: KEY }); },
    onMessage(m) {
      if (m.t === 'backup' && m.auto) { if (S && S.qsDefault && !m.force) return; (m.data.quizQs || []).concat(m.data.emojiSongs || []).forEach((x) => { if (x.aud && !m.data.audio[x.aud] && audCache[x.aud]) m.data.audio[x.aud] = audCache[x.aud]; }); savePhoneCopy(m.data); return; }
      if (m.t === 'backup') {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(m.data)], { type: 'application/json' }));
        a.download = `christmas-games-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.append(a); a.click(); a.remove();
        alert('Backup downloaded. Keep the file safe and send it to Claude to store in the project.'); return;
      }
      if (m.t === 'state') { XG.checkVersion(m.s.ver); S = m.s; XG.points.apply(S.pts); learnAssets(S.quizQs); copyReady.then(() => { syncMusic(); answerNeeds(); }); mirrorQs(); skew = m.s.now - Date.now(); render(); }
      if (m.t === 'audAck') onAck(m);
      if (m.t === 'ping') skew = m.now - Date.now();
      if (m.t === 'denied') { app.replaceChildren(el('div', { class: 'body' }, 'The TV did not accept this link. Use the host link made together with the TV link.')); }
    },
  });
  // Commands that save something are retried until the link is back; they must never vanish silently.
  const SAVES = /^(set|quizSet|quizDel|quizMove|quizAssets|emojiMusic|restore)/;
  const cmd = (c, extra = {}) => {
    const msg = { t: 'cmd', c, ...extra };
    if (navigator.vibrate) navigator.vibrate(15);
    if (client.send(msg) || !SAVES.test(c)) return;
    let tries = 0;
    const iv = setInterval(() => { if (client.sendQuiet(msg)) clearInterval(iv); else if (++tries > 100) { clearInterval(iv); alert('Not saved: no connection to the TV. Please try again.'); } }, 300);
  };
  // applause and boo: shown with their sound on the TV, from any screen
  [['clapBtn', 'clap'], ['booBtn', 'boo']].forEach(([id, kind]) => $('#' + id).addEventListener('click', () => {
    if (!online) return alert('No connection to the TV yet.');
    cmd('react', { kind });
  }));
  if ($('#penBtn')) $('#penBtn').addEventListener('click', () => { if (!S || !S.teams || !S.teams.length) return alert('No teams yet.'); local = local === 'adjust' ? null : 'adjust'; render(true); });
  $('#menuBtn').addEventListener('click', () => { menuSub = null; local = local === 'menu' ? null : 'menu'; render(true); });

  const tvNow = () => Date.now() + skew;
  const hhmm = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const remaining = () => S ? Math.max(0, S.kickoff - tvNow()) : 0;
  const teamName = (t) => t.name;

  function screen({ eyebrow, title, body, big, extra, primary, onPrimary, disabled, secondary, onSecondary, upnext, extraLink, center = true }) {
    const v = el('div', { class: 'view' + (center ? ' center' : '') });
    if (eyebrow) v.append(el('div', { class: 'eyebrow' }, eyebrow));
    if (title) v.append(el('div', { class: 'title' }, title));
    if (body) v.append(el('div', { class: 'body' }, body));
    if (big != null) v.append(el('div', { class: 'big', id: 'bigval' }, big));
    (extra || []).forEach((x) => { if (x) v.append(x); });
    v.append(el('div', { class: 'spacer' }));
    const a = el('div', { class: 'actions' });
    if (primary) a.append(el('button', { class: 'btn', disabled: disabled ? 'disabled' : null, onclick: onPrimary }, primary));
    if (secondary) a.append(el('button', { class: 'link', onclick: onSecondary }, secondary));
    if (extraLink) a.append(el('button', { class: 'link', onclick: extraLink[1] }, extraLink[0]));
    if (upnext) a.append(el('div', { class: 'upnext' }, upnext));
    v.append(a);
    return v;
  }

  let lastKey = '';
  function render(force) {
    if (!S) return;
    if (local && !force) return;
    const key = JSON.stringify([local, S.seq, S.stage, remaining() === 0, spinPhase()]);
    if (!force && key === lastKey) return;
    lastKey = key;
    const v = build();
    // Nudge until the automatic off-device backup is set up.
    if (!ghCfg() && local !== 'ghsetup' && S.stage !== 'quiz') {
      const n = el('button', { class: 'bkwarn', onclick: () => { local = 'ghsetup'; render(true); } }, 'No online backup yet. Tap to set it up (2 min)');
      v.prepend(n);
    }
    app.replaceChildren(v);
  }
  setInterval(() => {
    if (!S) return;
    const ql = $('#qleft');
    if (ql && S.quiz && S.quiz.phase === 'q') ql.textContent = Math.max(0, Math.ceil((S.quiz.startAt + S.quiz.dur * 1000 - tvNow()) / 1000)) + 's left';
    const b = $('#bigval');
    if (b && S.stage === 'countdown' && !local) {
      const t = Math.ceil(remaining() / 1000);
      b.textContent = `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    }
    render();
  }, 500);

  function captainUrl(i) {
    return `${location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')}captain.html#r=${ROOM}&t=${i}&k=${S.teams[i].key}`;
  }
  function pausedScreen() {
    return screen({
      eyebrow: 'Game paused', title: 'Captain codes are on the TV',
      body: 'Captains scan their team code to reconnect. The quiz timer and the game wait for you.',
      primary: 'Hide codes and continue', onPrimary: () => { cmd('hideCodes'); local = null; render(true); },
      secondary: 'Show the codes on this phone', onSecondary: () => { local = 'links'; render(true); },
    });
  }
  function linksScreen() {
    const list = el('div', { class: 'list' });
    S.teams.forEach((t, i) => {
      const url = captainUrl(i);
      const row = el('div', { class: 'linkrow' },
        el('div', { class: 'qrbox', html: XG.qrSvg(url) }),
        el('div', { class: 'lt' }, el('div', { class: 'ln' }, t.name),
          el('button', { class: 'link', onclick: (e) => { const b = e.target; const done = () => { b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy link'), 1500); }; if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => prompt('Copy this link', url)); else prompt('Copy this link', url); } }, 'Copy link')));
      list.append(row);
    });
    return screen({ center: false, eyebrow: 'Captain codes', title: 'Scan or share', extra: [list],
      primary: S.codes ? 'Hide codes and continue' : 'Pause and show on the TV',
      onPrimary: () => { cmd(S.codes ? 'hideCodes' : 'showCodes'); local = null; render(true); },
      secondary: 'Back', onSecondary: () => { local = S.codes ? null : 'menu'; render(true); } });
  }
  function build() {
    if (local === 'links') return linksScreen();
    if (S.codes && (!local || local === 'menu')) return pausedScreen();
    if (local === 'menu') return menu();
    if (local === 'adjust') return adjustScreen();
    if (local === 'kickoff') return kickoffEditor();
    if (local === 'setup') return setupEditor();
    if (local === 'emojisongs') return emojiEditor();
    if (local === 'charades') return charadesEditor();
    if (local === 'points') return pointsEditor();
    if (local === 'emusic') return musicList();
    if (local === 'emusicedit') return musicEdit();
    if (local === 'quizlist') return quizList();
    if (local === 'quizpaste') return quizPaste();
    if (local === 'ghsetup') return ghSetup();
    if (local === 'quizedit') return quizEdit();
    if (local === 'scores') return scoreEntry();
    const st = S.stage;
    const nTeams = S.teams.length;
    if (st === 'countdown') {
      const zero = remaining() === 0;
      if (!zero) return screen({
        eyebrow: 'Host control', title: 'Countdown running',
        body: `The TV counts down to ${hhmm(S.kickoff)}. You can change the time any time before it hits zero.`,
        big: '', primary: 'Edit kick-off time', onPrimary: () => { local = 'kickoff'; render(true); },
        secondary: 'Start now instead', onSecondary: () => { if (confirm('Skip the countdown and start the games now?')) cmd('startGames'); },
        upnext: 'Up next: start the games when the clock reaches 00:00',
      });
      return screen({
        eyebrow: 'Host control', title: "It's time!",
        body: 'The timer has hit zero and everyone is waiting. This plays the tile cascade and shows "Game on" on the TV.',
        primary: 'Start the games', onPrimary: () => cmd('startGames'),
        upnext: 'Up next: draw the teams',
      });
    }
    if (st === 'gameon' || st === 'roster') {
      const seg = el('div', { class: 'seg' }, ...[2, 3, 4].map((n) => el('button', { class: S.teamCount === n ? 'on' : '', onclick: () => cmd('setTeamCount', { n }) }, `${n} teams`)));
      return screen({
        eyebrow: 'Host control', title: `${S.players.length} players`,
        body: 'Every name is on the TV. Pick how many teams, then start the draw.',
        extra: [seg, el('button', { class: 'link', style: 'margin-top:8px', onclick: () => { local = 'setup'; render(true); } }, 'Edit names'),
          el('button', { class: 'link', onclick: () => { if (confirm('Place everyone in a team at once, without the spin?')) cmd('drawAll'); } }, 'Draw all at once (skip the spin)')],
        primary: 'Start the draw', onPrimary: () => cmd('startDraw'), disabled: S.players.length < S.teamCount,
        upnext: 'Up next: captains customize their teams',
      });
    }
    if (st === 'drawing') return drawScreen();
    if (st === 'teams') {
      return screen({
        eyebrow: 'Host control', title: 'Teams are set!',
        body: 'The captain codes appear on the TV by themselves in a few seconds.',
        extra: [teamsSummary()],
        primary: 'Show captain codes now', onPrimary: () => cmd('goto', { stage: 'captains' }),
        secondary: 'Draw again', onSecondary: () => { if (confirm('Draw the teams again from the start?')) cmd('startDraw'); },
        upnext: 'Up next: captains customize their teams',
      });
    }
    if (st === 'quiz') return quizScreen();
    if (st === 'emoji' && S.emoji) return emojiScreen();
    if (st === 'turns' && S.turns) return turnsScreen();
    if (st === 'clock' && S.clock) return clockScreen();
    if (st === 'math' && S.math) return mathScreen();
    if (st === 'tiles' && S.tiles) return tilesScreen();
    if (st === 'captains') {
      const ready = S.teams.filter((t) => t.ready).length;
      return screen({
        eyebrow: 'Host control', title: `${ready} of ${nTeams} teams ready`,
        body: 'Captains scan their team code on the TV to pick a name, colour and symbol.',
        extra: [teamsSummary(true)],
        primary: `Start round 1: ${S.games[0] || ''}`, onPrimary: () => cmd('startRound'), disabled: !S.games.length,
        upnext: ready < nTeams ? 'You can start before every team is ready' : 'Up next: round 1 begins on the TV',
      });
    }
    if (st === 'intro') {
      return screen({
        eyebrow: `Round ${S.round + 1} of ${S.games.length}`, title: S.games[S.round],
        body: 'The round is under way. When it is decided, enter the scores.', extra: byHand(S.games[S.round]) ? [placeHint()] : [],
        primary: 'Enter results', onPrimary: () => { draft = S.teams.map(() => 0); local = 'scores'; render(true); },
        upnext: 'Up next: round results, then the overall standings',
      });
    }
    if (st === 'theme' && S.th) {
      const names = (S.leaders || []).map((i) => S.teams[i] && S.teams[i].name).filter(Boolean).join(' & ');
      const picked = S.th.pick >= 0;
      const list = el('div', { class: 'list' }, el('div', { class: 'sub' }, 'Or pick for them'));
      S.themes.forEach((n, i) => list.append(el('button', { disabled: S.themesUsed.includes(i) ? 'disabled' : null, onclick: () => cmd('pickTheme', { i }) }, `${i + 1} · ${n}`)));
      return screen({
        center: false, eyebrow: 'Host control', title: picked ? `Next: ${(S.themeGames || [])[S.th.pick] || S.themes[S.th.pick]}` : `${names} is choosing`,
        body: picked ? 'The game starts on the TV in a few seconds.' : 'The leading team picks the next game on their phone.',
        extra: picked ? [] : [list], primary: picked ? 'Start now' : null, onPrimary: () => cmd('startRound'),
        upnext: picked ? '' : 'Up next: the chosen game begins', extraLink: endLink(),
      });
    }
    if (st === 'results' || st === 'standings') {
      const next = S.rounds.length;
      const more = next < S.games.length;
      const v = screen({
        eyebrow: 'Round saved', title: `Round ${S.rounds.length} saved!`,
        body: st !== 'results' ? 'The TV shows the overall standings.' : more ? 'The TV shows this round, then the overall standings.' : 'The TV shows this round, then goes straight to the podium.',
        extra: [checkMark(), more ? el('div', { class: 'card', style: 'margin-top:28px' }, el('div', { class: 'eyebrow' }, 'Next up'), el('div', { class: 'title', style: 'font-size:28px;line-height:34px' }, S.games[next]), el('div', { class: 'body', style: 'margin-top:6px' }, `Round ${next + 1} of ${S.games.length}`)) : null],
        primary: more ? 'Start next game' : 'Final podium', onPrimary: () => cmd(more ? 'startRound' : 'startPodium'),
        secondary: st === 'results' && more ? 'Show standings now' : 'Fix these scores', onSecondary: () => {
          if (st === 'results' && more) cmd('goto', { stage: 'standings' });
          else { draft = S.rounds[S.rounds.length - 1].scores.slice(); local = 'scores'; render(true); }
        },
        upnext: more ? `Up next: round ${next + 1} begins on the TV` : 'Up next: reveal the winners, last place first', extraLink: endLink(),
      });
      v.insertBefore(v.querySelector('.check'), v.firstChild);
      return v;
    }
    if (st === 'podium') {
      const n = nTeams;
      const step = S.podium;
      const tot = S.teams.map((t, i) => S.rounds.reduce((a, r) => a + (r.scores[i] || 0), 0));
      const rank = S.teams.map((t, i) => i).sort((a, b) => tot[b] - tot[a]);
      const dots = el('div', { class: 'dots', style: 'margin-top:28px' }, ...Array.from({ length: n }, (_, k) => el('i', { class: k < step ? 'on' : '' })));
      const done = step > n;
      const nextPlace = n - step; // place revealed by the next tap (1-based)
      return screen({
        eyebrow: 'Host control', title: done ? 'That’s a wrap!' : 'Final podium',
        body: done ? 'The final standings are on the TV. Merry Christmas!' : 'Build the suspense. Each tap reveals the next team on the TV, from last place to the champion.',
        extra: [dots],
        primary: done ? null : step === n ? 'Show final standings' : 'Reveal next team', onPrimary: () => cmd('revealNext'),
        extraLink: S.ended ? ['Carry on with the games', () => cmd('resumeNight')] : null,
        upnext: done ? '' : step === n ? 'Up next: the full ranking' : `Up next: ${['champion', '2nd place', '3rd place', '4th place'][nextPlace - 1]} · ${S.teams[rank[nextPlace - 1]].name}`,
      });
    }
    return screen({ title: 'Connected' });
  }

  function spinPhase() {
    const d = S && S.draw;
    if (!S || S.stage !== 'drawing' || !d) return '';
    if (!d.spin) return 'idle';
    return tvNow() < d.spin.at + d.spin.total ? 'spin' : 'landed';
  }
  let phoneTimers = [];
  function drawScreen() {
    phoneTimers.forEach(clearTimeout); phoneTimers.forEach(clearInterval); phoneTimers = [];
    const d = S.draw;
    if (!d || !Array.isArray(d.queue)) return screen({ eyebrow: 'Host control', title: 'Draw teams', body: 'Start the draw again.', primary: 'Start the draw', onPrimary: () => cmd('startDraw') });
    const name = d.queue[d.idx] || '';
    const phase = spinPhase();
    const n = S.teams.length;
    const imgs = S.teams.map((t, i) => el('img', { src: XG.symbolImg(t.symbol, t.color), alt: '', 'data-i': i }));
    const label = el('div', { class: 'spin-label' });
    const pad = el('button', { class: 'spinpad' + (phase === 'idle' ? ' ready' : '') + (phase === 'landed' ? ' landed' : '') }, el('div', { class: 'spin-imgs' }, ...imgs), label,
      phase === 'idle' ? el('div', { class: 'spin-hint' }, 'Tap to spin') : null);
    const face = (i, withLabel) => {
      imgs.forEach((im) => im.classList.toggle('on', Number(im.dataset.i) === i));
      const t = S.teams[i];
      pad.style.setProperty('--tc', COLORS[t.color].hex);
      label.textContent = withLabel ? t.name : '';
    };
    if (phase === 'idle') {
      let k = 0; face(0, false);
      phoneTimers.push(setInterval(() => { k = (k + 1) % n; face(k, false); }, 450));
      pad.addEventListener('click', () => {
        XG.unlockAudio();
        pad.classList.remove('ready'); pad.querySelector('.spin-hint') && pad.querySelector('.spin-hint').remove();
        cmd('spin');
      }, { once: true });
    } else {
      const plan = XG.spinPlan(n, d.spin.team);
      const base = d.spin.at - tvNow();
      if (phase === 'spin') {
        plan.times.forEach((t, k) => phoneTimers.push(setTimeout(() => { face(plan.idx[k], true); try { XG.sounds.clack(k / plan.times.length); } catch (e) {} }, Math.max(0, base + t))));
        phoneTimers.push(setTimeout(() => { if (navigator.vibrate) navigator.vibrate([40, 40, 80]); render(true); }, Math.max(0, base + plan.total + 80)));
      } else face(d.spin.team, true);
    }
    const last = d.idx >= d.queue.length - 1;
    const landed = phase === 'landed';
    return screen({
      eyebrow: `Player ${d.idx + 1} of ${d.queue.length}`, title: name,
      body: landed ? `${name} joins ${S.teams[d.spin.team].name}!` : phase === 'spin' ? 'Spinning…' : `Hand the phone to ${name}. They tap the symbol to spin.`,
      extra: [pad, phase === 'idle' ? el('button', { class: 'link', onclick: () => { if (confirm('Place all remaining players at once?')) cmd('drawAll'); } }, 'Draw all at once (skip the spin)') : null],
      primary: landed ? (last ? 'Show the teams' : 'Next player') : null, onPrimary: () => cmd('nextPlayer'),
      upnext: landed ? (last ? 'Up next: the teams on the TV' : `Up next: ${d.queue[d.idx + 1]}`) : '',
    });
  }
  /* ---------- quiz: run ---------- */
  function quizScreen() {
    const q = S.quiz;
    if (!q) return screen({ title: 'Quiz' });
    const n = S.quizQs.length;
    if (q.phase === 'intro' || q.phase === 'done') return screen({
      eyebrow: 'Quiz', title: `${n} questions`,
      body: `Captains answer on their phones. ${q.dur} seconds each. A correct answer earns ${CONFIG.quizBase} points plus ${CONFIG.quizPerSecond} for every second left.`,
      primary: 'Start question 1', onPrimary: () => cmd('quizNext'), upnext: 'Up next: question 1 on the TV',
    });
    const Q = S.quizQs[q.idx];
    const teams = S.teams.map((t) => {
      const i = S.teams.indexOf(t); const a = q.answers[i];
      const gain = q.gained[i] || 0;
      return el('div', { class: 'card', style: 'display:flex;align-items:center;gap:12px;text-align:left;padding:10px 16px' },
        el('i', { style: `width:10px;height:10px;border-radius:50%;background:${COLORS[t.color].hex};flex:none` }),
        el('div', { style: 'flex:1;min-width:0;font:400 17px/22px var(--serif)' }, t.name),
        q.phase === 'reveal'
          ? el('div', { style: `font:500 14px/20px var(--sans);color:${gain > 0 ? '#7BE0A0' : 'rgba(242,239,230,.5)'}` }, gain > 0 ? `+${gain}` : '0')
          : el('div', { style: `font:500 11px/16px var(--sans);letter-spacing:.1em;color:${a ? '#7BE0A0' : 'rgba(242,239,230,.5)'}` }, a ? 'ANSWERED' : 'THINKING'));
    });
    const list = el('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-top:20px;width:100%' }, ...teams);
    if (q.phase === 'q') {
      const answered = Object.keys(q.answers).length;
      return screen({
        eyebrow: Q.bonus ? 'Bonus round' : `Question ${q.idx + 1} of ${n}`, title: `${answered} of ${S.teams.length} answered`,
        body: Q.q, extra: [el('div', { class: 'big', id: 'qleft', style: 'font-size:44px;margin-top:20px' }, ''), list],
        primary: 'Reveal the answer now', onPrimary: () => cmd('quizReveal'),
        secondary: Q.type === 'music' ? 'Play the melody again' : null, onSecondary: () => cmd('quizReplay'),
        upnext: 'The TV reveals on its own when time is up or everyone has answered',
        extraLink: ['Repeat this question', () => { if (confirm('Run this question again from the start?')) cmd('quizRepeat'); }],
      });
    }
    if (q.phase === 'board') return screen({
      eyebrow: `After question ${q.idx + 1} of ${n}`, title: 'Standings are on the TV', body: 'Let everyone look, then continue.', extra: [list],
      primary: `Start question ${q.idx + 2}`, onPrimary: () => cmd('quizNext'), upnext: `Up next: question ${q.idx + 2}`,
    });
    const last = q.idx + 1 >= n;
    const ans = Q.type === 'text' ? Q.answers[0] : Q.type === 'order' ? Q.options.join(' → ') : Q.multi ? Q.corrects.map((i) => Q.options[i]).join(', ') : Q.options[Q.correct];
    return screen({
      eyebrow: `Question ${q.idx + 1} of ${n}`, title: ans, body: 'The correct answer. Scores are on the TV.', extra: [list],
      primary: last ? 'Finish the quiz' : q.idx + 1 === (CONFIG.quizBoardAfter || 5) ? 'Show the standings' : 'Next question', onPrimary: () => cmd('quizNext'),
      upnext: last ? 'Up next: the quiz result on the TV' : `Up next: question ${q.idx + 2}`,
      extraLink: ['Repeat this question (points from it are taken back)', () => { if (confirm('Run this question again? Its points are removed first.')) cmd('quizRepeat'); }],
    });
  }

  function ghSetup() {
    const c = ghCfg() || {};
    const repo = el('input', { class: 'qin', placeholder: 'your-name/christmas-games-backup', value: c.repo || '', autocapitalize: 'off', autocomplete: 'off' });
    const tok = el('input', { class: 'qin', placeholder: 'Token (starts with github_pat_)', value: c.token || '', type: 'password', autocapitalize: 'off', autocomplete: 'off' });
    const st = el('div', { class: 'body' }, localStorage.getItem('xg-gh-last') || 'Not saved online yet.');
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
        setTimeout(() => { st.textContent = localStorage.getItem('xg-gh-last') || 'Saving…'; }, 6000 + 4000);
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
    const info = el('div', { class: 'body' }, 'One question per block, blocks separated by an empty line. Put * after the right answer (or before it). Several * means several right answers. Start the first line with "bonus:" or "order:" when needed. For typed questions write "answer: one | another".');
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
  const sendQs = (list) => cmd('setQuizQs', { questions: list });
  function quizList() {
    const list = el('div', { class: 'list' });
    S.quizQs.forEach((Q, i) => {
      list.append(el('div', { class: 'qrow' },
        el('button', { class: 'qmain', onclick: () => { qdraft = JSON.parse(JSON.stringify(Q)); qdraftIdx = i; local = 'quizedit'; render(true); } },
          el('small', {}, `${i + 1} · ${TYPE_LABELS[Q.type]}${Q.bonus ? ' · double' : ''}`), el('span', {}, Q.q)),
        el('button', { class: 'qmove', 'aria-label': 'up', disabled: i === 0 ? 'disabled' : null, onclick: () => { const l = S.quizQs; [l[i - 1], l[i]] = [l[i], l[i - 1]]; cmd('quizMove', { i, dir: -1 }); render(true); } }, '↑'),
        el('button', { class: 'qmove', 'aria-label': 'down', disabled: i === S.quizQs.length - 1 ? 'disabled' : null, onclick: () => { const l = S.quizQs; [l[i + 1], l[i]] = [l[i], l[i + 1]]; cmd('quizMove', { i, dir: 1 }); render(true); } }, '↓')));
    });
    return screen({
      center: false, eyebrow: 'Quiz', title: `${S.quizQs.length} questions`, body: 'Tap a question to edit it. Arrows change the order.', extra: [list],
      primary: 'Add a question', onPrimary: () => { qdraft = { type: 'choice', q: '', options: ['', '', '', '', '', ''], correct: 0 }; qdraftIdx = -1; local = 'quizedit'; render(true); },
      secondary: 'Paste many questions at once', onSecondary: () => { local = 'quizpaste'; render(true); },
      upnext: '',
    });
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
        el('button', { class: 'btn ghost', style: 'height:48px;margin-top:8px', onclick: () => file.click() }, d.img ? 'Choose another picture' : 'Choose a picture'), file);
    }
    if (d.type === 'music') {
      const sel = el('select', { class: 'qin' }, ...XG.TUNE_LIST.map(([k, n]) => el('option', { value: k, selected: d.tune === k ? 'selected' : null }, n)));
      sel.addEventListener('change', () => { d.tune = sel.value; });
      parts.push(el('label', { class: 'lbl' }, 'Built-in melody'), sel);
      const info = el('div', { class: 'body', style: 'margin-top:8px' }, d.aud ? 'Your song is saved for this question.' : 'No song uploaded yet.');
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
      parts.push(el('label', { class: 'lbl' }, 'Your own song'), el('div', { style: 'display:flex;gap:12px;align-items:center' }, el('span', { class: 'body' }, 'Start at (s)'), startIn, lenSel),
        el('button', { class: 'btn ghost', style: 'height:48px;margin-top:8px', onclick: () => file.click() }, d.aud || d._buf ? 'Choose another song' : 'Choose a song'), file, info);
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
      secondary: qdraftIdx < 0 ? 'Cancel' : 'Delete this question',
      onSecondary: () => { if (qdraftIdx < 0) { local = 'quizlist'; render(true); } else if (confirm('Delete this question?')) { S.quizQs.splice(qdraftIdx, 1); cmd('quizDel', { i: qdraftIdx }); local = 'quizlist'; render(true); } },
    });
  }
  function checkMark() {
    return el('div', { class: 'check', html: '<svg viewBox="0 0 30 30" fill="none"><path d="M6 15.5l6 6L24 9" stroke="#1CA851" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  }
  function teamsSummary(showReady) {
    const box = el('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-top:24px;width:100%' });
    S.teams.forEach((t) => box.append(el('div', { class: 'card', style: 'display:flex;align-items:center;gap:12px;text-align:left;padding:12px 16px' },
      el('i', { style: `width:10px;height:10px;border-radius:50%;background:${COLORS[t.color].hex};flex:none` }),
      el('div', { style: 'flex:1;min-width:0' }, el('div', { style: 'font:400 18px/24px var(--serif)' }, t.name), el('div', { style: 'font:300 12px/16px var(--sans);color:rgba(242,239,230,.7)' }, t.members.join(', '))),
      showReady ? el('div', { style: `font:500 11px/16px var(--sans);letter-spacing:.1em;color:${t.ready ? '#1CA851' : 'rgba(242,239,230,.5)'}` }, t.ready ? 'READY' : 'WAITING') : null)));
    return box;
  }

  // Games with no built-in points get a small reminder of what to give each place.
  const byHand = (name) => ![CONFIG.quizName, 'Quiz', CONFIG.emojiName, CONFIG.mathName, CONFIG.tilesName, CONFIG.charadesName, CONFIG.eatName].some((n) => String(n).toLowerCase() === String(name || '').toLowerCase());
  const placeHint = () => el('div', { class: 'phint' }, XG.points.placeHint(S.teams.length));
  const endNight = () => { if (confirm(`End the night after ${S.rounds.length} games? The TV goes straight to the podium.`)) { cmd('endNight'); local = null; menuSub = null; render(true); } };
  // From the sixth game on, "that is enough for tonight" sits right on the between-games screen.
  const endLink = () => (!S.inTest && S.rounds.length >= 6 && S.rounds.length < S.games.length ? ['End the night here', endNight] : null);
  function scoreEntry() {
    const step = CONFIG.scoreStep || 5;
    const rows = el('div', { class: 'scores' });
    S.teams.forEach((t, i) => {
      const input = el('input', { class: 'sval', type: 'number', inputmode: 'numeric', value: String(draft[i]) });
      input.addEventListener('input', () => { draft[i] = parseInt(input.value, 10) || 0; });
      input.addEventListener('focus', () => input.select());
      const bump = (d) => { draft[i] = (parseInt(input.value, 10) || 0) + d; input.value = draft[i]; if (navigator.vibrate) navigator.vibrate(8); };
      rows.append(el('div', { class: 'srow' },
        el('div', { class: 'shead' }, el('i', { class: 'sdot', style: `background:${COLORS[t.color].hex}` }), el('div', { class: 'sname' }, t.name)),
        el('div', { class: 'sctrl' },
          el('button', { class: 'step', onclick: () => bump(-step), 'aria-label': 'minus' }, '−'),
          input,
          el('button', { class: 'step', onclick: () => bump(step), 'aria-label': 'plus' }, '+'))));
    });
    const r = S.rounds.length > S.round ? S.round : S.round;
    return screen({
      eyebrow: `Round ${r + 1} of ${S.games.length}`, title: 'Enter scores', extra: [byHand(S.games[r]) ? placeHint() : null, rows],
      primary: 'Save results', onPrimary: () => { cmd('saveScores', { scores: draft }); local = null; render(true); },
      secondary: 'Cancel', onSecondary: () => { local = null; render(true); },
      upnext: `Tap + or − for ${step} points, or tap a number to type it`,
    });
  }

  function kickoffEditor() {
    let [h, m] = hhmm(S.kickoffSet ? S.kickoff : S.kickoff).split(':').map(Number);
    const time = el('div', { class: 'time' });
    const hb = el('b'), mb = el('b');
    const upd = () => { time.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; hb.textContent = String(h).padStart(2, '0'); mb.textContent = String(m).padStart(2, '0'); };
    const stepper = (label, b, dec, inc) => el('div', { class: 'stepper' }, el('div', { class: 'eyebrow' }, label),
      el('div', { class: 'row' }, el('button', { class: 'step', onclick: () => { dec(); upd(); } }, '−'), b, el('button', { class: 'step', onclick: () => { inc(); upd(); } }, '+')));
    const quick = el('div', { class: 'quick' }, ...[1, 5, 15, 30, 60].map((min) => el('button', { onclick: () => { const d = new Date(tvNow() + min * 60e3 + 30e3); h = d.getHours(); m = d.getMinutes(); upd(); } }, min < 60 ? `In ${min} min` : 'In 1 hour')));
    upd();
    return screen({
      eyebrow: 'Host control', title: 'Set kick-off time',
      body: 'Pick when the countdown ends on the TV.',
      extra: [time, el('div', { class: 'steppers' }, stepper('Hour', hb, () => { h = (h + 23) % 24; }, () => { h = (h + 1) % 24; }), stepper('Minute', mb, () => { m = (m + 55) % 60; }, () => { m = (m + 5) % 60; })), quick],
      primary: 'Save kick-off time', onPrimary: () => { cmd('setKickoff', { hhmm: `${h}:${String(m).padStart(2, '0')}` }); local = null; render(true); },
      secondary: 'Cancel', onSecondary: () => { local = null; render(true); },
      upnext: 'Up next: the countdown starts on the TV',
    });
  }


  function mathScreen() {
    const M = S.math, pts = CONFIG.mathPts ?? 5;
    const board = el('div', { class: 'body', style: 'margin-top:16px' }, S.teams.map((x, i) => `${x.name}: ${M.correct[i] || 0} right`).join(' · '));
    if (M.phase === 'intro') return screen({
      eyebrow: S.games[S.round] || '', title: 'All teams at once',
      body: `${M.dur} seconds. Every team gets the same sums. Captains type answers on their phones. ${pts} points for each right answer, no penalty.`,
      primary: 'Get ready', onPrimary: () => cmd('mathNext'), upnext: 'Up next: captains get their phones ready',
    });
    if (M.phase === 'ready') return screen({
      eyebrow: 'SkaičOK', title: 'Ready?', body: 'Tell the captains to have their phones ready, then start.',
      primary: 'Start the minute', onPrimary: () => cmd('mathNext'), upnext: 'The sums appear on the TV',
    });
    if (M.phase === 'play') return screen({
      eyebrow: 'SkaičOK', title: 'Minute running', body: 'The TV stops by itself when time is up.',
      extra: [board], primary: null, upnext: 'Nothing to press now',
    });
    return screen({
      eyebrow: 'SkaičOK', title: 'Time is up', body: S.teams.map((x, i) => `${x.name}: ${M.correct[i] || 0} right = ${(M.correct[i] || 0) * pts}`).join('\n'),
      primary: 'Show results', onPrimary: () => cmd('mathNext'), upnext: 'Up next: round results and standings',
    });
  }

  function tilesScreen() {
    const T = S.tiles, N = T.seqs.length, pts = CONFIG.tilesPoints ?? 5;
    const sentTxt = S.teams.map((x, i) => `${x.name}: ${T.sent[i] ? 'sent' : '…'}`).join(' · ');
    if (T.phase === 'intro') return screen({
      eyebrow: S.games[S.round] || '', title: `${N} rounds`,
      body: `Rounds of ${T.seqs.map((s) => s.length).join(', ')} tiles. The TV shows them one by one, teams rebuild the order on their phones in ${T.dur} seconds. ${pts} points for each tile in the right place; a perfect row adds a bonus plus ${CONFIG.tilesPerSecond} for every second left when it was sent (${Object.entries(CONFIG.tilesBonusByLen || {}).map(([k, v]) => `${k} tiles +${v}`).join(', ')}).`,
      primary: 'Start round 1', onPrimary: () => cmd('tilesNext'), upnext: 'Up next: the tiles appear on the TV',
    });
    if (T.phase === 'watch') return screen({ eyebrow: `Round ${T.r + 1} of ${N}`, title: 'Tiles are appearing', body: 'Everyone watches the TV.', primary: null, upnext: 'Nothing to press now' });
    if (T.phase === 'build') return screen({
      eyebrow: `Round ${T.r + 1} of ${N}`, title: 'Teams are building', body: sentTxt, primary: null,
      secondary: 'End the round now', onSecondary: () => cmd('tilesEnd'), upnext: 'It ends by itself when time is up or everyone has sent',
    });
    if (T.phase === 'reveal') return screen({
      eyebrow: `Round ${T.r + 1} of ${N}`, title: 'The right order is on the TV', body: S.teams.map((x, i) => `${x.name}: +${T.gained[i] || 0}`).join(' · '),
      primary: 'Show points', onPrimary: () => cmd('tilesNext'), upnext: 'Up next: the points on the TV',
    });
    const last = T.r + 1 >= N;
    return screen({
      eyebrow: `After round ${T.r + 1} of ${N}`, title: 'Points are on the TV', body: 'Let everyone look, then continue.',
      primary: last ? 'Finish the game' : `Start round ${T.r + 2}`, onPrimary: () => cmd('tilesNext'), upnext: last ? 'Up next: round results and standings' : `Up next: round ${T.r + 2}`,
    });
  }

  function turnsScreen() {
    const T = S.turns, game = S.games[S.round] || '';
    if (T.phase === 'intro') return screen({
      eyebrow: game, title: 'Everyone at once',
      body: 'All teams play together. Add points to any team whenever they earn them.', extra: [placeHint()],
      primary: 'Start the game', onPrimary: () => cmd('turnNext'),
    });
    const rows = S.teams.map((t, i) => {
      const val = el('input', { class: 'rval', type: 'number', inputmode: 'numeric', value: String(T.pts[i] || 0), 'aria-label': `Points for ${t.name}` });
      val.addEventListener('change', () => cmd('turnPts', { i, v: parseInt(val.value, 10) || 0 }));
      val.addEventListener('focus', () => val.select());
      const step = (d) => el('button', { class: 'rstep' + (d > 0 ? ' up' : ''), 'aria-label': `${d > 0 ? '+' : ''}${d} ${t.name}`, onclick: () => { cmd('turnPts', { i, d }); if (navigator.vibrate) navigator.vibrate(8); } }, (d > 0 ? '+' : '−') + Math.abs(d));
      return el('div', { class: 'rrow', style: `--tc:${COLORS[t.color].hex}` },
        el('div', { class: 'rtop' }, el('img', { src: XG.symbolImg(t.symbol, t.color), alt: '' }), el('span', {}, t.name), val),
        el('div', { class: 'rsteps' }, step(-5), step(-1), step(1), step(5)));
    });
    return screen({
      eyebrow: game, title: 'Add points',
      extra: [placeHint(), ...rows],
      primary: 'End the game', onPrimary: () => { if (confirm('End the game and show the results?')) cmd('turnNext'); },
      upnext: 'Then: results on the TV',
    });
  }

  let clockTimer = 0;
  function clockScreen() {
    clearInterval(clockTimer);
    const C = S.clock, eat = C.kind === 'eat', n = S.teams.length, game = S.games[S.round] || '';
    const t = S.teams[C.idx], r = C.res[C.idx], eyebrow = `${game} · team ${C.idx + 1} of ${n}`;
    const fmt = (ms, up) => { const s = up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const taskText = !eat && (S.charades || [])[C.idx];
    const task = () => (taskText ? el('div', { class: 'card', style: 'margin-top:16px' }, el('div', { class: 'eyebrow' }, 'Their task'), el('div', { class: 'title', style: 'font-size:24px;line-height:32px' }, taskText)) : null);
    const redo = () => el('button', { class: 'link', onclick: () => { if (confirm(`Throw away this time and start ${t.name} again?`)) cmd('clockRedo'); } }, 'Start this team again');
    if (C.phase === 'intro' && eat) return screen({
      eyebrow: game, title: 'How are you playing?', body: `The fastest team gets ${CONFIG.eatPoints.join(', ')} points.`,
      primary: 'All teams at once', onPrimary: () => cmd('clockNext', { mode: 'all' }),
      secondary: 'One team at a time', onSecondary: () => cmd('clockNext', { mode: 'turns' }),
    });
    if (C.mode === 'all') return allAtOnce(C, game, fmt);
    if (C.phase === 'intro') return screen({
      eyebrow: game, title: `${n} teams, one turn each`,
      body: eat ? `Start the clock, then press Done when the team finishes. Fastest gets ${CONFIG.eatPoints.join(', ')} points.` : `${CONFIG.charadesMinutes} minutes per team. Correct answer: ${CONFIG.charadesPoints} points plus ${CONFIG.charadesPerMinute} for every minute left.`,
      primary: 'Show team 1', onPrimary: () => cmd('clockNext'), upnext: `Up next: ${S.teams[0].name}`,
    });
    if (C.phase === 'ready') return screen({
      eyebrow, title: t.name, body: 'Press Start when they are ready. The clock starts on the TV.', extra: [task()].filter(Boolean),
      primary: 'Start the clock', onPrimary: () => cmd('clockStart'), secondary: eat && !C.res.length ? 'Change how to play' : null, onSecondary: () => cmd('clockBack'), upnext: eat ? 'Then press Done when they finish' : 'Then press Correct answer when they guess',
    });
    if (C.phase === 'run') {
      const val = el('div', { class: 'title', style: 'text-align:center;font-size:88px;line-height:104px;margin-top:24px;font-variant-numeric:tabular-nums' });
      const paint = () => { const ms = Math.max(0, (S.codes || tvNow()) - C.startAt); val.textContent = eat ? fmt(ms, true) : fmt(Math.max(0, CONFIG.charadesMinutes * 60000 - ms)); };
      paint(); clockTimer = setInterval(paint, 200);
      return screen({
        eyebrow, title: t.name, body: eat ? 'Press Done the moment they finish.' : 'Press Correct answer the moment they guess. After 0:00 it is still worth the answer points.',
        extra: [val, task(), redo()].filter(Boolean),
        primary: eat ? 'Done' : 'Correct answer', onPrimary: () => { cmd('clockStop', { ok: true }); if (navigator.vibrate) navigator.vibrate(30); },
        secondary: eat ? 'Did not finish' : 'Did not answer', onSecondary: () => { if (confirm(`${t.name} gets 0 for this game?`)) cmd('clockStop', { ok: false }); },
        upnext: 'The TV shows the clock',
      });
    }
    if (C.phase === 'done') {
      const last = C.idx + 1 >= n;
      const bonus = Math.max(0, Math.ceil((CONFIG.charadesMinutes * 60000 - r.ms) / 60000)) * CONFIG.charadesPerMinute;
      const title = !r.ok ? '0 points' : eat ? `${fmt(r.ms, true)}.${Math.floor(r.ms / 100) % 10}` : `+${CONFIG.charadesPoints + bonus} points`;
      return screen({
        eyebrow, title, body: t.name,
        extra: [el('button', { class: 'link', onclick: () => cmd('clockUndo') }, 'Pressed by mistake: keep the clock running'), redo()],
        primary: !last ? `Next team: ${S.teams[C.idx + 1].name}` : eat ? 'Show the results' : 'End the game', onPrimary: () => cmd('clockNext'),
        upnext: !last ? `Up next: ${S.teams[C.idx + 1].name}` : 'Up next: round results and standings',
      });
    }
    return screen({ eyebrow: game, title: 'Results are on the TV', body: 'Let everyone look, then continue.', primary: 'Show standings', onPrimary: () => cmd('clockNext'), upnext: S.rounds.length + 1 >= S.games.length ? 'Up next: round results, then the podium' : 'Up next: round results and standings' });
  }

  function allAtOnce(C, game, fmt) {
    if (C.phase === 'ready') return screen({
      eyebrow: game, title: 'All teams at once', body: 'Press Start when everyone is ready. The clock starts on the TV.',
      primary: 'Start the clock', onPrimary: () => cmd('clockStart'), secondary: 'Change how to play', onSecondary: () => cmd('clockBack'), upnext: 'Then press Done for each team as it finishes',
    });
    const tenth = (ms) => `${fmt(ms, true)}.${Math.floor(ms / 100) % 10}`;
    const val = el('div', { class: 'etimer' });
    const paint = () => { val.textContent = fmt(C.phase === 'done' ? Math.max(...C.res.map((o) => o.ms)) : Math.max(0, (S.codes || tvNow()) - C.startAt), true); };
    paint(); if (C.phase === 'run') clockTimer = setInterval(paint, 200);
    const rows = S.teams.map((x, i) => {
      const o = C.res[i];
      return el('div', { class: 'rrow erow', style: `--tc:${COLORS[x.color].hex}` },
        el('img', { src: XG.symbolImg(x.symbol, x.color), alt: '' }),
        el('div', { class: 'ename' }, el('span', {}, x.name), o ? el('b', {}, tenth(o.ms)) : null),
        o ? el('button', { class: 'eundo', 'aria-label': `Undo ${x.name}`, onclick: () => cmd('clockUndo', { i }) }, 'Undo')
          : el('button', { class: 'edone', 'aria-label': `Done ${x.name}`, onclick: () => { cmd('clockStop', { ok: true, i }); if (navigator.vibrate) navigator.vibrate(30); } }, 'Done'));
    });
    const left = S.teams.filter((x, i) => !C.res[i]).length;
    return screen({
      eyebrow: game, extra: [val, ...rows],
      primary: 'Show the results', onPrimary: () => { if (left && !confirm(`${left === 1 ? '1 team has' : left + ' teams have'} not finished and will get 0. Show the results?`)) return; cmd('clockNext'); },
      upnext: left ? 'Unfinished teams get 0' : 'Up next: round results and standings',
    });
  }

  function emojiScreen() {
    const E = S.emoji, n = S.emojiSongs.length, song = S.emojiSongs[E.idx];
    const ans = song ? el('div', { class: 'card', style: 'margin-top:16px' }, el('div', { class: 'eyebrow' }, 'The answer'), el('div', { class: 'title', style: 'font-size:26px;line-height:32px' }, song.title)) : null;
    const outs = E.out.length ? el('div', { class: 'body', style: 'margin-top:12px' }, 'Out this song: ' + E.out.map((i) => S.teams[i].name).join(', ')) : null;
    if (E.phase === 'intro') return screen({
      eyebrow: 'EmojiMedia', title: `${n} songs`,
      body: `Captains press their button when they know the song. 1 minute per song. Right +${CONFIG.emojiRight}, wrong −${CONFIG.emojiWrong} and that team is out for the song.`,
      primary: 'Start song 1', onPrimary: () => cmd('emojiNext'), upnext: 'Up next: song 1 on the TV',
    });
    if (E.phase === 'play') return screen({
      eyebrow: `Song ${E.idx + 1} of ${n}`, title: 'Waiting for a buzz', body: 'The TV shows the emoji lyrics. The first captain to press gets to answer.',
      extra: [ans, outs].filter(Boolean), primary: null,
      secondary: 'Nobody knows: show the answer', onSecondary: () => cmd('emojiGiveUp'),
      upnext: 'The TV reveals on its own when the minute is up',
    });
    if (E.phase === 'buzzed') return screen({
      eyebrow: `Song ${E.idx + 1} of ${n}`, title: `${S.teams[E.buzz].name} buzzed`, body: 'They say the song out loud. Was it right?',
      extra: [ans, outs].filter(Boolean), primary: `Correct +${20 * ((S.emojiSongs[S.emoji.idx] || {}).mult || 1)}`, onPrimary: () => cmd('emojiJudge', { ok: true }),
      secondary: `Wrong −${10 * ((S.emojiSongs[S.emoji.idx] || {}).mult || 1)}`, onSecondary: () => cmd('emojiJudge', { ok: false }), upnext: 'A wrong answer puts the team out and the timer carries on',
    });
    const last = E.idx + 1 >= n;
    return screen({
      eyebrow: `Song ${E.idx + 1} of ${n}`, title: song ? song.title : '', body: E.winner != null ? `${S.teams[E.winner].name} got it.` : 'Nobody got it.',
      primary: last ? 'Finish the round' : `Start song ${E.idx + 2}`, onPrimary: () => cmd('emojiNext'), upnext: last ? 'Up next: round results' : `Up next: song ${E.idx + 2}`,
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
        cmd('setEmojiSongs', { songs }); local = null; render(true);
      },
      secondary: 'Cancel', onSecondary: () => { local = null; render(true); },
    });
  }

  function charadesEditor() {
    const ta = el('textarea', { spellcheck: 'false', style: 'min-height:260px' });
    ta.value = (S.charades || []).join('\n');
    return screen({
      center: false, eyebrow: CONFIG.charadesName, title: 'Tasks',
      body: 'One task per line. The first line is for the first team, the second for the second, and so on. The TV shows it after their turn.',
      extra: [ta],
      primary: 'Save tasks', onPrimary: () => { cmd('setCharades', { list: ta.value.split('\n').map((x) => x.trim()).filter(Boolean) }); local = null; render(true); },
      secondary: 'Cancel', onSecondary: () => { local = null; render(true); },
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
      secondary: 'Back', onSecondary: () => { local = 'menu'; menuSub = 'setup'; render(true); } });
  }
  function musicEdit() {
    const x = S.emojiSongs[musicIdx];
    if (!x) return musicList();
    let buf = null;
    const info = el('div', { class: 'body', style: 'margin-top:8px' }, x.aud ? 'A song is saved.' : songFile(x) ? 'This song is built into the app.' : 'No song yet.');
    const file = el('input', { type: 'file', accept: 'audio/*', style: 'display:none' });
    const from = el('input', { class: 'qin', type: 'number', min: '0', inputmode: 'numeric', value: String(startOf(x)), style: 'max-width:120px' });
    const at = () => Math.max(0, Number(from.value) || 0);
    const hint = el('span', { class: 'body' }, `= ${mmss(at())}`);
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
    const ghost = (label, f) => el('button', { class: 'btn ghost', style: 'height:48px;margin-top:8px', onclick: f }, label);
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
      center: false, eyebrow: 'Before the night', title: 'Players and games',
      body: 'The quiz is always first. After it, the leading team picks a theme and that theme\'s game is played.',
      extra: [el('label', { class: 'lbl' }, 'Players'), pl, el('label', { class: 'lbl' }, 'Themes: one per line as  Theme | Game name  (up to 6)'), th],
      primary: 'Save', onPrimary: () => {
        cmd('setPlayers', { players: pl.value.split('\n') });
        cmd('setThemes', { themes: th.value.split('\n') });
        local = null; render(true);
      },
      secondary: 'Cancel', onSecondary: () => { local = null; render(true); },
    });
  }

  function adjustScreen() {
    const adj = (i) => (S.adj && S.adj[i]) || 0;
    const rows = el('div', { class: 'scores' });
    S.teams.forEach((t, i) => {
      let cur = adj(i);
      const fmt = () => (cur > 0 ? '+' : '') + cur;
      const val = el('div', { class: 'sval', style: 'text-align:center;line-height:48px;min-width:56px;width:56px;font-size:30px' }, fmt());
      const b = (d) => el('button', { class: 'step', style: 'width:48px;height:48px;font-size:15px', onclick: () => { if (navigator.vibrate) navigator.vibrate(8); cmd('adjustPts', { team: i, d }); cur += d; val.textContent = fmt(); } }, (d > 0 ? '+' : '−') + Math.abs(d));
      rows.append(el('div', { class: 'srow' }, el('div', { class: 'shead' }, el('i', { class: 'sdot', style: `background:${COLORS[t.color].hex}` }), el('div', { class: 'sname' }, t.name)),
        el('div', { class: 'sctrl', style: 'gap:6px' }, b(-10), b(-5), b(-1), val, b(1))));
    });
    return screen({ center: false, eyebrow: 'Host control', title: 'Adjust points', extra: [rows],
      body: 'Take points off a team that cheated (or give some back). It counts for the current game.',
      secondary: 'Close', onSecondary: () => { local = null; render(true); }, upnext: S.rounds.length > S.round && S.round >= 0 ? 'The saved round is updated right away' : 'Added to the round when it is saved' });
  }
  let menuSub = null;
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
    const v = el('div', { class: 'view pts' }, el('div', { class: 'eyebrow' }, 'Host control'), el('div', { class: 'title' }, 'Points'),
      el('div', { class: 'body' }, 'Tap a number to change it. “Max” is the most one team can get.'));
    const maxes = [];
    games.forEach(([name, max, how, fields]) => {
      const m = el('div', { class: 'pmax' });
      const paint = () => { m.textContent = max ? `Max ${Math.round(max())}` : 'No limit'; };
      paint(); maxes.push(paint);
      const card = el('div', { class: 'card pcard' }, el('div', { class: 'phead' }, el('div', { class: 'pgame' }, name), m), el('div', { class: 'phow' }, how));
      (fields || []).forEach(([label, k]) => {
        const input = el('input', { class: 'pin', type: 'number', inputmode: 'decimal', min: '0', max: '999', step: /PerSecond/.test(k) ? '0.5' : '1', value: String(d[k]), 'aria-label': `${name}: ${label}` });
        input.addEventListener('input', () => { d[k] = Math.min(999, Math.max(0, Number(input.value) || 0)); maxes.forEach((f) => f()); });
        card.append(el('label', { class: 'pfield' }, el('span', {}, label), input));
      });
      v.append(card);
    });
    const done = () => { ptsDraft = null; local = 'menu'; render(true); };
    v.append(el('div', { class: 'actions psave' }, el('button', { class: 'btn', onclick: () => { XG.points.apply(d); cmd('setPoints', { pts: d }); done(); } }, 'Save points')),
      el('div', { class: 'actions' }, el('button', { class: 'link', onclick: () => { XG.points.apply({}); ptsDraft = XG.points.values(); XG.points.apply(S.pts); render(true); } }, 'Fill in the agreed points'),
        el('button', { class: 'link', onclick: done }, 'Back without saving')));
    return v;
  }

  function menu() {
    const go = (stage) => () => { cmd('goto', { stage }); local = null; menuSub = null; render(true); };
    const open = (l) => () => { local = l; ptsDraft = null; render(true); };
    const grp = (label, sub, hint) => ['›  ' + label, () => { menuSub = sub; render(true); }, hint];
    const list = el('div', { class: 'list' });
    const add = (items) => items.filter(Boolean).forEach(([t, f]) => list.append(el('button', { onclick: f }, t)));
    let title = 'Menu', items = [];
    if (menuSub === 'setup') {
      title = 'Set up';
      items = [['Kick-off time', open('kickoff')], ['Players and themes', open('setup')], ['Quiz questions', open('quizlist')], ['EmojiMedia songs (emoji and lyrics)', open('emojisongs')], ['EmojiMedia music', open('emusic')], ['Šarados MAX tasks', open('charades')]];
    } else if (menuSub === 'backup') {
      title = 'Backup';
      items = [
        ['Download backup file', () => cmd('backupReq')],
        ['Online backup setup (GitHub)', open('ghsetup')],
        ['Restore from the online backup', async () => { if (!ghCfg()) return alert('Set up the online backup first.'); const d = await ghPull(); if (!d || !d.quizQs) return alert('Could not read the online backup.'); if (confirm(`Restore ${d.quizQs.length} questions from the online backup?`)) { restoreTv(d); alert('Restored.'); } }],
        ['Restore the copy saved on this phone', () => { const pc = phoneCopy(); if (!pc) return alert('No copy on this phone yet.'); if (confirm(`Restore ${pc.quizQs.length} questions saved on this phone?`)) { restoreTv(pc); alert('Restored.'); } }],
        ['Restore backup from a file', () => { const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json';
          f.onchange = () => { const r = new FileReader(); r.onload = () => { try { const data = JSON.parse(r.result); if (confirm('Replace the questions with this backup?')) { restoreTv(data); alert('Restored.'); } } catch (e) { alert('That file is not a backup.'); } }; r.readAsText(f.files[0]); };
          f.click(); }],
      ];
    } else if (menuSub === 'test') {
      title = 'Test a game';
      if (S.inTest) items.push(['Exit test and restore the night', () => { cmd('endTest'); local = null; menuSub = null; render(true); }]);
      [CONFIG.quizName, ...(S.themeGames || []), ...(S.games || [])].filter((n, i, a) => n && a.indexOf(n) === i).forEach((n) => items.push([n, () => { if (confirm(`Start "${n}" on its own with ${S.teams.length ? 'the current teams' : 'quick test teams'}? Your night is saved and can be restored.`)) { cmd('testGame', { name: n }); local = null; menuSub = null; render(true); } }]));
    } else if (menuSub === 'tv') {
      title = 'Show on the TV';
      items = [['Countdown', go('countdown')], ['Player names', go('roster')], S.teams.length && ['Teams', go('teams')], S.teams.length && ['Captain codes', go('captains')], S.round >= 0 && ['Current round title', go('intro')],
        S.rounds.length && ['Last round results', go('results')], S.rounds.length && ['Overall standings', go('standings')], S.rounds.length && ['Final standings', go('final')]];
    } else if (menuSub === 'careful') {
      title = 'Careful';
      items = [!S.inTest && S.stage !== 'podium' && S.rounds.length && S.rounds.length < S.games.length && ['End the night now', endNight], S.rounds.length && ['Remove last saved round', () => { if (confirm('Remove the last saved round?')) { cmd('undoRound'); local = null; menuSub = null; render(true); } }],
        ['Reset the whole night', () => { if (confirm('Reset the whole night? Teams and scores are deleted.')) { cmd('reset'); local = null; menuSub = null; render(true); } }]];
    } else {
      if (S.inTest) items.push(['Exit test and restore the night', () => { cmd('endTest'); local = null; render(true); }]);
      if (S.teams.length) items.push(['Pause and show captain codes', () => { cmd('showCodes'); local = null; render(true); }], ['Captain codes on this phone', open('links')]);
      if (S.media && S.media.total) items.push([S.media.missing.length ? `⚠ Photo or song missing: ${S.media.missing.join(', ')}` : `✓ All ${S.media.total} photos and songs are ready`, open('quizlist'), S.media.missing.length ? 'Open the question and add it again' : 'Checked on this TV']);
      if (S.media && (S.media.short || []).length) items.push([`♪ Question ${S.media.short.join(', ')}: 30 s clip, repeats until Next. Tap to add the whole song`, open('quizlist')]);
      items.push(['Points for each game', open('points'), 'See and change what every game is worth']);
      items.push([`Language: ${S.lang === 'en' ? 'English' : 'Lietuvių'}  (tap to switch)`, () => { cmd('setLang', { l: S.lang === 'en' ? 'lt' : 'en' }); }]);
      items.push(grp('Show on the TV', 'tv'), grp('Test a game', 'test'), grp('Set up', 'setup'), grp('Backup', 'backup'), grp('Careful', 'careful'));
    }
    add(items);
    return screen({ center: false, eyebrow: menuSub ? 'Menu' : 'Host control', title, extra: [list],
      secondary: menuSub ? 'Back' : 'Close', onSecondary: () => { if (menuSub) menuSub = null; else local = null; render(true); } });
  }

  app.replaceChildren(el('div', { class: 'view center' }, el('div', { class: 'eyebrow' }, 'Host control'), el('div', { class: 'title' }, 'Connecting to the TV…'), el('div', { class: 'body' }, 'Make sure the TV page is open.')));
})();
