# SPOREFALL
## Complete game production specification and Claude implementation contract

**Version:** 1.0 | **Target:** Desktop browser / itch.io | **Engine:** PlayCanvas (standalone Engine API) | **Genre:** First-person arcade mining shooter | **Session:** 12–20 minutes | **Theme:** Tiny Worlds

> **One-line pitch:** Mine a belt of miniature planets, blast alien wildlife, and launch yourself across space before the living fungal organism connecting every world learns how to kill you.

---

## 0. READ THIS FIRST — instructions to Claude

You are the lead developer, technical artist, game designer, sound designer, QA engineer and release engineer responsible for delivering a **complete, playable, polished game**, not a prototype, not a skeleton, not a design document and not a collection of disconnected demos. Implement this specification in the supplied repository. If the repository is empty, initialise it. If a PlayCanvas project already exists, inspect it and preserve useful working code. This specification supersedes the original Three.js implementation plan. Do not use Three.js, Unity, Godot, Babylon or a fake 2D representation of the planets.

**Deliver a working production build, all source code, all required assets, tests, and an itch.io-ready ZIP.** Do not finish after scaffolding, the first playable planet, combat implementation, or a successful development-server launch. Those are internal checkpoints. Continue through every milestone, test the integrated game and fix problems. The player must be able to open the game, learn it, win, lose, restart, change settings and play a different run without developer intervention.

### Execution rules

1. Inspect repository, tooling, available assets and actual engine API before editing. Do not assume prior files exist.
2. Create `IMPLEMENTATION_STATUS.md` with every milestone and acceptance gate. Update it with actual evidence and remaining work after each milestone. Keep working files runnable throughout.
3. Use official PlayCanvas Engine and TypeScript, with Vite. Pin resolved package versions and commit the lockfile. Use public APIs; verify methods against installed types and official documentation. Do not invent APIs.
4. Write actual functionality, models, textures, UI and audio. No TODO implementations, placeholder cubes as final art, empty buttons, fake upgrades, pretend enemies, externally hosted runtime assets or screenshots substituted for game scenes.
5. Generate original procedural models/materials/audio locally where asset tools are unavailable. Prefer cohesive stylised geometry to mismatched downloaded art. If supplied reference art exists, use it for art direction, not as a substitute for 3D assets. Record all third-party asset licenses and attribution. Avoid copyrighted franchise assets.
6. Make reasonable implementation decisions autonomously using this document as source of truth. Resolve minor ambiguities in favour of feel, clarity, performance and shipping. Record deviations, not silent feature removals. Do not ask the owner to design routine implementation details.
7. Run type checking, unit tests, build and browser tests. Where possible use a real browser, capture screenshots and play actual input sequences. Fix regressions as they arise. Never claim to have visually inspected or playtested something unless you did.
8. At context limits, save a precise continuation checkpoint and resume from it when execution is available. Never represent incomplete work as finished. If blocked by environment permissions or unavailable dependencies, document the exact blocker and what remains.
9. Implement every item marked REQUIRED. Items marked OPTIONAL are explicitly outside the release gate. Do not pursue optional features before all mandatory gates pass.
10. When finished, give the owner the launch command, production output, ZIP location, release notes, test evidence, known limitations and controls. Do not claim a public deployment unless you actually performed one with permission.

### Creative authority and scope

The established concept is SPOREFALL: fast FPS movement, mining Mycelite, radial gravity, procedural tiny planets, a fungal network with escalating hostility, three fungal hearts, seamless planet jumping, upgrades, damage numbers and a final extraction. The following specification makes concrete production decisions to fill in previously unspecified details (weapon roster, planet count, tuning, progression, story delivery, architecture and UI). These are deliberate starting defaults, adjustable through playtesting without weakening the concept. This is a complete compact arcade game, not a live service or a vast open-world sandbox.

---

## 1. Product vision

### 1.1 Player fantasy

You are a reckless interplanetary mining contractor with an industrial weapon in one hand and a jet-assisted mining suit around you. Every asteroid is small enough to run around, every horizon curves, and every neighbouring world is a real destination. You carve crystalline riches out of the ground, survive the creatures that emerge in response, use that loot to become stronger and then hurl yourself into space to do it again.

At first, the belt looks like a collection of mineral-rich rocks. As you play, you realise it is one organism spread across many bodies. You are the invading pathogen. The worlds are its organs, the wildlife its immune system, and the hearts the nodes that coordinate its response.

### 1.2 Pillars

- **Tiny worlds are the mechanic, not just scenery.** Actual traversable spherical bodies, curved horizons, enemies following the local surface, jumping between distinct gravitational fields. Never replace this with a flat arena and a skybox.
- **Movement feels immediately good.** Rapid acceleration, forgiving landing, sprinting, a satisfying jump, a reliable dash and controlled interplanetary flight. No crawling around a rock for a minute to reach a point of interest.
- **Mining and fighting feed each other.** Mining creates pressure; fighting yields loot and breathing room; loot buys power; power enables riskier mining. Never require minutes of passive waiting.
- **The network remembers.** Local activity attracts enemies. Destroying a heart permanently advances global hostility. The changes are visibly and audibly communicated.
- **A finite, dramatic objective.** Three hearts and a final escape. No giant final planet, no endless grind, no obligatory base construction.
- **A polished browser game.** Immediate readability, stylish feedback, accessible controls, responsive UI, good frame pacing, full restart and complete ending.

### 1.3 What SPOREFALL is not

Not a realistic space simulator, not a factory builder, not a survival crafting game, not a full roguelite metaprogression economy, not a multiplayer game and not a procedural universe explorer. No oxygen/food/thirst management, mandatory crafting grids, inventory Tetris, fall damage, punishing orbital mechanics, precision platforming over huge gaps or loading screens between worlds.

### 1.4 Target audience and platform

Desktop players with mouse and keyboard; arcade FPS, mining and action roguelite fans. Chrome, Edge and Firefox on desktop are the primary targets. Support modern Safari if feasible; record actual compatibility. Phone users receive a clear desktop-required screen rather than broken controls. No mobile or controller implementation required. Single-player, offline after initial load, no account, backend, telemetry or online leaderboard.

### 1.5 Success criteria for the experience

- Within 10 seconds of pressing Start, the player can control their character.
- Within 30 seconds, the player can understand mining and receive satisfying rewards.
- Within 90 seconds, the player has experienced combat and a meaningful traversal decision (typical normal run).
- First planet transfer within approximately 2 minutes for a novice who follows prompts.
- Three hearts and an escape in roughly 12–20 minutes on Normal (a skilled run can be faster).
- Every major mechanic is explained through play, audiovisual feedback and minimal contextual hints.
- A player who loses can retry in under five seconds without reloading the webpage.

---

## 2. Narrative and complete run structure

### 2.1 Premise and presentation

Humanity found Mycelite, a mineral with extraordinary energy density, in an isolated asteroid belt. An industrial employer sends a lone contractor to obtain three high-purity samples from its most valuable deposits. The employer's survey classified the surrounding fungal growth as inert contamination. It is not inert.

Use fictional **VANTA Extraction** branding (working name; original minimal industrial identity). The employer is indifferent rather than a comedic narrator. Tell the story with a short briefing, system messages, environmental changes and the ending. No voiced dialogue is required; do not block production on voice acting. All messages are skippable, short and readable.

Opening briefing (display over a moving orbital scene, maximum 7 seconds, skip available):

> VANTA EXTRACTION // CONTRACT 07
> Locate three high-purity Mycelite cores.
> Recover your samples. Reach the extraction beacon.
> Local biological activity: negligible.

Initial HUD reads `RECOVER 3 CORES • 0/3`.

After first heart: `BIOLOGICAL SIGNAL DETECTED. ALL BODIES RESPONDING.` HUD terminology changes to `FUNGAL HEARTS • 1/3`.

After second heart: `CLASSIFICATION ERROR: BELT IS A SINGLE ORGANISM.`

After third heart: `NETWORK RESPONSE: CRITICAL. EXTRACTION BEACON ACTIVE.`

Success: pull away from the belt in the escape craft; the asteroids pulse in synchrony, the fungal bridges visibly dim around the harvested nodes, and a final message reads `CONTRACT COMPLETE. ORGANISM STATUS: UNKNOWN.` Hold long enough to register the twist, then results. Do not imply the whole organism is necessarily dead. Failure: suit power fades, fungal pulse continues, results appear. No graphic gore.

### 2.2 State machine (mandatory)

`BOOT -> LOADING -> TITLE -> BRIEFING -> PLAYING -> EXTRACTION_ACTIVE -> ESCAPE_SEQUENCE -> VICTORY`

Death from `PLAYING` or `EXTRACTION_ACTIVE` -> `DEFEAT`. `PAUSED` and `UPGRADE_MENU` are modal substates of active play; preserve previous state, freeze the simulation, do not advance timers. `SETTINGS` and `CREDITS` are overlays or menu substates. `RESTART` destroys run-local entities and subscriptions then starts a new run or returns to title. `ERROR` presents a readable issue and Retry, not a black screen. Pointer unlock/window blur pauses active gameplay. No simulation advancement while hidden or paused.

### 2.3 Run structure

| Stage | Typical elapsed | What happens |
|---|---:|---|
| Arrival | 0:00–0:45 | Land on Safehaven; learn look, movement, mine and pickup. |
| First contact | 0:45–2:00 | Local alarm, first wildlife, first upgrade opportunity, travel teaching. |
| Hunt begins | 2:00–6:00 | Choose route; gather Mycelite; activate and harvest first heart. |
| Organism wakes | 6:00–11:00 | Stronger enemy types, active fungal veins, new hazards and second heart. |
| Immune response | 11:00–16:00 | Third heart defended by elite; strong builds and faster route decisions. |
| Escape | final 0:45–1:30 | Beacon on designated small world, escape route, final holdout, launch. |

These are pacing targets, not mandatory timed chapters. No global hard timer except scoring time and optional difficulty modifiers. A cautious player can finish; per-planet resource scarcity and bounded escalation discourage farming without making a run impossible.

### 2.4 Objective progression

The belt contains exactly three harvestable hearts on three distinct worlds. The player must physically interact with each after disabling its shield and complete the encounter. Hearts can be taken in any order. HUD always shows heart count and nearest reachable unharvested heart. When all three are harvested, an extraction beacon activates on the designated terminal world. Players can continue fighting/mining until they escape or die. The extraction is never blocked by insufficient money or upgrades.

---

## 3. Core gameplay loops

### 3.1 Moment-to-moment (1–10 seconds)

Move -> identify threat or crystal -> aim -> fire/mining beam -> hit feedback -> loot flies toward player -> reposition/dash -> repeat. Mining should generate the same satisfying rhythm as shooting, with visual fractures, chunks, pings and floating rewards. No need to manually pick up each fragment.

### 3.2 Local loop (30–120 seconds)

Arrive -> read the world silhouette and landmarks -> mine high-value deposits -> manage local threat -> destroy enemy nests/veins or fight wildlife -> collect loot -> use upgrade terminal or choose a heart -> locate launch marker -> leap away. Players may leave without clearing the planet. No requirement to kill every enemy on a normal world.

### 3.3 Full run

Start weak -> grow stronger via mining and combat -> choose routes -> harvest three hearts -> survive final escape. Two independent escalation layers ensure the player cannot simply avoid all combat, but tactical retreat remains valid. Progress is run-local. A high score, difficulty and settings are saved between runs. No permanent power upgrades in release; every run starts fair.

