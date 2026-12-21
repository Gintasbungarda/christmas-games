/* ================================================================
   EDIT ME: the night's settings and every on-screen word.
   Players and games here are only the starting list. You can also
   change them on the host phone (Menu > Players and games).
   ================================================================ */
window.CONFIG = {
  eventName: 'Silkėdos',           // big title on the "Game on" screen
  eventEyebrow: 'Kalėdų žaidynės', // small line above it
  edition: '2027 edition',         // small line under it
  defaultKickoff: '17:00',         // used until you set a time on the host phone
  teamCount: 4,                    // 2, 3 or 4, can be changed on the host phone
  players: ['Gintas', 'Paulina ir Unė', 'Justė', 'Saulius', 'Adomas', 'Kristupas', 'Indrė', 'Gustavas', 'Vida', 'Laimutė', 'Meilė', 'Danguolė', 'Andrius'],
  games: ['(Š)protmūšis', 'Twerk IT OUT', "Pita Beer Pong'as", 'EmojiMedia', 'Rėk Muč Pūstukas', 'SkaičOK', 'Kalėdų eilutė'],
  quizName: '(Š)protmūšis',                // a game with exactly this name is played as the quiz
  quizDuration: 20,                // seconds per question
  quizMusicDuration: 40,
  multiRight: 10,
  multiWrong: 5,
  quizBoardAfter: 5,
  emojiName: 'EmojiMedia',                 // a game with this name is played as the emoji-song round
  mathQs: [
    { q: '7 + 8', a: 15 },
    { q: '12 − 5', a: 7 },
    { q: '6 × 4', a: 24 },
    { q: '18 ÷ 3', a: 6 },
    { q: '9 + 14', a: 23 },
    { q: '30 − 12', a: 18 },
    { q: '7 × 8', a: 56 },
    { q: '45 ÷ 5', a: 9 },
    { q: '25 + 37', a: 62 },
    { q: '81 − 29', a: 52 },
    { q: '9 × 6', a: 54 },
    { q: '72 ÷ 8', a: 9 },
    { q: '15 × 2', a: 30 },
    { q: '100 − 43', a: 57 },
    { q: '12 × 3', a: 36 },
    { q: '64 ÷ 4', a: 16 },
    { q: '48 + 27', a: 75 },
    { q: '5 × 11', a: 55 },
    { q: '90 ÷ 6', a: 15 },
    { q: '11 × 11', a: 121 },
    { q: '200 − 85', a: 115 },
    { q: '25 × 4', a: 100 },
    { q: '3 × 3 × 3', a: 27 },
    { q: '86 ÷ 2', a: 43 },
    { q: '10% × 250', a: 25 },
    { q: '13 × 5', a: 65 },
    { q: '144 ÷ 12', a: 12 },
    { q: '0,5 + 0,25', a: 0.75 },
    { q: '80 ÷ 4', a: 20 },
    { q: '8 × 7 − 6', a: 50 },
    { q: '36 + 48', a: 84 },
    { q: '1000 − 357', a: 643 },
    { q: '15 + 15 + 15', a: 45 },
    { q: '9 × 9', a: 81 },
    { q: '2 × 2 × 2 × 2 × 2', a: 32 },
    { q: '6 × 12', a: 72 },
    { q: '17 + 26', a: 43 },
    { q: '150 ÷ 5', a: 30 },
    { q: '4 × 25 + 10', a: 110 },
    { q: '√49 + 3', a: 10 },
  ],
  mathName: 'SkaičOK', mathDuration: 60, mathPts: 3,
  turnsName: 'Rėk Muč Pūstukas', turnsPerTeam: 3,
  emojiDuration: 60, emojiRight: 20, emojiWrong: 10,
  // Symbol shown behind each game's name (key = the game name in lower case, no accents or punctuation)
  gameSymbols: { sprotmusis: 'assets/games/sprotmusis.webp', twerkitout: 'assets/games/twerk.webp', pitabeerpongas: 'assets/games/pita-beer-pong.webp', emojimedia: 'assets/games/emojimedia.webp', rekmucpustukas: 'assets/games/rek-muc-pustukas.webp', skaicok: 'assets/games/skaicok.webp', kaledueilute: 'assets/games/kaledu-eilute.webp' },
  // Sample songs: replace them in the host menu (EmojiMedia songs). emoji = the lyrics in emoji, title = the answer.
  emojiSongs: [
    { emoji: '🔵🔵🔵🌊', title: 'Sisters on Wire – Mėlyna mėlyna', mult: 1 },
    { emoji: '❤️🕯️💡🙋‍♂️＆🫵', title: 'Edmundas Kučinskas – Meilės žiburys', mult: 1 },
    { emoji: '🫴🙋‍♂️🪧😮🩷(👨‍⚖️✝️📖🔞🍑👉👌)', title: 'Vaidas Baumila – Kunigunda', mult: 2 },
    { emoji: '🔥🌚🌃, 👉⚫🌃. 🔁💡🙋‍♂️🔁, 🚰🌍😄😄🎵, 🔁💡🙋‍♂️🔁.', title: 'Stasys Povilaitis – Švieski man vėl', mult: 3 },
    { emoji: '🤔😔, ❓🤷‍♀️, bet 🙋‍♂️(🥺💔)🫵 . ❤️🚫 vėl 🏃‍♀️,📍🌊＆💥⬇️', title: 'Jessica Shy – Žvaigždės', mult: 3 },
    { emoji: '😮😯😮😯😮🐌⬇️☀️', title: 'Karališka erdvė – Iš lėto leidžiasi saulė', mult: 1 },
  ],
  themes: ['Dideli užpakaliai | Twerk IT OUT', 'Pitagoras | Pita Beer Pong\'as', 'Emoji | EmojiMedia', 'Ho ho ho | Rėk Muč Pūstukas', '5 Klasės lygio | SkaičOK', 'Atmintis | Kalėdų eilutė'], // "Theme | Game name": the leader picks a theme, then its game is played
  quizBase: 20,                    // points for a correct answer; each full second left adds 1
  // Starting questions. You can change, add, reorder and delete them on the host phone
  // (Menu > Quiz questions). Types: choice, music, image, text. bonus = double points.
  quiz: [
    { type: 'choice', q: 'Which country started the tradition of the Christmas tree?', options: ['Germany', 'France', 'Italy', 'England'], correct: 0 },
    { type: 'choice', q: 'How many reindeer pull the sleigh, not counting Rudolph?', options: ['6', '8', '9', '12'], correct: 1 },
    { type: 'choice', q: 'What did my true love give to me on the first day of Christmas?', options: ['A partridge in a pear tree', 'Two turtle doves', 'Five gold rings', 'A drummer drumming'], correct: 0 },
    { type: 'choice', q: 'Which dish is traditional on a Lithuanian Christmas Eve table?', options: ['Kūčiukai', 'Cepelinai', 'Šaltibarščiai', 'Kibinai'], correct: 0 },
    { type: 'choice', q: 'In which film is a boy accidentally left at home over Christmas?', options: ['Home Alone', 'Elf', 'Love Actually', 'The Polar Express'], correct: 0 },
    { type: 'choice', q: 'Which is the best-selling Christmas single of all time?', options: ['White Christmas', 'Last Christmas', 'All I Want for Christmas Is You', 'Jingle Bells'], correct: 0 },
    { type: 'choice', q: 'Which plant do people traditionally kiss under at Christmas?', options: ['Mistletoe', 'Holly', 'Ivy', 'Poinsettia'], correct: 0 },
    { type: 'music', q: 'Which carol is playing?', tune: 'silent', options: ['Silent Night', 'Jingle Bells', 'Joy to the World', 'Deck the Halls'], correct: 0 },
    { type: 'image', q: 'Which animal is this Yule symbol?', img: 'assets/goat.webp', options: ['Goat', 'Pig', 'Fish', 'Reindeer'], correct: 0 },
    { type: 'image', q: 'In many countries this animal brings what at New Year?', img: 'assets/pig.webp', options: ['Good luck', 'Rain', 'Snow', 'Hunger'], correct: 0 },
    { type: 'text', bonus: true, q: 'Bonus, double points! In A Christmas Carol, what is the surname of the miser Ebenezer?', answers: ['Scrooge'] },
  ],
  scoreStep: 5,                    // points per +/- tap on the score screen
};

