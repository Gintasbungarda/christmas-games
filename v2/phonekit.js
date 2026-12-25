/* Velvet stage: the pieces both phones share (host and captain). */
(() => {
  const { el, COLORS } = XG;
  const TICK = '<svg viewBox="0 0 58 44" fill="none"><path d="M6 24l15 14L52 6" stroke="#0B2A17" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const fmtN = (n) => (Math.abs(n) >= 1000 ? String(n).replace(/(\d)(?=(\d{3})+$)/g, '$1\u00a0') : String(n)).replace('-', '−');
  const plus = (n) => (n > 0 ? '+' : '') + fmtN(n);
  const hex = (t) => COLORS[t.color].hex;
  const symbolFor = (g) => (CONFIG.gameSymbols || {})[String(g || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')] || '';
  // Every digit gets a box of the same width, so a running clock stands still.
  const digits = (node, str) => { if (node.dataset.v === str) return; node.dataset.v = str; node.replaceChildren(...[...str].map((c) => el('i', { class: /\d/.test(c) ? 'd' : c === ':' ? 'p' : '' }, c))); };
  const num = (str, cls) => { const n = el('div', { class: 'num iv ' + (cls || '') }); digits(n, str); return n; };
  const clock = (ms, up) => { const s = up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  /* Pictures are fetched ahead and kept in memory, so no screen waits for the network. pic(url) gives the kept copy,
     thumb(url) the same for a game symbol: until the full picture is here, the small one that comes with the page (thumbs.js). */
  const kept = {}, asked = new Set();
  const phoneFile = (src) => String(src || '').replace('fish-ring.webp', 'fish-ring-s.webp');
  const pic = (src) => kept[phoneFile(src)] || phoneFile(src);
  const thumb = (src) => kept[src] || THUMBS[src] || pic(src);
  async function keep(list) {
    const todo = [...new Set(list.map(phoneFile))].filter((f) => f && !asked.has(f));
    todo.forEach((f) => asked.add(f));
    const next = async () => {
      const f = todo.shift(); if (!f) return;
      try { const r = await fetch(f); if (!r.ok) throw 0; const im = new Image(); im.src = URL.createObjectURL(await r.blob()); await im.decode(); kept[f] = im.src; if (THUMBS[f]) document.querySelectorAll('img').forEach((i) => { if (i.src === THUMBS[f]) i.src = im.src; }); } catch (e) { asked.delete(f); } // tried again with the next state
      return next();
    };
    await Promise.all([next(), next(), next()]);
  }
  // Called with every state from the TV: the teams first, then the big game symbols.
  let loading = false;
  async function keepPictures(S) {
    if (loading || !S) return; loading = true;
    const games = Object.values(CONFIG.gameSymbols || {});
    await keep((S.teams || []).map((t) => XG.symbolImg(t.symbol, t.color))); await keep(games);
    loading = false;
  }
  const sym = (t, cls) => el('img', { class: 'sym ' + (cls || ''), src: pic(XG.symbolImg(t.symbol, t.color)), alt: '' });
  // One picture in warm light. color = the light behind it.
  const hero = (src, color, cls) => el('div', { class: 'hero ' + (cls || ''), style: `--g:${color || '#D9A441'}` }, src ? el('img', { src: thumb(src), alt: '' }) : null);
  const row = (t, right, o = {}) => el('div', { class: 'row' + (o.win ? ' win' : '') + (o.off ? ' off' : '') }, sym(t), el('div', { class: 'rt' }, el('b', {}, t.name), o.sub ? el('span', {}, o.sub) : null), right == null ? null : right.nodeType ? right : el('div', { class: o.word ? 'rw' + (o.on ? ' gold' : '') : 'rn' }, right));
  const places = (scores) => scores.map((v) => 1 + scores.filter((x) => x > v).length);
  // Teams from first to last. The winner's row is gold.
  function ranked(teams, scores, o = {}) {
    const pl = places(scores), top = Math.max(...scores);
    return el('div', { class: 'rows' }, ...teams.map((t, i) => i).sort((a, b) => scores[b] - scores[a]).map((i) => row(teams[i], o.plus ? plus(scores[i]) : fmtN(scores[i]), { win: o.win !== false && pl[i] === 1 && top > 0 })));
  }
  const status = (teams, info) => el('div', { class: 'stat' }, ...teams.map((t, i) => { const o = info(t, i); return el('div', { class: o.on ? 'on' : '', style: `--g:${hex(t)}` }, el('div', { class: 'si' }, sym(t)), el('b', {}, t.name), el('span', {}, o.txt)); }));
  const seal = () => el('div', { class: 'seal', html: TICK });
  const N = 14;
  function garland(lit) {
    const w = 390, y = (x) => { const t = ((x + .01) % 130) / 130; return 4 + 11 * 4 * t * (1 - t); };
    const g = el('div', { class: 'garland', html: `<svg viewBox="0 0 390 20"><path d="M0 4 Q65 26 130 4 T260 4 T390 4" fill="none" stroke="#04150B" stroke-width="2"/></svg>` });
    for (let i = 0; i < N; i++) { const x = w / N * (i + .5); g.append(el('i', { style: `left:${(x / w * 100).toFixed(2)}%;top:${y(x).toFixed(0)}px` })); }
    setLit(g, lit); return g;
  }
  function setLit(g, share) { if (!g) return; const n = Math.max(0, Math.min(N, Math.ceil(share * N))); if (g.dataset.n === String(n)) return; g.dataset.n = n; g.querySelectorAll('i').forEach((b, i) => b.classList.toggle('on', i < n)); }
  const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };
  // Shrink a line until it fits its box; only a word that is still too long at the smallest size may break.
  const fit = (node, min) => {
    requestAnimationFrame(() => {
      node.style.overflowWrap = 'normal';
      let s = parseFloat(getComputedStyle(node).fontSize);
      while (s > (min || 18) && node.scrollWidth > node.clientWidth + 1) { s -= 1; node.style.fontSize = s + 'px'; }
      node.style.overflowWrap = '';
    });
    return node;
  };

  /* Words never break in the middle. Every text in a group gets the same size: small enough for one line if that takes
     little shrinking, otherwise small enough for its longest word. Runs by itself on every new screen. */
  const GROUPS = '.opts, .order, .doors, .niches, .rows, .items, .stat, .badge, .hd, .secret, .view';
  const TEXTS = '.opt span, .tileopt span, .well.res, .say span, .doors span, .niches span, .rt b, .item b, .th b, .stat b, .qrow b, .badge b, .hd b, .secret b, .secret strong, .cap > h1, .nm';
  function neededSize(node) {
    const top = parseFloat(getComputedStyle(node).fontSize), least = Math.max(11, top * .6), one = top * .8, st = node.style;
    const fits = () => node.scrollWidth <= node.clientWidth + 1;
    let size = top;
    st.overflowWrap = 'normal'; st.whiteSpace = 'nowrap';
    for (let s = top; s >= one && size === top; s -= .5) { st.fontSize = s + 'px'; if (fits()) { size = s; break; } if (s - .5 < one) size = 0; }
    if (!size) { st.whiteSpace = ''; for (size = top; size > least; size -= .5) { st.fontSize = size + 'px'; if (fits()) break; } }
    st.whiteSpace = ''; st.fontSize = '';
    return { size, top };
  }
  function fitWords(root) {
    const groups = new Map();
    root.querySelectorAll(TEXTS).forEach((n) => {
      if (n.style.fontSize && !n.dataset.fw) return; // already fitted on its own
      n.style.fontSize = '';
      if (!n.clientWidth) return;
      const g = n.closest(GROUPS) || root; if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push([n, neededSize(n)]);
    });
    groups.forEach((list) => {
      const all = Math.max(.78, Math.min(...list.map(([, r]) => r.size / r.top))); // one extreme word shrinks itself, not everybody
      list.forEach(([n, r]) => { const k = Math.min(all, r.size / r.top); if (k < 1) { n.style.fontSize = r.top * k + 'px'; n.dataset.fw = 1; } if (n.scrollWidth > n.clientWidth + 1) n.style.overflowWrap = ''; });
    });
  }
  const refit = () => fitWords(document.body);
  new MutationObserver(refit).observe(document.body, { childList: true, subtree: true });
  addEventListener('resize', refit);
  if (document.fonts) document.fonts.ready.then(refit);

  // Keep the screen awake while the page is open: a sleeping phone drops its connection.
  let lock = null;
  const awake = async () => { try { if (!lock && document.visibilityState === 'visible' && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { lock = null; } };
  addEventListener('pointerdown', awake); document.addEventListener('visibilitychange', awake); awake();

  window.PH = { pic, thumb, keepPictures, TICK, fmtN, plus, hex, symbolFor, digits, num, clock, sym, hero, row, ranked, places, status, seal, garland, setLit, buzz, fit };
})();