### 3.4 Player economy and reward timing

One spendable currency: **Mycelite (M)**. Hearts are objective tokens, not currency. No separate XP bar or resource types. Normal crystals yield 12 M, rich 24 M, rare 42 M; kills yield 3–12 M, elites 25 M; each harvested heart awards 80 M and restores 25 health. First planet has enough reachable crystals for the first upgrade even if the player avoids optional enemies. All currency is run-local and cannot drop below zero. A normal route should earn roughly 500–850 M; a strong run should buy 5–8 upgrades. Balance against actual measured playthroughs.

---

## 4. Controls, movement and camera

### 4.1 Default controls

| Input | Action |
|---|---|
| WASD | Move on local tangent plane; limited steering in flight |
| Mouse | Look / aim (pointer lock) |
| Left mouse | Fire primary weapon |
| Right mouse (hold) | Mine with short-range industrial extraction beam |
| Space | Jump; hold while in marked launch zone to request transfer |
| Shift | Sprint on ground |
| Q | Dash (local tangent movement; limited flight correction) |
| R | Reload |
| E | Interact with terminal, heart, beacon or selected launch marker |
| 1 / 2 / mouse wheel | Switch between owned primary weapons |
| Tab | Belt map / objectives (pauses; close to resume) |
| Esc | Pause / release pointer lock |

Use remappable bindings for movement, jump, dash, reload, interact, sprint, mining and fire if practical; REQUIRED settings: mouse sensitivity, invert Y, FOV, audio, reduced motion, quality. Display actual assigned controls in hints. Prevent scroll/browser hotkeys only when captured and appropriate. Do not trap Esc. Clear stuck keys on blur. Do not fire the weapon when a UI click acquires pointer lock. All menus support mouse and keyboard; visible focus indicators.

### 4.2 Player defaults (data-driven tuning)

| Parameter | Initial value |
|---|---:|
| Health / shield | 100 HP / 40 shield |
| Walk / sprint speed | 8.5 / 12.5 m/s |
| Ground acceleration / deceleration | 52 / 44 m/s² |
| Air acceleration | 16 m/s² |
| Local surface gravity | 22 m/s² |
| Jump launch speed | 8.5 m/s |
| Dash | 19 m/s for 0.19 s, 2.0 s cooldown |
| Capsule | radius 0.42 m; height 1.8 m |
| Camera height | 1.63 m above feet |
| Coyote time / jump buffer | 100 / 120 ms |
| Max traversable slope | 48° |
| Step height | 0.35 m |
| Shield regen | 12/s after 5 s without damage |
| Default vertical FOV | 65° (setting 50–85°) |
| Pitch clamp | ±85° |

Player damage consumes shield first, then health. No fall damage, no starvation, no damage from normal landing. Dash is not invulnerability. Add brief damage indicator and stagger feedback but do not remove control. No sprint stamina bar. Shooting while sprinting lowers speed to walk for that shot; mining while moving slows movement to 75% but does not stop it. A player should be able to retreat, jump, dash and reload while travelling across a planet.

### 4.3 Radial gravity and camera (critical, implement properly)

Use a kinematic controller, fixed simulation step 1/60 s, with actual spherical terrain. The player's gravity source is a tracked body ID, not a global downward Y. On planet surface `up = normalize(position - planet.center)` and `gravity = -up * g`. Derive horizontal forward/right from camera yaw projected to the tangent plane. Keep a tangent heading quaternion and parallel-transport it when local up changes. Never reconstruct heading from global Y or blindly call a lookAt with a fixed up vector. Clamp pitch independently in local camera space. Handle antiparallel vectors and near-pole degeneracy deterministically. Keep prior tangent forward as fallback if projection length is near zero.

Algorithm outline (engine-agnostic pseudocode, adapt to verified PlayCanvas APIs):

```ts
const newUp = normalize(sub(position, planet.center));
const transport = shortestArcQuaternion(previousUp, newUp, previousTangentRight);
tangentHeading = normalizeQuat(mul(transport, tangentHeading));
tangentHeading = rotateAroundAxis(tangentHeading, newUp, yawDelta);
const forward = normalizedProjectOnPlane(headingForward(tangentHeading), newUp);
const right = normalize(cross(forward, newUp));
const move = clampMagnitude(add(scale(forward, inputY), scale(right, inputX)), 1);
// Accelerate only tangential component, retain radial velocity when airborne.
velocity = accelerateTangent(velocity, move, targetSpeed, accel, dt, newUp);
velocity += -newUp * gravity * dt;
if (jumpBuffered && (grounded || coyote)) velocity = setRadialSpeed(velocity, newUp, jumpSpeed);
position = sweepAndSlideCapsule(position, velocity * dt, worldCollision);
// Ground probe and surface snap only when falling/grounded, never cancel an intentional jump.
updateGroundContact();
previousUp = newUp;
```

Use mathematical surface height and normal queries for planets plus broadphase/swept capsule or expanded sphere tests against solid props. Use sampled capsule spheres and swept segments for high-speed collision. Avoid triangle mesh complexity if procedural height functions suffice. Keep render terrain and collision terrain derived from the same function; maximum visible ground penetration/hover target 0.12 m. Handle steps and steep slopes with slide instead of teleporting. Prevent walking through large mushrooms or terrain ridges. Small decorative vegetation is non-solid. Implement camera interpolation from simulation states, but never smooth position so far that aiming or collision feels laggy. No camera collision through the planet on first-person view; use near clip ~0.05 m. Head bob, weapon sway and shake are subtle, adjustable and disabled under reduced motion. No constant roll beyond the necessary curvature of the world.

### 4.4 Transfer system: real flight, forgiving execution

There is no universal automatic nearest-planet gravity switch; it causes oscillation between planets. Implement explicit movement states:

- `SURFACE`: attached gravity, normal movement.
- `LOCAL_AIR`: jumping above same world, same gravity source.
- `TRANSFER`: committed to a target planet, controlled ballistic-looking assisted flight.
- `CAPTURE`: target up alignment and safe landing; then `SURFACE`.
- `RECOVERY`: only for invalid/out-of-bounds states; safely return to last valid launch/landing marker with no penalty for software defects.

Every graph edge has a clear physical launch marker facing the destination; these are naturally occurring springcap mushrooms fitted with suit targeting UI. Approach within 3 m, aim near the projected target or select via launch menu, then press E or hold Space 0.25 seconds. Show name, distance, heart/terminal status and a bright curved path preview. On launch, impulse outward from surface and toward destination. Follow a deterministic cubic trajectory from departure to target landing corridor, with easing and limited player-controlled tangent offset (±3 m) using WASD, damped toward centre during capture. Use actual world-space camera movement, not a fade or teleport. Flight 2.5–4.5 seconds, depending on distance. Movement/aim remain interactive; no firing at distant worlds; reload and shield regeneration continue during flight. A nearby projectile may hit during launch but not during protected transit/capture; prevent exploits by disallowing travel during active heart/escape channel and giving only bounded protection. Landing zone guaranteed clear, target chosen at launch. Blend up from current orientation to target radial up; use quaternion interpolation with stable fallback for opposite vectors. Decelerate into landing, show dust/spore impact, restore normal gravity. No uncontrolled free-floating space deaths. If route invalid, cancel before launch. If capture fails, place player at verified landing pad and resume without penalty. Draw planets at true gameplay positions, not separate fake duplicates.

An ordinary jump or dash must never accidentally transfer the player. All travel remains seamless within one scene; no loading overlay after the initial boot. The map graph is navigable in both directions. Launch pads remain usable on harvested worlds unless the player is actively in a locked heart encounter, and no world becomes inaccessible as a result of global escalation.

---

## 5. World generation and content

### 5.1 Belt design

Generate **seven** actual traversable worlds per run: Safehaven (start), two resource worlds, three heart worlds and a terminal extraction world. Seeded variation changes body positions, radii, palette details, terrain, deposits, encounter anchors and route adjacency within constraints. Roles and primary biome identity remain readable. Default first-run seed may be curated to guarantee onboarding; subsequent runs use random seeds with a shareable seed field on New Run.

| Role / default name | Radius | Signature look and content |
|---|---:|---|
| Safehaven / Survey-01 | 18 m | Slate rock, turquoise crystals, gentle terrain, sparse fungi, upgrade terminal |
| Glass Reef | 19–23 m | Cyan crystalline shelves, exposed rich deposits, spore pods, springcaps, terminal |
| Cinder Bloom | 19–23 m | Rust-black rock, coral orange fungi, luminous vents, risky deposits, terminal |
| Heart A / The Graft | 22–25 m | Dark plum roots, concentric growth around heart, basic vein defence |
| Heart B / Violet Lung | 22–25 m | Magenta canopies, spore clusters, winding ridges, varied cover |
| Heart C / Marrow Knot | 22–25 m | Bone-white tendrils, indigo shadow, heavily armoured wildlife |
| Extraction / Last Light | 18–21 m | Pale grey rock, warm beacon, broad landing clearing, terminal before escape |

Worlds should feel dense and authored rather than a handful of random objects on an empty ball. A radius of 18–25 m yields a full circumference of approximately 113–157 m; at sprint speed a lap takes around 9–13 seconds on an unobstructed surface. Use terrain, landmarks, encounters, cover and resource placement to lengthen meaningful exploration without increasing scale excessively.

Generate centres roughly 90–155 m apart along graph edges, with minimum clearance 40 m between surfaces after accounting for terrain and large props. Arrangement reads as a belt/cluster with depth and clear silhouettes, not a straight line. Use at least two route branches and a cycle. All seven reachable from start; extraction reachable from each heart in at most two jumps after third heart if possible. Heart worlds distributed across branches. No mandatory early elite on Safehaven. Example fallback graph: S–G, S–C, G–A, G–B, C–B, C–D, A–B, B–X, D–X. Validate geometric nonintersection and safe transfer corridors even for fallback. Here A/B/D are three heart roles, G/C resource roles, X extraction.

### 5.2 Generator pipeline

1. Create seeded PRNG (e.g. mulberry32 plus named derived seeds). No `Math.random()` in generation or testable spawn decisions. Store seed and version.
2. Generate/validate graph and centres. Bound attempts, then deterministic known-good layout; never infinite loops.
3. Build sphere mesh from subdivided icosahedron or cube-sphere, normalise vertices; sample smooth directional 3D noise for surface displacement. Render high-detail active body (~8k–20k triangles) and simplified distant bodies (~1k–3k), exact same silhouette height function. No UV seam visible. Vertex colours or triplanar materials for rock strata.
4. Terrain amplitude around 0.6–1.5 m, occasional ridges up to 2.2 m; reserve flat-ish zones using masks around anchors. Provide `surfaceRadius(direction)` and `surfaceNormal(direction)`; approximate normal via finite differences in tangent basis. Keep slopes navigable along primary routes. Do not produce tiny noisy triangles everywhere.
5. Place anchors via spherical Poisson sampling and role constraints, with angular/geodesic separation rather than flat XZ grids. Reserve launch and landing circles (3 m), heart arena (8–10 m), terminal approach (2.5 m), safe arrival (6 m). Guaranteed spawn facing meaningful landmark.
6. Place deposits, rocks, mushrooms, roots, pods, nest anchors, veins and cover; validate collision footprints and route accessibility. Align prop up with ground normal or radial up as appropriate; deterministic yaw/scale variation.
7. Build a spherical navigation graph or direction-based steering representation for enemies. Validate connected routes around solid blockers, not just straight-line surface distances.
8. Verify all mandatory anchors reachable, there is adequate economy, all worlds have bidirectional launch/landing endpoints, no transfer corridor intersects another world, no spawn inside a prop. Produce seed summary for debug.

