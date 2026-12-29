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
    const data = Object.assign({ app: 'christmas-games', v: 1 }, main, { at: new Date().toISOString(), audio, images, copies });
    return data;
  }

  /* ---------------- small files: Claude takes at most 30 MB per file and refuses .json ---------------- */
  const PART = 24e6, SONGS = 'christmas-games-songs';
  const inApp = (x) => !x.muted && !!(BAKED.music || {})[x.title]; // an EmojiMedia song that ships with the app
  const questionsOf = (data) => [data].concat((data.copies || []).map((c) => c.data)).flatMap((d) => d.quizQs || []);
  const emojiOf = (data) => [data].concat((data.copies || []).map((c) => c.data)).flatMap((d) => d.emojiSongs || []);
  // A photo is written once: the saved copies point to it with "idb:<id>", like the app itself does.
  function withoutTwins(data) {
    const images = Object.assign({}, data.images), ids = new Map(Object.entries(images).map(([id, v]) => [v, id]));
    const copies = (data.copies || []).map((c) => Object.assign({}, c, { data: Object.assign({}, c.data, { quizQs: c.data.quizQs.map((q) => {
      if (typeof q.img !== 'string' || !q.img.startsWith('data:')) return q;
      if (!ids.has(q.img)) { const id = 'photo' + ids.size; ids.set(q.img, id); images[id] = q.img; }
      return Object.assign({}, q, { img: 'idb:' + ids.get(q.img) });
    }) }) }));
    data.quizQs.forEach((q, i) => { const id = ids.get(q.img); if (id && !images[id].startsWith('=')) images[id] = `=quizQs[${i}].img`; });
    return { images, copies };
  }
  /* Part 1 is a backup of its own with everything except the songs. The other parts carry the songs, cut in pieces where needed. */
  function split(data) {
    const audio = data.audio || {}, asked = new Set(questionsOf(data).map((q) => q.aud));
    const shipped = new Map(emojiOf(data).filter((x) => x.aud && inApp(x) && !asked.has(x.aud)).map((x) => [x.aud, x.title]));
    emojiOf(data).forEach((x) => { if (x.aud && !inApp(x)) shipped.delete(x.aud); });
    const parts = [];
    let room = 0;
    Object.entries(audio).forEach(([id, b64]) => {
      if (shipped.has(id)) return;
      const cut = [];
      for (let at = 0; at < b64.length;) { // fill every file to the top: the fewer files the better
        if (!room) { parts.push([]); room = PART; }
        const text = b64.slice(at, at + room), piece = { id, i: cut.length, n: 0, data: text };
        parts[parts.length - 1].push(piece); cut.push(piece); room -= text.length; at += text.length;
      }
      cut.forEach((x) => { x.n = cut.length; });
    });
    const of = parts.length + 1, set = data.at || '';
    const leftOut = [...shipped].filter(([id]) => audio[id]).map(([id, title]) => ({ id, title, file: BAKED.music[title].file }));
    const note = `Backup of the Christmas games quiz, part 1 of ${of}. This part has every question, photo, task, name and point value.`
      + (of > 1 ? ' The other parts are JSON with "pieces": for each song id, join the "data" of its pieces in the order of "i" (there are "n") and put the text in this file under audio[id]. Then save this file as .json.' : ' Save it as .json to use it.')
      + ' In the app: host Menu > Backup > Restore from a file, choose all parts together. "images" that start with = point to a photo in quizQs.'
      + (leftOut.length ? ' "leftOut" lists songs that already ship with the app in the file named there, so they are not included.' : '');
    const first = Object.assign({ app: 'christmas-games', note, part: 1, of, set }, data, withoutTwins(data), { audio: {}, leftOut });
    return { list: [first, ...parts.map((pieces, k) => ({ app: SONGS, note: `Songs of the Christmas games quiz backup. How to join the parts is written in part 1.`, part: k + 2, of, set, pieces }))], leftOut };
  }
  /* The other way round: a whole backup, or all its parts in any order. `data` is null when only songs were chosen. */
  function join(files) {
    const data = files.find((f) => f && f.app === 'christmas-games' && Array.isArray(f.quizQs)) || null;
    const songs = files.filter((f) => f && f.app === SONGS && Array.isArray(f.pieces) && (!data || f.set === data.set)), audio = Object.assign({}, data && data.audio), found = {};
    if (!data && !songs.length) return null;
    songs.flatMap((f) => f.pieces).forEach((p) => { (found[p.id] = found[p.id] || { n: p.n, at: [] }).at[p.i] = p.data; });
    Object.entries(found).forEach(([id, f]) => { if (Array.from({ length: f.n }, (_, i) => f.at[i]).every((x) => typeof x === 'string')) audio[id] = f.at.join(''); });
    const of = (data || songs[0]).of || 1, have = new Set(songs.map((f) => f.part).concat(data ? 1 : []));
    return { data: data && Object.assign({}, data, { audio }), audio, missing: Array.from({ length: of }, (_, i) => i + 1).filter((n) => !have.has(n)) };
  }
  // Text files chosen by hand, as objects. Anything that is not JSON becomes null.
  const read = (list) => Promise.all([...list].map((f) => f.text().then((t) => { try { return JSON.parse(t); } catch (e) { return null; } })));

  const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const size = (bytes) => Math.max(0.1, bytes / 1e6).toFixed(1) + ' MB';
  const p = (text) => el('p', { class: 'sub' }, text);
  const FOR_CLAUDE = 'These files are one backup of my Christmas games quiz. Read the "note" at the start of part 1, join the parts, check that every question, photo and song is there, and keep it safe as a .json backup.';
  /* Every file is ready before its button shows, so the tap itself starts the download. Browsers block one that starts later. */
  function filesPanel(data) {
    const day = String(data.at || new Date().toISOString()).slice(0, 10), { list, leftOut } = split(data);
    const files = list.map((x, i) => new File([JSON.stringify(x)], `christmas-games-backup-${day}${list.length > 1 ? `-part-${i + 1}-of-${list.length}` : ''}.txt`, { type: 'text/plain' }));
    const said = el('p', { class: 'note', role: 'status' });
    const emoji = data.emojiSongs || [], audio = data.audio || {};
    const songs = new Set(data.quizQs.concat(emoji).map((x) => x.aud).filter(Boolean)), noPhoto = data.quizQs.filter((q) => isPtr(q.img)).length;
    const safe = new Set(emoji.filter(inApp).map((x) => x.aud)), noSong = [...songs].filter((id) => !audio[id] && !shippedSongs.has(id) && !safe.has(id)).length;
    const others = (data.copies || []).slice(1).filter((c) => JSON.stringify(c.data.quizQs) !== JSON.stringify(data.copies[0].data.quizQs)).length;
    const lost = [noPhoto && count(noPhoto, 'photo'), noSong && count(noSong, 'song')].filter(Boolean).join(' and ');
    const link = (f, label, cls) => {
      const a = el('a', { class: 'btn ' + cls, href: URL.createObjectURL(f), download: f.name }, label);
      a.addEventListener('click', () => { a.textContent = '✓ ' + label; said.textContent = 'Look in Downloads. On an iPhone: the Files app.'; });
      return a;
    };
    const canShare = (() => { try { return !!navigator.canShare && navigator.canShare({ files }); } catch (e) { return false; } })();
    const share = () => navigator.share({ files }).then(() => { said.textContent = 'Shared.'; }, (e) => { if (e.name !== 'AbortError') said.textContent = 'Sharing did not work here. Save the files instead.'; });
    const copy = async (e) => { const b = e.target; try { await navigator.clipboard.writeText(FOR_CLAUDE); b.textContent = '✓ Copied'; } catch (x) { prompt('Copy this message', FOR_CLAUDE); } };
    return el('div', { class: 'bk' },
      el('section', { class: 'tcard' }, el('h2', {}, count(data.quizQs.length, 'question')), p(`${count(data.quizQs.filter((q) => q.img).length - noPhoto, 'photo')}, ${count(songs.size - noSong, 'song')}`),
        others ? p(`${count(others, 'other saved version')} of the quiz ${others === 1 ? 'is' : 'are'} included too.`) : null,
        leftOut.length ? p(`${count(leftOut.length, 'EmojiMedia song')} ${leftOut.length === 1 ? 'is' : 'are'} already in the app, so ${leftOut.length === 1 ? 'it is' : 'they are'} left out.`) : null,
        lost ? p(`${lost} ${noPhoto + noSong === 1 ? 'is' : 'are'} not on this device. Save the files on the TV’s computer too.`) : null),
      el('div', { class: 'actions' },
        ...files.map((f, i) => link(f, files.length === 1 ? `Save the file (${size(f.size)})` : i ? `Save part ${i + 1}: songs (${size(f.size)})` : `Save part 1: questions (${size(f.size)})`, i ? 'quiet' : 'foil')),
        canShare ? el('button', { class: 'btn quiet', onclick: share }, files.length > 1 ? 'Share all parts' : 'Share the file') : null,
        el('button', { class: 'btn quiet', onclick: copy }, 'Copy the message for Claude'), said));
  }
  async function panel(live) {
    let data = null;
    try { data = await collect(live); } catch (e) { console.warn('backup', e); return p('The saved quiz could not be read here. Nothing was changed. Please tell Claude: ' + e.message); }
    return data ? filesPanel(data) : p('No quiz is saved in this browser. Open this page on the host phone, or on the computer that showed the TV page, in the same browser you used then.');
  }
  // A big backup file saved earlier, made into small ones. It never leaves this browser.
  async function fromFiles(list) {
    const r = join(await read(list));
    if (!r || !r.data) return p('That is not a quiz backup. Choose the file that starts with “christmas-games-backup”.');
    return filesPanel(r.data);
  }
  return { collect, panel, fromFiles, split, join, read };
})();
