# Implementation status • v0.18.0

This is a playable review build. The full release checklist remains open. The matrix below separates the acceptance targets from the evidence.

| Gate | Evidence and remaining work |
| --- | --- |
| M0 | Clean install, startup, settings, pointer capture, retry and end screens exercised in Chromium. Extended restart profiling is open. |
| M1 | Radial tangent movement, jump, sprint and dash implemented. Bot walked to encounter targets. A 36,000-tick run reached the far hemisphere. Exhaustive collision sweeps remain open. |
| M2 | Chromium input exercised the first deposit, staged fracture, cleanup and pickup. Bot fired 414 shots on its successful run. Audio needs listening tests. |
| M3 | 1,000 graphs passed pure tests. The bot visited six worlds on one seed. More travel sequences, revisits and full terrain stress testing are open. |
| M4 | Weapons, 14 shop entries, director, enemies, difficulty and environmental combat implemented. Exhaustive economy and combat cases remain open. |
| M5 | Surveyor victory, same-seed retry and defeat observed. All Surveyor orders and a standard route on both higher difficulties reached boarding. Unaided human wins remain open. |
| M6 | Reworked HUD, procedural assets and effects reviewed in Chromium. Further art, accessibility and sound polish remains. |
| M7 | Static build and ZIP integrity verified. See QA_REPORT.md for browser evidence and remaining release work. |

## Acceptance targets
| Milestone | Implementation | Acceptance gate |
|---|---|---|
| M0 Bootstrap | Scaffold, config, lifecycle, input, initial menu, build, diagnostics | Clean install/build; canvas renders; start/pause/resume/restart; no duplicate loops |
| M1 One tiny world | Real spherical terrain, local gravity, camera, movement, collision, landmarks, viewmodel | Walk full lap and across poles; aim stable; jump/dash no tunnelling; grounded correct; curved horizon; 10-minute idle/movement stability |
| M2 Core feel | Mining, loot, carbine, damage numbers, first two enemies, health, sound and VFX | Mine/kill/pickup loop works; no duplicate rewards; weapon/reload correct; first 90 seconds enjoyable; no placeholder sound/graphics for implemented mechanics |
| M3 Seamless belt | Seven worlds, validated generation, transfer, map, persistence, distant visuals | All worlds reachable; 100+ seeds validated; actual real-space transfers both directions; revisit preserves mined nodes; safe camera/landing |
| M4 Progression | Three weapons, full upgrade menu/stats, difficulty, all five enemies, hazards, director, local/global alarms | All upgrades change actual behaviour; all enemies telegraph and die; alarm and tier affect actual spawns/visuals; economy atomic |
| M5 Full contract | Three order-based heart encounters, narrative, global response, extraction and ending, defeat/results | At least one whole successful run and one defeat; all heart orders supported; no softlocks; restart/new seed works; no debug cheats needed for manual win |
| M6 Presentation | Complete asset inventory, distinct biomes, visual FX, original audio/music, onboarding, HUD/settings/credits, accessibility | No placeholder models/buttons/text; title and gameplay screenshot visually coherent; sounds distinct; all settings functional; readable at 720p |
| M7 Release QA | Unit/e2e tests, performance, compatibility, seed stress, bug fixes, packaging, docs | Mandatory gates in section 16 pass or explicit unresolved blockers; static production build verified in iframe-like host; ZIP contains root index and works; deliver actual release artifacts |