### 5.3 Per-world content budgets

| Content | Start | Resource | Heart | Extraction |
|---|---:|---:|---:|---:|
| Standard / rich / rare deposits | 6/2/0 | 8/4/1 | 6/3/1 | 4/2/0 |
| Solid landmark/cover clusters | 8 | 12 | 12 | 8 |
| Minor decorative instances | 90–160 | 120–220 | 140–240 | 70–130 |
| Spore pods | 2 | 4–6 | 4–6 | 3 |
| Ambient spawn anchors | 4 | 6 | 6 | 4 |
| Destructible vein nodes | 0 | 2 | 3 | 2 |
| Heart shield tendrils | 0 | 0 | 2 | 0 |

Deposit distribution includes at least two easy-to-see deposits near arrivals, more valuable deposits farther away. No inaccessible backside hidden collectibles required. The terminal world is available before final extraction but beacon is inactive. Nodes are not replenished on revisit; enemies killed stay dead unless spawned by director. Track every planet's persistent run-local state (deposits, nodes, harvested heart, alarm, enemies, pickups). Offscreen planets do not simulate combat at full rate; snapshot enemy state and suspend local spawn ticks until reactivation. Global hostility updates their visuals and future spawn budgets.

---

## 6. Mining and pickups

### 6.1 Mining tool

Right mouse activates a short-range continuous beam (range 9 m, 40 extraction damage/s in 10 Hz ticks; standard deposit HP 40, rich 72, rare 110). It is usable at all times except menus, transfer and active channel interactions. Infinite mining energy, no overheat at baseline. It does not replace weapons: it deals 20% normal beam damage to enemies, no damage to hearts' shielded shell, and normal damage to exposed vein nodes. Mining deposits via primary fire is permitted at 25% weapon damage (no bonus); deposit rewards identical regardless of damage source. The beam must hit the first solid target, not pass through terrain or props.

Stage feedback: first hit bright fissures, 50% cracks deepen, final hit shatters into stylised chunks with an expanding ring, 2–5 glowing pickups and a bright musical ping. UI shows deposit HP and rarity only when targeted. Increment alarm on depletion rather than every beam frame. Mining from a safe location should feel rewarding in itself, not merely fill a progress bar.

### 6.2 Pickup system

Currency spawned in 2–5 pooled orb/chunk entities with denominations summing exactly to reward. Initial outward impulse, settle on surface, float gently; magnetise within 4.5 m (upgradeable). Magnet travel 0.18–0.4 s with curved streak; credit once on arrival, update count and display `+12 M` as appropriate. On transfer, auto-credit already magnetised items; remaining items persist on planet. No duplicates from reopening world. At pickup cap, merge nearby denominations or immediately credit with feedback; never discard earned currency. Health packs appear after defined encounters and select enemies (Section 8); use an obvious different shape and symbol, collect only when missing health (can collect if shield-only deficit? no, packs restore HP only). Loot is not a physics performance sink.

---

## 7. Weapons, combat and damage feedback

### 7.1 Primary arsenal (three complete weapons)

One equipped weapon at a time, switch among owned weapons. Start with Rivet Carbine. Other weapons are unlock choices at terminals (70 M each); unlock immediately equips it. Own all three if purchased. Shared upgrade effects apply to all owned weapons unless explicitly labelled otherwise. Each weapon has distinct silhouette, shot pattern, sound, recoil, muzzle flash, reload animation and HUD icon. Weapons have unlimited reserve ammo, magazine reloads and no ammo pickups. Prevent a player from exhausting all ammunition. All weapon numbers are tunable.

| Weapon | Damage | Fire rate | Magazine / reload | Range | Identity |
|---|---:|---:|---|---:|---|
| Rivet Carbine | 14 | 8/s automatic | 24 / 1.15 s | 45 m | Accurate general-purpose industrial rifle |
| Scatter Drill | 9 x 8 pellets | 1.45/s semi-auto | 6 / 1.35 s | 20 m | Heavy close-range scatter, pronounced recoil |
| Arc Driver | 35 initial + 16 to up to 2 nearby enemies | 2.5/s semi-auto | 10 / 1.5 s | 28 m | Electric crowd control, chains within 5 m |

Carbine spread ~1.2° while stationary, ~2.4° moving; scatter pattern ~10° total cone, deterministic per shot; scatter damage falls from 100% within 8 m to 45% at 20 m. Arc chains only to alive targets in range with line of sight, no repeat targets, no mining chain. Carbine has subtle falloff beyond 30 m to 75% at max range. Arc visuals last 0.1–0.18 s; damage applied once. Aim crosshair uses centre camera ray; barrel effects reconcile muzzle to hit point without allowing shots through walls. Hit query chooses nearest terrain/prop/enemy intersection, excludes own player, respects occlusion. Enemies cannot be shot through the planet. Head/weakspot hits 1.5x where authored; enemy armour and shields are clear. No friendly targets or PvP.

### 7.2 Damage and weapon state

- Separate weapon cooldown, reload, equipped state and player interaction lock. No firing during reload until complete (weapon switch cancels reload; retains magazine). Auto reload on empty plus click feedback. Semi-auto uses edge-triggered shot with short input buffer; automatic uses elapsed cooldown and bounded catch-up. Fixed-step simulation prevents fire-rate dependence on frame rate.
- Enemy hitboxes: one or several simple spheres/capsules bound to actual model, weakspot separately. Choose nearest hit; a single pellet cannot hit the same enemy twice. Use typed damage events with source, target, amount, crit, position and knockback. Apply damage exactly once, clamp health, emit death once. Enemies do not receive mining rewards or heart rewards on normal death.
- Enemy attacks use telegraph, active strike/projectile, recovery. Respect line of sight; melee damage only inside range at impact. Ground hazards have tick cooldown per target. Never apply player damage every render frame.
- Player HUD hit marker (white normal, amber crit, larger kill), shield/health bar animation and directional damage indicator. Numbers above hit enemies are REQUIRED: white normal, yellow crit, green healing, cyan mining gains, optional accessibility toggle. Aggregate rapid hits over ~80 ms per enemy; use world-to-screen projection and occlusion or active-world visibility, pool max 64, 0.5–0.75 s rise/fade. Keep numbers clear and avoid hiding the crosshair or enemies. Floating reward numbers near crosshair fade quickly.
- Use restrained hit pause only on kills/heart break (optional 30–50 ms local visual effect, never stall input/physics). Weapon recoil decays smoothly and does not permanently shift aim. Provide sound, particles and animation for miss, hit, armour hit, crit, kill and dry-fire. Distinct visual states for enemy attack telegraphs and player damage.

### 7.3 Environmental combat

Spore pods: destructible 22 HP, explode with 45 damage to enemies in 4 m radius (falloff), 12 to player in 2 m; clear bulging orange silhouette and warning ring on rupture; detonate once, short chain delay 0.12 s, cap chain work per tick. Small visual spores do not damage unless hazard clearly shown. Destructible vein nodes: 60 HP, severing one reduces local alarm by 12 points, reduces local director reinforcement budget for 45 seconds by 25% (multiple nodes cap 50%), drops 12 M. Heart tendrils are separate objects and use encounter rules. Springcaps are traversable launch landmarks; optional smaller caps can bounce player locally, but main pads only transfer on deliberate input. Cover blocks projectiles and hitscan. Temporary hazard pools last 4–6 seconds with visible edges and 8 HP/s damage after shield. Cap active pools to 6; no unavoidable overlapping hazard carpet.

---
## 8. Wildlife, AI and escalating hostility

### 8.1 Enemy roster (all required)

These are fungal alien animals, not humanoid soldiers. Design using a unified anatomical language: dark chitin plates, fleshy mushroom undersides, pale branching mycelium, luminous sensory organs and exaggerated readable attack poses. No generic capsules in final art. Each type has distinct silhouette, idle/move/attack/hit/death motion, spawn cue and audio. Procedural joint animation is acceptable if expressive and coherent.

| Enemy | HP | Speed | Attack | Reward | Unlock |
|---|---:|---:|---|---:|---|
| Skitter | 42 | 5.8 m/s | Bite 10, range 1.5 m, 0.40 s tell, 1.2 s cooldown | 5 M | Start |
| Sporeling | 65 | 3.7 m/s | Visible slow spore projectile 12, 0.65 s tell, 2.4 s cooldown | 8 M | Alarm 25 / heart worlds |
| Leaper | 78 | 6.5 m/s | Telegraph arc then pounce 18, 0.65 s tell, 3.5 s cooldown | 10 M | Heart 1 or encounter |
| Bulwark | 180 | 2.9 m/s | Charge/slam 24, 0.95 s tell, 4 s cooldown; front shell reduces damage 55% | 12 M | Heart 2 or encounter |
| Nodekeeper (elite) | 450 | 3.4 m/s | Pulse wave, summoned skitters, spore volley; exposed weakspot | 25 M | Third heart / late extraction |

**Skitter:** four or six hooked legs, low profile, forward orange eyes. Circles and closes, never stops all momentum on contact. Group attacks staggered; one bite hits once.

**Sporeling:** tall mushroom-backed creature with bright sacs, retreats if player too close, stands to aim, spits slow glowing projectiles that can be dodged. Projectile speed ~11 m/s, lifetime 3 s; collision swept against terrain/player/props. Distinct launch hiss.

**Leaper:** compressed spring-like body with elongated limbs and magenta crest. Stops, crouches, paints landing warning on surface, jumps along curved trajectory to predicted but committed position. Does not home in midair. Can miss. Landing shock range ~2 m.

**Bulwark:** broad beetle-like shell with ivory fungal armour; exposed rear and glowing side seam. Slow turn during windup, rush tangent to surface, obstacle impact interrupts attack and exposes weakspot for 1.4 s. Armour clearly distinguished from health; front damage reduction applied based on hit direction and facing, not invisible immunity.

**Nodekeeper:** large (3.2 m), radial root crown and luminous central core. Three attacks rotate with cooldown and fairness: 1) surface wave ring expands at 8 m/s, jump over it or move beyond range 9 m; 2) fan of five dodgeable spores; 3) roots into ground for 1.1 s then summons two Skitters if below active cap. Core exposed during recovery (1.6 s; 1.5x damage). At below 50% HP, attack cadence increases by 15% and bioluminescence intensifies. Never combine all three telegraphs simultaneously. Defeating it is a combat crescendo, not a cutscene or a giant planet boss. No invulnerability phases except brief spawn animation.

### 8.2 AI architecture

