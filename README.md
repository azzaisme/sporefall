# SPOREFALL · 0.45.1

[itch.io page art, copy and theme](docs/itch-page/SETUP.txt)

[Cinematic and creature art changes, frame comparisons and verification](docs/sporefall-visuals/README.md)

A WebGL 2 game built with standalone PlayCanvas 2.24.4, TypeScript and Vite. Play with a mouse and keyboard on desktop or hold your phone sideways for touch controls. Enable hardware acceleration.

[Presentation checks and matched gameplay captures](PRESENTATION.md)

## Oddities and collectibles

Supply stations sell ten new tools under **Oddities**. Every purchase equips the tool immediately. Use the wheel, Swap or Y to cycle through everything you own. Keys 1–5 still select the original five. Keys 6–0 select the pairs below. Press a key again to swap to its partner. If you own just one of the pair, that key selects it.

| Key | First tool | Partner |
| --- | --- | --- |
| 6 | **Skipjack** cuts out and back. Strafe to catch another bug on the return. | **Second Hand** leaves a ticking clock. Kill its host early and the remaining echoes seek a new one. |
| 7 | **Snow Day** chills a creature. A second hit shatters the ice and hits the pack. | **Blood Orange** drains shield energy from a single target. Hold fire and stay close. |
| 8 | **Pit Band** plants a singing flower that fires six notes at nearby enemies. | **Trip Stitch** strings a live wire between two pins. Place them on opposite sides of a path. |
| 9 | **Jam Jar** leaves a sticky trap. Give it a moment to arm, then lure the pack past it. | **Glowbug Hotel** sends a swarm after creatures in view. The bugs split up when they have a choice. |
| 0 | **Backchat** blasts a wide cone and sends incoming spores home. | **Puff Parade** inflates a creature. Pop it with a second shot before the balloon deflates. |

Visit **Tune** at a station to browse owned tools. Each has one signature upgrade costing 60 Mycelite for this contract. For example, Pit Band gets a second flower, Trip Stitch gains pulsing solo pins, and Blood Orange restores health once your shield fills.

Each world holds one floating diamond. Cycle the route guide with **F** or **Route** to find it outside combat. Walk into the diamond to collect it. The six kinds of parts change cooldowns, reloads, power, capacity, opening shots or dash recovery. Fit one per tool for free in **Tune**. Tap the same part again to remove it. The same part can be used on multiple tools. Find its twin on another world for a 50% stronger effect. The station lists worlds you still need to visit.

Parts and fitting choices stay in this browser across contracts. Purchases and signature upgrades reset with the run. Clearing site data clears the collection.


## Three new worlds

Open the belt map with Tab and select a destination. The springcap shows the next flight. You can take these detours in any order, leave mid-fight or go straight for the three hearts.

| World | Flights from | Native enemy | Guardian | Reward until the next run |
| --- | --- | --- | --- | --- |
| Rimefall | Glass Reef or Brine Shelf | Rimewings circle and fire paired spores | Whiteout freezes marked ground. Watch for three patches at once after half health. | +20 maximum shield and a full recharge |
| Honeydeep | Cinder Bloom or Scoria | Stingbuds bite and leave toxic pools | Queen Vesper calls a brood and spreads a wider fan of spores as her health falls. | A gravity grenade every 12 seconds |
| Ossuary | The Graft or Brine Shelf | Rattlebacks send a shockwave out on landing | The Sexton tears a line through the floor. Sidestep the teeth and jump the twin waves. | 25% shorter dash cooldown |

Defeat the native pack to draw out the guardian. Strike a gold crown during a warning to interrupt the cast, then hit the exposed core. If both crowns survive to half health, they absorb 75% of body damage until one breaks or the first enraged cast ends. Each guardian pays 90 Mycelite once per contract. Cleared worlds show their bonuses on the map.

[See all three encounters](evidence/release40/outer.jpg) · [Level layout and checks](OUTER-BELT.md)

## Gravity and the new defenders

Press **G**, **D-pad up** or **Rift** to throw a gravity grenade. It draws nearby creatures together, catches hostile spores and collapses in a damaging pulse. A charge returns every 16 seconds, up to two. Bosses hold their ground.

The station sells two new weapons. **Thorn Choir** costs 80 Mycelite. Land three hits on a creature with less than two seconds between hits to make it burst and hurt its neighbours. **Rift Loom** costs 105 Mycelite. Each hit creates a smaller gravity well. Select them with **4** and **5** or cycle through your purchases with Swap, Y or the wheel.

