/* Christmas games · captain phone: name, colour and symbol for one team. */
(() => {
  const { $, el, SYMBOLS, COLORS } = XG;
  const P = XG.hashParams();
  const ROOM = (P.r || '').toUpperCase();
  const TEAM = parseInt(P.t, 10);
  const KEY = P.k || '';
  const app = $('#view');
  if (!ROOM || !KEY || isNaN(TEAM)) { app.append(el('div', { class: 'body' }, 'This code is missing something. Scan your team code on the TV again.')); return; }

  let S = null;
  let themeShown = false;
  let tilesShown = false, lastKKey = '', kTimer = null, kRow = [], kRound = -1;
  let mathShown = false, lastMKey = '', mTimer = null;
  let emojiShown = false, lastEKey = '', eTimer = null;
  let sentAns = null; // my last answer: survives a state message that was sent before the TV had it
  let step = 0; // 0 welcome, 1 name, 2 color, 3 symbol, 4 success
  let pick = null; // { name, color, symbol }
  let sentReady = false;
  let skew = 0, quizShown = false, qTimer = null, lastQKey = '';
  const tvNow = () => Date.now() + skew;

  let lastSt = 'connecting'; const t0 = Date.now();
  function connView() {
    if (S) return;
    const slow = Date.now() - t0 > 10000;
    const msg = lastSt === 'notv' ? 'The TV is not answering yet.' : lastSt === 'online' ? 'Connected. Waiting for the TV to reply…' : 'Connecting to the TV…';
    let err = ''; try { err = client.error(); } catch (e) {}
    app.replaceChildren(el('div', { class: 'view center' }, el('div', { class: 'title' }, msg),
      slow ? el('div', { class: 'body' }, 'Make sure the phone is on the same Wi‑Fi as the TV (not mobile data or a guest network) and the TV page is open.' + (err ? ' [' + err + ']' : '')) : null,
      slow ? el('button', { class: 'btn', style: 'margin-top:24px', onclick: () => { try { client.reconnect(); } catch (e) { location.reload(); } } }, 'Try again') : null));
  }
  setInterval(() => { if (!S) connView(); }, 3000);
  const client = XG.createClient(ROOM, {
    onStatus(st) {
      const c = $('#conn');
      c.classList.toggle('on', st === 'online');
      c.lastChild.textContent = st === 'online' ? 'Connected' : st === 'notv' ? 'Looking for the TV…' : 'Connecting…';
      lastSt = st; if (!S) connView();
    },
    onOpen() { client.send({ t: 'hello', role: 'captain', team: TEAM, key: KEY }); },
    onMessage(m) {
      if (m.t === 'denied') { app.replaceChildren(el('div', { class: 'view center' }, el('div', { class: 'title' }, 'This code has expired'), el('div', { class: 'body' }, 'The teams were drawn again. Scan your new team code on the TV.'))); S = null; return; }
      if (m.t !== 'state') return;
      XG.checkVersion(m.s.ver);
      if (window.I18N) I18N.set(m.s.lang || 'lt');
      const first = !S;
      S = m.s;
      skew = m.s.now - Date.now();
      const zz = S.qz;
      if (zz && zz.phase === 'q' && sentAns && sentAns.idx === zz.idx && !zz.answered) {
        zz.answered = true; zz.mine = sentAns.a; // keep my answer locked in the UI
        if (Date.now() - sentAns.at > 1500) { client.send({ t: 'cmd', c: 'answer', a: sentAns.a }); sentAns.at = Date.now(); } // TV still lacks it: resend (duplicates are ignored)
      }
      const t = S.teams[TEAM];
      if (!t) return;
      if (first) {
        pick = { name: t.name, color: t.color, symbol: t.symbol };
        step = t.ready ? 4 : 0;
        render();
      } else if (S.kz || tilesShown || S.mz || mathShown || S.ez || emojiShown || S.qz || S.stage === 'theme' || themeShown || step >= 2 || quizShown) render(); // taken colours/symbols and the quiz change live
    },
  });
  // Send a command and keep retrying for up to 10 s while the link comes back (no alert, no lost taps).
  function sendReliable(msg, onFail) {
    if (client.send(msg)) return;
    let tries = 0;
    const iv = setInterval(() => { if (client.sendQuiet(msg)) { clearInterval(iv); return; } if (++tries > 33) { clearInterval(iv); onFail && onFail(); } }, 300);
  }
  const send = (extra) => client.send({ t: 'cmd', c: 'setTeam', ...extra });
  const team = () => S.teams[TEAM];
  const locked = () => S && !['captains', 'teams', 'drawing'].includes(S.stage);

  function frame(parts, { primary, onPrimary, back, onBack, dots }) {
    const v = el('div', { class: 'view' });
    if (dots != null) v.append(el('div', { class: 'dots', style: 'margin-bottom:24px' }, ...[1, 2, 3].map((k) => el('i', { class: k === dots ? 'on' : '' }))));
    parts.forEach((p) => p && v.append(p));
    v.append(el('div', { class: 'spacer' }));
    const a = el('div', { class: 'actions' });
    if (primary) a.append(el('button', { class: 'btn', onclick: onPrimary }, primary));
    if (back) a.append(el('button', { class: 'link', onclick: onBack }, back));
    v.append(a);
    return v;
  }
  const go = (n) => { step = n; render(); window.scrollTo(0, 0); };

  const symbolFor = (g) => (CONFIG.gameSymbols || {})[String(g || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')] || '';
  const themeArt = (i) => { const src = symbolFor((S.themeGames || [])[i] || S.themes[i]); return src ? el('img', { src, alt: '' }) : el('b', {}, String(i + 1)); };
  function renderTheme() {
    const th = S.th || { pick: -1 };
    const t = team(); const hex = COLORS[t.color].hex;
    const top = el('div', { class: 'qz-top', style: `--tc:${hex}` }, el('i'), el('span', {}, t.name));
    const lead = (S.leaders || []).filter((i) => S.teams[i]);
    const mine = lead.includes(TEAM);
    let v;
    if (th.pick >= 0) {
      v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'th-chosen' }, themeArt(th.pick)), el('div', { class: 'eyebrow' }, 'Theme chosen'), el('div', { class: 'title' }, S.themes[th.pick]),
        el('div', { class: 'body' }, 'Watch the TV!'), el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    } else if (mine) {
      const list = el('div', { class: 'th-grid' });
      S.themes.forEach((name, i) => {
        const used = S.themesUsed.includes(i);
        const shown = used ? (S.themeGames || [])[i] || name : name;
        list.append(el('button', { class: 'th-card' + (used ? ' off' : ''), disabled: used ? 'disabled' : null,
          onclick: () => { if (navigator.vibrate) navigator.vibrate(20); if (!client.send({ t: 'cmd', c: 'pickTheme', i })) alert('Reconnecting to the TV. Wait a moment and tap again.'); } },
          themeArt(i), el('span', {}, shown), used ? el('em', {}, 'Played') : null));
      });
      v = el('div', { class: 'view' }, top, el('div', { class: 'eyebrow', style: 'text-align:center' }, 'Your team is leading'), el('div', { class: 'title th-title', style: 'text-align:center' }, 'Pick the next game'), list, el('div', { class: 'spacer' }));
    } else {
      v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, 'Next game'),
        el('div', { class: 'title' }, 'Leaders are choosing'), el('div', { class: 'body' }, lead.map((i) => S.teams[i].name).join(' & ') + ' picks the next game. Watch the TV.'),
        el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    }
    app.replaceChildren(v);
  }

  function renderTiles(still) {
    const z = S.kz, t = team(), hex = COLORS[t.color].hex;
    const top = el('div', { class: 'qz-top', style: `--tc:${hex}` }, el('i'), el('span', {}, t.name));
    const szs0 = () => `width:${ps0()}px;height:${ps0()}px`;
    const ps0 = () => (z.len >= 7 ? 58 : Math.min(58, Math.floor((326 - 8 * (z.len - 1)) / z.len)));
    const tile = (k, cls, big) => el('div', { class: 'ktile ' + (cls || ''), style: (big ? '' : szs0()) + `;background-image:${XG.tileUrl[['wreath', 'diagonal', 'halfmoon', 'arcs', 'sparkle', 'gift', 'sprigs', 'snowflake'][k]]}` });
    const ps = z.len >= 7 ? 58 : Math.min(58, Math.floor((326 - 8 * (z.len - 1)) / z.len));
    const rowStyle = z.len >= 7 ? `max-width:${4 * 58 + 3 * 9 + 6}px;margin-left:auto;margin-right:auto` : '';
    const szs = `width:${ps}px;height:${ps}px`;
    const slots = (row, cb) => el('div', { class: 'krow5', style: rowStyle }, ...Array.from({ length: z.len }, (_, i) => row[i] != null ? Object.assign(tile(row[i]), { onclick: cb ? () => cb(i) : null }) : el('div', { class: 'kslot5', style: szs })));
    let v;
    if (z.round !== undefined) {}
    if (kRound !== z.r) { kRow = []; kRound = z.r; }
    if (z.phase === 'intro') v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, 'Get ready'), el('div', { class: 'title', style: 'font-size:44px;line-height:52px' }, 'Kalėdų eilutė'),
      el('div', { class: 'body' }, `Remember the order of the tiles shown on the TV, then rebuild it here. ${z.rounds} rounds: ${z.lens.join(', ')} tiles.`), el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    else if (z.phase === 'watch') v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, `Round ${z.r + 1} of ${z.rounds}`), el('div', { class: 'title' }, 'Watch the TV'),
      el('div', { class: 'big', style: 'font-size:64px;margin-top:16px' }, `${z.shown} / ${z.len}`), el('div', { class: 'body' }, 'Remember the order!'), el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    else if (z.phase === 'build' && !z.sent) {
      const left = el('div', { class: 'eyebrow', style: 'text-align:center' }, '');
      const row = slots(kRow, (i) => { kRow.splice(i, 1); renderTiles(true); });
      const pal = el('div', { class: 'kpal' }, ...Array.from({ length: z.pal }, (_, k) => { const used = kRow.includes(k); const b = tile(k, used ? 'used' : '', true); b.onclick = () => { if (used || kRow.length >= z.len) return; if (navigator.vibrate) navigator.vibrate(10); kRow.push(k); renderTiles(true); }; return b; }));
      const sendBtn = el('button', { class: 'btn', onclick: () => { if (!kRow.length) return; sendBtn.disabled = true; sendReliable({ t: 'cmd', c: 'tilesSend', row: kRow.slice() }, () => { sendBtn.disabled = false; }); } }, 'Send my row');
      v = el('div', { class: 'view' }, top, left, el('div', { class: 'title', style: 'font-size:34px;line-height:40px;margin-top:8px' }, 'Your row'), row,
        el('div', { class: 'hint', style: 'text-align:left;margin:10px 0 16px' }, 'Tap a tile below to add it. Tap a tile in your row to remove it.'), pal, el('div', { class: 'spacer' }), el('div', { class: 'actions' }, sendBtn));
      const tick = () => { const s = Math.ceil(Math.max(0, z.startAt + z.dur * 1000 - tvNow()) / 1000); left.textContent = `KALĖDŲ EILUTĖ · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      tick(); clearInterval(kTimer); kTimer = setInterval(tick, 250);
    } else if (z.phase === 'build') v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'title' }, 'Row sent!'), slots(z.row || [], null), el('div', { class: 'body', style: 'margin-top:16px' }, 'Waiting for the other teams. Look at the TV.'), el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    else {
      const g = z.gained;
      const rr = z.row || [];
      v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, 'The right order'), slots(z.seq || [], null),
        el('div', { class: 'eyebrow', style: 'margin-top:20px' }, 'Your row'), el('div', { class: 'krow5', style: rowStyle }, ...Array.from({ length: z.len }, (_, i) => rr[i] != null ? tile(rr[i], rr[i] === (z.seq || [])[i] ? 'ok' : 'no') : el('div', { class: 'kslot5', style: szs }))),
        el('div', { class: 'big', style: `font-size:72px;margin-top:16px;color:#7BE0A0` }, '+' + g),
        el('div', { class: 'card', style: 'margin-top:16px;min-width:220px' }, el('div', { class: 'eyebrow' }, 'Total'), el('div', { class: 'title', style: 'margin-top:4px' }, String(z.score))),
        el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    }
    if (still) v.style.animation = 'none';
    app.replaceChildren(v);
  }

  function renderMath() {
    const z = S.mz, t = team(), hex = COLORS[t.color].hex;
    const top = el('div', { class: 'qz-top', style: `--tc:${hex}` }, el('i'), el('span', {}, t.name));
    let v;
    if (z.phase === 'intro') v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, 'Get ready'), el('div', { class: 'title', style: 'font-size:48px;line-height:56px' }, 'SkaičOK'),
      el('div', { class: 'body' }, `All teams answer the same sums at once for ${z.dur} seconds. Each right answer is ${z.pts} points.`), el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    else if (z.phase === 'ready') v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, 'Get ready'), el('div', { class: 'title' }, 'Almost time!'),
      el('div', { class: 'body' }, 'Your sums appear on the TV in your team card. Type each answer here and press Send.'), el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    else if (z.phase === 'done') v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, 'Time is up'), el('div', { class: 'big', style: 'font-size:96px' }, String(z.correct)),
      el('div', { class: 'body' }, `right answers · +${z.correct * z.pts} points`), el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    else {
      const left = el('div', { class: 'big', style: 'font-size:64px;text-align:center' }, '');
      const inp = el('input', { class: 'ans-in', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '?', style: 'width:100%;font-size:56px;text-align:center;padding:16px;border-radius:24px;border:3px solid #C9A45C;background:rgba(242,239,230,.1);color:#F2EFE6;box-sizing:border-box' });
      const go2 = () => { const val = inp.value.trim(); if (!val) return; if (navigator.vibrate) navigator.vibrate(20); sendReliable({ t: 'cmd', c: 'mathAns', v: val, q: z.q }); inp.value = ''; inp.disabled = true; };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go2(); });
      const fb = z.last ? el('div', { class: 'eyebrow', style: `text-align:center;color:${z.last.ok ? '#7BE0A0' : '#E0705F'}` }, z.last.ok ? '✓ Right!' : '✗ Not quite') : el('div', { class: 'eyebrow', style: 'text-align:center' }, 'Type your answer');
      const sum = el('div', { class: 'big', style: 'font-size:56px;text-align:center;margin-top:8px' }, z.qt + ' = ?');
      v = el('div', { class: 'view center' }, top, left, sum, el('div', { class: 'spacer' }), fb, el('div', { style: 'height:12px' }), inp, el('div', { style: 'height:16px' }), el('button', { class: 'btn', onclick: go2 }, 'Send'),
        el('div', { class: 'body', style: 'margin-top:12px' }, `${z.correct} right so far`), el('div', { class: 'spacer' }));
      const tick = () => { const s = Math.ceil(Math.max(0, z.startAt + z.dur * 1000 - tvNow()) / 1000); left.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      tick(); mTimer = setInterval(tick, 250);
      setTimeout(() => inp.focus(), 50);
    }
    app.replaceChildren(v);
  }

  function renderEmoji() {
    const z = S.ez, t = team(), hex = COLORS[t.color].hex;
    const top = el('div', { class: 'qz-top', style: `--tc:${hex}` }, el('i'), el('span', {}, t.name));
    const head = (txt) => el('div', { class: 'eyebrow', style: 'text-align:center' }, txt);
    let v;
    if (z.phase === 'intro') {
      v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, 'Get ready'), el('div', { class: 'title', style: 'font-size:48px;line-height:56px' }, 'EmojiMedia'),
        el('div', { class: 'body' }, 'The TV shows a song in emoji. Press the button when your team knows it. Right +20, wrong −10 and you are out for that song.'), el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    } else if (z.phase === 'play' || z.phase === 'buzzed') {
      const left = el('div', { class: 'big', style: 'font-size:64px;text-align:center' }, '');
      const mb = z.mult > 1 ? el('div', { class: 'xbadge' }, z.mult === 2 ? 'DOUBLE POINTS!' : z.mult === 3 ? 'TRIPLE POINTS!' : '×' + z.mult + ' POINTS') : null;
      let cls = 'buzz', label = 'I KNOW IT!', hint = 'Press when your team knows the song. Be first!', dis = false;
      if (z.paused) { cls = 'buzz off'; label = 'PAUSED'; hint = 'Game paused. Back in a moment.'; dis = true; }
      else if (z.phase === 'buzzed' && z.mine) { cls = 'buzz mine'; label = 'YOUR TURN'; hint = 'Say the song out loud. The host decides if it is right.'; dis = true; }
      else if (z.phase === 'buzzed') { cls = 'buzz off'; label = 'WAIT'; hint = `${z.buzzName} buzzed first. If they are wrong, the button comes back.`; dis = true; }
      else if (z.out) { cls = 'buzz off'; label = 'YOU ARE OUT'; hint = 'Your team answered wrong. Wait for the next song.'; dis = true; }
      const b = el('button', { class: cls, disabled: dis ? 'disabled' : null, onclick: () => { if (navigator.vibrate) navigator.vibrate(40); b.disabled = true; sendReliable({ t: 'cmd', c: 'buzz' }, () => { b.disabled = false; }); } }, label);
      v = el('div', { class: 'view center' }, top, el('div', { class: 'eyebrow' }, `EmojiMedia · song ${z.idx + 1} of ${z.total}`), mb, left, el('div', { class: 'spacer' }), b, el('div', { class: 'spacer' }), el('div', { class: 'body', style: 'min-height:66px' }, hint), el('div', { class: 'spacer' }));
      const tick = () => { const ms = z.phase === 'buzzed' ? z.pausedLeft : Math.max(0, z.startAt + z.dur * 1000 - tvNow()); const s = Math.ceil(ms / 1000); left.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      tick(); eTimer = setInterval(tick, 250);
    } else {
      const g = z.gained;
      v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }), el('div', { class: 'eyebrow' }, 'The song was'), el('div', { class: 'title' }, z.title || ''),
        el('div', { class: 'big', style: `font-size:72px;margin-top:12px;color:${g > 0 ? '#7BE0A0' : g < 0 ? '#E0705F' : 'inherit'}` }, g > 0 ? '+' + g : g < 0 ? '−' + Math.abs(g) : '0'),
        el('div', { class: 'card', style: 'margin-top:24px;min-width:220px' }, el('div', { class: 'eyebrow' }, 'EmojiMedia total'), el('div', { class: 'title', style: 'margin-top:4px' }, String(z.score))),
        el('div', { class: 'spacer' }), el('div', { class: 'spacer' }), el('div', { class: 'hint' }, 'Next song coming up on the TV'));
    }
    app.replaceChildren(v);
  }

  function render() {
    if (!S || !pick) return;
    if (S.kz) {
      const z = S.kz, key = [z.phase, z.r, z.sent, z.paused, z.shown, z.gained].join('|');
      if (tilesShown && key === lastKKey) return;
      lastKKey = key; tilesShown = true; clearInterval(qTimer); clearInterval(eTimer); clearInterval(mTimer); return renderTiles();
    }
    if (tilesShown) { tilesShown = false; lastKKey = ''; clearInterval(kTimer); }
    if (S.mz) {
      const z = S.mz, key = [z.phase, z.q, z.correct, z.paused].join('|');
      if (mathShown && key === lastMKey) return;
      lastMKey = key; mathShown = true; clearInterval(qTimer); clearInterval(eTimer); clearInterval(mTimer); return renderMath();
    }
    if (mathShown) { mathShown = false; lastMKey = ''; clearInterval(mTimer); }
    if (S.ez) {
      const z = S.ez, key = [z.phase, z.idx, z.buzzed, z.out, z.paused, z.gained].join('|');
      if (emojiShown && key === lastEKey) return;
      lastEKey = key; emojiShown = true; clearInterval(qTimer); clearInterval(eTimer); return renderEmoji();
    }
    if (emojiShown) { emojiShown = false; lastEKey = ''; clearInterval(eTimer); }
    if (S.stage === 'theme' && S.th) { themeShown = true; clearInterval(qTimer); quizShown = false; lastQKey = ''; return renderTheme(); }
    themeShown = false;
    if (S.qz) {
      const z = S.qz, key = [z.phase, z.idx, z.answered, z.mine, z.gained, z.total].join('|');
      if (quizShown && key === lastQKey) return; // keep what's being typed
      lastQKey = key; quizShown = true; clearInterval(qTimer); return renderQuiz();
    }
    clearInterval(qTimer);
    quizShown = false; lastQKey = '';
    const t = team();
    const hex = COLORS[pick.color].hex;
    let v;
    if (step === 0) {
      v = frame([
        el('div', { class: 'center', style: 'display:flex;flex-direction:column;align-items:center;margin-top:24px' },
          el('i', { class: 'cdot-top', style: `background:${hex}` }),
          el('img', { class: 'wmascot', src: SYMBOLS[pick.symbol].img, alt: '' }),
          el('div', { class: 'eyebrow', style: 'margin-top:32px' }, "You're the captain of"),
          el('div', { class: 'title' }, t.name),
          el('div', { class: 'body' }, t.members.length ? `With ${t.members.join(', ')}.` : ''),
          el('div', { class: 'body' }, 'Rename your team, pick a colour and a symbol before the games begin.')),
      ], { primary: 'Set up your team', onPrimary: () => go(1) });
    } else if (step === 1) {
      const input = el('input', { maxlength: '22', value: pick.name, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'next' });
      input.addEventListener('input', () => { pick.name = input.value; });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') next(); });
      const next = () => { pick.name = (input.value.trim() || t.name).slice(0, 22); send({ name: pick.name }); go(2); };
      v = frame([
        el('div', { class: 'eyebrow' }, 'Step 1 of 3'), el('div', { class: 'title' }, 'Name your team'),
        el('div', { class: 'field' }, input), el('div', { class: 'hint' }, 'Tap to edit · Up to 22 characters'),
      ], { dots: 1, primary: 'Next: Pick a colour', onPrimary: next, back: 'Back', onBack: () => go(0) });
    } else if (step === 2) {
      const takenC = new Set(S.teams.filter((o, i) => i !== TEAM).map((o) => o.color));
      if (takenC.has(pick.color)) pick.color = t.color;
      const grid = el('div', { class: 'swatches' });
      Object.entries(COLORS).forEach(([k, c]) => {
        const isTaken = takenC.has(k);
        grid.append(el('button', { class: 'sw' + (pick.color === k ? ' on' : '') + (isTaken ? ' taken' : ''), disabled: isTaken ? 'disabled' : null, onclick: () => { pick.color = k; send({ color: k }); render(); } }, el('i', { style: `background:${c.hex}` }), isTaken ? 'Taken' : c.label));
      });
      v = frame([
        el('div', { class: 'eyebrow' }, 'Step 2 of 3'), el('div', { class: 'title' }, 'Pick your colour'), grid,
        el('div', { class: 'hint', style: 'margin-top:24px' }, 'Your card border and dot use this colour on the TV.'),
      ], { dots: 2, primary: 'Next: Pick a symbol', onPrimary: () => go(3), back: 'Back', onBack: () => go(1) });
    } else if (step === 3) {
      const taken = new Set(S.teams.filter((o, i) => i !== TEAM).map((o) => o.symbol));
      if (taken.has(pick.symbol)) pick.symbol = t.symbol;
      const grid = el('div', { class: 'symbols' });
      Object.entries(SYMBOLS).forEach(([k, s]) => {
        const isTaken = taken.has(k);
        grid.append(el('button', { class: 'sym' + (pick.symbol === k ? ' on' : '') + (isTaken ? ' taken' : ''), disabled: isTaken ? 'disabled' : null, onclick: () => { pick.symbol = k; send({ symbol: k }); render(); } },
          el('img', { src: s.img, alt: '' }), isTaken ? 'Taken' : s.label));
      });
      v = frame([el('div', { class: 'eyebrow' }, 'Step 3 of 3'), el('div', { class: 'title' }, 'Pick your symbol'), grid],
        { dots: 3, primary: 'Save my team', onPrimary: () => { send({ name: pick.name, color: pick.color, symbol: pick.symbol, ready: true }); sentReady = true; go(4); }, back: 'Back', onBack: () => go(2) });
    } else {
      const tt = team();
      v = frame([
        el('div', { class: 'center', style: 'display:flex;flex-direction:column;align-items:center;margin-top:24px' },
          el('div', { class: 'check', html: '<svg viewBox="0 0 30 30" fill="none"><path d="M6 15.5l6 6L24 9" stroke="#1CA851" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
          el('div', { class: 'eyebrow', style: 'margin-top:24px' }, "You're all set"),
          el('div', { class: 'title' }, 'Team saved!')),
        el('div', { class: 'summary', style: `--tc:${COLORS[tt.color].hex}` }, el('img', { src: SYMBOLS[tt.symbol].img, alt: '' }),
          el('div', {}, el('b', {}, tt.name), el('span', {}, el('i'), `${COLORS[tt.color].label} · ${SYMBOLS[tt.symbol].label}`))),
        el('div', { class: 'hint', style: 'text-align:center;margin-top:20px' }, locked() ? 'The games have started. Good luck!' : 'Your team is on the TV now.'),
      ], locked() ? {} : { primary: 'Edit my team', onPrimary: () => { send({ ready: false }); go(1); } });
      v.querySelector('.btn') && v.querySelector('.btn').classList.add('ghost');
    }
    app.replaceChildren(v);
  }
  let msel = new Set(), msKey = -1, ord = [], orKey = -1;
  function renderQuiz() {
    const z = S.qz;
    const t = team();
    const hex = COLORS[t.color].hex;
    const top = el('div', { class: 'qz-top', style: `--tc:${hex}` }, el('i'), el('span', {}, t.name));
    let v;
    if (z.phase === 'intro' || z.phase === 'done') {
      v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }),
        el('div', { class: 'eyebrow' }, 'Get ready'), el('div', { class: 'title', style: 'font-size:56px;line-height:64px' }, 'Quiz'),
        el('div', { class: 'body' }, `${z.total} questions · ${z.dur} seconds each. Answer fast for more points. Your whole team uses this phone.`),
        el('div', { class: 'spacer' }), el('div', { class: 'spacer' }));
    } else if (z.phase === 'q') {
      const left = el('div', { class: 'qz-left' });
      const head = el('div', { class: 'qz-head' }, el('div', { class: 'eyebrow' }, z.bonus ? 'Bonus · double points' : `Question ${z.idx + 1} of ${z.total}`), left);
      const body = el('div', { class: 'qz-body' });
      const locked = z.answered || z.paused;
      if (z.paused) body.append(el('div', { class: 'body', style: 'text-align:center' }, 'Game paused. Back in a moment.'));
      if (z.type === 'text') {
        const input = el('input', { class: 'qz-input', placeholder: 'Type your answer', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'send', value: locked ? String(z.mine) : '', disabled: locked ? 'disabled' : null });
        const send = () => { const a = input.value.trim(); if (!a || z.answered) return; if (navigator.vibrate) navigator.vibrate(20); if (!client.send({ t: 'cmd', c: 'answer', a })) { alert('Reconnecting to the TV. Wait a moment and tap again.'); return; } z.answered = true; z.mine = a; sentAns = { idx: z.idx, a: a, at: Date.now() }; render(); };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
        body.append(input, el('button', { class: 'btn', disabled: locked ? 'disabled' : null, onclick: send }, locked ? 'Sent' : 'Send answer'));
      } else {
        if (z.type === 'order') {
          // Drag the tiles into the right order. Starts shuffled; Send always works.
          if (orKey !== z.idx) { orKey = z.idx; ord = z.perm.slice(); }
          const n = z.options.length;
          const list = el('div', { class: 'qz-order' });
          const sendBtn = el('button', { class: 'btn', disabled: locked ? 'disabled' : null, onclick: () => { if (z.answered) return; if (navigator.vibrate) navigator.vibrate(20); const a = ord.slice(); if (!client.send({ t: 'cmd', c: 'answer', a })) { alert('Reconnecting to the TV. Wait a moment and tap again.'); return; } z.answered = true; z.mine = a; sentAns = { idx: z.idx, a, at: Date.now() }; render(); } }, locked ? 'Sent' : 'Send this order');
          const draw = () => {
            const cur = z.answered ? z.mine : ord;
            list.replaceChildren(...cur.map((id, pos) => {
              const txt = z.options[z.perm.indexOf(id)];
              const item = el('div', { class: 'qz-opt qz-or' + (locked ? ' off' : '') }, el('b', { class: 'c' + (pos % 4) }, String(pos + 1)), el('span', {}, txt), locked ? null : el('em', { class: 'grip' }, '⋮⋮'));
              if (!locked) item.addEventListener('pointerdown', (e) => {
                e.preventDefault(); item.setPointerCapture(e.pointerId);
                const kids = Array.from(list.children); const h = item.offsetHeight + 10; const y0 = e.clientY; let tgt = pos;
                item.classList.add('drag');
                kids.forEach((k) => { if (k !== item) k.classList.add('slide'); });
                const move = (ev) => {
                  const dy = ev.clientY - y0; item.style.transform = `translateY(${dy}px)`;
                  tgt = Math.max(0, Math.min(n - 1, Math.round(pos + dy / h)));
                  kids.forEach((k, j) => { if (k === item) return; k.style.transform = (pos < j && j <= tgt) ? `translateY(${-h}px)` : (tgt <= j && j < pos) ? `translateY(${h}px)` : ''; });
                };
                const up = () => {
                  item.removeEventListener('pointermove', move); item.removeEventListener('pointerup', up); item.removeEventListener('pointercancel', up);
                  if (tgt !== pos) { const [m] = ord.splice(pos, 1); ord.splice(tgt, 0, m); if (navigator.vibrate) navigator.vibrate(10); }
                  draw();
                };
                item.addEventListener('pointermove', move); item.addEventListener('pointerup', up); item.addEventListener('pointercancel', up);
              });
              return item;
            }));
          };
          draw();
          body.append(el('div', { class: 'qz-how' }, el('b', {}, 'Drag the tiles'), el('span', {}, ' into the right order: first at the top, last at the bottom. Then press Send.')), list, sendBtn);
        } else if (z.multi) {
          if (msKey !== z.idx) { msKey = z.idx; msel = new Set(); }
          const sel = z.answered ? new Set(z.mine) : msel;
          const btns = z.options.map((o, k) => el('button', { class: 'qz-opt' + (sel.has(k) ? ' mine' : '') + (locked && !sel.has(k) ? ' off' : ''), disabled: locked ? 'disabled' : null,
            onclick: (e) => { if (z.answered) return; if (msel.has(k)) msel.delete(k); else msel.add(k); e.currentTarget.classList.toggle('mine', msel.has(k)); sendBtn.disabled = !msel.size; if (navigator.vibrate) navigator.vibrate(10); } },
            el('b', { class: 'c' + k }, 'ABCDEF'[k]), el('span', {}, o)));
          const sendBtn = el('button', { class: 'btn', disabled: locked || !sel.size ? 'disabled' : null, onclick: () => { if (z.answered || !msel.size) return; if (navigator.vibrate) navigator.vibrate(20); const a = [...msel].sort(); if (!client.send({ t: 'cmd', c: 'answer', a })) { alert('Reconnecting to the TV. Wait a moment and tap again.'); return; } z.answered = true; z.mine = a; sentAns = { idx: z.idx, a: a, at: Date.now() }; render(); } }, locked ? 'Sent' : 'Send answer');
          body.append(el('div', { class: 'hint', style: 'text-align:center' }, 'Select all that apply'), ...btns, sendBtn);
        } else z.options.forEach((o, k) => body.append(el('button', { class: 'qz-opt' + (locked && z.mine === k ? ' mine' : '') + (locked && z.mine !== k ? ' off' : ''), disabled: locked ? 'disabled' : null,
          onclick: () => { if (z.answered) return; if (navigator.vibrate) navigator.vibrate(20); if (!client.send({ t: 'cmd', c: 'answer', a: k })) { alert('Reconnecting to the TV. Wait a moment and tap again.'); return; } z.answered = true; z.mine = k; sentAns = { idx: z.idx, a: k, at: Date.now() }; render(); } },
          el('b', { class: 'c' + k }, 'ABCDEF'[k]), el('span', {}, o))));
      }
      v = el('div', { class: 'view' }, top, head, el('div', { class: 'qz-q' }, z.q), body, el('div', { class: 'spacer' }),
        el('div', { class: 'hint', style: 'text-align:center' }, locked ? 'Answer locked in. Watch the TV!' : z.type === 'order' ? 'Take your time to get the order right.' : 'Tap an answer. Faster is worth more.'));
      const tick = () => {
        const sec = Math.max(0, Math.ceil((z.startAt + z.dur * 1000 - tvNow()) / 1000));
        left.textContent = sec + 's'; left.classList.toggle('low', sec <= 5);
      };
      tick(); qTimer = setInterval(tick, 250);
    } else {
      const ok = z.ok;
      v = el('div', { class: 'view center' }, top, el('div', { class: 'spacer' }),
        el('div', { class: 'qz-result ' + (ok ? 'ok' : 'no') }, el('div', { class: 'qz-res-icon', html: ok ? '<svg viewBox="0 0 30 30" fill="none"><path d="M6 15.5l6 6L24 9" stroke="#1CA851" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '<svg viewBox="0 0 30 30" fill="none"><path d="M8 8l14 14M22 8L8 22" stroke="#E0705F" stroke-width="3" stroke-linecap="round"/></svg>' })),
        el('div', { class: 'title' }, ok ? 'Correct!' : z.answered ? 'Not this time' : 'No answer'),
        ok ? el('div', { class: 'big', style: 'font-size:72px;margin-top:12px' }, '+' + z.gained) : null,
        el('div', { class: 'body' }, ok ? '' : `The answer: ${z.correctText}`),
        el('div', { class: 'card', style: 'margin-top:24px;min-width:220px' }, el('div', { class: 'eyebrow' }, 'Quiz total'), el('div', { class: 'title', style: 'margin-top:4px' }, String(z.total))),
        el('div', { class: 'spacer' }), el('div', { class: 'spacer' }), el('div', { class: 'hint' }, 'Next question coming up on the TV'));
    }
    app.replaceChildren(v);
  }
  connView();
})();
