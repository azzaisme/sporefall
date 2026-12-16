# Five first runs of SPOREFALL

Five independent AI agents played the same extracted 0.45.1 release at commit `6e63a41`. Each started in a fresh context with the game URL and an input or viewport assignment. They used visible UI, screenshots and real browser inputs. They had no walkthrough, source access, debug commands, or knowledge of other results. The regression tests below used development fixtures and a separate production browser.

## What the players noticed

| First run | Furthest point observed | What worked | What got in the way |
| --- | --- | --- | --- |
| Desktop, 800 × 450 | Bought Weapon Power and reached Launch, step 4 | Mining still worked after a missed timing window. The first fight led naturally to the station. | Pip and the rift hid the Skitters. The lesson still asked for a plate after one broke. A Firefly Part scan outlasted the purchase. |
| Embedded, 640 × 360 | First crystal core broke | The initial camera framed the mining target well. Crystal fragments stood out. | The two durability numbers looked like competing costs. The balance still read zero while pieces were falling. More settings were easy to miss. |
| Landscape touch, 844 × 390 | Collected 16 M, killed one Skitter and tried Dash, Reload and Route | Two-finger mining and the timed reload gave clear feedback. | Route sent the player to Glass Reef during the fight. A counter cue went behind comms. Launch overlapped the chain display. |
| Keyboard, 900 × 506 | Swapped Interact and Route, rebound Dash, mined and scanned toward launch | The keys swapped correctly and the field guide reflected the custom controls. | Damage covered the route, the keyboard footer scrolled away, and Shake and Bob looked enabled under Reduced Motion. A pause near launch needed a focused-window retest. |
| Action player, 768 × 432 | Skipped the tutorial, smashed a deposit, collected 16 M, chose a power to chase and encountered a bite | Pip's reaction to the dash made the discovery memorable. The midair dash on Violet Lung gave the player a reason to travel. | The route crowded BITE. Launch vanished during a turn. The target ring looked like the current world. |

One common complaint was the order of the field guide. Four players using a mouse had to read controller mappings first. The phone player had to scroll to the very end to get out. Several players singled out the missing crew and Mara's alarm as reasons to start.

## Changes by round

1. Put the objective and input-specific basics first. Keep guide navigation and keyboard actions visible, give each outer world its own heading, expose more settings and show when camera effects are suppressed. Chart one world at a time during descent and show actual completion. Respect Story Scenes on the opening too. Separate core or shard durability from cluster health. Mark both ends of the route on the map. Shorten passable undergrowth while keeping seeded solid positions and encounter rolls intact.
2. Let temporary scans expire on the next tutorial objective and send the combat scan to surviving Skitters. Move damage away from the route and compact navigation during attacks. Bring the plate tip into sync with the exposed core. Defer the galley line until the first clearance and keep the immediate dash joke. Reduce rift opacity over projected enemies. Show pending pickups separately from spendable funds and retain the bounce before dash pickups home. Keep the orbital backdrop visible until the first world render.

## Scope

The browser ran on shared Linux software graphics. The first SwiftShader sessions stalled during descent. Windowed Chromium with Mesa let all five agents play. These runs establish what people can see and do at the beginning of the game. They do not establish hardware frame rates, balance across a full contract, native phone performance, or human preferences. No blind tester reached a second world. The AI playtest reports above cover the original release. Fixes were checked separately.


## Screens from the two builds

The left column comes from the original blind runs. The right shows the same tasks on 0.45.2. Camera angles, elapsed times and viewport sizes vary. The comparison for combat shows target visibility during a rift. The tutorial text test separately exercises exposed armour.

| Task | First run | After fixes |
| --- | --- | --- |
| Match each region with its reward | ![Names on the wrong side](before-guide.jpg) | ![Name and guardian above the description](after-guide.jpg) |
| Read the crystal meter | ![Unlabelled pair of values](before-mining.jpg) | ![Individual core and total cluster health](after-mining.jpg) |
| Keep the route legible while mining | ![Hit number over the marker](before-scan.jpg) | ![Hit number below Mycelite](after-scan.jpg) |
| Track the Skitters through the rift | ![Black disk and comms over enemies](before-combat.jpg) | ![Visible enemies, compact radio and right-side route](after-combat.jpg) |
| Tap Route with one Skitter left | ![Launch to Glass Reef at 1/2](before-touch.jpg) | ![Skitter at seven metres, 1/2](after-touch.jpg) |
| Find the pad after an upgrade | ![Firefly Part still pinned](before-launch.jpg) | ![Launch repinned](after-launch.jpg) |
| Separate location from destination | ![An ambiguous ring](before-map.jpg) | ![Target on The Graft and You are here on Safehaven](after-map.jpg) |