Look for an orange crown when roots circle your feet. Move clear, jump or interrupt the **Rootcaller** before the ground erupts. A cyan tether means a **Veilkeeper** is protecting that creature. Break a plate on the keeper to sever the link.

Safehaven’s first fight and Easy keep their existing groups. On Normal and Hard, first landings on the five main islands add one and two defenders respectively. The scripted heart and extraction waves field 50 enemies on Easy, 55 on Normal and 67 on Hard, excluding ambient encounters, summons and the optional bypass wave. The next wave at a heart takes 2.35, 1.72 or 1.32 seconds to arrive once the previous group falls.

[Gravity sequence](evidence/release39/gravity.jpg) · [Station purchases in first person](evidence/release39/equipment.jpg). Run `node rift-check.mjs` with BASE set to the development server to exercise the attacks and counters in Chromium.

### Balance checks

Chromium runs with seed `VANTA-07`, heart order 3 → 4 → 5 and the Cut ending use fixed simulation steps and automated aiming. The Hard test with the starting carbine alone fell at the third heart. Adding gravity grenades took it to 34 of 47 at the lift. Spending 350 earned Mycelite at Last Light on damage, cycling, reload, armour, shields and repairs took it to 47 of 47. The current `node matrix.mjs` checks that upgraded route on Hard, the unupgraded grenade route on Normal and all six heart orders on Easy. The earlier failures are observations from development, not required outcomes. A successful automated run cannot establish human win rates.

## Safehaven field guide

On a fresh profile, **Start contract → Begin descent** includes a [four-step tutorial](evidence/release37/tutorial.jpg). Break a deposit, clear both Skitters, buy an upgrade and use the launch pad. The guide uses your normal inventory, rewards and difficulty. A repair does not count as an upgrade. Use Route or the belt map to override the automatic trail.

**Skip tutorial** is available in the briefing and pause menu. Leaving on the springcap also ends the guide. Returning players can choose **Play tutorial** or **Replay tutorial** at the next briefing. The choice is saved in this browser. To see the guide, keep Hints on and Hide HUD off.

Run `node tutorial-check.mjs` against a local dev server on port 5182 (or set BASE). The check uses real game logic and fixed simulation steps, with automated aiming and walking. It saves six screenshots to `release/tutorial`.

## Controls and OpenGame checks

**P** pauses and **H** hides the HUD. Both can be reassigned under Settings → Keyboard controls. Escape remains available. Hidden HUD mode removes the crosshair, subtitles and prompts during play. Press H again to bring them back.

On a standard browser gamepad, use the D-pad to navigate, A to select and B to go back. Start begins the descent or pauses a run. Move with the left stick and aim with the right. Click them to sprint or scan. A jumps, B slides or slams, X reloads and Y swaps. Use LT to mine and RT to fire, LB to dash and RB to interact. View opens the map and D-pad down toggles the HUD. Disconnecting the active controller pauses play. Some browsers need a click or key press before sound can play.

[OpenGame setup, audit scope and evidence](OPENGAME.md)

## Crystal mining

Aim at a single prism to damage just that crystal. Hold the beam over a gap to continue along the seam. The small number shows the remaining strength of the core or side crystal, and the bar tracks the whole deposit for clean cuts. A slide or clean cut can still smash the entire cluster.

Blue pickups bounce on the local surface before flying to you within magnet range. The archive and contract credit a deposit once, when the last crystal breaks. Reduced motion suppresses dust, twinkles and pickup trails.

## Living crust

The twelve worlds share an indexed ground mesh design. The close mesh has 43,490 vertices and 86,976 triangles, with a lighter mesh during approach and the existing orbital proxy beyond it. Raised, chipped shelves use shared instanced meshes. Collision, loot and encounter placement still use the simulation surface.

[Raised mycelium](evidence/release35/mycelium.jpg) follows the stone, boulders and shelf tops on all twelve worlds. Branching cords keep their volume at a distance. Up close, braided fibres grow around hollow cups and layered brackets. Fine strands and rims glow even with bloom off. The shader approximates subsurface scattering with wrapped diffuse lighting and coloured transmission based on local tissue thickness.

Mycelite bends the scene through bevelled faces. High and Ultra High separate the colour channels. The screen-space effect uses the environment probe where the scene grab has no background.

## Living canopies

