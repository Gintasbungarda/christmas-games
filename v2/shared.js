/* Christmas Games — shared code for the TV and phone pages.
   Transport: PeerJS (WebRTC). The TV is the host; phones connect straight to it.
   Add ?local to the URL to test in two tabs of one browser (BroadcastChannel). */

const XG = (() => {
  // STUN finds a direct path; the free public TURN relay is the fallback when phone and TV are on different networks.
  const ICE = { iceServers: [
    { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }, { urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun1.l.google.com:19302' },
    { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
  ], sdpSemantics: 'unified-plan' };
  const PREFIX = 'xmasgames26v2-';
  const params = new URLSearchParams(location.search);
  const DEMO = params.has('demo');
  const LOCAL = params.has('local') || DEMO;
  // In demo mode the TV and phone live in two iframes of one page, and the page relays messages.
  function bus(name) {
    if (!DEMO) return new BroadcastChannel(name);
    const b = { onmessage: null, postMessage: (m) => parent.postMessage({ xgbus: m }, '*') };
    addEventListener('message', (e) => { if (e.data && e.data.xgbus && b.onmessage) b.onmessage({ data: e.data.xgbus }); });
    return b;
  }

  function randomCode(len, alphabet) {
    alphabet = alphabet || 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let s = '';
    const a = new Uint32Array(len);
    crypto.getRandomValues(a);
    for (let i = 0; i < len; i++) s += alphabet[a[i] % alphabet.length];
    return s;
  }

  /* ---------------- transport ---------------- */

  function createHost(room, handlers) {
    const conns = new Map(); // id -> {send}
    let statusCb = handlers.onStatus || (() => {});

    if (LOCAL) {
      const bc = bus('xg2-' + room);
      bc.onmessage = (e) => {
        const { from, to, data, kind } = e.data || {};
        if (to !== 'host') return;
        if (kind === 'open') {
          conns.set(from, { send: (m) => bc.postMessage({ from: 'host', to: from, data: m }) });
          handlers.onConnect && handlers.onConnect(from);
        } else if (kind === 'close') {
          conns.delete(from);
          handlers.onDisconnect && handlers.onDisconnect(from);
        } else if (conns.has(from)) {
          handlers.onMessage(from, data);
        }
      };
      setTimeout(() => statusCb('online'), 0);
      bc.postMessage({ from: 'host', to: '*', kind: 'hostup' });
      return {
        send: (id, m) => conns.get(id) && conns.get(id).send(m),
        broadcast: (m) => conns.forEach((c) => c.send(m)),
        count: () => conns.size,
      };
    }

    let peer;
    let retry = 0;
    function start() {
      peer = new Peer(PREFIX + room.toLowerCase(), { debug: 0, config: ICE });
      peer.on('open', () => { retry = 0; statusCb('online'); });
      peer.on('connection', (conn) => {
        conn.on('open', () => {
          conns.set(conn.peer, { send: (m) => { try { conn.send(m); } catch (e) {} }, conn });
          handlers.onConnect && handlers.onConnect(conn.peer);
        });
        conn.on('data', (d) => handlers.onMessage(conn.peer, d));
        const drop = () => {
          if (conns.get(conn.peer) && conns.get(conn.peer).conn === conn) {
            conns.delete(conn.peer);
            handlers.onDisconnect && handlers.onDisconnect(conn.peer);
          }
        };
        conn.on('close', drop);
        conn.on('error', drop);
      });
      peer.on('disconnected', () => {
        statusCb('reconnecting');
        setTimeout(() => { try { peer.reconnect(); } catch (e) {} }, 1500);
      });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          statusCb('taken');
          // An old TV tab may still hold the id for a few seconds after a reload.
          try { peer.destroy(); } catch (e) {}
          setTimeout(start, 4000);
        } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
          statusCb('reconnecting');
          try { peer.destroy(); } catch (e) {}
          setTimeout(start, Math.min(10000, 1000 * ++retry));
        }
      });
    }
    start();
    return {
      send: (id, m) => conns.get(id) && conns.get(id).send(m),
      broadcast: (m) => conns.forEach((c) => c.send(m)),
      count: () => conns.size,
    };
  }

  function createClient(room, handlers) {
    const statusCb = handlers.onStatus || (() => {});
    const hello = handlers.onOpen || (() => {});
    let sendFn = null;

    /* Commands the TV confirms one by one. Until the TV says it has one, it is kept and sent again on the next
       connection, so nothing tapped during a drop is lost. The TV ignores a number it has already handled. */
    const pending = new Map(); // number -> { m, done, fail, at, from, extra: more time for a big one, such as a photo }
    const isReady = () => !!sendFn && (LOCAL || !!(conn && conn.open));
    const receive = (d) => {
      if (!d || d.t !== 'ack') { handlers.onMessage(d); return; }
      const p = pending.get(d.n); pending.delete(d.n);
      if (p && p.done) p.done();
    };
    const opened = () => { statusCb('online'); hello(); pending.forEach((p) => { p.at = Date.now(); sendFn(p.m); }); };
    function sure(msg, done, fail) {
      const m = Object.assign({ n: randomCode(12) }, msg), t = Date.now();
      pending.set(m.n, { m, done, fail, at: t, from: t, extra: JSON.stringify(m).length / 10 });
      if (isReady()) sendFn(m); else if (!LOCAL) connect();
    }
    setInterval(() => {
      let silent = false;
      pending.forEach((p, n) => {
        if (Date.now() - p.from > 20000 + p.extra * 2) { pending.delete(n); if (p.fail) p.fail(); return; }
        if (isReady() && Date.now() - p.at > 5000 + p.extra) { p.at = Date.now(); silent = true; }
      });
      if (silent && !LOCAL) connect(true); // looks open but nothing comes back: a dead link
    }, 500);

    let peer = null, peerAt = 0;
    let conn = null;
    let dialAt = 0; // when the call in progress started, 0 = none
    let timer = null;
    let lastData = Date.now();
    let lastErr = '';

    if (LOCAL) {
      const me = 'c-' + randomCode(8);
      const bc = bus('xg2-' + room);
      const open = () => {
        bc.postMessage({ from: me, to: 'host', kind: 'open' });
        sendFn = (m) => bc.postMessage({ from: me, to: 'host', data: m });
        opened();
      };
      bc.onmessage = (e) => {
        const { to, data, kind } = e.data || {};
        if (kind === 'hostup') return open();
        if (to === me) receive(data);
      };
      window.addEventListener('beforeunload', () => bc.postMessage({ from: me, to: 'host', kind: 'close' }));
      setTimeout(open, 50);
      return { sure, send: (m) => sendFn && sendFn(m), reconnect: () => {}, error: () => '', ready: isReady, sendQuiet: (m) => { if (sendFn) { sendFn(m); return true; } return false; } };
    }

    // Several things ask for a new connection at once (waking up fires three events). One call at a time is enough.
    function connect(force) {
      if (!force && dialAt && Date.now() - dialAt < 8000) return;
      if (!force && peer && !peer.destroyed && !peer.open && !peer.disconnected && Date.now() - peerAt < 8000) return;
      clearTimeout(timer);
      sendFn = null;
      statusCb('connecting');
      if (!peer || peer.destroyed) {
        const p = peer = new Peer({ debug: 0, config: ICE });
        peerAt = Date.now(); dialAt = 0;
        p.on('open', () => { if (peer === p && !isReady() && !dialAt) dial(); });
        p.on('disconnected', () => { if (!p.destroyed) try { p.reconnect(); } catch (e) {} });
        p.on('error', (err) => {
          if (peer !== p) return;
          lastErr = err.type;
          if (err.type === 'peer-unavailable') { dialAt = 0; statusCb('notv'); schedule(2500); return; }
          // Only the meeting point is out of reach: a phone that is already talking to the TV does not need it.
          if (isReady()) return;
          dialAt = 0;
          try { p.destroy(); } catch (e) {}
          schedule(2000);
        });
      } else if (peer.open) {
        dial();
      } else {
        try { peer.reconnect(); } catch (e) { peer.destroy(); }
        schedule(2500);
      }
    }
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(connect, ms); }
    function dial() {
      const old = conn;
      conn = null; // first, so that closing the old call does not start another one
      if (old) { try { old.close(); } catch (e) {} }
      dialAt = Date.now();
      const c = peer.connect(PREFIX + room.toLowerCase(), { reliable: true });
      conn = c;
      if (!c) { dialAt = 0; schedule(1500); return; }
      const over = (st, ms) => { clearTimeout(giveUp); if (conn !== c) return; dialAt = 0; sendFn = null; statusCb(st); schedule(ms); };
      const giveUp = setTimeout(() => { if (!c.open) over('notv', 1000); }, 8000);
      c.on('open', () => {
        clearTimeout(giveUp);
        if (conn !== c) { c.close(); return; }
        clearTimeout(timer);
        dialAt = 0;
        lastData = Date.now();
        sendFn = (m) => { try { c.send(m); } catch (e) {} };
        opened();
      });
      c.on('data', (d) => { if (conn !== c) return; lastData = Date.now(); receive(d); });
      c.on('close', () => over('connecting', 800));
      c.on('error', (e) => { lastErr = (e && e.type) || 'conn'; over('connecting', 1500); });
    }
    // Phones sleep their tabs. When the page comes back, check the link. Some wake without a visibility event.
    const check = () => { if (document.visibilityState === 'visible' && (!isReady() || Date.now() - lastData > 4500)) connect(); };
    document.addEventListener('visibilitychange', check);
    ['focus', 'online', 'pageshow'].forEach((ev) => window.addEventListener(ev, check));
    // Heartbeat: the TV pings every 3 s. If we hear nothing for 9 s, redial.
    setInterval(() => { if (sendFn && Date.now() - lastData > 9000) connect(); }, 3000);
    connect();
    return { sure, send: (m) => { if (!isReady()) { connect(); return false; } sendFn(m); return true; }, reconnect: () => connect(true), error: () => lastErr, ready: isReady, sendQuiet: (m) => { if (isReady()) { sendFn(m); return true; } return false; } };
  }

  /* ---------------- sounds (all synthesized, no files) ---------------- */

  let ctx = null;
  let master = null;
  function audio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

  function bell(midi, t, dur = 1.2, vol = 0.35) {
    const c = audio();
    [1, 2.76, 5.4].forEach((mult, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = NOTE(midi) * mult;
      const v = vol / (i * 2.2 + 1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / (i + 1));
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + dur);
    });
  }
  function noiseBuffer() {
    const c = audio();
    if (!noiseBuffer.buf) {
      const b = c.createBuffer(1, c.sampleRate * 1, c.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noiseBuffer.buf = b;
    }
    return noiseBuffer.buf;
  }
  function jingle(t, vol = 0.25, len = 0.12) {
    const c = audio();
    const s = c.createBufferSource();
    s.buffer = noiseBuffer();
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 7000 + Math.random() * 2500;
    f.Q.value = 6;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 0.5, len + 0.05);
  }
  function brass(midi, t, dur, vol = 0.18) {
    const c = audio();
    const o1 = c.createOscillator();
    const o2 = c.createOscillator();
    o1.type = o2.type = 'sawtooth';
    o1.frequency.value = NOTE(midi);
    o2.frequency.value = NOTE(midi) * 1.004;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(600, t);
    f.frequency.linearRampToValueAtTime(3200, t + 0.06);
    f.frequency.linearRampToValueAtTime(1800, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.04);
    g.gain.setValueAtTime(vol, t + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);
    o1.connect(f); o2.connect(f); f.connect(g).connect(master);
    [o1, o2].forEach((o) => { o.start(t); o.stop(t + dur + 0.2); });
  }
  function drumHit(t, vol = 0.4, tone = 180) {
    const c = audio();
    const s = c.createBufferSource();
    s.buffer = noiseBuffer();
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 0.8;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 0.5, 0.12);
    const o = c.createOscillator();
    const og = c.createGain();
    o.frequency.setValueAtTime(tone, t);
    o.frequency.exponentialRampToValueAtTime(tone / 2, t + 0.12);
    og.gain.setValueAtTime(vol * 0.8, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(og).connect(master);
    o.start(t); o.stop(t + 0.15);
  }

  const sounds = {
    // small score: sparkly bells + sleigh bells
    small() {
      const t = audio().currentTime + 0.02;
      [84, 88, 91].forEach((n, i) => bell(n, t + i * 0.07, 1.0, 0.3));
      for (let i = 0; i < 6; i++) jingle(t + i * 0.05, 0.12);
    },
    // medium score: arpeggio up an octave + jingles
    medium() {
      const t = audio().currentTime + 0.02;
      [79, 83, 86, 91, 95].forEach((n, i) => bell(n, t + i * 0.08, 1.3, 0.3));
      for (let i = 0; i < 12; i++) jingle(t + i * 0.045, 0.14);
    },
    // big score: brass fanfare
    big() {
      const t = audio().currentTime + 0.02;
      const seq = [[67, 0.14], [67, 0.14], [67, 0.14], [72, 0.6]];
      let x = t;
      seq.forEach(([n, d]) => { brass(n, x, d); brass(n - 12, x, d, 0.1); x += d + 0.03; });
      [72, 76, 79, 84].forEach((n) => brass(n, x, 0.9, 0.09));
      for (let i = 0; i < 20; i++) jingle(x + i * 0.04, 0.12);
      [96, 100, 103].forEach((n, i) => bell(n, x + 0.1 * i, 1.4, 0.15));
    },
    // penalty: sad trombone
    minus() {
      const c = audio();
      const t = c.currentTime + 0.02;
      [[67, 0.3], [66, 0.3], [65, 0.3], [64, 0.9]].reduce((x, [n, d]) => {
        const o = c.createOscillator();
        const lfo = c.createOscillator();
        const lg = c.createGain();
        const g = c.createGain();
        const f = c.createBiquadFilter();
        o.type = 'sawtooth';
        o.frequency.value = NOTE(n - 12);
        lfo.frequency.value = d > 0.5 ? 6 : 0;
        lg.gain.value = 4;
        lfo.connect(lg).connect(o.frequency);
        f.type = 'lowpass'; f.frequency.value = 900;
        g.gain.setValueAtTime(0.0001, x);
        g.gain.linearRampToValueAtTime(0.22, x + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, x + d);
        o.connect(f).connect(g).connect(master);
        o.start(x); lfo.start(x); o.stop(x + d + 0.05); lfo.stop(x + d + 0.05);
        return x + d;
      }, t);
    },
    tick() {
      const t = audio().currentTime + 0.01;
      bell(96, t, 0.25, 0.18);
    },
    drumroll(seconds = 1.5) {
      const t = audio().currentTime + 0.01;
      const n = Math.floor(seconds / 0.045);
      for (let i = 0; i < n; i++) drumHit(t + i * 0.045, 0.08 + 0.25 * (i / n), 200);
    },
    countHit(isLast) {
      const t = audio().currentTime + 0.01;
      drumHit(t, 0.5, isLast ? 120 : 160);
      bell(isLast ? 79 : 84, t, 0.5, 0.2);
    },
    // Jingle Bells opening (traditional, public domain)
    jingleBells() {
      const t = audio().currentTime + 0.05;
      const q = 0.22;
      const tune = [[76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4]];
      let x = t;
      tune.forEach(([n, d]) => { bell(n + 12, x, 0.9, 0.3); x += d * q; });
      for (let i = 0; i < 16 * 2; i++) jingle(t + i * q / 2, i % 2 ? 0.08 : 0.16);
    },
    fanfareLong() {
      const t = audio().currentTime + 0.02;
      const seq = [[60, 0.18], [64, 0.18], [67, 0.18], [72, 0.4], [67, 0.18], [72, 1.2]];
      let x = t;
      seq.forEach(([n, d]) => { brass(n, x, d); brass(n + 7, x, d, 0.08); x += d + 0.03; });
      sounds.drumroll(x - t);
      for (let i = 0; i < 30; i++) jingle(x + i * 0.04, 0.14);
      [84, 88, 91, 96].forEach((n, i) => bell(n, x + i * 0.09, 1.6, 0.2));
    },
    whoosh() {
      const c = audio();
      const t = c.currentTime + 0.01;
      const s = c.createBufferSource();
      s.buffer = noiseBuffer();
      const f = c.createBiquadFilter();
      f.type = 'bandpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(400, t);
      f.frequency.exponentialRampToValueAtTime(5000, t + 0.5);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.25, t + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      s.connect(f).connect(g).connect(master);
      s.start(t, 0, 0.7);
    },
    hoHoHo() {
      // a deep, bouncy "ho ho ho" made of three formant-ish pulses
      const c = audio();
      const t = c.currentTime + 0.02;
      [0, 0.32, 0.64].forEach((dt, i) => {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(130 - i * 6, t + dt);
        o.frequency.exponentialRampToValueAtTime(95, t + dt + 0.25);
        const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 500; f1.Q.value = 4;
        const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 850; f2.Q.value = 5;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t + dt);
        g.gain.linearRampToValueAtTime(0.7, t + dt + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.27);
        o.connect(f1).connect(g); o.connect(f2).connect(g); g.connect(master);
        o.start(t + dt); o.stop(t + dt + 0.3);
      });
    },
  };

  function unlockAudio() { audio(); }

  // Extra sounds for the velvet screens.
  Object.assign(sounds, {
    // soft felt/wood "clack" for one tile; pitch rises with the wave (0..1)
    clack(p = 0) {
      const c = audio();
      const t = c.currentTime + 0.005;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(420 + p * 520, t);
      o.frequency.exponentialRampToValueAtTime(180 + p * 200, t + 0.05);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.08);
      const s = c.createBufferSource();
      s.buffer = noiseBuffer();
      const f = c.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 1400 + p * 1600; f.Q.value = 3;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.09, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      s.connect(f).connect(ng).connect(master);
      s.start(t, Math.random() * 0.5, 0.04);
    },
    pop() {
      const c = audio();
      const t = c.currentTime + 0.005;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(320, t);
      o.frequency.exponentialRampToValueAtTime(880, t + 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.16);
    },
    softBell() {
      const t = audio().currentTime + 0.01;
      bell(79, t, 2.2, 0.3);
      bell(86, t + 0.02, 1.6, 0.12);
    },
    horn() {
      const t = audio().currentTime + 0.02;
      [[60, 0.16], [64, 0.16], [67, 0.16], [72, 0.9]].reduce((x, [n, d]) => {
        brass(n, x, d, 0.16); brass(n - 12, x, d, 0.08); return x + d + 0.02;
      }, t);
      for (let i = 0; i < 18; i++) jingle(t + 0.5 + i * 0.045, 0.1);
    },
    tickSoft() {
      const t = audio().currentTime + 0.01;
      bell(93, t, 0.2, 0.12);
    },
  });

  // Public-domain carols as [midi note, beats]. Used by the music question.
  const TUNES = {
    silent: { name: 'Silent Night', bpm: 78, notes: [[67, 1.5], [69, .5], [67, 1], [64, 3], [67, 1.5], [69, .5], [67, 1], [64, 3], [74, 2], [74, 1], [71, 3], [72, 2], [72, 1], [67, 3]] },
    jingle: { name: 'Jingle Bells', bpm: 150, notes: [[64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, .5], [64, 4]] },
    wewish: { name: 'We Wish You a Merry Christmas', bpm: 130, notes: [[62, 1], [67, 1], [67, .5], [69, .5], [67, .5], [66, .5], [64, 1], [64, 1], [64, 1], [69, 1], [69, .5], [71, .5], [69, .5], [67, .5], [66, 1], [62, 1], [62, 1], [71, 1], [71, .5], [72, .5], [71, .5], [69, .5], [67, 1], [64, 1], [62, .5], [62, .5], [64, 1], [69, 1], [66, 1], [67, 2]] },
    joy: { name: 'Joy to the World', bpm: 120, notes: [[72, 1.5], [71, .5], [69, 1], [67, 1.5], [65, .5], [64, 1], [62, 1], [60, 2]] },
  };
  const TUNE_LIST = Object.entries(TUNES).map(([k, v]) => [k, v.name]);
  sounds.playTune = function (key) {
    const tune = TUNES[key];
    if (!tune) return 0;
    const t0 = audio().currentTime + 0.1;
    const beat = 60 / tune.bpm;
    let x = t0;
    tune.notes.forEach(([n, d]) => { bell(n + 12, x, Math.max(.5, d * beat * 1.1), 0.32); x += d * beat; });
    return x - t0;
  };

  /* ---------------- helpers ---------------- */
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    kids.flat().forEach((k) => { if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k))); });
    return e;
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function qrSvg(text) {
    const q = qrcode(0, 'L');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><path d="${d}" fill="#0B2A17"/></svg>`;
  }

  // Hash params: #r=ROOM&k=KEY&t=TEAM
  function hashParams() {
    const p = new URLSearchParams(location.hash.slice(1));
    return Object.fromEntries(p.entries());
  }

  /* ---------------- design tokens ---------------- */
  const C = { leaf: '#1CA851', red: '#C62B1D', pink: '#ECADBF', snow: '#F4F8F1', deep: '#145230' };
  const tileSvg = {
    quarter: `<rect width="160" height="160" fill="${C.leaf}"/><path d="M0 0C42.4 0 83.1 16.9 113.1 46.9S160 117.6 160 160H0Z" fill="${C.snow}"/>`,
    wreath: `<rect width="160" height="160" fill="${C.deep}"/><path fill-rule="evenodd" d="M80 18a62 62 0 1 1 0 124a62 62 0 1 1 0-124zm0 38a24 24 0 1 0 0 48a24 24 0 1 0 0-48z" fill="${C.red}"/>`,
    diagonal: `<rect width="160" height="160" fill="${C.pink}"/><path d="M160 0V160H0Z" fill="${C.red}"/>`,
    halfmoon: `<rect width="160" height="160" fill="${C.red}"/><path d="M0 0a80 80 0 0 0 160 0Z" fill="${C.leaf}"/>`,
    arcs: `<rect width="160" height="160" fill="${C.deep}"/><g fill="none" stroke="${C.pink}" stroke-width="14"><path d="M120 160a40 40 0 0 1 40-40"/><path d="M86 160a74 74 0 0 1 74-74"/><path d="M52 160A108 108 0 0 1 160 52"/></g>`,
    sparkle: `<rect width="160" height="160" fill="${C.leaf}"/><path d="M80 28C86.2 73.8 86.2 73.8 132 80C86.2 86.2 86.2 86.2 80 132C73.8 86.2 73.8 86.2 28 80C73.8 73.8 73.8 73.8 80 28Z" fill="${C.snow}"/>`,
    gift: `<rect width="160" height="160" fill="${C.deep}"/><path d="M35 55h90v80H35z" fill="${C.red}"/><path d="M28 48h104v20H28z" fill="${C.leaf}"/><path d="M74 48h12v87H74z" fill="${C.snow}"/><path d="M62 30l18 18l18-18" fill="none" stroke="${C.snow}" stroke-width="7" stroke-linecap="round"/>`,
    sprigs: `<rect width="160" height="160" fill="${C.leaf}"/><g fill="none" stroke="${C.snow}" stroke-width="3" stroke-linecap="round">${[50, 80, 110].map((x) => `<path d="M${x} 40v90"/>` + [45, 60, 75, 90, 105].map((y) => `<path d="M${x - 12} ${y}l12 10l12-10"/>`).join('')).join('')}</g>`,
    snowflake: `<rect width="160" height="160" fill="${C.red}"/><g fill="none" stroke="${C.snow}" stroke-width="5" stroke-linecap="round"><path d="M80 40v80M70 50l10 10l10-10M70 110l10-10l10 10M114.6 60L45.4 100M101 56.3L97.3 70L111 73.7M49 86.3L62.7 90L59 103.7M114.6 100L45.4 60M111 86.3L97.3 90L101 103.7M59 56.3L62.7 70L49 73.7"/></g>`,
    leaf: `<rect width="160" height="160" fill="${C.snow}"/><path d="M0 160C0 117.6 16.9 76.9 46.9 46.9S117.6 0 160 0C160 42.4 143.1 83.1 113.1 113.1S42.4 160 0 160Z" fill="${C.leaf}"/>`,
  };
  const TILE_ORDER = ['quarter', 'wreath', 'diagonal', 'halfmoon', 'arcs', 'sparkle', 'gift', 'sprigs', 'snowflake', 'leaf'];
  const tileUrl = {};
  for (const k of TILE_ORDER) tileUrl[k] = 'url("data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">${tileSvg[k]}</svg>`) + '")';

  const SYMBOLS = {
    fish: { label: 'Fish', img: 'v2/art/fish-ring.webp' },
    tree: { label: 'Tree', img: 'v2/art/tree-ring.webp' },
    star: { label: 'Star', img: 'v2/art/star-ring.webp' },
    goat: { label: 'Goat', img: 'v2/art/goat-ring.webp' },
    pig: { label: 'Pig', img: 'assets/pig.webp' },
    stocking: { label: 'Stocking', img: 'v2/art/stocking-ring.webp' },
  };
  const COLORS = {
    leaf: { label: 'Leaf', hex: '#1CA851' },
    berry: { label: 'Berry', hex: '#C62B1D' },
    blush: { label: 'Blush', hex: '#ECADBF' },
    gold: { label: 'Gold', hex: '#C9A45C' },
    frost: { label: 'Frost', hex: '#A3D8D0' },
    plum: { label: 'Plum', hex: '#7A4A96' },
    sky: { label: 'Sky', hex: '#5B96C9' },
    ember: { label: 'Ember', hex: '#E07A2E' },
  };
  // each symbol comes in every team colour; leaf is the original green art
  // Where the cord meets each symbol (share of its width and height): the metal ring, or for the pig its back.
  const HOOK = { fish: [.465, .014], tree: [.5, .014], star: [.5, .014], goat: [.612, .29], pig: [.52, .16], stocking: [.23, .014] };
  const symbolImg = (sym, color) => (color && color !== 'leaf' && COLORS[color] ? `assets/symbols/${sym}-${color}.webp` : SYMBOLS[sym].img);
  const TEAM_DEFAULTS = [
    { symbol: 'fish', color: 'leaf' },
    { symbol: 'tree', color: 'berry' },
    { symbol: 'star', color: 'blush' },
    { symbol: 'goat', color: 'gold' },
  ];
  // A slot-machine schedule shared by the TV and the host phone: fast at first, slowing down,
  // and always landing on `target`.
  function spinPlan(n, target) {
    const times = [];
    // Two thirds of the original length (gintas, 2026-12-19): same number of ticks, all faster.
    const SPEED = 0.67;
    let t = 0, dt = 55 * SPEED;
    while (dt < 480 * SPEED) { times.push(t); t += dt; dt *= 1.085; }
    times.push(t);
    // Hard cap (gintas): the whole spin lasts 2.8 s at most.
    const f = 2800 / t;
    for (let k = 0; k < times.length; k++) times[k] *= f;
    t *= f;
    const K = times.length;
    const start = (((target - (K - 1)) % n) + n) % n;
    return { times, idx: times.map((_, k) => (start + k) % n), total: t };
  }
  const defaultTeamName = (sym) => (window.STR ? STR.team(SYMBOLS[sym].label) : 'Team ' + SYMBOLS[sym].label);

  const VERSION = '23';
  // If the TV runs a newer build than this phone, reload the phone with fresh files.
  // Reload once per version with a unique URL, so a cached page can't keep us on the old build (and never loops).
  function bust(ver) {
    const k = 'xg2-bust-' + ver;
    try { if (sessionStorage.getItem(k)) return false; sessionStorage.setItem(k, '1'); } catch (e) { return false; }
    const u = new URL(location.href);
    u.searchParams.set('v', ver); u.searchParams.set('_', String(Date.now()));
    location.replace(u.toString());
    return true;
  }
  // The version that is online right now, whatever this page was opened with.
  async function liveVersion() { const r = await fetch('v2/shared.js?nc=' + Date.now(), { cache: 'no-store' }), m = /VERSION = '(\d+)'/.exec(await r.text()); return m && m[1]; }
  function checkVersion(tvVer) {
    if (!tvVer || tvVer === VERSION) return;
    bust(tvVer);
  }
  return { TUNES, TUNE_LIST, VERSION, checkVersion, liveVersion, bust, LOCAL, DEMO, randomCode, createHost, createClient, sounds, unlockAudio, audio, $, $$, el, esc, qrSvg, hashParams,
    tileSvg, tileUrl, TILE_ORDER, spinPlan, SYMBOLS, COLORS, symbolImg, HOOK, TEAM_DEFAULTS, defaultTeamName };
})();