States: Spawn -> Idle/Patrol -> Investigate -> Chase/Strafe -> Telegraph -> Attack -> Recover -> Chase; Stagger and Death interrupt as appropriate. Use local surface movement: tangent steering toward goal, geodesic distance or chord approximation only where local, radial ground constraint, same surface sampler as player, local avoidance of cover/other enemies. For long paths or occluded player, route via spherical nav nodes and recompute ~2–4 Hz staggered across agents. Project steering onto local tangent. No climbing invisible walls or straight-line motion through planet. For close pursuit use tangent projection; handle opposite side of world by selecting waypoint rather than undefined cross product. Face tangent movement/target; use smoothed rotation. Enemy turns and attack animations are committed during telegraph. Group slotting spreads melee approaches, and enforce no more than three concurrent close melee windups on Normal. Ranged attackers seek line of sight but do not fire through ground. Enemy separation prevents a single unreadable stack. Use inexpensive collision bounds and spatial grid per body, not per-frame all-pairs checks.

Spawn on validated anchors ~8–20 m from player, outside direct near-field view where possible, with at least 1 s burrow/spore emergence. Never materialise inside player or directly on landing zone. Enemy spawn animation has no attack. Re-entered world gets at least 2 seconds before new director spawn, except ongoing extraction encounter. Offworld enemies remain suspended; do not chase through space. Alive enemy state restored on return. Enemies may de-aggro beyond local distance ~30 m and patrol rather than vanish in front of player. Director tracks kills, active count, pending spawn count and budget. On death spawn loot exactly once; health packs: one after each elite and one after every 8 normal kills while HP < 70 (counter resets after drop), 20 HP each, prevent duplicate trigger.

### 8.3 Local alarm

Each world has alarm 0–100. Starts at 0 on Safehaven; 10 on normal worlds; heart worlds 20. Add 6/9/14 for standard/rich/rare depletion, +8 on initiating a heart encounter, +3 for loud weapon activity accumulated over each 5 s of sustained combat (not each shot), -12 per ordinary vein destroyed. While not mining/firing/in encounter, decay 2 points/s after 8 s of quiet to a floor of `globalTier * 8` (never raise alarm by decay). On inactive worlds decay at same rate based on active run simulation time since departure, not real time. Heart arena has alarm floor 35 while active. Values clamped. Do not make loud weapon usage punish the player excessively; if pacing demands, tune that contribution first.

| Local alarm | Status | Effect |
|---|---|---|
| 0–24 | Dormant | Few roaming skitters; long spawn interval |
| 25–49 | Alert | Spawn cues, occasional sporeling; veins light up |
| 50–74 | Agitated | Mixed groups; faster local reinforcements |
| 75–100 | Hostile | Intense red/orange vein pulses, stronger waves, capped spawn rate |

Local status always readable in HUD with label plus segmented meter (not colour alone). No threat-based overlay that obscures aim.

### 8.4 Global hostility (permanent)

| Hearts | Tier label | Enemy HP / damage multiplier | Global change |
|---:|---|---|---|
| 0 | Dormant | 1.00 / 1.00 | Slow pulses, sparse wildlife |
| 1 | Aware | 1.10 / 1.08 | Leapers appear, veins brighten across belt |
| 2 | Defensive | 1.20 / 1.16 | Bulwarks appear; more coordinated groups |
| 3 | Critical | 1.30 / 1.25 | Escape active, pulsing fungal bridges, elite pressure |

Only newly spawned enemies receive changed stat scaling; do not silently heal existing enemies. Global tier never decreases. Harvest causes a visible expanding world pulse, distant planets respond sequentially, audio drops briefly then a bass throb. Never make all planets flash rapidly. Hostility UI explains cause. Use shader/uniform colour changes and animated veins rather than regenerate worlds.

### 8.5 Spawn director

Budget per second while active world: `(0.12 + alarm/100 * 0.42 + tier * 0.13) * difficultySpawnMultiplier`. Budget max 12, spend every 1.5 s or more with spawn costs: Skitter 1, Sporeling 2, Leaper 3, Bulwark 4, elite 8. Initial ambient group independent from director: start 0 until first deposit depleted, then 2 Skitters (first one clearly telegraphed); resource worlds 2–3; heart worlds 3–4; extraction 2. Active population cap = 6 + tier * 3 + floor(alarm/35), clamped 6–18 on Normal. Maximum one ambient elite at a time, no elite until critical (scripted encounters exempt but count toward cap). Reserve slots for scripted waves, never stall objective due to director cap; use separate encounter queue, or substitute alive enemy if applicable. Spawn budgets freeze during transit, pause, menus, hidden tab. Avoid spawn during initial teaching until cue. No endless unbounded accumulation; cap total active enemies 24 even in encounter, adjust difficulty within cap. If player HP < 25 and no heal nearby, delay ambient reinforcements for 6 s once per 45 s (not scripted objective). Stronger pressure comes from compositions, not just enemy HP.

---

## 9. Fungal hearts and final extraction

### 9.1 Heart encounter mechanics

Every heart arena is recognisable from orbit: tangled root ring around a brilliant pulsing core, two energy tendrils feeding a visible membrane. Player can approach freely, clear ambient enemies and cut tendrils in any order. Heart cannot take weapon damage; shield visibly collapses when both tendrils die. Each tendril has 90 HP, weak luminous segment, no health regeneration. Their destruction drops 10 M each and permanently removes shield contribution. Interaction prompt `E — BEGIN EXTRACTION` within 2.8 m once exposed. First E starts encounter; don't require maintaining E while fighting. Arena is not walled off; player may leave the ring on foot, but interplanetary launch disabled while encounter active (display explanation at pad). Explicit `ABORT HARVEST` interaction on heart cancels encounter, resets encounter wave state and channel, preserves destroyed tendrils and already spent ammo; no duplicate wave rewards on repeated aborted attempts (mark paid scripted enemy slots per attempt group or reset without rewards). Ambient threat remains. If player dies, normal defeat. Once harvest begins, play obvious sound and UI objective; director ambient budget frozen for encounter, existing ambient enemies remain. Spawn waves on validated anchors, no wave completion blocked by an unreachable stuck enemy: if stuck >8 s, re-route or relocate at visible burrow with no duplicate reward.

Order-based encounters (not tied to named planet, so any heart order works):

| Heart ordinal | Wave 1 | Wave 2 | Wave 3 |
|---|---|---|---|
| First | 4 Skitters | 2 Skitters + 2 Sporelings | None |
| Second | 4 Skitters + 2 Sporelings | 2 Leapers + 2 Skitters | 1 Bulwark + 1 Sporeling |
| Third | 3 Skitters + 2 Sporelings + 1 Leaper | 2 Bulwarks + 2 Leapers | 1 Nodekeeper + 2 Skitters |

Each wave begins after 2 s telegraph, next wave 2–3 s after previous wave eliminated. Wave display counts active required encounter enemies, not ambient. Health pack (20 HP) after second wave of final encounter if needed. When all required enemies dead, channel stage: hold E at heart for 2.2 s; movement away, firing, or damage interrupts, partial progress resets. The remaining ambient enemies can still be cleared; director stays paused until harvest or abort. On completion, immediately mark heart harvested, credit 80 M and 25 HP once, global pulse, update objective, remove collision from consumed core, change art to inert husk, re-enable travel. Short 2-second director cooldown and no forced cinematic. Never allow interacting twice with harvested heart.

### 9.2 Extraction

Third harvest activates Last Light beacon regardless of current world. UI shows route guidance, beacon icon visible in map and through world-space marker when direction is known (mark as occluded if behind terrain). No giant boss planet. Player travels using usual jump system, may buy upgrades before initiating extraction. On arrival, interact with beacon; drop/arm extraction shuttle using a 2-second radio animation and make escape countdown visible. `EXTRACTION IN 45s` with physical landing zone and progress ring. Director replaced with scripted holdout, standard difficulty schedule:

- 0 s: 4 Skitters, 2 Sporelings.
- 12 s: 2 Leapers, 1 Bulwark, 2 Skitters.
- 25 s: 1 Nodekeeper, 2 Sporelings (if cap reached, queue nonessential enemies).
- 38 s: 3 Skitters, only if capacity available.

Survive for 45 seconds; movement anywhere on planet permitted. No requirement to kill all enemies. Once timer expires, shuttle opens; player has unlimited time to enter while capped ambient pressure continues (not increasing without bound). E within 2.5 m of shuttle ramp triggers 1.0 s boarding channel; damage or leaving range interrupts; after completion freeze hostile simulation, remove player damage reception, run 4–6 second real-time external camera escape sequence. The player sees the actual belt, not a pre-rendered video. Add Skip after 1 s. Victory triggers only on successful boarding, not timer expiry. Do not add a second boss objective. If player dies before boarding, defeat. During holdout no planet transfer; beacon clearly indicates locked contract. If the shuttle fails to load its art, fallback procedural mesh must still allow boarding; never strand the player because of asset failure.

---

## 10. Upgrades, difficulty, scoring and replay

### 10.1 Upgrade terminals

Physical VANTA supply station on Safehaven, both resource worlds and extraction. Prompt shows when in range 2.5 m and line of sight. E opens polished full-screen/overlay upgrade menu, pauses simulation; closes on Esc or Resume with explicit click to re-lock pointer. Purchases instantly affect stats, show before/after and feedback, disabled unaffordable/maxed options with reason. No random shop contents or reroll cost. Menu has tabs `WEAPONS`, `SUIT`, `EXTRACTION`. All non-consumable upgrades are persistent for current run. Price increases per rank, capped, no negative currency or stacking exploit. Purchases atomic even with rapid clicks. Do not pause the game indefinitely at a hidden modal if pointer-lock denied.

| Upgrade | Ranks | Cost by rank (M) | Per rank effect |
|---|---:|---|---|
| Weapon Power | 3 | 45 / 80 / 125 | +20% base damage (additive) |
| Cycle Accelerator | 2 | 50 / 90 | +15% fire rate (additive) |
| Expanded Magazine | 2 | 45 / 85 | +25% base capacity (round up) |
| Quick Loader | 2 | 40 / 75 | -18% base reload duration per rank |
| Armour Plating | 2 | 50 / 95 | +25 max HP, grant same HP on purchase |
| Shield Capacitor | 2 | 50 / 95 | +20 max shield, grant same on purchase |
| Sprint Actuator | 2 | 45 / 80 | +10% walk and sprint speed |
| Dash Capacitor | 2 | 40 / 80 | -20% dash cooldown per rank |
| Extraction Coil | 2 | 35 / 65 | +35% mining DPS (additive) |
| Magnet Array | 2 | 30 / 55 | +2 m pickup radius |
| High-Yield Refining | 2 | 55 / 100 | +15% future crystal payout (round nearest) |
| Emergency Repair | repeatable | 35 | Restore 40 HP and shield fully; disabled at full both |
| Scatter Drill | unlock once | 70 | Unlock and equip weapon |
| Arc Driver | unlock once | 70 | Unlock and equip weapon |

Do not increase world pickup budgets retroactively with refining. Magazine upgrade increases capacity but does not conjure rounds; next reload fills. Upgrade screen displays owned ranks, prices, impact and currency. All stats recomputed from base values plus modifiers, never multiply stale values repeatedly. Provide keyboard focus and mouse tooltip without essential info hidden exclusively behind hover. Player can realistically choose mobility, damage, tankiness or mining builds. The first upgrade recommendation is Extraction Coil or Weapon Power, not a mandatory tutorial purchase. No hard upgrade requirements to win.

### 10.2 Difficulty

Select before run, cannot change mid-run; changing settings does not affect it. Default Normal. Implement table in config.