All twelve worlds use the new curved caps, pleated gills, fluted stalks and hanging veil filaments. Thin margins let light through, with stronger colour where the tissue is thicker. Reduced motion stops the strands swaying. To inspect the five variants, follow the [PlayCanvas showcase instructions](VISUAL-OVERHAUL.md). The QA camera is only available in development builds.

## Last Light transmissions and patrols

Each heart opens a 6.6 second view into Last Light, in harvest order. Press Space, Enter or click to skip. On touch, tap Skip. Disable Story scenes to keep playing through Pip’s report. Reduced motion holds the camera still.

Take the outside links from Glass Reef or The Graft to Brine Shelf. Interrupt the mint pipes before a Choirmouth heals a neighbour. From Cinder Bloom or Marrow Knot, visit Scoria and jump the Bellback’s ground wave. Each first patrol pays 60 Mycelite. Both routes are optional. After the first heart, Contractor and Extinction shorten the gaps between waves and introduce these strains on the main route. Surveyor keeps the original story encounters.

## Launch

Use Node 24.22 or later. Run `npm ci` and `npm run dev`, then open the printed local URL. Select Start Contract, choose Surveyor for a gentler first flight, and click Begin Descent. The first contract after loading the page opens with a ten-second cinematic. Press Space, Enter or click to skip, or tap Skip on mobile. Your mission clock starts at landing. First-time players land on VANTA-07. Later contracts generate a belt automatically. Retry and Restart keep the current map and skip the cinematic. Settings, best scores per difficulty and five results are stored on this device when storage is available.

## Planetshine and crystal mining

Look to the [far left over Safehaven](evidence/release29/eclipse.jpg), then turn left to see the [full planet](evidence/release29/planet.jpg). High and Ultra High trace a second layer of moving clouds above the lower deck. Upper banks cast shadows, with sunlight catching their raised edges. The seed sets its size, position, tilt, cloud patterns and colour. Retry keeps the same sky. The planet casts a soft green light on surfaces facing it.

Watch the light inside the [crystal faces](evidence/release29/mining.jpg) as you mine. [Glowing cracks](evidence/release27/chip.jpg) spread with damage. The [final break](evidence/release27/burst.jpg) sends out a ring of light and a spray of glinting fragments. Reduced motion turns off the moving clouds, pulse, ring and flying shards.

## Clean cuts and route guidance

For a [clean cut](evidence/release22/precision.jpg), keep the mining beam on a crystal. Tap left mouse as the white mark crosses the gold band. The crystal splits and you immediately gain four bonus Mycelite and up to eight shield. Each crystal gives you one try. If you miss, keep mining for the usual payout.

A [clean cut near enemies](evidence/release23/burst.jpg) also causes an armour burst. Watch for the gold prompt. Each vulnerable enemy within 6 m and in direct sight of the crystal takes 18 damage, loses an intact shoulder plate if it has one, and staggers. The Nodekeeper, emerging enemies and enemies already in a leap or charge resist the burst. Rocks and mushroom trunks block it.

Press F for a [nine-second trail](evidence/release22/route.jpg). Tap again to cycle through nearby objectives, launch pads, stations and ore. Select a destination on the Tab map to get directions to the launch pad on each leg of the trip.

## Last Light is calling

Last Light is eleven days overdue. Vanta has taken 47 people off payroll and sent you to collect fungal hearts. Pip still has an alarm set for Mara’s morning shift. [Read the orders](evidence/release30/brief.jpg).

Take the hearts in any order. The first brings the galley intercom back, the second powers the medical monitors and the last locates the cradle. The belt map tracks the search. Open the radio log for a record of what each heart powered.

At the [winch](evidence/release30/winch.jpg), the roots that kept everyone breathing have grown through the cable. The crew have switched to suit air. Cutting the main stem kills the colony. A bypass keeps it alive and takes up to twelve seconds longer. You can step away and return after fixing the relays. Either way, defend the cradle until all 47 people are aboard, then hold Interact at the beacon to board yourself.

Pip has 26 recorded lines covering the mission, movement, combat, retries and outcomes. Use Settings → Voice or Subtitles independently. Escape → Radio log shows the current run's transmissions. Mission updates take priority over banter.

## Crew archive

