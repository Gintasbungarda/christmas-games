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
  players: ['Agnė', 'Tomas', 'Rūta', 'Mindaugas', 'Eglė', 'Darius', 'Ieva', 'Paulius', 'Gabija', 'Lukas', 'Vilma', 'Kęstutis'],
  games: ['Snowball Toss', 'Snowman Relay', 'Gift Wrap Race', 'Cookie Stack', 'Carol Charades', 'Ornament Hunt'],
  scoreStep: 5,                    // points per +/- tap on the score screen
};

window.STR = {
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
  scanToCustomize: '{ Scan to customize }',
  ready: 'Ready',
  teamsReady: (n, total) => `{ ${n} of ${total} teams ready }`,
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
