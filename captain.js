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
  let step = 0; // 0 welcome, 1 name, 2 color, 3 symbol, 4 success
  let pick = null; // { name, color, symbol }
  let sentReady = false;

  const client = XG.createClient(ROOM, {
    onStatus(st) {
      const c = $('#conn');
      c.classList.toggle('on', st === 'online');
      c.lastChild.textContent = st === 'online' ? 'Connected' : st === 'notv' ? 'Looking for the TV…' : 'Connecting…';
    },
    onOpen() { client.send({ t: 'hello', role: 'captain', team: TEAM, key: KEY }); },
    onMessage(m) {
      if (m.t === 'denied') { app.replaceChildren(el('div', { class: 'view center' }, el('div', { class: 'title' }, 'This code has expired'), el('div', { class: 'body' }, 'The teams were drawn again. Scan your new team code on the TV.'))); S = null; return; }
      if (m.t !== 'state') return;
      XG.checkVersion(m.s.ver);
      const first = !S;
      S = m.s;
      const t = S.teams[TEAM];
      if (!t) return;
      if (first) {
        pick = { name: t.name, color: t.color, symbol: t.symbol };
        step = t.ready ? 4 : 0;
        render();
      } else if (step >= 2) render(); // taken colours and symbols change live
    },
  });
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

  function render() {
    if (!S || !pick) return;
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
      const input = el('input', { maxlength: '18', value: pick.name, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'next' });
      input.addEventListener('input', () => { pick.name = input.value; });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') next(); });
      const next = () => { pick.name = (input.value.trim() || t.name).slice(0, 18); send({ name: pick.name }); go(2); };
      v = frame([
        el('div', { class: 'eyebrow' }, 'Step 1 of 3'), el('div', { class: 'title' }, 'Name your team'),
        el('div', { class: 'field' }, input), el('div', { class: 'hint' }, 'Tap to edit · Up to 18 characters'),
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
  app.replaceChildren(el('div', { class: 'view center' }, el('div', { class: 'title' }, 'Connecting to the TV…')));
})();