Glass Reef and Cinder Bloom each have a side job. Check the belt map or springcap to see what to recover. Each job pays 35 Mycelite and saves a crew letter in this browser. It also restores one winch relay for the current run, cutting four seconds from a bypass. [Restore both](evidence/release30/linked.jpg) to skip the extra wave. Previously collected letters stay in the archive. Restoring the hardware takes a fresh visit each run. Find the pair on a belt, then start a new contract for another pair. The six letters are available from the pause menu’s radio log and the title screen after the first recovery. The archive also keeps a message from the crew for each rescue ending you reach.

![Glass Reef archive](evidence/release21/letters.jpg)

## Movement

Tap C to slide in your direction of travel. A fast slide bursts crystals on contact. Steer with the movement keys. Jump during a slide or dash to carry speed into a vault. Tap C in the air to plunge. The impact reaches 4.5 m, damages enemies in sight and staggers ordinary enemies outside their active leaps or charges. Tap Space just before touchdown or within 0.26 seconds afterwards to spring back up. Slides recharge in 1.12 seconds and slams in 2.6 seconds.

## Pick your first heart

Open the belt map with Tab before launching. Follow each glowing pink link out from the core to find its tendril. Destroy both, clear the waves, then hold Interact until the ring closes. Powers stack until the run ends.

| Heart | Permanent for this run |
| --- | --- |
| The Graft | Restore 4 shield on a rewarded kill. A good first stop if crowds wear you down. |
| Violet Lung | Dash a second time in the air while the first dash recharges. Land to reset the extra dash. |
| Marrow Knot | Rewarded kills deal 24 damage to nearby enemies in sight within 5 m. These bursts cannot trigger more bursts. |

In Settings → Keyboard controls, reassign movement, jump, sprint, interact, reload, slide/slam or dash. Choosing an occupied key swaps the two actions. Escape cancels the change. The guide below uses defaults.

## Breakable armour

Each species has two shoulder plates. Aim at a plate to see its remaining strength next to the creature's name. Repeated hits open teal cracks and knock the plate loose. Hit the bright teal spot underneath for **2.25× base damage**. This replaces the ordinary damage multiplier for that hit, including the Bulwark's frontal protection. Body hits still follow the species rules below.

The first plate also gives way by 72% health and both are gone by 38% health if the enemy survives. Damage to either side persists until death. Reduced motion hides airborne pieces while keeping the exposed spots and the damage bonus.

See [intact armour](evidence/armoured.jpg), [the break](evidence/shedding.jpg) and [the exposed spot](evidence/weakspot.jpg). With Vite running, use `node armour.mjs` or `REDUCED=1 node armour.mjs` to check all five species. `node armour-clip.mjs` captures the staged Bulwark sequence in release/armour.

## Wildlife and weaknesses

| Enemy | Read the attack | Exploit the opening |
| --- | --- | --- |
| Skitter | Packs split to either side, bite, then retreat. | Hit the open jaws during the wind-up for double damage. |
| Sporeling | Circles outside melee range and fires three times, leading your movement on the third shot. | Hit the glowing cap during the wind-up or volley to deal double damage and cancel the remaining shots. |
| Leaper | A pink circle marks its landing zone. Move out before it lands. | Hit it in flight to cancel the slam and expose it on landing. |
| Bulwark | Orange lines mark the charge. Sidestep or lead it into a rock. | Its front takes 45% damage. Flank it or punish a miss for 160% damage. |
| Nodekeeper | Jump the ring, dodge the fan and clear its summons. After the first cycle, it favours waves up close and fans at range. Below half health it sends two rings and seven projectiles on their respective turns. | Break either gold crown to interrupt a cast, inflict damage equal to 13% of maximum health and open its core for 1.8 seconds. Hit the gold core after each cast for 185% damage. The opening shortens from 1.55 to 1.15 seconds below half health. |

Open **How to play → Wildlife and weaknesses** from the title or pause menu. Use `node wildlife.mjs` with Vite running to check the five encounters.

## Crystal damage

Hold RMB on the crystal in front of you at Safehaven. Cracks grow on the facets and pairs of tips snap off at 80%, 60%, 40% and 20% remaining integrity. The last hit sends the rest of the deposit tumbling. Dash through it with Q for an instant break. The pieces are visual effects. Collectible drops still move toward you and the payout appears on the right.

A pale strip on the target bar shows recent damage. Incoming hits show their direction and amount in blue for shields or red for health. Shield depletion also triggers a written warning. Settings lets you turn off damage numbers or suppress flying fragments with Reduced motion.

Run `node gems.mjs` and `REDUCED=1 node gems.mjs` against the dev server to check both modes. `node mining-clip.mjs` captures a sequence of stills in release/clip.