[Keyboard guide](desktop-guide.jpg) · [Touch guide](touch-guide.jpg) · [More settings](desktop-options.jpg) · [Reduced motion](desktop-motion.jpg) · [Keyboard footer](desktop-bindings.jpg) · [16 M incoming after a dash](smash.jpg)

## Verification log

On 0.45.1 the packaged retry and initial scene checks passed. The first embedded test stalled on the shared software renderer. The first revision passed the embedded check and the expanded geometry audit. It exposed an ambiguous accessibility label. Map and graphics recovery timed out under load, and a resize followed by mining timed out. The second revision fixed label selection and added capture diagnostics. The final serial run passed all of the following.

| Check | Observed on 0.45.2 |
| --- | --- |
| Build | TypeScript passed. All 56 tests passed. The OpenGame helper controls and the integrity check for 43 skills passed. The build retained Vite’s large chunk warning. |
| Packaged game | Chromium received 62 matching responses through retry and the stale-file control failed as intended. The loading indicator reported 0 through 12. QA commands were absent. Firing, reloading, tutorial skip and restart passed. |
| Embedded game | Mined, fired, selected Rimefall, Honeydeep and Ossuary, resumed and paused in a local iframe. |
| Input and layout | 14 title and briefing layouts, four map sizes, 12 non-overlapping map targets at each size, simulated gamepad movement, rebinding, storage failure and WebGL loss and recovery passed. |
| Focus and resize | Resuming at 880 × 560 restored mouse capture. Mining credited Mycelite. The remapped F key interacted with the station and pad in the focused replay. The earlier unexplained pause did not recur. |
| Tutorial replay | A controlled development run used X for Dash, E for Route and F for Interact. It collected 16 M, targeted the opening enemies, scanned to the Firefly Part, bought an upgrade, recovered the Launch trail and arrived at Glass Reef. The fixture assists aim, movement and combat. |
| Touch replay | At 844 × 390, a fixed-step setup lined up the shot. A held touch on Fire killed one enemy. Tapping Route selected the sole remaining Skitter. |
| Contract | An automated Surveyor run harvested three hearts, bypassed the roots and [completed extraction](win.jpg). A retry deliberately took damage and [recorded the final hits](loss.jpg). |

### Scene checks

Each seed covers all 12 playable worlds. The checks read terrain indices, rock vertices and instance transforms. They exercise movement against solids and compare the scene before and after resets. The helper uses local tangent boxes. Spherical distances cover overlaps and landing clearances. These worlds have no conventional stair flights.

| Seed | Solids | Routes | Mushroom instances | Rock meshes | Actor entries | Largest absolute root offset |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| VANTA-07 | 550 | 203 | 1,548 | 136 | 808 | 3.66 cm |
| MICA | 575 | 203 | 1,539 | 136 | 833 | 3.76 cm |
| FOXGLOVE | 549 | 203 | 1,551 | 136 | 807 | 3.71 cm |

No sampled plant exceeded the 10 cm contact tolerance. No tall instance passed the walk-through test. No duplicate actor references or detached rocks were detected. The trunk-to-root pairing check covers worlds 0–6. Other worlds also use separate biome formations.

### Test conditions

Chromium 156 ran with Mesa on Linux, primarily on Low. The packaged sample measured a 333 ms median interval and a 717 ms slowest interval over 15 frames. The production test reached the HUD in 36.6 seconds on this machine. These software results are too slow to judge combat pacing. The audio check measured a nonzero master signal. Nobody listened to that mix in this audit. Motion was reviewed from individual frames. No physical phone or controller was used.

The tested ZIP had SHA-256 `71128a9e65a8d87bb455183965315501c6cae3131dd6e93efaa665fa851bfd4a`. To replay the new checks, run the Vite dev server on port 5182, then use `npm run audit:playtest`, `node audit-touch-route.mjs`, `BASE=http://localhost:5182 npm run test:contract` and `node audit-world.mjs --opengame`. The browser checks use Playwright with Chromium. For software rendering here, a local launcher selected windowed ANGLE GL in place of headless SwiftShader.