| Mode | Enemy HP | Enemy damage | Spawn rate | Player assist | Escape |
|---|---:|---:|---:|---|---:|
| Surveyor (Easy) | 0.8x | 0.65x | 0.75x | +20 initial HP; shield delay 3 s; scripted waves can omit one basic enemy per wave (minimum one) | 35 s |
| Contractor (Normal) | 1.0x | 1.0x | 1.0x | standard | 45 s |
| Extinction (Hard) | 1.2x | 1.25x | 1.25x | shield delay 6 s; no additional forced restrictions | 55 s |

Combine with tier scaling multiplicatively, round enemy HP once. Preserve readable telegraphs and max active population. Scale escape spawn schedule proportionally to duration (last wave before timer). Easy does not remove any heart or narrative stage. Hard is optional player choice, not default. Difficulty changes are clearly labelled. Record per-difficulty best score.

### 10.3 Results and replay

Show victory/defeat, run seed, difficulty, hearts harvested, elapsed active time, worlds visited, crystals mined, total M earned/spent, kills by species, damage dealt/received, accuracy (hitscan shots with at least one enemy hit / eligible shots; display dash if denominator zero), upgrades purchased and score. Score formula (integer, nonnegative): `hearts * 1000 + kills * 10 + totalCurrencyEarned * 2 + (victory ? 2000 + max(0, 1200 - floor(activeSeconds)) : 0)`. Keep per-difficulty personal best and last five results locally; victory and defeat stored separately or distinguish visibly. No online rankings. Result actions: Retry Same Seed, New Belt (new seed), Main Menu, Copy Seed (clipboard fallback selectable). Same-seed retry resets everything except preferences and scores. Do not award currency for a restart. Track active run time excluding pause, upgrades, map, hidden time, briefing and cinematic; include flight. No scores saved for debug/test modes.

---

## 11. Onboarding, interface and accessibility

### 11.1 First minute — teach through doing

Arrival: face easy cyan deposit ~5 m away and terminal in peripheral view. HUD objective visible. Show mouse/WASD/space hint until movement and look detected (or 8 s, then small dismissible reminder). On aim at deposit show `HOLD RMB — EXTRACT`. First deposit guaranteed near; after depletion, show loot magnet feedback. Director spawns one Skitter with distant audio and marker; show `LMB — FIRE`, then `R — RELOAD` only when needed. Second Skitter after first encounter or short delay. On enough currency, terminal indicator and upgrade prompt. Nearby launch springcap glows, `E — JUMP TO GLASS REEF` or available neighbour. Explain in-flight steering and destination via brief prompt; after landing show nearest heart guidance. All hints context-driven and nonblocking, not walls of text or permanent arrow clutter. If player ignores one, still can progress; first-run hints toggle in Settings and replayable with reset tutorial. Tutorial uses real mechanics and real resources. Pause menu includes compact controls/objective guide.

### 11.2 Title screen and loading

Title is a beautiful animated in-engine orbital scene: dark asteroid with cyan crystal seams and pink fungal filaments in foreground, neighbouring tiny planets and warm distant sun; camera slowly drifts without exaggerated motion. Dark left-hand panel for `SPOREFALL` wordmark, subtitle `THE BELT IS ALIVE`, large `START CONTRACT`, `SETTINGS`, `HOW TO PLAY`, `CREDITS`. Show personal best discreetly. Start opens difficulty + optional seed selection with Start/Back; default seed random after first run. Loading shows actual stages/progress, not fake percentage; display error with Retry. Title ambient audio starts only after user interaction due to browser autoplay. Reduced motion title is static/slow. Briefing as described in Section 2. Preload essential assets before Start; no sudden asset stall on first shot. A fast skip starts play. Title scene is reusable and cleaned up on play.

### 11.3 HUD layout (16:9 reference, scalable)

```
┌─────────────────────────────────────────────────────────────────────────┐
│  SPOREFALL / GLASS REEF              FUNGAL HEARTS  ● ○ ○   1/3         │
│  LOCAL ALARM  ▰▰▰▱▱ ALERT            GLOBAL RESPONSE: AWARE             │
│                                                                         │
│             [world marker: THE GRAFT / 118m / HEART]                    │
│                                                                         │
│                               +                                         │
│                       [target bar when relevant]                        │
│                                                                         │
│                   E — JUMP TO THE GRAFT                                 │
│                                                                         │
│  SHIELD  40/40                           MYCELITE  148                  │
│  HEALTH  83/100     DASH ◉               RIVET CARBINE   18 / 24        │
└─────────────────────────────────────────────────────────────────────────┘
```

Use DOM/CSS overlay for crisp text and accessible buttons; world-space markers positioned by PlayCanvas camera projection; pointer events none except interactive menus. Layout scales with viewport, safe margins ~24 px at 1080p, clamp typography. Use bold readable sans/industrial display for title, restrained monospaced telemetry labels. Do not make HUD mimic a complicated cockpit. Crosshair adaptive to spread, minimal centre dot while mining. Reticle changes when target interactable. Display reload progress, dash ready/cooldown, shield regen, damage indicators, heart waves, escape timer, prompts and concise notifications. Queue notifications by priority, max two visible. Objective/extraction overrides tutorial hints. No text overlapping at 1280x720 or 1920x1080. Avoid overly saturated full-screen effects.

### 11.4 Map and guidance

Tab opens belt diagram, paused. Show seven planet circles with actual role colours/icons, names, graph edges, visited state, current planet, available destinations, hearts (unharvested/harvested), terminal and extraction. This is a readable tactical graph, not a replacement for travelling. Clicking/selecting unharvested heart sets waypoint; compute shortest path over graph; highlight next launch pad. Current target markers use on-screen arrow for behind-camera directions, distance, type; suppress if too many markers (selected waypoint, nearest interactable, extraction priority). Markers behind terrain may appear as muted guidance rather than pretending direct line of sight. No enemy wallhack. Prompt for correct pad only. Show destination choice if multiple pads overlap; generator prevents overlap. Map closes via Tab/Esc/Resume, user must regain pointer lock before simulation resumes.

### 11.5 Pause, settings and accessibility

Pause menu: Resume, Settings, How to Play, Restart (confirm), Main Menu (confirm). Settings accessible from title and pause. Sliders: master/music/SFX (0–100), sensitivity (0.2–3x), FOV (50–85), render scale (0.6–1.0 or quality preset). Toggles: invert Y, reduced motion, camera shake, head bob, damage numbers, hints, subtitles/system messages always on by default, colour contrast mode, hold/toggle sprint. Quality Low/Medium/High. Reset defaults; persist locally. Reduced motion disables shake/bob, strong vignette, aggressive zoom, rapid pulses; necessary world orientation still present; flight rotation slower/eased with stable frame. No fast flashing lights (>3 Hz full-screen), no required colour-only information, labels/icons for hearts, shield and threat. Avoid hiding vital info below small screens; unsupported input devices receive clear instructions. Settings must actually change gameplay or presentation, never decorative toggles. Music and SFX separate buses, no sound until interaction. Audio cues paired with visual cues; game playable muted. Keyboard navigation, visible focus, semantic buttons, readable font sizes, contrast on varied backgrounds. Fullscreen optional with reliable exit. Pause on loss of focus, avoid mouse lock if permission denied, display `Click to resume` rather than silent failure.

---

## 12. Art direction — premium stylised sci-fi, not programmer art

### 12.1 Desired scene

The camera is on a curved rocky asteroid, the terrain falling away in the near distance. A sculptural cyan crystal cluster emerges from layered charcoal-grey basalt. Bright magenta mycelial veins crawl between rocks and swollen orange mushrooms rise on slim trunks. An alien Skitter charges across the slope, its legs silhouettes against the sky. The weapon occupies the lower right corner, chunky industrial hardware with subtle cyan power lines. Above the horizon are two or three genuinely traversable miniature planets at different depths, connected visually by delicate fungal threads. A distant warm sun cuts rim light across the rock. Deep navy space, subtle stars and soft nebula wisps provide depth. Bloom on emissive crystal cores and fungal veins is restrained; shadows and ambient fill maintain readability. This should look like a cohesive crafted game screenshot, not neon primitives on a black background.

Visual references in spirit only: the readable industrial mining fantasy of Deep Rock Galactic, spherical movement of Super Mario Galaxy and speed of arcade shooters. Do not reproduce their characters, UI, assets or exact art style. Create original identity. Prioritise intentional silhouettes, authored-looking clusters, coherent palette, depth, strong composition and feedback over photorealism. All models can be procedural low-to-mid-poly with bevels, layered surfaces and subtle material variation. Avoid random noise everywhere, excessive emissive saturation or black shadows that hide threats.

### 12.2 Palette and material system

| Element | Palette guidance | Treatment |
|---|---|---|
| Space | #080D1D / #171D36 | star depth, muted blue-violet haze |
| Basalt | #303945 / #50596B | roughness .8–.95, layered facets, subtle mineral flecks |
| Mycelite | #2AD9E7 / #97FFFF | faceted translucent-looking outer shell via opaque material + emissive inner facets; avoid expensive refraction |
| Mycelium | #833F91 / #D45BA8 | organic tapered branching tubes; pulses travel along veins |
| Hot fungi | #B74A31 / #FF9855 | waxy caps, undersides, warm accent |
| Heart | #D64A89 / #FFB6D7 | bright core, dark root cage, membrane, slow pulse |
| Industrial | #3A414A / #D3A45F | brushed dark alloy, hazard yellow details, clean labels |
| Threat warning | #FF6A40 | geometric ring, distinct shape + icon |

Use PBR standard materials or supported custom shaders, proper colour space/tone mapping, not fullbright. Distant sun key light, cool environment ambient fill, contact shadows/AO approximation on active body. One shadow-casting directional light with tight active planet shadow bounds; shadows disabled or simplified for distant bodies. Do not spawn many dynamic point lights; fake most emissive highlights with materials/decals. Local point light for heart or player weapon only if affordable. HDR/bloom if verified supported, with Low fallback. Environment should be legible on dark monitors. Use light falloff and biome palette variation consistently.

### 12.3 Required model/asset inventory

Generate meshes via code or author original glTF/GLB assets. Reuse modular components with variants; procedural asset generator scripts must be in repository. At minimum deliver:

| Category | Assets / variants | Quality criteria |
|---|---|---|
| Planet terrain | 7 generated role-specific spherical meshes, LODs | no obvious seams, real curvature, smooth playable collision |
| Rocks | 5 base silhouettes, layered basalt slab, arches/ridges | believable faceted shape, rotation/size variation, cover collision |
| Crystals | 3 deposit tiers × 3 silhouette variants, shard/pickup | tapered hex/prismatic irregular facets, glowing cracks at damage stages |
| Fungi | 3 cap families, shelf mushrooms, small ground sprouts, springcap | stem/cap undersides, coherent branching, scale variation |
| Mycelium | branching roots, ordinary veins, shield tendrils, interplanetary threads | tapered geometry, root connections, animated pulse, clear destructible nodes |
| Heart | shielded core, exposed, harvesting, harvested husk | root cage, membrane, layered luminous inner core, unmistakable landmark |
| Wildlife | all five enemy archetypes with articulated pieces/animations | distinct silhouettes, visible eyes/weakspot, readable telegraphs |
| Weapons | three first-person models, separate mining emitter | barrel/chamber/grip, moving reload parts, unique shape, emissive accents |
| Player | first-person gloves/sleeves or integrated industrial viewmodel | believable hold and muzzle origin, no clipping through aim |
| Industry | upgrade station, beacon, shuttle/ramp, launch targeting device, VANTA decal | polished bevels/panels, readable interaction lights, coherent design |
| FX | muzzle, tracer, impact, spark, dust, spore, shockwave, beam, loot streak, shield break | pooled, layered, age/scale/alpha animation, capped lifetime |
| UI | title wordmark, heart/weapon/health/shield/terminal/map icons, cursor/crosshair | cohesive original vector design, no emoji substitute |
| Sky | star field, distant sun disc/corona, subtle nebula, distant dust | depth without excessive noise; real planets separate |