## Combat feedback

A white hit marker confirms contact, gold highlights weak spots and a wider gold cross confirms a defeat. The Scatter Drill combines hits on each creature into one damage number. Defeated enemies stop blocking shots immediately. Their shells collapse and shed glowing spores as the loot becomes available.

The music crossfades between exploration, flight, combat and rescue. Each scene has a 32-second instrumental loop. The mix dips under Pip’s radio dialogue. Use Effects to adjust combat volume independently of music. Reduced motion suppresses bright contact pulses and flying shell pieces and softens the collapse.

Run `node combat.mjs` with the dev server active for the opening hit, defeat and cleanup test. Use `REDUCED=1 node combat.mjs` to check the reduced-motion variant.

## Counter timing

Dash into a spore to return it to its caster for 36 damage and refresh the dash. The cyan return can hit cover. Dashing away avoids the attack without sending it back.

Watch the orange warning bar above a winding-up enemy. When it turns cyan, dash into the attacker with Q. Contact in the last 0.32 seconds interrupts the attack, restores up to 12 shield and refreshes your dash. Survivors stagger, leaving you time to move or follow up.

Press R to reload. Tap R once more as the white tick crosses the cyan band to finish early. An early or late tap uses the attempt and leaves the usual reload time unchanged.

Run `node timing.mjs` against the dev server to test both reload outcomes and the counter with real key events. Set `BASE` to change the server URL for timing, fun, contract and capture scripts.

## First run

Press Q from the starting position to smash the crystal. Dash follows your movement keys or the direction you face when standing still. Each dash hits each target once and protects you briefly. Clear both starting attackers for a one-time 30 M bonus. Look for a cyan station to spend it.

Break a deposit or defeat a fresh enemy three times, leaving less than seven seconds between actions. Overdrive lasts six seconds on the ground. You get faster firing and mining, free ammo, longer loot attraction and instant dash resets on qualifying breaks and kills. Repeat enemies from an aborted scripted wave give no extra charge.

Hold the indicated A or D key until you pass each gold ring. Each one restores up to eight shield points. All three grant Overdrive on landing. Missing rings never blocks travel.

Run `node fun.mjs` with the dev server on port 5173 to check the opening purchase, perfect and idle flights, and a Q smash.

## Field guide

| Control | Action |
| --- | --- |
| Mouse • WASD | Look and move around the sphere |
| Shift • Space • Q | Sprint, jump and dash |
| C • Space | Slide or slam, then vault or rebound |
| F | Show a trail or cycle targets |
| Hold right mouse and tap left in gold | Clean cut |
| Hold right mouse | Mine crystals within 9 m, then move near loose shards |
| Left mouse • R | Fire and reload. Click for each Scatter Drill or Arc Driver shot |
| G | Throw a gravity grenade |
| 1–5 / 6–0 | Select standard / paired experimental tools |
| Mouse wheel | Cycle owned equipment |
| E | Use a cyan station, travel from a gold mushroom, or activate an objective |
| Tab • Esc | Belt map and pause. Click Resume to recapture the pointer |

Buy upgrades with Mycelite. Follow a map route to The Graft, Violet Lung and Marrow Knot in any order. Destroy both glowing tendrils and approach the core. Press E once, clear the defenders, then hold E for 2.2 seconds. Damage interrupts harvesting. At Last Light choose how to free the winch, defend it through the transfer and hold E at the beacon for one second. There is no deadline after touchdown.

Enable **Settings → FPS overlay** to show the frame rate below the mission timer during play. It defaults to off and saves on this device.

Settings include quality, field of view, sensitivity, Y inversion, audio levels, reduced motion, bob, shake, damage numbers, hints, contrast and toggle sprint. Desktop play uses pointer capture. Touch play requests landscape orientation and rotates the entire game if the browser keeps the screen in portrait. Use Low quality on slower devices.

### High and Ultra High quality

High on desktop renders at up to 1.25× each viewport dimension with a 5.76 megapixel limit. Touch devices keep the previous High resolution cap. High uses six samples through the upper cloud layer and Ultra High uses ten.

Open Settings → Quality → Ultra High for up to 1.5× the viewport width and height, capped at 8.29 million pixels (3840 × 2160 at 16:9). Adaptive resolution can lower this when frames run slowly. High remains the default. Sun shafts have their own switch on every preset.

### Sun shafts

