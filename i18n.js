/* Language switch (Lithuanian default, English on request). Translates what the app draws, by text, so the original English stays in the code. */
(() => {
  const DATA = {"{ The champions are next }": "{ Tuoj paaiškės čempionai }", "The TV shows a song in emoji. Press the button when your team knows it. Right +{a}, wrong −{b} and you are out for that song.": "Televizorius rodo dainą emoji ženkleliais. Spauskite mygtuką, kai jūsų komanda žino. Teisingai +{a}, klaidingai −{b} ir šią dainą praleidžiate.", "Eating…": "Valgo…", "All teams play at once": "Visos komandos žaidžia vienu metu", "The Christmas games": "Kalėdų žaidynės", "Team {label}": "Komanda „{label}“", "Points": "Taškai", "Who's playing?": "Kas žaidžia?", "{ Waiting for the host to draw teams }": "{ Laukiama burtų traukimo ceremonijos }", "Drawing teams…": "Traukiame komandas…", "Player {n} of {total}": "{n}-as žaidėjas iš {total}", "{ Tap the host's phone to spin }": "{ Spustelk vedėjo telefoną ir sužinok savo komandą }", "Teams are forming…": "Komandos formuojamos…", "Teams are set!": "Komandos sudarytos!", "{ Good luck, everyone! }": "{ Sėkmės visiems! }", "Captains, scan your code": "Kapitonai, nuskaitykite QR kodą", "Getting ready…": "Ruošiamės…", "Everyone's ready!": "Visi pasiruošę!", "{ Scan to customize }": "{ Skanuok QR kodą }", "Ready": "Pasiruošę", "{ {n} of {total} teams ready }": "{ Pasiruošė {n} iš {total} komandų }", "Game paused": "Žaidimas sustabdytas", "Captain codes": "Kapitonų kodai", "{ Scan to reconnect }": "{ Nuskaityk ir prisijunk iš naujo }", "The game continues in a moment": "Žaidimas tuoj tęsis", "Press OK to start the TV": "Paspauskite OK, kad paleistumėte", "This turns the sound on": "Taip įjungiamas garsas", "Round {n} of {total}": "{n} turas iš {total}", "{ Get ready! }": "{ Pasiruoškite! }", "Round {n} results": "{n} turo rezultatai", "Leading": "Pirmauja", "2nd": "2 vieta", "3rd": "3 vieta", "4th place": "4 vieta", "{ Next round in a moment }": "{ Kitas turas tuoj prasidės }", "After round {n} of {total}": "Po {n} turo iš {total}", "Overall standings": "Bendra lentelė", "Final results": "Galutiniai rezultatai", "Champions!": "Čempionai!", "{ The Christmas champions! }": "{ Kalėdų čempionai! }", "Final standings": "Galutinė lentelė", "{ A new champion every year }": "{ Kiekvienais metais – naujas čempionas }", "The leaders choose": "Renka lyderiai", "Pick the next game": "Pasirinkite kitą temą", "Theme chosen": "Tema pasirinkta", "is choosing on their phone": "renkasi savo telefone", "Played": "Sužaista", "{ {n} questions · {sec} seconds each · faster = more points }": "{ {n} {n|klausimas|klausimai|klausimų} · po {sec} sek. · kuo greičiau, tuo daugiau taškų }", "Question {n} of {total}": "{n} klausimas iš {total}", "Put in the right order": "Išdėstykite teisinga tvarka", "Select all that apply": "Pasirinkite visus tinkamus", "Bonus round · double points": "Papildomas klausimas · dvigubi taškai", "The answer": "Atsakymas", "{ Type your answer on your phone }": "{ Įrašykite atsakymą telefone }", "Quiz total": "(Š)protmūšio suma", "After question {a} of {b}": "Po {a} klausimo iš {b}", "Standings": "Lentelė", "SONG {a} OF {b}": "{a} DAINA IŠ {b}", "GUESS THE SONG · CAPTAINS, PRESS YOUR BUTTON": "ATSPĖKITE DAINĄ · KAPITONAI, SPAUSKITE MYGTUKĄ", "{n} knows it!": "{n} žino!", "THE SONG WAS": "TAI BUVO DAINA", "NOBODY GOT IT": "NIEKAS NEATSPĖJO", "OUT": "IŠKRITO", "{n} SONGS · {s} SECONDS EACH": "{n} DAINOS · PO {s} SEK.", "THE LYRICS": "ŽODŽIAI", "After song {a} of {b}": "Po {a} dainos iš {b}", "DOUBLE POINTS!": "DVIGUBI TAŠKAI!", "TRIPLE POINTS!": "TRIGUBI TAŠKAI!", "{s} seconds · all teams at once · {p} points for every right answer": "{s} sek. · visos komandos vienu metu · {p} {p|taškas|taškai|taškų} už kiekvieną teisingą atsakymą", "Get ready!": "Pasiruoškite!", "Time is up!": "Laikas baigėsi!", "correct answers": "teisingi atsakymai", "{n} rounds · {list} tiles": "{n} {n|turas|turai|turų} · plytelės: {list}", "REMEMBER THE ORDER": "ATSIMINKITE EILĖS TVARKĄ", "REBUILD THE ROW ON YOUR PHONES": "SUDĖKITE EILUTĘ SAVO TELEFONUOSE", "READY": "PASIRUOŠĘ", "KALĖDŲ EILUTĖ · ROUND {i} OF {n}": "KALĖDŲ EILUTĖ · {i} TURAS IŠ {n}", "{n} turns · {per} for each team": "{n} {n|ėjimas|ėjimai|ėjimų} · po {per} kiekvienai komandai", "Turn {i} of {n}": "{i} ėjimas iš {n}", "Team's turn {i} of {per}": "Komandos {i} ėjimas iš {per}", "Fish": "Žuvis", "Tree": "Eglutė", "Star": "Žvaigždė", "Goat": "Ožys", "Pig": "Kiaulė", "Stocking": "Kojinė", "Leaf": "Žalia", "Berry": "Uoga", "Blush": "Rausva", "Gold": "Auksinė", "Frost": "Šerkšnas", "Plum": "Slyva", "Sky blue": "Dangaus mėlyna", "Ember orange": "Žarijos oranžinė", "Connecting to the TV…": "Jungiamasi prie televizoriaus…", "The TV is not answering yet.": "Televizorius dar neatsako.", "Looking for the TV…": "Ieškome televizoriaus…", "Connected": "Prisijungta", "Try again": "Bandyti dar kartą", "Make sure the phone is on the same Wi‑Fi as the TV (not mobile data or a guest network) and the TV page is open.": "Įsitikinkite, kad telefonas prijungtas prie to paties „Wi‑Fi“ kaip ir televizorius (ne mobilieji duomenys ar svečių tinklas), o televizoriaus puslapis atidarytas.", "This code has expired": "Šis kodas nebegalioja", "The teams were drawn again. Scan your new team code on the TV.": "Komandos buvo ištrauktos iš naujo. Nuskaitykite naują kodą televizoriuje.", "Set up your team": "Susikurkite komandą", "Rename your team, pick a colour and a symbol before the games begin.": "Prieš žaidimus pervadinkite komandą, pasirinkite spalvą ir simbolį.", "Step 1 of 3": "1 žingsnis iš 3", "2 of 3": "2 iš 3", "3 of 3": "3 iš 3", "Name your team": "Pavadinkite komandą", "Tap to edit · Up to 22 characters": "Spustelėkite ir keiskite · iki 22 simbolių", "Next: Pick a colour": "Toliau: pasirinkite spalvą", "Pick your colour": "Pasirinkite spalvą", "Your symbol, card border and dot use this colour on the TV.": "Šia spalva televizoriuje bus jūsų simbolis ir kortelės rėmelis.", "Next: Pick a symbol": "Toliau: pasirinkite simbolį", "Pick your symbol": "Pasirinkite simbolį", "Taken": "Užimta", "Back": "Atgal", "Save my team": "Išsaugoti komandą", "Team saved!": "Komanda išsaugota!", "Edit my team": "Keisti komandą", "Your team is on the TV now.": "Jūsų komanda jau televizoriuje.", "The games have started. Good luck!": "Žaidimai prasidėjo. Sėkmės!", "Watch the TV!": "Žiūrėkite į televizorių!", "Your team is leading": "Jūsų komanda pirmauja", "Leaders are choosing": "Renkasi lyderiai", "{x} picks the next game. Watch the TV.": "{x} renka kitą temą. Žiūrėkite į televizorių.", "Reconnecting to the TV. Wait a moment and tap again.": "Jungiamės iš naujo. Palaukite akimirką ir spustelėkite dar kartą.", "{n} questions · {s} seconds each. Answer fast for more points. Your whole team uses this phone.": "{n} {n|klausimas|klausimai|klausimų} · po {s} sek. Atsakykite greitai, gausite daugiau taškų. Visa komanda naudojasi šiuo telefonu.", "Bonus · double points": "Bonusas · dvigubi taškai", "Tap an answer. Faster is worth more.": "Pasirinkite atsakymą. Kuo greičiau, tuo daugiau taškų.", "Take your time to get the order right.": "Nesiskubinkite, išdėstykite teisingai.", "Drag the tiles into the right order: first at the top, last at the bottom. Then press Send.": "Tempkite plyteles į teisingą tvarką: pirma viršuje, paskutinė apačioje. Tada spauskite „Siųsti“.", "Send answer": "Siųsti atsakymą", "Send this order": "Siųsti šią tvarką", "Answer locked in. Watch the TV!": "Atsakymas priimtas. Žiūrėkite į televizorių!", "Correct!": "Teisingai!", "Not this time": "Šįkart ne", "No answer": "Neatsakyta", "The answer: {x}": "Atsakymas: {x}", "Next question coming up on the TV": "Kitas klausimas netrukus televizoriuje", "Remember the order of the tiles shown on the TV, then rebuild it here. {n} rounds: …": "Įsiminkite plytelių tvarką, rodomą televizoriuje, ir sudėkite ją čia. {n} {n|turas|turai|turų}: …", "Get ready": "Pasiruoškite", "Watch the TV": "Žiūrėkite į televizorių", "Remember the order!": "Įsiminkite tvarką!", "Send my row": "Siųsti eilutę", "Your row": "Jūsų eilutė", "Tap a tile below to add it. Tap a tile in your row to remove it.": "Spustelėkite plytelę apačioje, kad ją pridėtumėte. Spustelėkite plytelę eilutėje, kad pašalintumėte.", "Row sent!": "Eilutė išsiųsta!", "Waiting for the other teams. Look at the TV.": "Laukiame kitų komandų. Žiūrėkite į televizorių.", "The right order": "Teisinga tvarka", "All teams answer the same sums at once for {s} seconds. Each right answer is {p} points.": "Visos komandos vienu metu sprendžia tuos pačius pavyzdžius {s} sek. Kiekvienas teisingas atsakymas – {p} {p|taškas|taškai|taškų}.", "Almost time!": "Beveik laikas!", "Time is up": "Laikas baigėsi", "✓ Right!": "✓ Teisingai!", "✗ Not quite": "✗ Ne visai", "Type your answer": "Įrašykite atsakymą", "{n} right so far": "Teisingai: {n}", "The TV shows a song in emoji. Press the button when your team knows it. Right +20, wrong −10 and you are out for that song.": "Televizorius rodo dainą emoji ženkleliais. Spauskite mygtuką, kai jūsų komanda žino. Teisingai +20, klaidingai −10 ir šią dainą praleidžiate.", "I KNOW IT!": "AŠ ŽINAU!", "Press when your team knows the song. Be first!": "Spauskite, kai komanda žino dainą. Būkite pirmi!", "YOUR TURN": "JŪSŲ EILĖ", "Say the song out loud. The host decides if it is right.": "Pasakykite dainą garsiai. Vedėjas nuspręs, ar teisingai.", "{x} buzzed first. If they are wrong, the button comes back.": "Pirmi paspaudė {x}. Jei suklys, mygtukas sugrįš.", "YOU ARE OUT": "JŪS IŠKRITOTE", "Your team answered wrong. Wait for the next song.": "Jūsų komanda atsakė neteisingai. Laukite kitos dainos.", "Game paused. Back in a moment.": "Žaidimas sustabdytas. Tuoj grįšime.", "The song was": "Tai buvo daina", "Next song coming up on the TV": "Kita daina netrukus televizoriuje", "2nd place": "2 vieta", "3rd place": "3 vieta", "Connected. Waiting for the TV to reply…": "Prisijungta. Laukiame televizoriaus atsakymo…", "Next game": "Kitas žaidimas", "right answers · +{n} points": "teisingi atsakymai · +{n} {n|taškas|taškai|taškų}", "EmojiMedia · song {a} of {b}": "EmojiMedia · {a} daina iš {b}", "EmojiMedia total": "„EmojiMedia“ suma", "With {m}.": "Su {m}.", "Step 2 of 3": "2 žingsnis iš 3", "Step 3 of 3": "3 žingsnis iš 3", "Pause": "Sustabdyta", "paused": "sustabdyta"};
  Object.assign(DATA, {
    "You're the captain of": "Jūs esate kapitonas",
    "picks the next game. Watch the TV.": "renka kitą temą. Žiūrėkite į televizorių.",
    "This code is missing something. Scan your team code on the TV again.": "Šiam kodui kažko trūksta. Dar kartą nuskaitykite savo komandos kodą televizoriuje.",
    "Connecting…": "Jungiamasi…",
    "Remember the order of the tiles shown on the TV, then rebuild it here. {n} rounds: {list} tiles.": "Įsiminkite plytelių tvarką, rodomą televizoriuje, ir sudėkite ją čia. {n} {n|turas|turai|turų}: plytelės {list}.",
    "Total": "Iš viso", "Enter": "Įvesti", "Send": "Siųsti", "Sent": "Išsiųsta", "Quiz": "(Š)protmūšis",
    "Drag the tiles": "Tempkite plyteles",
    "into the right order: first at the top, last at the bottom. Then press Send.": "į teisingą tvarką: pirma viršuje, paskutinė apačioje. Tada spauskite „Siųsti“.",
    "Your sums appear on the TV in your team card. Type each answer here and press Send.": "Pavyzdžius matote šiame telefone. Įrašykite atsakymą ir spauskite „Siųsti“.",
    "Waiting for the old TV tab to close…": "Laukiama, kol užsidarys senas TV langas…",
    "Reconnecting…": "Jungiamasi iš naujo…",
    "Team": "Komanda",
    "{ {n} → {t} }": "{ {n} → {t} }",
    "{ REMEMBER THE ORDER }": "{ ATSIMINKITE EILĖS TVARKĄ }",
    "{ REBUILD THE ROW ON YOUR PHONES }": "{ SUDĖKITE EILUTĘ SAVO TELEFONUOSE }",
    "{n} correct answers": "Teisingi atsakymai: {n}",
    "Sky": "Žydra",
    "Ember": "Oranžinė",
    "You're all set": "Viskas paruošta",
    "{m} minutes per team": "{m} min. kiekvienai komandai",
    "{a} + {b} for every minute left": "{a} + {b} už kiekvieną likusią minutę",
    "One turn for each team": "Po vieną kartą kiekvienai komandai",
    "fastest gets {list}": "greičiausia gauna {list}",
    "+{p} if you guess now": "+{p}, jei atspėsite dabar",
    "Guessed in {t}": "Atspėta per {t}",
    "Not guessed": "Neatspėta",
    "{a} for the answer": "{a} už atsakymą",
    "{b} for the time": "{b} už laiką",
    "Fastest team gets {list}": "Greičiausia komanda gauna {list}",
    "Finished!": "Baigta!",
    "Did not finish": "Nebaigė",
    "points": "taškai",
    "{n} points": "{n} {n|taškas|taškai|taškų}",
  });
  const exact = new Map(), pats = [];
  const norm = (s) => s.replace(/\u2019/g, "'").replace(/\u2011/g, '-');
  Object.keys(DATA).forEach((en) => {
    const k = norm(en);
    if (/\{\w+\}/.test(k)) {
      const names = []; let src = k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (m, n) => { names.push(n); return '(.+?)'; });
      if (k === 'Team {label}') src = 'Team (Fish|Tree|Star|Goat|Pig|Stocking|[A-D])';
      pats.push({ re: new RegExp('^' + src.replace(/\{/g, '\\{').replace(/\}/g, '\\}') + '$'), names, out: DATA[en] });
    } else exact.set(k, DATA[en]);
  });
  // Lithuanian counts: 1, 21 ėjimas · 2–9, 22 ėjimai · 0, 10–20 ėjimų. Written as {n|one|few|many}.
  const plural = (out, names, m) => out.replace(/\{(\w+)\|([^|{}]*)\|([^|{}]*)\|([^|{}]*)\}/g, (all, name, one, few, many) => {
    const n = parseInt(m[names.indexOf(name) + 1], 10), d = n % 10, h = n % 100;
    return d === 0 || (h > 10 && h < 20) || Number.isNaN(n) ? many : d === 1 ? one : few;
  });
  const cache = new Map();
  function tr(text, depth) {
    const key = norm(text);
    if (exact.has(key)) return exact.get(key);
    for (const p of pats) {
      const m = key.match(p.re);
      if (m) { let out = plural(p.out, p.names, m); p.names.forEach((n, i) => { out = out.split('{' + n + '}').join(depth > 2 ? m[i + 1] : tr(m[i + 1], (depth || 0) + 1)); }); return out; }
    }
    if (key.includes(' \u00b7 ') && (depth || 0) < 3) { const parts = key.split(' \u00b7 '); const t = parts.map((x) => tr(x, (depth || 0) + 1)); if (t.some((x, i) => x !== parts[i])) return t.join(' \u00b7 '); }
    return text;
  }
  function translate(text) {
    if (!/[A-Za-z]{2}/.test(text)) return text;
    const m = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m[2]) return text;
    let r = cache.get(m[2]);
    if (r === undefined) { r = tr(m[2], 0); if (cache.size > 4000) cache.clear(); cache.set(m[2], r); }
    return m[1] + r + m[3];
  }
  let lang = 'lt';
  const orig = new WeakMap(), made = new WeakMap();
  function doNode(n) {
    if (n.nodeType === 3) {
      const cur = n.nodeValue;
      if (made.has(n) && made.get(n) === cur) return;
      if (lang === 'lt') { const out = translate(cur); if (out !== cur) { orig.set(n, cur); made.set(n, out); n.nodeValue = out; } else { orig.delete(n); made.delete(n); } }
      else { orig.delete(n); made.delete(n); }
    } else if (n.nodeType === 1 && !/^(SCRIPT|STYLE|TEXTAREA|SVG)$/i.test(n.nodeName)) {
      n.childNodes.forEach(doNode);
    }
  }
  function restore(n) {
    if (n.nodeType === 3) { if (orig.has(n) && made.get(n) === n.nodeValue) n.nodeValue = orig.get(n); orig.delete(n); made.delete(n); }
    else n.childNodes && n.childNodes.forEach(restore);
  }
  function start() {
    new MutationObserver((list) => {
      for (const r of list) {
        if (r.type === 'characterData') doNode(r.target);
        else r.addedNodes.forEach(doNode);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    doNode(document.body);
  }
  const nativeAlert = window.alert.bind(window);
  window.alert = (msg) => nativeAlert(lang === 'lt' ? translate(String(msg)) : msg);
  window.I18N = {
    get lang() { return lang; },
    set(l) {
      l = l === 'en' ? 'en' : 'lt';
      if (l === lang) return;
      lang = l;
      if (lang === 'en') restore(document.body); else doNode(document.body);
    },
    t: translate,
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
