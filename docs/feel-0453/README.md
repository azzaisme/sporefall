# SPOREFALL 0.45.3 · Game feel

The left side of each clip is the 0.45.2 build from PR #9. The right side is the revised game. Both use the same Safehaven starting pose, 640 × 360 viewport and Low preset. Each clip plays once at simulation speed and once at quarter speed. Download the MP4 from GitHub for playback.

## Seeing a hit

[Compare the opening Skitter fight](fight.mp4) · 24 consecutive ticks at 60 Hz, silent

![First, second and finishing hits in the opening fight, original above and revised below](burst.jpg)

The old flash obscured the exposed plate. Its rays changed shape on every draw, even when the simulation had paused. The revised flash keeps one pattern for each shot and scales down on small screens. The enemy's damage readout now counts 14 → 28 → 42, capped by remaining health. A solid mint X, gold notches and ivory finishing marks distinguish the results.

A decisive critical hit, counter or boss finish can hold simulation for 44 ms. The cooldown is 650 ms. Input, rendering and impact debris continue during the hold. Reduced Motion skips the hold. The film uses fixed simulation steps and excludes wall-clock holds. The clock test checks the remainder at normal and quarter speed.

## Moving and aiming

[Compare sprint start and stop](stride.mp4) · every third simulation tick at 20 samples per second, silent

| Measured across 16 samples of the same sprint and stop | 0.45.2 | 0.45.3 |
| --- | ---: | ---: |
| Horizontal travel of the held model, peak to peak | 37.10 mm | 5.37 mm |
| Vertical travel, peak to peak | 20.89 mm | 3.35 mm |
| Peak world FOV during the short sprint | 65° | 70.14° |

The world opens up as you sprint. The equipment stays on a separate 65° lens with a fresh depth buffer. The same point on the model projected to (348.03, 230.93) at all three tested world FOV settings of 50°, 65° and 85°. The ground distance test pushed against a rock for 24 ticks after settling. The stride counter advanced less than a micrometre.

![The same view at world FOV 50 and 85](lens.jpg)

## Taking damage

![Two light and heavy examples on the left side, a heavy hit on the right and a reduced-motion hit](bearing.jpg)

A light shield hit and a heavy shield break change the width, colour and edge marks of the directional cue. An early capture showed Pip's panel covering the shield warning at 640 × 360. The revised warning sits above the directional arrow. Reduced Motion keeps the direction and amount visible and removes camera roll.

## Input checks

Playwright started the game through the menu and confirmed pointer lock. A development fixture arranged the encounters and stepped simulation. Keyboard and mouse presses came from the browser.

| Scenario | Result |
| --- | --- |
| Press and release Fire during the last 0.1 seconds of a reload | 12 of 12 produced exactly one shot after the reload |
| Tap early with most of the reload still to go | No shot carried over |
| Press Jump during the last part of a fall | Upward motion on the next landing |
| Hold Interact at a cleared heart and fire twice | Channel advanced from 0.167 to 0.317 seconds. Releasing Interact cleared it |
| Move the mouse 80 counts at four different tick spacings | 0.176 radians in all four cases |
| Check a two-shot burst on one enemy | One readout advanced from 14 to 28 |
| Take 6 or 32 damage from each side | Six consecutive frames for each case. Roll settled to zero, with no roll in the reduced-motion case |

The mouse test varied the simulated time between events to approximate 60, 30, 15 and 8 updates per second. It verifies angle per count. It cannot measure physical mouse latency or monitor refresh. A separate numerical test checks interpolated poses at 30, 60 and 144 Hz with a 100 ms hitch. A ten-minute simulated stride checks spring stability.

## Reproduction

Run `npm test` and `npm run typecheck`. With the development server on port 5182, run `npm run audit:feel`, `node audit-first-person.mjs`, `REDUCED=1 node audit-first-person.mjs`, `npm run audit:playtest` and `node audit-controls.mjs`. The browser checks use Playwright Chromium. This review ran on Linux with a virtual display and software Mesa. The local launcher selected windowed ANGLE GL. The footage was inspected frame by frame. Nobody has watched the clips at speed or listened to the revised mix in this audit. The audio check only verifies a nonzero master signal.

### Build record

All 60 unit tests, type checking and OpenGame helper controls passed. The first equipment check caught a blank model on returning from the shop. The corrected version leaves the parent active and switches only its camera. Both normal and reduced motion then passed 51 first-person views each across five loadouts. The remapped tutorial replay reached Glass Reef. The package check matched 62 responses through retry and all 14 front-end layouts passed. Vite still warns about the size of the main bundle.

The tested archive had SHA-256 `be8d9ed767d25c6672543d596be33b863413df248625720033b5f5b7d923f1d8`.