[Clear sky](evidence/release29/clear.jpg) · [Crescent](evidence/release29/partial.jpg) · [Covered](evidence/release29/covered.jpg) · [Same crescent with shafts off](evidence/release29/disabled.jpg)

Settings → Sun shafts turns on light scattering. It defaults to on for desktop and off for coarse pointers, including phones. Toggle it off to save GPU time. The benchmark report records the setting.

The PlayCanvas sky draws a directional sun. Its position, colour and radius also drive the shafts. A second camera draws the same solid geometry into a mask at one quarter of each dimension (one half on Ultra High) using an unlit shader pass. Scenery and terrain share mesh batches, so the vertex shader clips the ground and airborne spores. The mask excludes distant planets, projectiles, the first-person model and effects. A horizon test skips the entire effect when a world hides the whole disc.

A 64-step march samples the mask toward the sun (96 steps on Ultra High). Samples across the solar disc and its surroundings control how much light escapes in each direction. Backlit rocks stay dark even when shafts are off. The pass adds a highlight where the silhouette cuts the bright disc. The final additive quad draws below the HUD, with reduced intensity around the crosshair. Turning away from the sun or disabling the effect skips all three passes.

With the dev server running on port 5182, run `node sun.mjs` to check the setting, compare sky pixels as a rock passes the sun and verify idle draw counts and resize handling. Use `Q=0` for Low quality or `Q=3` to test Ultra High and its saved setting. The test stages a rock above Safehaven with the normal game renderer.

### Touch controls

Drag on the left to move and push farther to sprint. Drag on the right to aim, including while holding Fire or Mine. Hold Mine and tap Fire as the mark crosses gold for a clean cut. Tap Slide in midair to slam. Use Swap to cycle equipment, Route to find your next destination and Map to pick a waypoint. Pause opens settings and the benchmark report when the FPS overlay is enabled.

After a defeat, [Final hits](evidence/release23/debrief.jpg) shows the last three hits, splits shield and health loss, and suggests a response to the final attack.

## Share a benchmark

Enable **Settings → FPS overlay**. Play for about a minute, then open **Esc → Benchmark report**. Use **Copy report** or **Download .txt**. If an embedded browser blocks clipboard access, use Ctrl+C or ⌘C on the selected text. You can also open the report from the results screen.

The report covers up to 7,200 recent frame intervals. It excludes menus and pauses. Choose **Reset sample** before a specific fight or flight. Starting a contract or changing FOV, quality, adaptive resolution, sun shafts or the FPS toggle also clears the sample.

Average FPS is the number of intervals divided by their total duration. The 1% low is the reciprocal of the mean duration of the slowest 1% of intervals, available from 100 samples. These are gameplay frame intervals, including browser scheduling. Browser privacy settings can limit renderer, processor and memory information. Review the report before sharing. The game keeps samples in memory and never sends the report automatically.

## Build and test

- With Vite running on port 5182, use `node launch.mjs` for menu draws, reduced motion and mouse capture recovery. Run `node debrief.mjs` for defeat and retry. Set BASE to target another address. See [startup measurements](PERFORMANCE.md) for the production test.

- `BASE=http://localhost:5173 node precision.mjs` tests mining inputs, archive navigation, surface routes and map waypoints on a running dev server. Set CAPTURE=1 to save screenshots.
- `node movement.mjs` exercises the new controls with real keyboard events and checks audio playback and the log. Set FAST=1 to skip screenshots. The slam targets are staged for this test.

- `npm run typecheck` and `npm test` check TypeScript and pure rules.
- `npm run build` writes a relative-path static site to dist. Serve it over HTTP, for example with `python3 -m http.server 4173 --directory dist`.
- `URL=http://localhost:4173/ npm run test:e2e` runs Chromium input checks. Set FRAME=1 when URL points to a host page with one game iframe. Set CHROME to the browser executable if it differs from /usr/bin/chromium.
- With the dev server on port 5173, `npm run test:contract` runs a deterministic Surveyor bot and a defeat test. These use an explicit developer-only driver in the ?qa page. The production build removes it.
- With Vite running, `node matrix.mjs` checks all six Surveyor routes and the standard route at higher difficulties. Pass cases such as `node matrix.mjs 543:0:LUMEN` for heart order, difficulty index and seed.
- `node crown.mjs`, `node endurance.mjs`, `node mapcheck.mjs` and `node score.mjs` cover boss and heart mechanics, movement and rebinding, map layout and offline Web Audio rendering.
- `npm run pack` builds and archives release/sporefall-itch.zip with the system zip utility. Upload that ZIP as an HTML game, allow pointer lock and fullscreen, and test privately at 1280 × 720 before publication. No network dependencies after loading.

