# SPOREFALL 0.14.0 • verification scope

Environment: Linux x64, two virtual CPU cores, Chromium 156.0.8078.79 headless with software WebGL via SwiftShader. Node 24.22.3.

## Checks completed

- The Chromium wildlife fixture checks the guide, bite and retreat, a three-shot volley and cap interruption, landing damage with and without aerial disruption, Bulwark armour and missed charge, and the enraged Nodekeeper cycle. It steps one enemy at a time and holds spawned projectiles still to count them. See evidence/charge.jpg. The contract driver separately exercises mixed waves. These checks do not measure difficulty for human players.

- The opening combat fixture follows a Skitter through a hit, lethal shot, shell breakup and cleanup. It checks that the defeat registers once and the creature leaves the live list immediately. See evidence/strike.jpg and evidence/shatter.jpg. Reduced motion skips the flying pieces. The audio test checks ten cues for distinct signals, finite samples, bounded peaks and quiet endpoints. Playback on speakers and headphones still needs human evaluation.

- In the timing fixture, Chromium sent R during a normal reload, tried again after an early miss and verified normal completion. A separate well-timed press refilled immediately. A Q dash against a winding-up Bulwark interrupted the attack, reduced its HP from 180 to 80, restored shield from 10 to 22 and reset the dash. See evidence/reload.jpg, counter.jpg and impact.jpg. These are staged tests. Human timing and comfort remain unverified.

- On default Contractor, VANTA-07, the same opening driver went from 21 M with no affordable weapon upgrades in 0.10 to 56 M with four in 0.11. It purchased Weapon Power, completed a three-ring flight with six seconds of boost, then took a hands-off flight with zero rings. A fresh run broke the first deposit with a Q keypress. See fun.mjs. The driver supplies steering inputs at each gate. Human reaction time, enjoyment, sound and tuning remain unverified.

- The previous build installed from a clean directory with npm ci --offline. The update kept those pinned dependencies. Checks included TypeScript checking, ten passing Node tests, production build and ZIP integrity test.
- Seed coverage includes 1,000 generated graphs, checking distances, bidirectional edges, connectivity and routes to extraction. Pure tests also cover score, magazine rounding, channel reset, seed determinism and the wave table.
- The development-only driver exercised the live fixed-step simulation at 60 steps per game second. On VANTA-07, Surveyor, it mined the first deposit, fired the starter carbine, walked to launch/interaction points, flew via Glass Reef to The Graft, Violet Lung, Marrow Knot and Last Light, shot the tendrils, cleared each set of waves, held E, survived the countdown and boarded. It reached the escape sequence after 131.10 simulated seconds, 460 shots and 63 kills. The browser displayed victory. Same-seed retry followed by mining and standing still reached defeat after 20.27 simulated seconds. See evidence/win.jpg and evidence/loss.jpg. The driver directly aims and calls the launch function for valid edges. This measures progression logic. It does not measure human play time or difficulty.
- Earlier test failures included a shader declaration collision, a low-resolution canvas, and a bot that stopped holding E too early after taking damage. These were corrected and retested. A single generated JS chunk exceeds Vite's default warning threshold. The archive contains relative paths, bundled fonts and licenses, and index.html at the root. The QA driver is stripped from production.

## Scope limits and design deviations

- Each world has one springcap with a destination menu shared by all adjacent routes. Flight follows a sinusoidal arc with eased endpoints, a shared north-pole landing orientation and limited steering. The camera looks ahead along the flight arc. There is no per-edge pad or trajectory overlay.
- Terrain uses a sampled height function, tangent movement, approximate round colliders and local avoidance. The implementation lacks swept capsule accuracy, full navigation meshes and pooling. Cover, moving enemies and surface contact need more stress testing. Very distant planets use simplified snapshots. Some far decoration can remain visible after harvesting.
- Weapon and enemy meshes are stylised. Animations, audio, particle feedback, heart shield presentation, light and shadow are simpler than the brief. The sun and stars respond to view direction. The angular sky mapping can show a seam near the rear longitude. Combat cues use cached synthesized buffers with stereo panning. Music and UI tones use oscillator envelopes. The mix has no room simulation or occlusion. Hazard pools, damage, reward and attack timing have some tuning differences.
- The HUD uses Mycelite as the game currency. The reference's separate spore and scrap counters are omitted. It shows the actual three weapons. The map selects a waypoint and shows a route. It does not place a separate launch marker for every edge.
- The development tests cover a subset of the handover's acceptance matrix. No verified human win, full-pole endurance test, input remapping, screen-reader audit, every-upgrade purchase sweep, full seed/encounter order sweep, other browser compatibility tests or real itch.io upload. Human session length, performance targets and tuning remain unverified. Software rendering was slow, particularly during screenshots. Use a hardware-accelerated browser.

## Visual update checks

- W=1280 ALL=1 node capture.mjs produced the title, mining approach, combat, station, flight, heart and defender views. Each is an in-engine frame under scripted control in developer mode. Frames are frozen during capture. The paired previous captures in evidence/before are taken at similar points with the same seed. Changes to placement, the camera and timing mean object positions and counters may differ.
- The controlled contract replay suppressed unnecessary rendering during accelerated simulation. The results screenshots document the result panel, not a real-time playthrough.
- Chromium loaded five pairs of images in the comparison tool and exercised its keyboard slider to 100 percent. This page is outside the runtime ZIP.
- PlayCanvas emitted development warnings about legacy PostEffect and createShaderFromCode APIs. Both are present in the pinned engine. Plan a migration before changing major engine versions. Contact shadows and local lighting use depth samples and approximate occluders. The shader considers ten nearby emitters. Fine geometry may shimmer and lighting can shift as objects enter that group.

## Earlier packaged build check (0.10)

The production ZIP passed integrity checks and was extracted into the game directory on the private review server. The low-quality smoke test used an 880 × 560 sandboxed iframe with pointer lock. Chromium loaded local runtime files, visited settings, entered Safehaven, mined 16 Mycelite using right click, fired with left click and opened the seven-world map. The software renderer in this environment took several minutes to complete the interaction sequence. This is a functional check and provides no evidence for a hardware frame-rate target.
The test then resumed, paused with Escape and passed its console and network assertions. See evidence/iframe.txt.