Geometry guidance: active enemies ~1k–4k triangles each, viewmodel ~4k–10k, heart ~4k–8k, crystals 100–600 each, minor props instanced. No requirement to hit exact counts if performance passes. Do not generate photoreal image textures with baked inconsistent lighting. Use procedural noise, vertex colours, gradients, tiling textures and material variation. Art must be visible in game, not only produced as unused files.

### 12.4 Animation and feedback

- Weapon: idle breathe, movement sway (optional), short fire recoil, muzzle glow, reload magazine/chamber sequence matching actual duration, swap animation <0.25 s. Mining emitter extends or lights up and vibrates. Viewmodel rendered with dedicated camera/layer if needed to avoid wall clipping; never let this layer render enemies or terrain. Crosshair stays centre, visual recoil returns.
- Enemy: ground-aligned limb cycles, anticipation crouch, follow-through, procedural secondary motion, hit flash <80 ms, death collapse/dissolve into spores ~0.6–1.0 s. No ragdoll required. Death animation cannot attack or block path indefinitely.
- Heart: slow organic breath, shield arcs connect tendrils, break shatter, extraction draws bright fragments to player, harvested dry grey husk.
- Flight: speed lines only subtle and short, outgoing spore particles, distant world expands naturally, satisfying capture rumble, landing dust. Avoid motion blur by default.
- Mining: beam segmented core + soft glow, intermittent sparks on impact, radial cracks, fragments tumble along tangent plane, pickups streak with satisfying cascade. Use original particle textures or generated radial gradients. No permanent unbounded particles or geometry trails.
- Damage: brief directional red/orange wedge, shield shimmer, low-health audio heartbeat adjustable; never obscure whole view. Hit numbers and distinct sounds are fundamental. Accessibility settings disable flashes/shake without removing informational cues.
- Fungal network: thin non-colliding visual strands between worlds where composition permits, curved organic spline with slow pulse moving across edges. They are not traversable bridges; launch markers remain the interaction. Global pulse travels along graph after each harvest.

---

## 13. Audio direction and implementation

Audio is REQUIRED, not an afterthought. Original synthetic/recorded sounds, licensed assets stored locally, or procedural Web Audio rendered buffers. Design layered sound rather than one oscillator beep for every event. Use PlayCanvas audio or a dedicated Web Audio mixer integrated with lifecycle; positional sounds must reflect distance and pan in 3D. Initialise/resume audio context only after user gesture; pause/resume appropriately; do not create contexts repeatedly on restart.

| Sound group | Required cues |
|---|---|
| Ambience | deep space drone, local fungal breathing/creaks, occasional alien chirps, distant sun-like hum (stylised suit audio, not realism) |
| Music | title motif, exploration bed, threat layer, heart battle pulse, critical extraction build, success/failure stings |
| Movement | footstep variations by rock type, jump, dash thrust, launch swell, flight rush, landing impact |
| Weapons | carbine shot and mech clack, scatter boom, arc crackle, empty click, reload phases, swap |
| Mining | loop with attack/release, surface sparks, crystal fracture, final crystalline chime |
| Combat | normal hit, crit, armour deflect, kill, shield hit/break/regen, HP damage, heal, hazard warn |
| Enemies | each distinct spawn, movement, telegraph, attack, damage and death |
| Rewards/UI | pickup pitch variation, upgrade purchase, unaffordable, focus/click, objective complete |
| Hearts/escape | shield break, heart reveal/pulse, network wake bass hit, beacon start, countdown warning, shuttle arrival, launch |

Use 3–5 variations for frequent footsteps, hits, shots and pickups; slight random pitch within ±6% seeded separately from gameplay RNG. Pickup sequence can ascend notes of original short motif (no copyrighted music). Duck music around heart pulse and important cues, not all combat. Keep master peak below clipping with limiter/compression as needed. Mix so telegraphs and hit feedback are discernible above music. Cap simultaneous SFX voices ~24–32, prioritise attacks/UI/rewards over ambience. Pool spatial emitters. Stop loop when mining releases, reload finishes, pause occurs or player dies; no ghost sounds after reset. Dynamic music crossfade intensity over 1–2 s based on alarm/encounter/global tier, avoid abrupt restarts every alarm change. If procedural audio, deliver actual listenable layered music bed and distinctive sounds; no silent game or single repeated generic beep. Document sources and licensing.

---
## 14. Technical architecture — PlayCanvas standalone

### 14.1 Project setup and engine choices

Use the official PlayCanvas Engine directly as an npm dependency, TypeScript and Vite (not React wrapper or PlayCanvas Editor-only scripts). This is intentional: Claude can implement a source-controlled project and produce static releases without needing the cloud editor or manual scene assembly. It is still a real PlayCanvas game using its entities, rendering, materials, cameras, resources and input. If the owner supplies an existing Editor project, preserve it where possible and document the import/export workflow; do not silently change to another engine. This specification assumes an empty/standalone repo until inspection proves otherwise.

Official scaffolding: `npm create playcanvas@latest sporefall -- -f engine` (check current CLI help; if repository already exists, initialise in place instead). Install resolved stable engine version and pin exact versions in package.json and lockfile. Use WebGL2 baseline, optional WebGPU only if tested and feature-equivalent; no WebGPU-only release. Detect unsupported graphics early and show a readable fallback message with retry guidance. Do not use a CDN runtime or dynamic asset URLs that require network access beyond hosting. Use Vite `base: './'` and import/resolve assets relative to build base; avoid leading `/assets/` references. Ensure the entire distribution runs inside itch.io iframe with relative URLs, pointer lock after click and no cross-origin dependencies. Use actual engine APIs and installed TypeScript declarations; inspect official examples for camera projection, layers, mesh generation, instancing, audio and post processing. Avoid relying on undocumented engine internals.

**Physics decision:** kinematic custom spherical controller and lightweight analytic collision for gameplay. This is better suited than uniform-gravity rigidbodies to tiny planets, and avoids an unnecessary Ammo WASM payload. Use engine transforms, meshes and vector/quaternion math. Ammo optional only if implementation genuinely benefits (debris, etc.); if introduced, package local runtime, set global gravity appropriately, use per-body radial forces, do not allow physics and custom movement to fight over transforms. Never require physics for cosmetic debris. Use no second engine.

Suggested scripts (adjust actual command implementation to repository):

```json
{
  "scripts": {
    "dev": "vite --host 0.0.0.0",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "build": "npm run typecheck && vite build",
    "preview": "vite preview --host 0.0.0.0",
    "package:itch": "node scripts/package-itch.mjs"
  }
}
```

Use strict TypeScript (no blanket `any` or `@ts-ignore`), ESM, unit tests for pure systems, Playwright for browser integration. Install actual test dependencies and browser binaries where possible. Node version supported by current Vite; document exact version and use `.nvmrc` or engines. `npm ci` must work on clean checkout. No private API keys, tokens, cloud service setup or environment secret dependencies.

### 14.2 Suggested repository layout

```
sporefall/
  index.html
  package.json / package-lock.json / tsconfig.json / vite.config.ts
  README.md / LICENSE / THIRD_PARTY_NOTICES.md
  IMPLEMENTATION_STATUS.md / QA_REPORT.md / RELEASE_NOTES.md
  src/
    main.ts                    # boot, capability check, application creation
    app/
      GameApp.ts               # persistent application, lifecycle, state machine
      RunSession.ts            # run ownership, reset, active clock
      GameLoop.ts              # accumulator, input snapshot, fixed tick, interpolation
      SettingsStore.ts         # validated persisted preferences
      ScoreStore.ts            # versioned local results
      InputManager.ts          # capture, action mappings, focus, edge events
      EventBus.ts              # typed scoped events / unsubscribe
      ResourceScope.ts         # disposables, pooled entities, teardown
    config/
      game.ts                  # player, timing, difficulty, balance
      weapons.ts / enemies.ts / upgrades.ts / biomes.ts
    math/
      seededRandom.ts / sphere.ts / collision.ts / quaternion.ts
    world/
      BeltGenerator.ts / BeltValidator.ts / Planet.ts / TerrainSampler.ts
      PlanetMesh.ts / Placement.ts / NavigationGraph.ts
      WorldManager.ts / WorldState.ts / LaunchGraph.ts
      CollisionWorld.ts / InteractionSystem.ts / TransferController.ts
    player/
      PlayerController.ts / RadialCamera.ts / PlayerVitals.ts
      WeaponController.ts / MiningController.ts / UpgradeService.ts
      Viewmodel.ts / PlayerFeedback.ts
    combat/
      DamageSystem.ts / Hitscan.ts / ProjectileSystem.ts / HazardSystem.ts
      EnemySystem.ts / EnemyAI.ts / EnemyFactory.ts / SpawnDirector.ts
    economy/
      CurrencyLedger.ts / PickupSystem.ts / DepositSystem.ts
    objectives/
      HeartEncounter.ts / ExtractionEncounter.ts / ObjectiveTracker.ts
      TutorialDirector.ts / RunStats.ts
    art/
      MeshFactory.ts / MaterialLibrary.ts / ProceduralModels.ts
      Sky.ts / Lighting.ts / NetworkVisuals.ts / Particles.ts / Pools.ts
    audio/
      AudioManager.ts / SoundBank.ts / MusicDirector.ts / SynthAssets.ts
    ui/
      UIManager.ts / HUD.ts / Map.ts / Menus.ts / Results.ts
      DamageNumbers.ts / WorldMarkers.ts / icons.ts / styles.css
    debug/
      Diagnostics.ts / TestHooks.ts
  public/                     # local licensed/pre-generated assets if required
    assets/
  scripts/
    generate-assets.mjs       # if offline-generated assets used
    package-itch.mjs
  tests/
    unit/
    e2e/
  dist/                      # production static output (build-generated)
  release/sporefall-itch.zip  # root index.html (package-generated)
```

File names are an architectural guide, not a demand for empty classes. Co-locate simpler code where appropriate, but maintain clear separation of simulation, rendering, configuration and UI. No 5,000-line god class. Core rules testable without GPU. Rendering entities are not the authoritative economy/health state. Do not duplicate authoritative state in HUD or DOM. Prefer plain typed data records and explicit systems rather than attaching many independently ticking scripts with uncontrolled ordering. Engine is the render/input integration, not an excuse to hide gameplay state.

### 14.3 Data model and lifecycle

Representative contracts (adapt without losing semantics):

