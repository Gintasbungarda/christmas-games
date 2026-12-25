/* The red velvet curtain between games. One picture of a closed half is drawn row by row, each row squeezed to its own width, so the cloth gathers in real folds. */
(() => {
  const H = 1080, CLOTH = 1030, HALF = 980, PIC = 1040, MEET = 960, TIE = 640, HEM = 1016, STEP = 4;
  // HALF: the cloth in the picture; its last pixels (up to PIC) are the shadow. MEET: the middle of the screen.
  // How far the open curtain reaches at the top, at the tie and at the hem. NARROW leaves more room, for the themes.
  const OPEN = { top: 280, mid: 92, bot: 140 }, NARROW = { top: 136, mid: 58, bot: 88 }, SHUT = { top: 0, mid: 0, bot: 0 };
  const load = (name) => { const i = new Image(); i.src = `v2/art/${name}.webp`; return i; };
  const cloth = load('curtain'), tie = load('tie');
  const ready = (i) => i.complete && i.naturalWidth > 0;
  const mix = (a, b, t) => a + (b - a) * t, cut = (t) => Math.max(0, Math.min(1, t));
  const soft = (t) => { t = cut(t); return t * t * (3 - 2 * t); }, ease = (t) => { t = cut(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const reach = (y, w) => (y <= TIE ? mix(w.top, w.mid, soft((y / TIE - .3) / .7)) : mix(w.mid, w.bot, soft((y - TIE) / (HEM - TIE) / .7)));

  // Draws the left half; the right half is its mirror image.
  function half(ctx, w, tied) {
    for (let y = 0; y < CLOTH; y += STEP) {
      const r = reach(y, w);
      if (r <= 1) continue;
      ctx.drawImage(cloth, 0, y, HALF, STEP, 0, y, r, STEP + .5);
      const shade = cut((MEET - r) / 120); // the shadow beside the edge fades out as the halves meet
      if (shade) { ctx.globalAlpha = shade; ctx.drawImage(cloth, HALF, y, PIC - HALF, STEP, r, y, (PIC - HALF) * r / HALF, STEP); ctx.globalAlpha = 1; }
    }
    if (tied > 0 && ready(tie)) { ctx.globalAlpha = tied; ctx.drawImage(tie, 0, TIE - 55, w.mid / OPEN.mid * 140, 110); ctx.globalAlpha = 1; }
  }
  const canvas = (w, h, cls) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.className = cls; return c; };
  const valance = () => { const i = load('valance'); i.className = 'valance'; i.alt = ''; return i; };

  // The open curtain that stays around the game's name and around the themes.
  // grow = it starts as wide open as around the themes and moves in.
  function frame(narrow, grow) {
    let open = narrow || grow ? NARROW : OPEN;
    const box = document.createElement('div'); box.className = 'cframe';
    const c = canvas(320, H, 'cside'), mirror = canvas(320, H, 'cside right');
    const draw = () => { if (!ready(cloth) || !ready(tie)) return; for (const x of [c, mirror]) { const g = x.getContext('2d'); g.clearRect(0, 0, 320, H); half(g, open, 1); } };
    draw();
    if (!ready(cloth) || !ready(tie)) { cloth.addEventListener('load', draw); tie.addEventListener('load', draw); }
    if (grow) {
      const t0 = performance.now(), move = () => {
        const k = ease((performance.now() - t0) / 1100); open = { top: mix(NARROW.top, OPEN.top, k), mid: mix(NARROW.mid, OPEN.mid, k), bot: mix(NARROW.bot, OPEN.bot, k) };
        draw(); if (k < 1) requestAnimationFrame(move);
      };
      requestAnimationFrame(move);
    }
    box.append(c, mirror, valance());
    return box;
  }

  const CLOSE = 1050, HOLD = 1700, PULL = 1350;
  /* Closes, calls swap() behind the cloth, shows the label, opens. o: { box, label, narrow, from, swap, sound(name), done };
     narrow = it opens further, from = it already hangs at the sides ('open' or 'narrow').
     Returns { hurry } to open at once, or null when the pictures have not arrived. */
  function run(o) {
    if (!ready(cloth)) return null;
    const open = o.narrow ? NARROW : OPEN, from = { open: OPEN, narrow: NARROW }[o.from] || SHUT;
    const c = canvas(960, 540, 'cmove'), ctx = c.getContext('2d'), top = valance();
    ctx.scale(.5, .5);
    if (!o.from) top.classList.add('in');
    o.box.replaceChildren(c, o.label, top);
    let openAt = CLOSE + HOLD, swapped = false, shown = false, opening = false, over = false;
    const start = performance.now();
    const paint = (w, tied) => {
      ctx.clearRect(0, 0, 1920, H);
      half(ctx, w, tied);
      ctx.save(); ctx.translate(1920, 0); ctx.scale(-1, 1); half(ctx, w, tied); ctx.restore();
    };
    function step() {
      if (over) return;
      const t = performance.now() - start;
      if (t < CLOSE) { const a = ease(t / (CLOSE - 120)), b = ease((t - 120) / (CLOSE - 120)); paint({ top: mix(from.top, MEET, a), mid: mix(from.mid, MEET, mix(a, b, .6)), bot: mix(from.bot, MEET, b) }, o.from ? cut(1 - t / 220) : 0); return; }
      if (!shown) { shown = true; paint({ top: MEET, mid: MEET, bot: MEET }, 0); o.label.classList.add('on'); o.sound('closed'); }
      if (!swapped && t > CLOSE + 150) { swapped = true; o.swap(); }
      if (!swapped || t < openAt) return;
      if (!opening) { opening = true; openAt = t; o.label.classList.remove('on'); o.sound('open'); }
      const p = (t - openAt) / PULL;
      if (p >= 1) { over = true; clearInterval(beat); o.box.replaceChildren(); o.done(); return; }
      paint({ top: mix(MEET, open.top, ease(p)), mid: mix(MEET, open.mid, ease(p * 1.2)), bot: mix(MEET, open.bot, ease((p - .1) / .9)) }, cut((p - .75) / .2));
    }
    (function loop() { if (over) return; step(); requestAnimationFrame(loop); })();
    const beat = setInterval(step, 120); // a tab in the background gets no frames
    o.sound('close');
    return { hurry() { if (!opening) openAt = 0; } };
  }
  window.CURTAIN = { run, frame };
})();
