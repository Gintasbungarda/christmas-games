# Christmas games

A TV scoreboard and phone remote for the family Christmas games, built from the Figma designs.

## How to use it

1. Open the start page (`index.html`) on your phone or laptop. It makes two private links for one game room:
   - **TV link**: open it on the TV and press OK once (this lets the TV play sound).
   - **Host link**: open it on your phone. This is the admin remote.
2. Before the night: on the host phone, open **Menu > Players and games** and type the names and the games, one per line. Default lists live in `config.js`.
3. Set the kick-off time on the host phone. The TV counts down.
4. At 00:00 tap **Start the games**, then **Start the draw**. Captains scan their team's code on the TV to pick a name, colour and symbol.
5. For each round: **Enter results** > **Save results**. The TV shows the round results, then the overall standings.
6. After the last round: **Final podium** > **Reveal next team** until the champion.

The TV keeps everything, even if the page reloads. If the TV is closed, the phones reconnect by themselves when it is back.

## Files

- `config.js`: event name, default players, games, and every on-screen word (`STR`), so translating is one file.
- `tv.html/js/css`: the TV (1920x1080 stage, scales to any screen).
- `host.html/js`, `captain.html/js`, `phone.css`: phones.
- `shared.js`: PeerJS (WebRTC) link, sounds, tiles, colours, symbols.

## Testing on one computer

Add `?local` before the `#` in both links (for example `tv.html?local#r=...`) and open them as two tabs of the same browser.
