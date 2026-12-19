# PPMe PingPong — 60 Second Shift

A standalone 2D arcade game. No build step, no dependencies.

One tilting paddle, three moving beacons, and a full minute to survive. Light the top square and both vertical side beacons, keep the ball off the floor, chain hits for a high score, and win when the clock reaches zero with all three lit.

## Play

**Online (GitHub Pages):** https://lehuya56.github.io/ppme/

**Local — Option 1 — double-click `index.html`.** The game runs directly from the file in any modern browser.

**Local — Option 2 — local server:**

```powershell
cd C:\Users\Family\projects\ppme
npm start
# open http://localhost:4173
```

### Custom domain (`ppme.icoolpon.com`)

`icoolpon.com` DNS is hosted at GoDaddy, not Cloudflare, and no GoDaddy API credentials are stored on this machine. To put the GitHub Pages site on `ppme.icoolpon.com`, add this DNS record at GoDaddy and then enable the custom domain in GitHub Pages settings and add a `CNAME` file:

| Type | Name | Value |
| --- | --- | --- |
| CNAME | `ppme` | `lehuya56.github.io` |

(Existing `poker24.icoolpon.com` uses the same GitHub Pages CNAME pattern.)

## How to play

- The ball starts inside the moving top beacon (the square patrolling the top 1/10th of the court) and drops **straight down** after a short countdown.
- **Slide** your one paddle under the ball, then **tilt** it to send the ball where you want.
- **Active beacons bounce the ball and score** when hit, then recharge for a moment (shown as a dashed ghost with a recharge ring) before becoming hittable again.
- **Top beacon:** square patrolling the top band, 100 points.
- **Left / right beacons:** vertical bars patrolling up and down both walls, 150 points each.
- **Win condition:** survive the full **1:00 shift** AND have all three beacons lit. You cannot win before 1:00. If the clock reaches zero with beacons still dark, **overtime** begins and you win as soon as the last beacon is lit.
- **Floor = game over.** Left, right, and top walls reflect the ball at the same speed and angle.
- **Combo:** hit any active beacon within 6 seconds of the previous hit to raise the score multiplier (up to ×9). The combo bar shows the remaining window.
- **Best score** is saved locally per difficulty for human-played shifts (auto-play wins do not overwrite your best).

## Controls

| Input | Action |
| --- | --- |
| Move mouse over court, or drag a finger on court | Slide the paddle |
| `A` / `D` or `←` / `→` | Slide the paddle |
| Mouse wheel over the court | Tilt the paddle (wheel down = clockwise/right, up = anti-clockwise/left) |
| Drag around the **angle dial** below the court (mouse or touch) | Tilt the paddle to any angle from −65° to +65° |
| `↺` / `↻` buttons | Tilt in 5° steps (anti-clockwise/left and clockwise/right) |
| `Q` / `E` | Tilt 4° anti-clockwise/left or clockwise/right (hold to repeat) |
| `R` | Reset tilt to flat |
| `Space` | Start, pause/resume, or replay |
| `P` or `Esc` | Pause; `Esc` also turns off auto-play |
| `M` | Mute / unmute |
| Header speaker + slider | Adjust game volume (default 45%) |

Tilt clockwise (positive) to send a falling ball **right**; tilt anti-clockwise (negative) to send it **left**. Flat returns the ball straight up.

## Features

- **Single tiltable paddle:** one bold line exactly 3× the ball diameter, with a live angle arc and readout.
- **Easy mode at half speed:** beacon patrol speeds and bounce speeds are halved and gravity is quartered, so every movement takes twice as long while keeping the same reachable angles.
- **Three moving beacons:** the top square plus vertical beacons on both side walls; all keep patrolling and never stop.
- **60-second shift with overtime:** no early wins; win at 1:00 with all three beacons lit, or finish lighting them in overtime.
- **Score & combo system:** base points per beacon, escalating multiplier, popups and a combo timer meter.
- **Polished feedback:** milestone toasts (15s / 30s / 45s), hold-the-court callout once all three are lit, overtime court tint and alarm, hit bursts, screen shake, rising sound pitches, confetti finish.
- **Auto-play:** click **Auto play** / **Auto**, or leave the court idle for about 9 seconds. The autopilot tracks the ball with a fixed-step controller, looks ahead with a range of tilt angles, lights missing beacons first, then maximises score. It plays full 60-second shifts, advances through difficulties and retries after a loss. Use mouse wheel, the dial, `Q`/`E`, an arrow key, `Esc`, or a tap on the court to take over instantly.
- **Fair frame-rate handling:** the browser loop runs fixed 120 Hz simulation steps so fast angled balls never slip past between slow animation frames.
- **Accessible & responsive:** semantic controls, keyboard-operable dial (`role="slider"` with arrow keys/Home), live announcements, focus rings, reduced-motion support, compact mobile overlays and a 2×2 mobile scoreboard.
- **Adjustable, quiet audio:** generated ping-pong tones at a 45% default with mute and volume persisted locally.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page, scoreboard, mission panel, dial control and overlays |
| `styles.css` | Theme, layout, responsive rules and dial styling |
| `engine.js` | Pure physics, beacons, scoring, combo, 60s rules and autopilot (also runs in Node) |
| `render.js` | Canvas renderer, particles, popups and toasts |
| `game.js` | UI wiring, fixed-step loop, audio, dial/wheel/touch input, auto-play and persistence |
| `tests/engine.test.js` | 26 engine tests (`npm test`) |
| `server.js` | Optional zero-dependency static server (`npm start`) |
| `logo/ppme512.png` | PPMe paddle logo — header brand mark, favicon and Apple touch icon |