window.STR = {
  emojiSong: (a, b) => `SONG ${a} OF ${b}`,
  emojiPlayCaption: 'GUESS THE SONG · CAPTAINS, PRESS YOUR BUTTON',
  emojiBuzzed: (n) => `${n} knows it!`,
  emojiWas: 'THE SONG WAS',
  emojiNobody: 'NOBODY GOT IT',
  emojiOut: 'OUT',
  emojiIntro: (n, s) => `${n} SONGS · ${s} SECONDS EACH`,
  emojiPoints: 'Points',
  mathIntro: (s, p) => `${s} seconds · all teams at once · ${p} points for every right answer`,
  mathReady: 'Get ready!',
  mathDone: 'Time is up!',
  turnsIntro: (n, per) => `${n} turns · ${per} for each team`,
  turnOf: (i, n) => `Turn ${i} of ${n}`,
  turnTeamOf: (i, per) => `Team's turn ${i} of ${per}`,
  emojiAfter: (a, b) => `After song ${a} of ${b}`,
  // Countdown (Lithuanian, as in Figma)
  hours: 'Valandos', minutes: 'Minutės', seconds: 'Sekundės',
  kickoffCaption: (time) => `{ Silkėdų žaidynės\nprasideda ${time} }`,
  // Shared
  gamesEyebrow: 'The Christmas games',
  team: (label) => `Team ${label}`,
  points: 'Points',
  // Team selection
  whoIsPlaying: "Who's playing?",
  waitingForDraw: '{ Waiting for the host to draw teams }',
  drawing: 'Drawing teams…',
  playerOf: (n, total) => `Player ${n} of ${total}`,
  tapToSpin: "{ Tap the host's phone to spin }",
  pickedTo: (name, team) => `{ ${name} → ${team} }`,
  teamsForming: 'Teams are forming…',
  teamsSet: 'Teams are set!',
  goodLuck: '{ Good luck, everyone! }',
  // Captains
  captainSetup: 'Captains, scan your code',
  gettingReady: 'Getting ready…',
  everyoneReady: "Everyone's ready!",
  quizBoardEyebrow: (a, b) => `After question ${a} of ${b}`,
  quizBoardTitle: 'Standings',
  themeEyebrow: 'The leaders choose',
  themeTitle: 'Pick the next game',
  themePicked: 'Theme chosen',
  themeChoosing: 'is choosing on their phone',
  themePlayed: 'Played',
  paused: 'Game paused',
  captainCodes: 'Captain codes',
  scanToReconnect: '{ Scan to reconnect }',
  pausedFoot: 'The game continues in a moment',
  scanToCustomize: '{ Scan to customize }',
  ready: 'Ready',
  teamsReady: (n, total) => `{ ${n} of ${total} teams ready }`,
  // Quiz
  quizEyebrow: (n, total) => `Round ${n} of ${total}`,
  quizTitle: '(Š)protmūšis',
  quizIntro: (n, sec) => `{ ${n} questions · ${sec} seconds each · faster = more points }`,
  quizQ: (n, total) => `Question ${n} of ${total}`,
  quizOrder: 'Put in the right order',
  quizMulti: 'Select all that apply',
  quizBonus: 'Bonus round · double points',
  quizAnswer: 'The answer',
  quizTyped: '{ Type your answer on your phone }',
  quizLast: 'Quiz total',
  // Rounds
  roundOf: (n, total) => `Round ${n} of ${total}`,
  getReady: '{ Get ready! }',
  roundResults: (n) => `Round ${n} results`,
  leading: 'Leading',
  place: (n) => ['Leading', '2nd place', '3rd place', '4th place'][n - 1] || `${n}th place`,
  nextRoundSoon: '{ Next round in a moment }',
  afterRound: (n, total) => `After round ${n} of ${total}`,
  overallStandings: 'Overall standings',
  // Podium
  finalResults: 'Final results',
  placeTitle: (n) => ['Champions!', '2nd place', '3rd place', '4th place'][n - 1],
  champions: '{ The Christmas champions! }',
  finalStandings: 'Final standings',
  newChampion: '{ A new champion every year }',
  startTv: 'Press OK to start the TV',
  startTvSub: 'This turns the sound on',
};