```ts
type WorldId = string;
type EntityId = string;
type GamePhase = 'boot'|'loading'|'title'|'briefing'|'playing'|'extraction'|'escape'|'victory'|'defeat'|'error';
type Overlay = 'none'|'pause'|'upgrades'|'map'|'settings'|'credits'|'howTo';
type MotionMode = 'surface'|'localAir'|'transfer'|'capture'|'recovery';
type WorldRole = 'start'|'resource'|'heart'|'extraction';
interface PlanetDefinition {
  id: WorldId; role: WorldRole; name: string; seed: number;
  center: [number, number, number]; radius: number; neighbors: WorldId[];
  // immutable terrain/anchor descriptors, biome, reserved landing areas
}
interface PlanetRunState {
  id: WorldId; alarm: number; visited: boolean; lastActiveTime: number;
  deposits: Record<EntityId, { hp: number; depleted: boolean }>;
  veins: Record<EntityId, { hp: number; destroyed: boolean }>;
  heart: null | { tendrilsDestroyed: [boolean, boolean]; harvested: boolean; encounterStatus: string };
  // persistent enemy/pickup snapshots, director budget and cooldowns
}
interface RunState {
  seed: number; generatorVersion: number; difficulty: 'easy'|'normal'|'hard';
  phase: GamePhase; overlay: Overlay; activeSeconds: number;
  currentWorldId: WorldId; motionMode: MotionMode;
  currency: number; harvestedHeartIds: Set<WorldId>;
  // health, shield, weapons, ranks, stats, world states and extraction state
}
```

One `GameApp` owns persistent PlayCanvas app/canvas/audio/settings; one `RunSession` owns entities, state, systems and subscriptions for a run. One requestAnimationFrame/engine update path. On restart, destroy or reset all run entities, pools, event listeners, timers and audio voices; dispose meshes/materials that are not shared; preserve shared immutable resources only. No repeated global input subscriptions, accumulating cameras, stale callbacks or multiple fixed-step loops. Title and escape cameras are explicitly selected; gameplay camera disabled when appropriate. A scoped event bus or explicit teardown tokens prevents callbacks to old sessions. Store last valid positions for player and enemy recovery, validate finite vectors/quaternions every debug tick. Catch critical load errors at application boundary, offer retry; don't silently swallow all errors.

### 14.4 Update order, input, and pause

Engine frame update samples DOM input and accumulates elapsed time; clamp individual frame delta to 0.10 s; fixed 1/60 step, maximum 5 catch-up steps/frame, drop excess with diagnostic counter to avoid spiral of death. Render/interpolate every frame. Input edges consumed once per tick (not each substep), mouse deltas accumulated and distributed or applied once with clear semantics; no lost click on quick tap. Use engine update API appropriately; don't add conflicting manual renderer loop. Suggested deterministic simulation order:

1. Resolve phase/overlay and input actions, early-out if paused/hidden.
2. Update player orientation/movement, ground and transfer states.
3. Update interactions, mining/fire/reload/dash; emit damage requests.
4. Update active AI and projectiles, telegraphs, hazards; emit damage requests.
5. Resolve damage, deaths, loot, player shield regen and encounter events; if lethal, defeat takes priority over same-tick non-final interactions. No new player actions once dead.
6. Update pickups/currency, director, objectives, tutorial and run clock. Handle queued spawns after iteration to avoid mutating collections in place.
7. Render transforms, VFX/audio event consumption, camera, UI snapshot (HUD value updates ~10–30 Hz except aiming/markers). Interpolate visuals only, not authoritative hits.

Menus stop active simulation, cooldowns, AI, encounter timers, local decay and scoring time. On hidden-tab/blur, reset accumulator, clear input, pause immediately, suspend or attenuate audio. Do not simulate time debt upon resume. Cosmetic menu animation uses real time independent from run. Mouse/pointer lock via browser API or official wrapper, request only on trusted user gesture. Handle pointerlockchange and pointerlockerror; require explicit Resume when lost. Prevent default context menu while playing so RMB mines. Escape is browser-owned first; listen to lock change and avoid fighting the browser. For automated tests support controlled synthetic inputs via isolated debug hooks; do not fake production pointer-lock success.

### 14.5 Collision and spatial queries

Maintain per-planet spatial hash / direction-cell map for solid props, hit targets, pickups and enemy separation; use local nearby lists for broadphase. Use math-based ray sphere/capsule/OBB intersections, and terrain hit via ray marching or bracketed radial-height root search over relevant range (bounded steps, refine to <0.1 m). For rays originating outside planet, early-out via bounding sphere; near surface ensure no tunnelling through short ridges. For character motion, use swept sphere/capsule approximation against solid shapes with sliding and radial terrain clearance; test high speeds, steep slopes, seams, poles and start-overlap resolution. Use no physics component that contradicts analytic position. Projectiles swept from previous to next position; never rely on frame-overlap alone. Enemy movement surface sampler and nav anchors use same terrain as render. World-space meters everywhere, no changing coordinate scale per planet. Planets small enough (belt within ~600 m) to avoid precision issues; no floating origin required unless testing proves otherwise. Camera far clip ~1200 m or appropriate for distant sky handling. Sky drawn with dedicated background pass or far dome, not collision geometry. Ensure viewmodel and transparent effects do not intercept gameplay raycasts.

### 14.6 Performance and quality budgets

Aim for stable 60 fps at 1920×1080 Medium on a typical desktop with a midrange GPU; 30 fps minimum at 1280×720 Low on a modest laptop (hardware-dependent targets, report actual measurements and device). Initial compressed download target <=25 MB, ideal <=15 MB; if exceeded, justify actual size and optimise. No runtime external downloads. Keep time-to-title under ~5 s on a reasonable desktop after download, and avoid expensive synchronous generation on Start; chunk generation/preload or use worker for pure mesh/seed data if needed. Startup progress shown honestly. Use engine asset loading/mesh creation correctly, avoid generating GPU resources from worker.

| Budget | Target / policy |
|---|---|
| Active enemies | max 24 total, normally 6–18 |
| Active enemy projectiles | 64; reserve scripted fairness, expire old off-world shots |
| FX particles | ~700 Medium / 250 Low, pooled, prioritise combat |
| Floating numbers | 64 pooled, aggregate hits |
| Pickups | 120 active, merge denominations instead of losing currency |
| Visible draw calls | aim <250 Medium in busy scene, profile actual |
| Visible triangles | aim <250k Medium, use LODs/instancing |
| Shadows | one key light; near-body only; Low simplified blob shadows |
| Render scale | High 1.0, Medium .85–1.0, Low .65–.75; cap devicePixelRatio e.g. 1.5 |
| Post FX | restrained bloom optional High/Medium; Low no expensive post |

Keep only active body and destination gameplay detail loaded; all other planet meshes visible with simplified LOD and landmark silhouettes. Instancing for repeated rocks, mushrooms, sprouts, distant stars; batch static meshes by material when sensible, verify actual engine support. Do not make hundreds of individual DOM elements for every particle; pool billboards/mesh particles. Cache vector/quaternion temporaries in hot loops; avoid allocations per AI tick or repeated array scans. Stagger AI nav updates and offscreen decisions, use spatial hash. Avoid garbage spikes by object pools. No per-frame texture generation. Resize canvas and projection correctly; handle device pixel ratio and visibility. Quality switches update resources safely or defer expensive rebuild to menu; do not reset run. Measure FPS, frame ms, draw calls and memory proxy in diagnostics. Do not claim performance budgets met if test environment cannot measure them.

### 14.7 Persistence and safety

Use `localStorage` versioned keys `sporefall.settings.v1`, `sporefall.scores.v1`, `sporefall.tutorial.v1`. Validate parsed values/ranges and migrate or fall back to defaults. Storage unavailable (private iframe/quota) must not break game; show optional small warning for scores not saved. No personal data, no network analytics, no save in-progress requirement. No storing entire planet mesh or frequent writes each frame. Use textContent for seed/user-provided strings; validate seed as uint32 or short string hashed deterministically, bound length. Seed display reproducible. Clipboard failures use selectable text. No remote eval or downloaded scripts. Provide credits/license UI and file, record original procedural assets as such. If no external art/audio used, still credit PlayCanvas and dependency licenses as required. No false claim of license clearance beyond verified sources.

---

## 15. Production milestones (internal gates, not deliverable stopping points)

Work sequentially enough to catch foundational failures, but **complete all milestones before handover**. Each milestone must leave a working branch, tests and evidence. Tune values with playtests rather than treating every number as sacred. Any deviations from feature requirements must be disclosed.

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

If work is split into separate Claude sessions, start each session by reading this file, `IMPLEMENTATION_STATUS.md`, latest test output and git diff; resume first unfinished gate. Do not rewrite functioning systems merely because a new session starts. Use issue checklist per milestone and record tests by name, run command and result. Mark partial evidence accurately. Do not move on from a critical movement or objective bug until fixed.

---

## 16. QA — mandatory release acceptance criteria

### 16.1 Automated tests (minimum)

Use deterministic pure-system tests and browser integration. Cover actual implementation, not mocked functions returning desired values. Unit tests should include boundary conditions and no duplicate events. Suggested test matrix:

| ID | Test | Pass condition |
|---|---|---|
| U01 | PRNG/seed | Same seed/version reproduces centres, roles, anchors, deposits and graph; different seeds vary layout |
| U02 | 100+ generated seeds | All graph nodes connected, exactly three heart worlds, one terminal, landing safe, routes and required resources valid, bounded retries |
| U03 | Geometry | Terrain radius/normal finite, no poles/seams divergence, anchors outside blockers, ray/collision accuracy |
| U04 | Radial orientation | Transport through full loop, both poles, antiparallel vector and near-vertical pitch; finite orthonormal basis, no unintended snap |
| U05 | Movement | Jump buffer/coyote, speed clamp, diagonal normalisation, dash cooldown, landing, slope constraints, fixed-step consistency |
| U06 | Transfer | Correct target despite nearby planet, safe final position, no repeated trigger, invalid route cancels, recovery works |
| U07 | Hit/damage | Nearest hit wins, terrain occludes, crit/armour maths, shield before HP, death once, projectile sweep, no friendly duplicate |
| U08 | Weapons | Auto/semi-auto rate, reload interruption, ammo capacity, switching, falloff, arc unique targets, scatter deterministic |
| U09 | Mining/reward | Exact denomination sum, one depletion event, refinery rank affects future only, pickup magnet credit once, cap merges |
| U10 | Economy/upgrades | Every rank/cost/stat effect, affordability, cap, repair, repeated purchase atomic, no negative balances |
| U11 | Director | Alarm clamp/decay, tier monotonic, spawn costs/caps, wave reservation, quiet periods, frozen offworld/paused |
| U12 | Encounters | Both tendrils required, wave progress, abort/retry no duplicate rewards, channel interruption, exactly one harvest per world, all six heart orders |
| U13 | Extraction | Activates only after 3 hearts, countdown duration by difficulty, boarding only after timer, damage interruption, victory vs defeat precedence |
| U14 | Stats/scoring | Correct active clock, scoring formula, accuracy denominator, no debug scores, retry resets run |
| U15 | Persistence | Corrupt JSON, out-of-range settings, disabled storage, migrations, score sorting and max history |
| U16 | Lifecycle | Dispose subscriptions and run resources, no stale callbacks, phase/overlay guards, key reset on blur |

### 16.2 Browser/end-to-end tests

