/* Quiz photos and songs that ship with the app as files (assets/q-<id>.jpg, assets/s-<id>.wav).
   photos/songs: hash of the question text -> file id. Used when the TV browser has lost its own copy. */
window.BAKED = {
  "photos": {
    "w274pyx": "1uvqlgwrq3",
    "i0oyvt1e": "xczbxv1p47",
    "10ilogis": "1b6a1ki5h3",
    "b408uq1v": "evi09zoh3",
    "rael72n": "w2554n1223",
    "1e9wpnvq": "xjmgddavr",
    "brk0q514": "10baug8w6z"
  },
  "songs": {
    "pix4qc1t": "uwufv6qdhz",
    "8k398k1u": "mrb1jeitog"
  }
};

/* EmojiMedia music shipped with the app, matched by song title. from = the second it starts at. */
window.BAKED.music = {
  "Sisters on Wire – Mėlyna mėlyna": {
    "file": "assets/song-1.mp3",
    "from": 71
  },
  "Edmundas Kučinskas – Meilės žiburys": {
    "file": "assets/song-2.mp3",
    "from": 62
  },
  "Vaidas Baumila – Kunigunda": {
    "file": "assets/song-3.mp3",
    "from": 49
  },
  "Stasys Povilaitis – Švieski man vėl": {
    "file": "assets/song-4.mp3",
    "from": 40
  },
  "Jessica Shy – Žvaigždės": {
    "file": "assets/song-5.mp3",
    "from": 47
  },
  "Karališka erdvė – Iš lėto leidžiasi saulė": {
    "file": "assets/song-6.mp3",
    "from": 23
  },
  "Vytautas Kernagis – Kai sirpsta vyšnios Suvalkijoj": {
    "file": "assets/song-7.mp3",
    "from": 0
  }
};

/* One of these plays when the champions are revealed; the host picks which. from = the second it starts at. */
window.BAKED.champions = [
  { "title": "Nuo tavęs priklausau", "by": "Evgenya Redko, Vaidas Baumila", "file": "assets/champions.mp3", "from": 12 },
  { "title": "Žiemos daina", "by": "Rokas Yan & Friends", "file": "assets/champions-2.mp3", "from": 0 },
  { "title": "It’s Beginning to Look a Lot Like Christmas", "by": "Michael Bublé", "file": "assets/champions-3.mp3", "from": 0 }
];

/* Starts when the countdown ends or the host presses Start now. */
window.BAKED.opening = "assets/opening.mp3";

/* Then, until the first game starts, these play one after another. */
window.BAKED.party = ["assets/champions-2.mp3", "assets/champions-3.mp3"];