/* Point values the host can edit. They live on the TV (S.pts) and are laid over the config.js defaults on every screen. */
(function () {
  const C = window.CONFIG;
  const KEYS = ['quizBase', 'quizPerSecond', 'multiRight', 'multiWrong', 'emojiRight', 'emojiWrong', 'mathPts', 'tilesPoints', 'tilesPerSecond', 'tb3', 'tb4', 'tb5', 'tb6', 'tb8', 'charadesPoints', 'charadesPerMinute', 'eat1', 'eat2', 'eat3', 'eat4'];
  const read = (k) => (/^tb/.test(k) ? (C.tilesBonusByLen || {})[k.slice(2)] : /^eat\d/.test(k) ? (C.eatPoints || [])[k.slice(3) - 1] : C[k]);
  const write = (k, v) => { if (/^tb/.test(k)) C.tilesBonusByLen[k.slice(2)] = v; else if (/^eat\d/.test(k)) C.eatPoints[k.slice(3) - 1] = v; else C[k] = v; };
  C.tilesBonusByLen = Object.assign({}, C.tilesBonusByLen); C.eatPoints = (C.eatPoints || []).slice();
  const defaults = {}; KEYS.forEach((k) => { defaults[k] = Number(read(k)) || 0; });
  // Only values that differ from config.js are kept, so a later change of the defaults still applies to the rest.
  const clean = (p) => { const o = {}; KEYS.forEach((k) => { if (!p || p[k] === undefined || p[k] === '') return; const v = Math.round(Math.min(999, Math.max(0, Number(p[k]))) * 10) / 10; if (Number.isFinite(v) && v !== defaults[k]) o[k] = v; }); return o; };
  XG.points = {
    clean,
    apply(over) { const o = clean(over); KEYS.forEach((k) => write(k, k in o ? o[k] : defaults[k])); },
    // For games the host scores by hand: what to give each place so every game weighs about the same.
    placeHint(teams) { return 'Suggested: ' + ['1st 200', '2nd 140', '3rd 80', '4th 40'].slice(0, teams || 4).join(' · '); },
    values() { const o = {}; KEYS.forEach((k) => { o[k] = Number(read(k)) || 0; }); return o; },
  };
  // The captains named in config.js: drawn first and shown on the QR cards.
  XG.isCaptain = (name) => { const key = (x) => String(x).trim().toLowerCase(); return (window.CONFIG.captains || []).some((c) => key(c) === key(name)); };
})();