Provide Playwright tests running built/preview game, not just a blank scaffold. Use `window.__SPOREFALL_TEST__` or equivalent only in explicit test mode; expose read-only snapshots and controlled scenario setup/input injection, guarded by compile-time dev/test flag. Production build must not expose debug cheats. Real input tests where browser supports pointer lock; do not bypass all inputs and call internal win methods as the only proof. Simulated tests may accelerate time or initialise scenario, but must run actual game logic. E2E screenshot capture must correspond to actual game state. Check browser console errors, unhandled rejections, asset 404s and network requests.

| ID | Scenario | Pass condition |
|---|---|---|
| E01 | Load production URL | Title, actual 3D scene, Start, Settings, How to Play, Credits visible, no 404/error |
| E02 | New contract | Select difficulty/seed, briefing/skips, HUD, actual input capture; spawn safe and look/move responsive |
| E03 | Mine/fire/reload | Real target hit, deposit disappears, currency increments, damage numbers, enemies can die, magazine reload works |
| E04 | Upgrade terminal | Open actual menu in range, simulation frozen, purchase actual stat change, unaffordable/max options disabled, resume works |
| E05 | Transfer | Launch actual flight, visible destination grows, no scene reload, land on correct world; go back, old deposit remains depleted |
| E06 | Map | Seven named nodes and connections, select heart, next pad guidance, pause semantics |
| E07 | Heart encounter | Cut tendrils, start waves, defeat required enemies, channel, global tier increases, return to prior world shows changed network |
| E08 | Complete run | Three distinct hearts via actual encounter logic; extraction holdout; shuttle board; cinematic; victory/results; next run |
| E09 | Defeat/retry | Lethal damage leads to defeat, UI usable, same-seed restart resets world and vitals |
| E10 | Focus and menus | Pointer unlock/blur pauses; no firing in menus; held keys clear; resume no time jump; audio loops stop |
| E11 | Settings | Apply/persist actual FOV, sensitivity, audio mute, reduced motion, quality; survives reload; reset defaults |
| E12 | Repeated restarts | 10 restart/menu cycles; no listener/scene count growth beyond retained pools; no ghost sounds or duplicate spawns |
| E13 | Viewport | 1280×720, 1920×1080 and small desktop; no clipped controls, unreadable overlaps or broken resize; mobile guidance |
| E14 | Production packaging | Load from nested static path and itch-like iframe, no absolute asset paths, all local assets, click-to-lock works where allowed |
| E15 | Failure recovery | Simulate optional asset/storage failure, unsupported graphics or lock denial; clear guidance, no black screen |

### 16.3 Manual gameplay and visual QA

A release is not accepted solely because tests are green. Perform a normal-difficulty end-to-end playthrough with genuine movement and aiming if environment permits; also play a death/retry, an Easy and a Hard sample, revisit worlds, try all weapons, and attempt all interactions. If actual human-style playtesting is unavailable, report that exact limitation and distinguish scripted test coverage from human verification. Do not fabricate playtest times or claim jam-winning quality as measured fact.

Capture at least these real screenshots in `qa/screenshots/`:

1. Title screen with actual orbital backdrop.
2. First-person on Safehaven showing curvature, crystal, weapon and nearby planets.
3. Mining impact/loot pickup.
4. Mixed wildlife combat with damage numbers and readable UI.
5. Mid-flight with destination and previous world visible.
6. Heart arena exposed/core interaction, ideally global pulse.
7. Upgrade menu and belt map.
8. Critical extraction combat and shuttle.
9. Victory results and defeat results.

Visual checklist: no programmer primitives or text placeholders; art is coherent across all worlds; silhouettes readable at gameplay distance; curvature unmistakable; HUD legible; weapon doesn't cover aim; no excessive bloom; telegraphs readable amid particles; menus feel intentionally designed; transitions complete; no sudden flips, ground clipping or UI jitter. Verify positional sound, music progression, muted play, no clipping or ghost loops. Try adversarial inputs: shoot/mine/reload simultaneously, spam purchase/interact, dash while launching, move against steep prop, toggle menus midflight, hold keys across death, change viewport on pause, refresh during results, abort heart and retry, mine everything then revisit, arrive at extraction before 3 hearts. Fix exploits and softlocks.

### 16.4 Balance passes (required)

Instrument run-local counters (debug only, no telemetry) for elapsed times per phase, currency earned/spent, damage per encounter, deaths, active enemy count, time-to-first-upgrade/transfer, hearts per minute and FPS. Use these to tune config. Target normal play 12–20 minutes, not enforced by timer. Check first heart with only starting weapon and one upgrade; late heart with typical 4–6 upgrades; an economy-focused build should be viable but not mandatory. Minimize dead time, make each heart escalation meaningful, keep last holdout tense without unavoidable spam. Reduce spawn cadence before nerfing player mobility if overwhelm occurs. If first minutes are slow, improve deposit/launch visibility and enemy arrival, not add text walls. No mandatory grinding or hidden costs. Report observed results and remaining uncertainty, not fabricated statistics.

### 16.5 Hard release blockers

Do not label release complete if any of these remain: game fails to start; controls cannot be used in supported browser; radial movement or transfer breaks normal route; unreachable required heart/extraction; rewards duplicated or progress lost unexpectedly on revisit; no victory/defeat/restart; missing mandatory enemy/weapon/upgrade/encounter; UI button without action; absent core SFX/visual feedback; runtime asset errors that affect gameplay; unbounded enemy/particle/resource growth; incomplete production ZIP; unlicensed required assets; known reproducible crash or softlock. If blocked by environment, provide honest status, reproduction and concrete next actions. An agent's declaration of completion is not evidence.

---

## 17. Release packaging and handover

### 17.1 Production distribution

1. Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` (or documented equivalent). Save output summary. Check `dist/index.html` and all assets exist.
2. Serve `dist` using preview or static HTTP server; test from nested base path and iframe. Do not open file:// as validation of web app; modules may require HTTP. Check network panel or test logs for 404 and external runtime requests. Verify WebGL2 capabilities and pointer lock after click.
3. Build `release/sporefall-itch.zip` with `index.html` and static asset paths at **ZIP root**, not `dist/index.html` inside folder. Use deterministic Node script/zip library or platform command with checked output; verify archive listing and extract into temp static server for smoke test. Include credits/license as appropriate; exclude source, node_modules, test screenshots, debug logs, secrets and .git from runtime ZIP. Source remains in repo or separate source ZIP if requested.
4. Write README with requirements, installation, launch/build/test/package commands, controls, gameplay overview, supported browsers, accessibility, seed/replay, implementation architecture, asset sources, known issues and exact build version. `QA_REPORT.md` records tests, screenshots, actual hardware/browser, timing/FPS if measured, failures and retest status. `RELEASE_NOTES.md` summarises finished features and known limitations.
5. Provide game ZIP and source repository or source archive, with final launch steps. No manual scene import or asset downloads needed. Game is ready for owner to upload to itch.io as HTML game. If environment permits and owner requests deployment separately, use actual upload workflow; never imply deployment has occurred otherwise.

### 17.2 Itch.io listing (ready-to-copy draft)

**Title:** SPOREFALL

**Tagline:** Mine the worlds. Wake the organism. Escape the belt.

**Description:** A routine mining contract takes you into a belt of miniature alien planets. Harvest luminous Mycelite, fight off increasingly hostile wildlife and launch yourself across space to recover three valuable cores. But the planets aren't independent. Something connects them, and every core you take makes it more determined to stop you. Upgrade your suit, choose your route and survive long enough to escape.

**Features:** Seven real miniature worlds with spherical gravity; seamless interplanetary leaps; three industrial weapons; a mining and upgrade economy; five alien enemy archetypes; a living fungal network that escalates as you harvest hearts; a complete replayable 12–20 minute contract (adjust claimed time to measured playtests before publishing).

**Controls:** WASD, mouse, LMB shoot, RMB mine, Space jump, Shift sprint, Q dash, E interact/transfer, R reload, Tab map, Esc pause. Desktop mouse/keyboard recommended. Include actual final controls if changed.

**Upload:** HTML game; upload ZIP, mark as playable in browser; use 1280×720 or responsive 16:9 embed with fullscreen allowed; test embedded build and fullscreen in itch before public release. Use actual gameplay screenshots and original title art, not fake concept renders. Add accurate credits and jam AI disclosure per actual jam rules if applicable (owner to verify specific current jam rules). No claim of jam compliance until checked.

### 17.3 Final completion checklist for Claude

- [ ] Actual PlayCanvas Engine implementation, source controlled, reproducible dependencies.
- [ ] Complete title, loading, start/briefing, settings, controls, credits and pause UX.
- [ ] Fast radial FPS controller, camera, jump, sprint, dash and collision.
- [ ] Seven seeded worlds, valid graph, actual seamless transfers, tactical map and persistent run state.
- [ ] Mining, visual damage stages, pickups, currency, all three weapons, reload and switching.
- [ ] All five enemy species, telegraphs, damage/health, environmental combat and capped director.
- [ ] Local alarm and permanent network hostility with gameplay and visual/audio responses.
- [ ] Every upgrade and difficulty, actual purchases and stats.
- [ ] Three distinct heart encounters, all orders, narrative reveal, extraction holdout and shuttle escape.
- [ ] Victory, defeat, scoring, replay and saved settings, no debug scores.
- [ ] Coherent final art, models, particles, HUD, original/licensed audio and music, accessibility.
- [ ] Unit and browser tests, actual screenshots, balance and performance review, no known hard release blockers.
- [ ] Verified build and itch-ready ZIP, README, QA report, credits and release notes.

**Only call the product finished when the above items are verified.** If something is impossible in your execution environment, name the blocker, provide the maximum working deliverable and leave it clearly marked incomplete rather than inventing evidence.

---

## 18. Engine documentation references (verify at implementation time)

These are official documentation references for the chosen PlayCanvas workflow, checked while preparing this specification. They guide implementation; the game design and numerical values above are original project decisions, not claims made by the engine documentation. Use installed version's declarations and current docs for exact API signatures.

- Standalone Engine: https://developer.playcanvas.com/user-manual/engine/standalone/
- Official create-playcanvas setup: https://developer.playcanvas.com/user-manual/getting-started/start-with-create-playcanvas/
- Engine overview and manual: https://developer.playcanvas.com/user-manual/engine/
- Assets and loading: https://developer.playcanvas.com/user-manual/assets/
- Physics basics (if optional Ammo added): https://developer.playcanvas.com/user-manual/physics/physics-basics/
- Audio setup: https://developer.playcanvas.com/user-manual/audio/getting-started/
- Publishing static builds: https://developer.playcanvas.com/user-manual/publishing/

---

## 19. First prompt to paste into Claude alongside this file

> Read `SPOREFALL_Complete_PlayCanvas_Claude_Handover.md` in full. Treat it as the product specification and implementation contract. Build the entire game in PlayCanvas Engine standalone with TypeScript and Vite, directly in this repository. Inspect the existing project first. Implement all milestones and acceptance criteria, including original or properly licensed game assets, visual/audio polish, the full three-heart run, extraction and victory/defeat/replay, settings, tests and itch.io packaging. Do not stop at a prototype or only produce a plan. Make reasonable implementation decisions autonomously; maintain `IMPLEMENTATION_STATUS.md` and actual test evidence as you work. Run and inspect the game, fix issues, then deliver the verified production build and `sporefall-itch.zip`, complete source, QA report, credits and clear launch instructions. If a real blocker prevents completion, state it accurately and preserve the working implementation; do not claim completion without evidence.

**End of specification.**