## Sound production

The game ships with all audio. Playing, testing and deploying it require no ElevenLabs account. The 26 radio messages use Lily, with a single door knock repeated in the opening and ending. The other 49 effects and four music loops are in `public/sound`.

For new takes, install FFmpeg and set `ELEVENLABS_API_KEY` in the shell or ignored local `.env`. Use Node 24.22 or later. Run `npm run audio` for a local plan. The commands `npm run audio -- preview` (Pip’s dash line) and `npm run audio -- all` (all missing takes) spend credits. Raw takes are cached by input hash in `release/takes` on the production machine. A fresh checkout has no raw cache and will regenerate everything if you run the full command. Keep that cache when remixing. The generator validates the encoded clips before replacing the public files.

## Play and scene audits

With Vite running, set BASE to the server origin (default http://localhost:5182). Run `npm run audit:opengame` to verify the pinned tools, exercise landing, cover and objective checks on all twelve worlds across three seeds, and run the controls and player audits. The scene checks use approximate bounds, documented in OPENGAME.md. Run `URL=http://localhost:5182/ node audit-play.mjs` for a new Chromium profile, keyboard navigation, settings, frame sampling, mining and screenshots. Set PRODUCTION=1 when pointing at a release server to check that debug commands are absent.

Adaptive resolution lowers the 3D render scale during sustained slow frames and restores it during sustained fast frames. Disable it in Settings for fixed resolution. Menus and subtitles stay at display resolution.

## Source map

The main module owns input, simulation at 60 fixed steps per simulated second, enemy actions, UI and rendering. World builds persistent planets, surface heights and simplified distant geometry. Art builds meshes and a shader using a generated noise texture. Sky draws the background. Rules holds seed, graph, encounters and economy data. Audio plays the bundled recordings and saves local preferences.

See QA_REPORT.md and IMPLEMENTATION_STATUS.md for evidence and open work. See CREDITS.md for licensing.

For an embedded build check, serve this source directory locally after building, then set FRAME=1 and point URL at iframe.html on that server. The wrapper allows pointer capture. The smaller-headless smoke test runs with `node smoke.mjs` using the same URL and FRAME variables. Use `node scenes.mjs` against the dev server for additional simulation captures.

## Visual review

The runtime archive contains all shaders, geometry generators and fonts. No screenshots are rendered inside the game. The sky module implements the camera-oriented background, depth-based contact shading, bloom and final color pass. Art handles surface shading, local light sources and mesh construction. World builds detailed and distant planet geometry.

The current nine-scene review is documented in [the visual verification log](docs/sporefall-visuals/README.md). Extract sporefall-visual-review.zip to release/review and open its index.html. Drag across the image to compare the 0.44 and 0.45 meshes with matched camera settings. The 06 Stingbud view also includes full-resolution Ultra High captures.

The development driver in visual.mjs controls the scene, time and camera. The production build excludes these controls. To validate the extracted review and its image records run `node review-test.mjs`. Chromium is required. The earlier make-review.mjs utility belongs to the five-scene review and will overwrite the current gallery if run in this folder.

## Deploy to itch.io

Every push to `main` runs **Deploy to itch.io** in GitHub Actions. To redeploy, select that workflow and run it on `main`. Other branches can test and package without publishing.

Set the repository Actions secrets `ITCH_KEY` (itch.io API key) and `ITCH_URL` (either `user/game:channel` or `https://user.itch.io/game`, default channel `html5`). The workflow checks types, runs tests, packages the game and exercises the extracted ZIP in Chromium inside a sandboxed iframe. Butler pushes that same artifact using the version in package.json. The ZIP is available on the run for 14 days.

## Rescue sequence

The camera follows the cradle away from Last Light. Reduced motion keeps the viewing angle fixed. To inspect the sequence with the Vite server on port 5182, run `node rescue-check.mjs`. It captures 120 evenly spaced views in `release/ascent`. Set `FRAMES=3` for a shorter check.

![Rescue ascent](evidence/release21/rescue-2.8.jpg)

## Rendering measurements

See [the 0.20.0 performance report](PERFORMANCE.md) for same-seed retry times, four scene comparisons and the hardware tests still needed.
