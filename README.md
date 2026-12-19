# PPMe PingPong — 60 Second Shift

A standalone 2D arcade game. No build step, no dependencies.

One tilting paddle, three moving beacons, and a full minute to survive. Light the top square and both vertical side beacons, keep the ball off the floor, chain hits for a high score, and win when the clock reaches zero with all three lit.

## Play

**Online:** https://ppme.icoolpon.com/

**Source:** https://github.com/lehuya56/ppme · **GitHub Pages fallback:** https://lehuya56.github.io/ppme/

**Local — Option 1 — double-click `index.html`.** The game runs directly from the file in any modern browser.

**Local — Option 2 — local server:**

```powershell
cd C:\Users\Family\projects\ppme
npm start
# open http://localhost:4173
```

### Deployment

The site is static and hosted by GitHub Pages from the `main` branch. `ppme.icoolpon.com` is attached through the root `CNAME` file; at GoDaddy the record is `CNAME ppme → lehuya56.github.io` (the same pattern as `poker24.icoolpon.com`). Pushing to `main` redeploys automatically.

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
| Drag the **left vertical tilt bar** up / down | Tilt to send the ball left / right (no degree meter needed) |
| Drag the **short slide pad** on the right | Slide the paddle faster — the track is 2/3 the previous width |
| Use both bars with two fingers at once | Left thumb tilts while right thumb slides; each pointer is tracked independently |
| Move mouse over court, or drag a finger on court | Slide the paddle (desktop / optional direct touch) |
| `A` / `D` or `←` / `→` | Slide the paddle |
| Mouse wheel over the court | Tilt the paddle (wheel down = right, up = left) |
| `Q` / `E` | Tilt 4° left or right (hold to repeat) |
| `R` | Reset tilt to flat |
| `Space` | Start, pause/resume, or replay |
| `P` or `Esc` | Pause; `Esc` also turns off auto-play |
| `M` | Mute / unmute |
| Header speaker + slider | Adjust game volume (default 45%) |

Tilt up/left to send a falling ball **left**; tilt down/right to send it **right**. Flat returns the ball straight up. The paddle itself changes color (cyan = left, gold = right, mint = flat) instead of showing an angle meter.

## Features

- **Single tiltable paddle:** one bold line exactly 3× the ball diameter. No degree meter on the court or in the deck; the paddle's cyan/gold/mint color tells you the send direction.
- **Easy mode at half speed:** beacon patrol speeds and bounce speeds are halved and gravity is quartered, so every movement takes twice as long while keeping the same reachable angles.
- **Three moving beacons:** the top square plus vertical beacons on both side walls; all keep patrolling and never stop.
- **60-second shift with overtime:** no early wins; win at 1:00 with all three beacons lit, or finish lighting them in overtime.
- **Score & combo system:** base points per beacon, escalating multiplier, popups and a combo timer meter.
- **Polished feedback:** milestone toasts (15s / 30s / 45s), hold-the-court callout once all three are lit, overtime court tint and alarm, hit bursts, screen shake, rising sound pitches, confetti finish.
- **Auto-play:** click **Auto play** / **Auto**, or leave the court idle for about 9 seconds. The autopilot tracks the ball with a fixed-step controller, looks ahead with a range of tilt angles, lights missing beacons first, then maximises score. It plays full 60-second shifts, advances through difficulties and retries after a loss. Use mouse wheel, the tilt bar, `Q`/`E`, an arrow key, `Esc`, or a tap on the court to take over instantly.
- **Phone focus console:** on screens up to 640px the hero, side cards and footer collapse while a shift is active/resulting, so header + scoreboard + court + both thumb controls fit on one screen. The L-shaped deck (`l ----`) sits below the court: a vertical tilt bar on the left and a horizontal slide pad on the right at 2/3 the previous width, so the paddle covers the court faster with less thumb travel and two fingers can work at the same time.
- **Touch & haptics:** both bars work with mouse or touch, have keyboard slider support, and supported phones get subtle vibration on paddle/beacon hits, overtime and win/loss.
- **Fair frame-rate handling:** the browser loop runs fixed 120 Hz simulation steps so fast angled balls never slip past between slow animation frames.
- **Accessible & responsive:** semantic controls, keyboard-operable tilt/slide sliders (`role="slider"` with arrow keys/Home/End), live announcements, focus rings, reduced-motion support, compact mobile overlays and a 2×2 mobile scoreboard.
- **Adjustable, quiet audio:** generated ping-pong tones at a 45% default with mute and volume persisted locally.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page, scoreboard, mission panel, L-shaped two-thumb console and overlays |
| `styles.css` | Theme, layout, responsive rules and tilt/slide bar styling |
| `engine.js` | Pure physics, beacons, scoring, combo, 60s rules and autopilot (also runs in Node) |
| `render.js` | Canvas renderer, particles, popups and toasts |
| `game.js` | UI wiring, fixed-step loop, audio, tilt/slide/wheel/touch input, auto-play and persistence |
| `tests/engine.test.js` | 27 engine tests (`npm test`) |
| `server.js` | Optional zero-dependency static server (`npm start`) |
| `logo/ppme512.png` | PPMe paddle logo — header brand mark, favicon and Apple touch icon |
