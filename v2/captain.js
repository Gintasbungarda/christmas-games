/* Christmas games V2 · captain phone: the team's setup and its part in every game. */
(() => {
  const { $, el, SYMBOLS, COLORS } = XG;
  const { TICK, fmtN, plus, digits, num, clock, sym, hero, symbolFor, seal, buzz, fit, places, hex } = PH;
  const P = XG.hashParams();
  const ROOM = (P.r || '').toUpperCase(), TEAM = parseInt(P.t, 10), KEY = P.k || '';
  const app = $('#view');
  const message = (title, text, extra) => app.replaceChildren(el('div', { class: 'view cap mid' }, el('h1', {}, title), text ? el('p', { class: 'sub' }, text) : null, extra));
  if (!ROOM || !KEY || isNaN(TEAM)) { message('This code is missing something', 'Scan your team code on the TV again.'); return; }

  let S = null, skew = 0, denied = false;
  const tvNow = () => Date.now() + skew;
  const team = () => S.teams[TEAM];
  const leftMs = (z) => Math.max(0, z.startAt + z.dur * 1000 - tvNow());

  /* ---------------- link ---------------- */
  let status = 'connecting', lostAt = 0;
  const t0 = Date.now();
  const retry = () => { try { client.reconnect(); } catch (e) { location.reload(); } };
  function connView() {
    if (S || denied) return;
    const slow = Date.now() - t0 > 10000;
    let err = ''; try { err = client.error(); } catch (e) {}
    message(status === 'notv' ? 'The TV is not answering yet.' : status === 'online' ? 'Connected. Waiting for the TV to reply…' : 'Connecting to the TV…',
      slow ? 'Make sure the phone is on the same Wi‑Fi as the TV (not mobile data or a guest network) and the TV page is open.' : 'One moment.',
      slow ? el('div', { class: 'after' }, el('button', { class: 'btn quiet slim', onclick: retry }, 'Try again'), err ? el('p', { class: 'sub' }, `[${err}]`) : null) : null);
  }
  // A short drop heals by itself. After 3 seconds the phone says so, on top of the running screen, so nothing typed is lost.
  function lostView() {
    const show = S && lostAt && Date.now() - lostAt > 3000, box = $('#lost');
    if (!show) { if (box) box.remove(); return; }
    if (box) return;
    document.body.append(el('div', { id: 'lost' }, el('div', { class: 'view cap' }, hang(team(), 'lost'), el('h1', {}, 'Reconnecting…'), el('p', { class: 'sub' }, 'Wait a moment. Your points are safe.'),
      el('div', { class: 'foot' }, el('button', { class: 'btn quiet slim', onclick: retry }, 'Try again')))));
  }
  setInterval(() => { connView(); lostView(); }, 1000);

  let sentAns = null; // my last answer: survives a state message that was sent before the TV had it
  const client = XG.createClient(ROOM, {
    onStatus(st) { status = st; lostAt = st === 'online' ? 0 : lostAt || Date.now(); connView(); lostView(); },
    onOpen() { client.send({ t: 'hello', role: 'captain', team: TEAM, key: KEY }); },
    onMessage(m) {
      if (m.t === 'denied') { denied = true; S = null; message('This code has expired', 'The teams were drawn again. Scan your new team code on the TV.'); return; }
      if (m.t !== 'state') return;
      XG.checkVersion(m.s.ver);
      I18N.set(m.s.lang || 'lt');
      const first = !S;
      S = m.s; PH.keepPictures(S); denied = false; skew = S.now - Date.now(); lostAt = 0; lostView();
      XG.points.apply(S.pts);
      const t = team();
      if (!t) { S = null; denied = true; message('This code has expired', 'The teams were drawn again. Scan your new team code on the TV.'); return; }
      keepAnswer(S.qz);
      if (first) { pick = { name: t.name, color: t.color, symbol: t.symbol }; step = t.ready ? 4 : 0; }
      render();
    },
  });
  function keepAnswer(z) {
    if (!sentAns) return;
    if (!z || z.phase !== 'q' || z.idx !== sentAns.idx || (sentAns.ok && !z.answered)) { sentAns = null; ordKey = selKey = ''; typed = ''; return; } // next question, or the host repeats this one
    if (z.answered) { sentAns.ok = true; return; }
    z.answered = true; z.mine = sentAns.a; // keep my answer locked in the UI
    if (Date.now() - sentAns.at > 1500) { client.send({ t: 'cmd', c: 'answer', a: sentAns.a }); sentAns.at = Date.now(); } // the TV still lacks it: resend (duplicates are ignored)
  }
  // The TV confirms every command, so a tap during a short drop still counts once the link is back.
  // onDone runs in both cases: the TV has it, or it never got through. Either way the screen must not stay locked.
  const cmd = (c, extra, onDone, onFail) => client.sure(Object.assign({ t: 'cmd', c }, extra), onDone, onFail || onDone);

  /* ---------------- building blocks ---------------- */
  const badge = () => { const t = team(); return el('div', { class: 'badge', style: `--g:${hex(t)}` }, sym(t), el('b', {}, t.name)); };
  const hang = (t, cls) => { const [x, y] = XG.HOOK[t.symbol] || [.5, .03]; return el('div', { class: 'hang ' + (cls || ''), style: `--g:${hex(t)}` }, el('div', {}, el('u', { style: `left:${x * 100}%;bottom:${(1 - y) * 100}%` }), sym(t))); };
  const view = (...kids) => el('div', { class: 'view cap' }, ...kids);
  const foot = (...kids) => el('div', { class: 'foot' }, ...kids.map((k) => (typeof k === 'string' ? el('p', {}, k) : k)));
  const raw = (tag, cls, text) => el(tag, { class: cls || '', 'data-raw': '1' }, text); // typed by the family: never translated
  const sumCard = (label, n) => el('div', { class: 'total' }, el('small', {}, label), el('b', {}, fmtN(n)));
  const main = (label, fn, cls) => el('button', { class: 'btn ' + (cls || 'foil'), onclick: fn }, label);
  const actions = (...kids) => el('div', { class: 'actions' }, ...kids);
  const ordinal = (n) => ['1st place', '2nd place', '3rd place', '4th place'][n - 1];
  let timer = 0;
  const every = (fn) => { fn(); clearInterval(timer); timer = setInterval(fn, 200); };
  const intro = (gold, name, text) => view(badge(), hero(symbolFor(name)), el('p', { class: 'eyebrow' }, gold), fit(raw('h1', 'xl', name), 28), el('p', { class: 'sub fine' }, text));
  const verdict = (ok, title, gained, extra, label, score, next) => view(badge(), ok ? seal() : el('div', { class: 'zero' }, '0'), el('h1', {}, title), gained ? el('div', { class: 'score fo' }, plus(gained)) : null, extra, sumCard(label, score), foot(next));

  /* ---------------- which screen ---------------- */
  let lastKey = '';
  function render(force) {
    if (!S) return;
    const [key, draw] = screen(), k = JSON.stringify([S.lang, key[0] === 'setup' && step === 1 ? '' : team().name, team().color, team().symbol, key]);
    if (!force && k === lastKey) return; // same screen: keep what is being typed or dragged
    const at = JSON.stringify([key[0], key[1]]), same = app.dataset.at === at;
    lastKey = k; app.dataset.at = at; clearInterval(timer);
    const v = draw();
    if (same) v.style.animation = 'none'; else scrollTo(0, 0);
    app.replaceChildren(v);
  }
  function screen() {
    const st = S.stage, n = S.rounds.length, game = S.games[S.round];
    if (['countdown', 'gameon', 'roster', 'drawing', 'teams', 'captains', 'entrance'].includes(st)) return [['setup', step, pick.color, pick.symbol, step > 1 ? S.teams.map((t) => [t.color, t.symbol]) : 0], setup];
    if (S.codes) return [['paused'], paused];
    if (S.qz) { const z = S.qz; return [['quiz', z.phase + z.idx, z.answered, z.mine, z.gained, z.total, z.startAt], () => quiz(z)]; }
    if (S.ez) { const z = S.ez; return [['emoji', z.phase + z.idx, z.buzzed, z.out, z.gained, z.score, z.startAt], () => emoji(z)]; }
    if (S.mz) { const z = S.mz; return [['math', z.phase, z.q, z.correct, z.startAt], () => math(z)]; }
    if (S.kz) { const z = S.kz; return [['tiles', z.phase + z.r, z.sent, z.shown, z.gained, z.score, z.startAt], () => tiles(z)]; }
    if (st === 'theme' && S.th) return [['theme', S.th.pick, S.th.closed, S.leaders, S.themesUsed], theme];
    if (st === 'results' && n) return [['results', n, S.rounds[n - 1].scores], roundPlace];
    if (st === 'standings' && n) return [['standings', n, S.rounds, S.leaders], standings];
    if (st === 'podium') return [['podium', S.podium, S.rounds], podium];
    if (st === 'turns') return [['live', game], () => intro('All teams at once', game, 'Put the phone down and play.')];
    if (st === 'clock') return [['live', game], () => (game === CONFIG.eatName ? intro('A live game', game, 'Put the phone down and eat!') : intro('Get ready', game, 'The host shows you the task. Put the phone down and act it out.'))];
    return [['live', game], () => intro('A live game', game || '', 'Put the phone down and play. The host enters the points.')];
  }

  /* ---------------- team setup ---------------- */
  let step = 0, pick = null; // 0 welcome, 1 name, 2 colour, 3 symbol, 4 saved
  const save = (extra) => cmd('setTeam', extra);
  const go = (n) => { step = n; render(true); };
  function setup() {
    const t = team(), others = S.teams.filter((o, i) => i !== TEAM);
    const steps = () => [el('div', { class: 'steps' }, ...[1, 2, 3].map((k) => el('i', { class: k <= step ? 'on' : '' }))), el('p', {}, `Step ${step} of 3`)];
    if (step === 0) return view(hang(t), el('p', { class: 'eyebrow', style: 'margin-top:32px' }, "You're the captain of"), fit(el('h1', { class: 'xl' }, t.name), 26), el('p', { class: 'sub' }, raw('span', '', t.members.join(', '))),
      el('p', { class: 'sub fine' }, 'Think of a name, pick a colour and a symbol.'), actions(main('Set up your team', () => go(1))));
    if (step === 1) {
      const input = el('input', { class: 'well', maxlength: '22', value: pick.name, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'next', 'aria-label': 'Name your team' });
      const count = el('p', { class: 'sub' }), show = () => { count.textContent = `${input.value.length} of 22 characters`; };
      const next = () => { pick.name = (input.value.trim() || t.name).slice(0, 22); save({ name: pick.name }); go(2); };
      input.addEventListener('input', () => { pick.name = input.value; show(); });
      input.addEventListener('focus', () => input.select());
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') next(); });
      show();
      return view(...steps(), el('h1', {}, 'Name your team'), hang(pick, 'small'), input, count, el('div', { class: 'after' }, main('Next: colour', next)));
    }
    const back = main('Back', () => go(step - 1), 'quiet');
    if (step === 2) {
      const taken = new Set(others.map((o) => o.color));
      if (taken.has(pick.color)) pick.color = t.color;
      return view(...steps(), el('h1', {}, 'Pick your colour'), hang(pick, 'small'), el('div', { class: 'baubles' }, ...Object.entries(COLORS).map(([k, c]) => el('button', { class: taken.has(k) ? 'taken' : pick.color === k ? 'on' : '', disabled: taken.has(k) ? 'disabled' : null, onclick: () => { pick.color = k; buzz(10); save({ color: k }); render(true); } }, el('i', { style: `--c:${c.hex}` }), taken.has(k) ? 'Taken' : c.label))),
        actions(main('Next: symbol', () => go(3)), back));
    }
    if (step === 3) {
      const taken = new Set(others.map((o) => o.symbol));
      if (taken.has(pick.symbol)) pick.symbol = t.symbol;
      return view(...steps(), el('h1', {}, 'Pick your symbol'), el('div', { class: 'niches' }, ...Object.entries(SYMBOLS).map(([k, s]) => { const off = taken.has(k), on = pick.symbol === k; return el('button', { class: off ? 'taken' : on ? 'on' : '', disabled: off ? 'disabled' : null, onclick: () => { pick.symbol = k; buzz(10); save({ symbol: k }); render(true); } }, sym({ symbol: k, color: pick.color }), el('b', {}, s.label), el('span', {}, off ? 'Taken' : on ? 'Picked' : '')); })),
        actions(main('Save my team', () => { save({ name: pick.name, color: pick.color, symbol: pick.symbol, ready: true }); buzz([30, 40, 60]); go(4); }), back));
    }
    return view(hang(t), el('p', { class: 'eyebrow', style: 'margin-top:32px' }, 'Team saved!'), fit(el('div', { class: 'place fo' }, t.name), 26), el('p', { class: 'say' }, 'Your team is on the TV now'),
      foot(main('Edit my team', () => { pick = { name: t.name, color: t.color, symbol: t.symbol }; save({ ready: false }); go(1); }, 'quiet slim')));
  }

  const paused = () => view(badge(), el('div', { class: 'sunk', style: 'width:180px;margin-top:88px' }, el('div', { class: 'pausebars' }, el('i'), el('i'))), el('h1', {}, 'Game paused'), el('p', { class: 'sub' }, 'Back in a moment. Leave the phone on.'));

  /* ---------------- quiz ---------------- */
  let typed = '', ord = [], ordKey = '', sel = new Set(), selKey = '';
  function answer(z, a) {
    if (z.answered) return;
    buzz(20); z.answered = true; z.mine = a;
    const mine = sentAns = { idx: z.idx, a, at: Date.now() };
    cmd('answer', { a }, null, () => { if (sentAns === mine) { sentAns = null; z.answered = false; render(true); } });
    render(true);
  }
  const option = (z, k, o = {}) => el(o.still ? 'div' : 'button', { class: `opt c${k}` + (o.on ? ' on' : ''), onclick: o.tap || null }, el('b', {}, 'ABCDEF'[k]), raw('span', '', z.options[k]), o.on || z.multi ? el('i', { html: TICK }) : null);
  function quiz(z) {
    if (z.phase === 'intro' || z.phase === 'done') return intro('Get ready', S.games[S.round] || CONFIG.quizName, 'Answer fast to get more points. Your whole team uses this phone.');
    if (z.phase !== 'q') {
      const last = z.idx + 1 >= z.count;
      return verdict(z.ok, z.ok ? 'Correct!' : z.answered ? 'Not this time' : 'No answer', z.gained, z.ok ? null : el('p', { class: 'say' }, 'The answer', ': ', raw('span', '', z.correctText)), 'Quiz total', z.total, last ? 'Round results are next' : 'Next question coming up on the TV');
    }
    if (z.answered) {
      const body = z.type === 'text' ? el('div', { class: 'well res', 'data-raw': '1', style: 'margin-top:56px;font-size:32px' }, String(z.mine))
        : z.type === 'order' ? el('div', { class: 'order' + (z.mine.length > 4 ? ' five' : '') }, ...z.mine.map((id, i) => el('div', { class: 'slot' }, el('em', {}, String(i + 1)), el('div', { class: 'tileopt' }, raw('span', '', z.options[z.perm.indexOf(id)])))))
          : el('div', { class: 'opts ' + (z.multi ? 'many' : 'lone') }, ...[].concat(z.mine).map((k) => option(z, k, { still: true, on: true })));
      return view(badge(), el('h1', {}, 'Answer sent'), body, el('p', { class: 'say after' }, 'Watch the TV!'));
    }
    const worth = el('p', { class: 'gold' }), where = el('p', {}, z.bonus ? 'Bonus question' : `Question ${z.idx + 1} of ${z.total}`);
    every(() => { const t = z.multi ? `${Math.ceil(leftMs(z) / 1000)} s left` : `Now worth +${(CONFIG.quizBase + Math.round(Math.min(CONFIG.quizDuration || 20, Math.floor(leftMs(z) / 1000)) * CONFIG.quizPerSecond)) * (z.bonus ? 2 : 1)}`; if (worth.dataset.t !== t) { worth.dataset.t = t; worth.textContent = t; } });
    const dbl = z.bonus ? el('p', { class: 'eyebrow' }, 'Double points') : null;
    if (z.type === 'text') {
      const input = el('input', { class: 'well', placeholder: '…', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'send', value: typed, 'aria-label': 'Type your answer' });
      const send = () => { const a = input.value.trim(); if (a) answer(z, a); else input.focus(); };
      input.addEventListener('input', () => { typed = input.value; });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      return view(badge(), dbl, raw('h1', '', z.q), input, el('div', { class: 'after' }, main('Send answer', send)), el('div', { class: 'after' }, worth, where));
    }
    const key = z.idx + '|' + z.startAt;
    if (z.type === 'order') {
      if (ordKey !== String(z.idx)) { ordKey = String(z.idx); ord = z.perm.slice(); }
      return view(badge(), dbl, el('h1', {}, 'Drag the tiles'), el('p', { class: 'sub' }, 'First at the top, last at the bottom'), dragList(z), actions(worth, main('Send this order', () => answer(z, ord.slice()))));
    }
    if (z.multi) {
      if (selKey !== key) { selKey = key; sel = new Set(); }
      const btn = main('', () => { if (sel.size) answer(z, [...sel].sort()); });
      const label = () => { btn.disabled = !sel.size; btn.textContent = sel.size ? `Send ${sel.size} answers` : 'Pick at least one'; };
      label();
      return view(badge(), dbl, el('h1', {}, 'Pick all that fit'), el('div', { class: 'opts many' }, ...z.options.map((o, k) => option(z, k, { on: sel.has(k), tap: (e) => { if (sel.has(k)) sel.delete(k); else sel.add(k); e.currentTarget.classList.toggle('on', sel.has(k)); buzz(10); label(); } }))), actions(worth, btn));
    }
    return view(badge(), dbl, el('h1', {}, 'Pick an answer'), el('div', { class: 'opts' + (z.options.length > 4 ? ' many' : '') }, ...z.options.map((o, k) => option(z, k, { tap: () => answer(z, k) }))), foot(worth, where));
  }
  // The numbers stand still, the tiles move between them.
  function dragList(z) {
    const box = el('div', { class: 'order' + (ord.length > 4 ? ' five' : '') });
    const draw = () => box.replaceChildren(...ord.map((id, pos) => {
      const tile = el('div', { class: 'tileopt' }, raw('span', '', z.options[z.perm.indexOf(id)]), el('i', { class: 'grip' }));
      tile.addEventListener('pointerdown', (e) => {
        e.preventDefault(); tile.setPointerCapture(e.pointerId);
        const tiles = [...box.querySelectorAll('.tileopt')], tops = tiles.map((x) => x.getBoundingClientRect().top), y0 = e.clientY;
        let to = pos; tile.classList.add('held'); buzz(8);
        const move = (ev) => {
          const dy = ev.clientY - y0, at = tops[pos] + dy; tile.style.transform = `translateY(${dy}px) rotate(-1.5deg)`;
          const near = tops.reduce((b, y, i) => (Math.abs(y - at) < Math.abs(tops[b] - at) ? i : b), 0);
          if (near !== to) { to = near; buzz(6); }
          tiles.forEach((x, i) => { if (x === tile) return; const j = pos < i && i <= to ? i - 1 : to <= i && i < pos ? i + 1 : i; x.style.transform = j === i ? '' : `translateY(${tops[j] - tops[i]}px)`; });
        };
        const up = () => { tile.removeEventListener('pointermove', move); tile.removeEventListener('pointerup', up); tile.removeEventListener('pointercancel', up); if (to !== pos) ord.splice(to, 0, ...ord.splice(pos, 1)); draw(); };
        tile.addEventListener('pointermove', move); tile.addEventListener('pointerup', up); tile.addEventListener('pointercancel', up);
      });
      return el('div', { class: 'slot' }, el('em', {}, String(pos + 1)), tile);
    }));
    draw();
    return box;
  }

  /* ---------------- EmojiMedia ---------------- */
  function emoji(z) {
    const right = CONFIG.emojiRight * (z.mult || 1), wrong = CONFIG.emojiWrong * (z.mult || 1), name = S.games[S.round] || CONFIG.emojiName;
    if (z.phase === 'intro') return intro('Get ready', name, 'The TV shows a song in emoji. Press the button when your team knows it.');
    const out = () => view(badge(), el('h1', {}, 'You sit this song out'), el('div', { class: 'sunk' }, el('b', {}, `−${wrong}`)), el('p', { class: 'sub' }, 'Your team answered wrong. Wait for the next song.'));
    if (z.phase === 'play' || z.phase === 'buzzed') {
      if (z.phase === 'buzzed' && z.mine) return view(badge(), el('h1', { class: 'fo' }, 'Your turn'), el('p', { class: 'sub' }, 'Say the song out loud'), el('div', { class: 'buzz' }, el('span', { class: 'timer' }, clock(z.pausedLeft))), foot('The host decides if it is right'));
      if (z.out) return out();
      if (z.phase === 'buzzed') { const o = S.teams[z.buzzed]; return view(badge(), el('p', { class: 'eyebrow' }, 'Pressed first'), hero(XG.symbolImg(o.symbol, o.color), hex(o)), fit(el('h1', { class: 'xl' }, o.name), 26), el('p', { class: 'sub' }, 'If they are wrong, the button comes back.')); }
      const b = el('button', { class: 'buzz', onclick: () => { buzz(40); b.disabled = true; cmd('buzz', { i: z.idx }, () => { b.disabled = false; }); } }, el('span', {}, 'WE KNOW!'));
      const t = el('div', { class: 'corner' }); every(() => digits(t, clock(leftMs(z))));
      return view(badge(), t, z.mult > 1 ? el('p', { class: 'eyebrow' }, z.mult === 2 ? 'Double points' : 'Triple points') : null, el('h1', {}, 'Know the song?'), el('p', { class: 'sub' }, 'Press first'), b, foot(el('p', { class: 'gold' }, `Right +${right}`), `Wrong −${wrong}, and you sit this song out`));
    }
    const next = z.idx + 1 >= z.total ? 'Round results are next' : 'Next song coming up on the TV';
    if (z.gained > 0) return verdict(true, 'Correct!', z.gained, null, 'EmojiMedia total', z.score, next);
    const [who, ...song] = String(z.title || '').split(/\s+[–-]\s+/);
    return view(badge(), el('p', { class: 'eyebrow', style: 'margin-top:72px' }, 'The song was'), raw('h1', 'xl', song.length ? song.join(' – ') : who), song.length ? el('p', { class: 'sub' }, raw('span', '', who)) : null, z.gained < 0 ? el('div', { class: 'score iv' }, plus(z.gained)) : null, sumCard('EmojiMedia total', z.score), foot(next));
  }

  /* ---------------- SkaičOK ---------------- */
  let digitsIn = '', forSum = -1, waiting = false;
  function math(z) {
    if (z.phase === 'intro' || z.phase === 'ready') return intro('Get ready', S.games[S.round] || CONFIG.mathName, 'You will see the sums on this phone. Type the answer and press Send.');
    if (z.phase === 'done') return view(badge(), el('p', { class: 'eyebrow', style: 'margin-top:56px' }, 'Time is up'), el('div', { class: 'score fo', style: 'font-size:152px;line-height:160px' }, String(z.correct)), el('p', { class: 'pt' }, `${z.correct} right answers`), el('h1', { class: 'iv' }, `+${z.correct * z.pts} points`), foot('Watch the TV!'));
    if (forSum !== z.q) { forSum = z.q; digitsIn = ''; waiting = false; }
    const out = el('div', { class: 'well res' }), t = el('div', { class: 'corner' });
    const show = () => { out.textContent = digitsIn; send.disabled = !digitsIn || waiting; };
    const key = (label, fn, cls) => el('button', { class: cls || '', onclick: () => { if (waiting) return; buzz(6); fn(); show(); }, 'aria-label': label.nodeType ? 'Delete' : label }, label);
    const add = (c) => key(c, () => { if (digitsIn.length < 7 && !(c === ',' && digitsIn.includes(','))) digitsIn += c; });
    const del = key(el('span', { html: '<svg viewBox="0 0 34 24" fill="none" stroke="#F2EFE6" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2h19a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H11L2 12z"/><path d="M16 8l8 8m0-8l-8 8"/></svg>' }), () => { digitsIn = digitsIn.slice(0, -1); });
    const send = el('button', { class: 'foil', onclick: () => { if (!digitsIn || waiting) return; buzz(20); waiting = true; send.disabled = true; cmd('mathAns', { v: digitsIn, q: z.q }, () => { waiting = false; show(); }); } }, 'Send');
    if (z.last && z.last.n === z.q) { out.classList.add(z.last.ok ? 'good' : 'bad'); setTimeout(() => out.classList.remove('good', 'bad'), 500); }
    every(() => digits(t, clock(leftMs(z)))); show();
    return view(badge(), t, fit(raw('div', 'sum', z.qt.replace(/-/g, '−')), 30), out, el('p', { class: 'right' }, `${z.correct} right so far`),
      el('div', { class: 'keys' }, ...'123456789'.split('').map(add), /[,.]/.test(z.qt) ? el('div', { class: 'half' }, add(','), del) : del, add('0'), send));
  }

  /* ---------------- Kalėdų eilutė ---------------- */
  const TILE = ['wreath', 'diagonal', 'halfmoon', 'arcs', 'sparkle', 'gift', 'sprigs', 'snowflake'];
  const tileBg = (k) => `background-image:${XG.tileUrl[TILE[k]]}`;
  let rowIn = [], rowKey = '';
  function tiles(z) {
    if (z.phase === 'intro') return intro('Get ready', S.games[S.round] || CONFIG.tilesName, 'Remember the order of the tiles on the TV and rebuild it here.');
    if (z.phase === 'watch') return view(badge(), el('h1', { style: 'margin-top:48px' }, 'Watch the TV'), el('div', { class: 'score fo', style: 'margin-top:72px' }, `${z.shown} of ${z.len}`), el('p', { class: 'say' }, 'Remember the order!'), foot(`Round ${z.r + 1} of ${z.rounds}`));
    const line = (row, cls, tap) => el('div', { class: 'line n' + z.len }, ...Array.from({ length: z.len }, (_, i) => (row[i] == null ? el('div', { class: 'slotn' }, String(i + 1)) : el(tap ? 'button' : 'div', { class: cls ? cls(i) : '', style: tileBg(row[i]), 'aria-label': tap ? `Tile ${i + 1}` : null, onclick: tap ? () => tap(i) : null }))));
    if (z.phase === 'build') {
      if (z.sent) return view(badge(), el('h1', { style: 'margin-top:48px' }, 'Row sent!'), line(z.row || []), el('p', { class: 'say after' }, 'Waiting for the other teams. Look at the TV.'));
      const k = z.r + '|' + z.startAt; if (rowKey !== k) { rowKey = k; rowIn = []; }
      const box = el('div'), t = el('div', { class: 'tick' });
      const send = main('Send my row', () => { if (!rowIn.length) return; buzz(20); send.disabled = true; cmd('tilesSend', { row: rowIn.slice(), r: z.r }, () => { send.disabled = rowIn.length < z.len; }); });
      const draw = () => {
        send.disabled = rowIn.length < z.len;
        box.replaceChildren(line(rowIn, null, (i) => { rowIn.splice(i, 1); buzz(8); draw(); }), el('p', { class: 'sub' }, 'Tap a tile to add or remove it'),
          el('div', { class: 'pal' }, ...Array.from({ length: z.pal }, (_, p) => { const used = rowIn.includes(p); return el('button', { class: used ? 'used' : '', style: tileBg(p), 'aria-label': TILE[p], onclick: () => { if (used) rowIn.splice(rowIn.indexOf(p), 1); else if (rowIn.length < z.len) rowIn.push(p); else return; buzz(10); draw(); } }); })));
      };
      draw(); every(() => digits(t, clock(leftMs(z))));
      return view(badge(), el('h1', {}, 'Your row'), box, t, actions(send, main('Clear', () => { rowIn = []; draw(); }, 'quiet')));
    }
    const row = z.row || [], seq = z.seq || [], full = row.length === seq.length && seq.every((v, i) => row[i] === v), okN = seq.filter((v, i) => row[i] === v).length;
    return view(badge(), el('h1', {}, full ? 'The whole row is right!' : row.length ? `${okN} of ${seq.length} right` : 'No answer'), row.length ? line(row, (i) => (row[i] === seq[i] ? 'ok' : 'no')) : null, full ? null : el('p', { class: 'sub fine' }, 'The right order'), full ? null : line(seq),
      z.gained ? el('div', { class: 'score fo' }, plus(z.gained)) : null, sumCard('Total', z.score), foot(z.r + 1 >= z.rounds ? 'Round results are next' : 'Next round soon'));
  }

  /* ---------------- between the games ---------------- */
  const sums = () => S.teams.map((t, i) => S.rounds.reduce((a, r) => a + (r.scores[i] || 0), 0));
  const placeView = (place, points, ...rest) => view(hang(team()), el('p', { class: 'nm' }, team().name), el('div', { class: 'place fo' }, ordinal(place)), el('p', { class: 'pt' }, points), ...rest);
  function roundPlace() {
    const sc = S.rounds[S.rounds.length - 1].scores;
    return placeView(places(sc)[TEAM], `${plus(sc[TEAM] || 0)} points`, foot(S.rounds.length < S.games.length ? 'Overall standings are next' : 'The champions are next'));
  }
  function standings() {
    const tot = sums(), mine = tot[TEAM], top = Math.max(...tot), place = places(tot)[TEAM], ahead = tot.map((v, i) => i).filter((i) => tot[i] > mine).sort((a, b) => tot[a] - tot[b])[0];
    const second = Math.max(0, ...tot.filter((v, i) => i !== TEAM)), lead = (S.leaders || []).filter((i) => S.teams[i]), free = S.themes.some((n, i) => n && !S.themesUsed.includes(i)), more = S.rounds.length < S.games.length;
    const text = ahead != null ? `${fmtN(tot[ahead] - mine)} points behind ${S.teams[ahead].name}` : mine === second ? 'You share the lead' : `You lead by ${fmtN(mine - second)} points`;
    return placeView(place, `${fmtN(mine)} points`, el('div', { class: 'gap' }, text, el('div', {}, el('i', { style: `width:${top > 0 ? Math.max(4, Math.round(Math.max(0, mine) / (ahead != null ? tot[ahead] : top) * 100)) : 4}%` }))),
      !more || !free ? foot('Watch the TV!') : lead.length > 1 && lead.includes(TEAM) ? foot('A tie! The TV draws who picks the next theme.') : lead.includes(TEAM) ? foot(el('p', { class: 'gold' }, 'You pick the next theme!')) : foot(`${lead.map((i) => S.teams[i].name).join(' & ')} picks the next game. Watch the TV.`));
  }
  function theme() {
    const th = S.th, lead = (S.leaders || []).filter((i) => S.teams[i]), art = (i) => symbolFor((S.themeGames || [])[i] || S.themes[i]);
    if (th.pick >= 0) return view(badge(), el('p', { class: 'eyebrow' }, 'Theme chosen'), raw('h1', 'xl', S.themes[th.pick]), el('div', { class: 'door' }, hero(art(th.pick))), el('p', { class: 'say' }, 'Watch the TV!'));
    if (lead.includes(TEAM) && !th.closed) return view(badge(), el('h1', {}, 'Pick the next theme'), el('div', { class: 'doors' }, ...S.themes.map((n, i) => { const used = S.themesUsed.includes(i), b = el('button', { class: used ? 'used' : '', disabled: used ? 'disabled' : null, onclick: () => { buzz(20); b.disabled = true; cmd('pickTheme', { i }, () => { b.disabled = false; }); } }, art(i) ? el('img', { src: PH.thumb(art(i)), alt: '' }) : null, raw('span', '', n)); return b; })));
    const o = S.teams[lead[0]] || team();
    return view(badge(), el('p', { class: 'eyebrow' }, 'Choosing the next theme'), hero(XG.symbolImg(o.symbol, o.color), hex(o)), fit(el('h1', { class: 'xl' }, o.name), 26), el('p', { class: 'sub' }, 'Watch the TV!'));
  }
  function podium() {
    const n = S.teams.length, tot = sums(), rank = S.teams.map((t, i) => i).sort((a, b) => tot[b] - tot[a]), at = rank.indexOf(TEAM), place = places(tot)[TEAM];
    if (at < n - S.podium) return view(badge(), el('h1', { style: 'margin-top:40px' }, 'The champions are about to be revealed'), el('div', { class: 'qmark fo' }, '?'), el('p', { class: 'say' }, 'Watch the TV!'));
    if (place === 1) { buzz([60, 60, 60, 60, 200]); return view(el('div', { class: 'rays' }), hang(team()), fit(el('div', { class: 'place fo', style: 'margin-top:32px' }, 'Champions!'), 40), el('p', { class: 'pt' }, team().name, ' · ', `${fmtN(tot[TEAM])} points`), el('p', { class: 'sub fine' }, 'Merry Christmas!')); }
    return placeView(place, `${fmtN(tot[TEAM])} points`, foot('Thank you for playing!'));
  }
  connView();
})();
