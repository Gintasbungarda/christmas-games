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

  const client = XG.createClient(ROOM, {
    onStatus(st) {
      online = st === 'online';
      const c = $('#conn');
      c.classList.toggle('on', online);
      c.lastChild.textContent = online ? 'TV connected' : st === 'notv' ? 'Looking for the TV…' : 'Connecting…';
    },
    onOpen() { client.send({ t: 'hello', role: 'host', key: KEY }); },
    onMessage(m) {
      if (m.t === 'state') { XG.checkVersion(m.s.ver); S = m.s; skew = m.s.now - Date.now(); render(); }
      if (m.t === 'ping') skew = m.now - Date.now();
      if (m.t === 'denied') { app.replaceChildren(el('div', { class: 'body' }, 'The TV did not accept this link. Use the host link made together with the TV link.')); }
    },
  });
  const cmd = (c, extra = {}) => { client.send({ t: 'cmd', c, ...extra }); if (navigator.vibrate) navigator.vibrate(15); };
  $('#menuBtn').addEventListener('click', () => { local = local === 'menu' ? null : 'menu'; render(true); });

  const tvNow = () => Date.now() + skew;
  const hhmm = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const remaining = () => S ? Math.max(0, S.kickoff - tvNow()) : 0;
  const teamName = (t) => t.name;

  function screen({ eyebrow, title, body, big, extra, primary, onPrimary, disabled, secondary, onSecondary, upnext, center = true }) {
    const v = el('div', { class: 'view' + (center ? ' center' : '') });
    if (eyebrow) v.append(el('div', { class: 'eyebrow' }, eyebrow));
    if (title) v.append(el('div', { class: 'title' }, title));
    if (body) v.append(el('div', { class: 'body' }, body));
    if (big != null) v.append(el('div', { class: 'big', id: 'bigval' }, big));
    (extra || []).forEach((x) => v.append(x));
    v.append(el('div', { class: 'spacer' }));
    const a = el('div', { class: 'actions' });
    if (primary) a.append(el('button', { class: 'btn', disabled: disabled ? 'disabled' : null, onclick: onPrimary }, primary));
    if (secondary) a.append(el('button', { class: 'link', onclick: onSecondary }, secondary));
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
    app.replaceChildren(build());
  }
  setInterval(() => {
    if (!S) return;
    const b = $('#bigval');
    if (b && S.stage === 'countdown' && !local) {
      const t = Math.ceil(remaining() / 1000);
      b.textContent = `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    }
    render();
  }, 500);

  function build() {
    if (local === 'menu') return menu();
    if (local === 'kickoff') return kickoffEditor();
    if (local === 'setup') return setupEditor();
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
        extra: [seg, el('button', { class: 'link', style: 'margin-top:8px', onclick: () => { local = 'setup'; render(true); } }, 'Edit names')],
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
        body: 'The round is under way. When it is decided, enter the scores.',
        primary: 'Enter results', onPrimary: () => { draft = S.teams.map(() => 0); local = 'scores'; render(true); },
        upnext: 'Up next: round results, then the overall standings',
      });
    }
    if (st === 'results' || st === 'standings') {
      const next = S.rounds.length;
      const more = next < S.games.length;
      const v = screen({
        eyebrow: 'Round saved', title: `Round ${S.rounds.length} saved!`,
        body: st === 'results' ? 'The TV shows this round, then the overall standings.' : 'The TV shows the overall standings.',
        extra: [checkMark(), more ? el('div', { class: 'card', style: 'margin-top:28px' }, el('div', { class: 'eyebrow' }, 'Next up'), el('div', { class: 'title', style: 'font-size:28px;line-height:34px' }, S.games[next]), el('div', { class: 'body', style: 'margin-top:6px' }, `Round ${next + 1} of ${S.games.length}`)) : null],
        primary: more ? 'Start next game' : 'Final podium', onPrimary: () => cmd(more ? 'startRound' : 'startPodium'),
        secondary: st === 'results' ? 'Show standings now' : 'Fix these scores', onSecondary: () => {
          if (st === 'results') cmd('goto', { stage: 'standings' });
          else { draft = S.rounds[S.rounds.length - 1].scores.slice(); local = 'scores'; render(true); }
        },
        upnext: more ? `Up next: round ${next + 1} begins on the TV` : 'Up next: reveal the winners, last place first',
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
    const imgs = S.teams.map((t, i) => el('img', { src: SYMBOLS[t.symbol].img, alt: '', 'data-i': i }));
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
      extra: [pad],
      primary: landed ? (last ? 'Show the teams' : 'Next player') : null, onPrimary: () => cmd('nextPlayer'),
      upnext: landed ? (last ? 'Up next: the teams on the TV' : `Up next: ${d.queue[d.idx + 1]}`) : '',
    });
  }
  function checkMark() {
    return el('div', { class: 'check', html: '<svg viewBox="0 0 30 30" fill="none"><path d="M6 15.5l6 6L24 9" stroke="#1CA851" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  }
  function teamsSummary(showReady) {
    const box = el('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-top:24px;width:100%' });
    S.teams.forEach((t) => box.append(el('div', { class: 'card', style: 'display:flex;align-items:center;gap:12px;text-align:left;padding:12px 16px' },
      el('i', { style: `width:10px;height:10px;border-radius:50%;background:${COLORS[t.color].hex};flex:none` }),
      el('div', { style: 'flex:1;min-width:0' }, el('div', { style: 'font:400 18px/24px var(--serif)' }, t.name), el('div', { style: 'font:300 12px/16px var(--sans);color:rgba(242,239,230,.7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, t.members.join(', '))),
      showReady ? el('div', { style: `font:500 11px/16px var(--sans);letter-spacing:.1em;color:${t.ready ? '#1CA851' : 'rgba(242,239,230,.5)'}` }, t.ready ? 'READY' : 'WAITING') : null)));
    return box;
  }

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
      eyebrow: `Round ${r + 1} of ${S.games.length}`, title: 'Enter scores', extra: [rows],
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

  function setupEditor() {
    const pl = el('textarea', { spellcheck: 'false' }); pl.value = S.players.join('\n');
    const gm = el('textarea', { spellcheck: 'false' }); gm.value = S.games.join('\n');
    return screen({
      center: false, eyebrow: 'Before the night', title: 'Players and games',
      body: 'One per line. Games play in this order.',
      extra: [el('label', { class: 'lbl' }, 'Players'), pl, el('label', { class: 'lbl' }, 'Games'), gm],
      primary: 'Save', onPrimary: () => {
        cmd('setPlayers', { players: pl.value.split('\n') });
        cmd('setGames', { games: gm.value.split('\n') });
        local = null; render(true);
      },
      secondary: 'Cancel', onSecondary: () => { local = null; render(true); },
    });
  }

  function menu() {
    const go = (stage) => () => { cmd('goto', { stage }); local = null; render(true); };
    const items = [
      ['Edit kick-off time', () => { local = 'kickoff'; render(true); }],
      ['Players and games', () => { local = 'setup'; render(true); }],
    ];
    const show = [
      ['Countdown', go('countdown')], ['Player names', go('roster')],
      S.teams.length && ['Teams', go('teams')], S.teams.length && ['Captain codes', go('captains')],
      S.round >= 0 && ['Current round title', go('intro')],
      S.rounds.length && ['Last round results', go('results')], S.rounds.length && ['Overall standings', go('standings')],
      S.rounds.length && ['Final standings', go('final')],
    ].filter(Boolean);
    const list = el('div', { class: 'list' });
    items.forEach(([t, f]) => list.append(el('button', { onclick: f }, t)));
    list.append(el('div', { class: 'sub' }, 'Show on the TV'));
    show.forEach(([t, f]) => list.append(el('button', { onclick: f }, t)));
    list.append(el('div', { class: 'sub' }, 'Careful'));
    if (S.rounds.length) list.append(el('button', { onclick: () => { if (confirm('Remove the last saved round?')) { cmd('undoRound'); local = null; render(true); } } }, 'Remove last saved round'));
    list.append(el('button', { onclick: () => { if (confirm('Reset the whole night? Teams and scores are deleted.')) { cmd('reset'); local = null; render(true); } } }, 'Reset the night'));
    return screen({ center: false, eyebrow: 'Host control', title: 'Menu', extra: [list], secondary: 'Close', onSecondary: () => { local = null; render(true); } });
  }

  app.replaceChildren(el('div', { class: 'view center' }, el('div', { class: 'eyebrow' }, 'Host control'), el('div', { class: 'title' }, 'Connecting to the TV…'), el('div', { class: 'body' }, 'Make sure the TV page is open.')));
})();
