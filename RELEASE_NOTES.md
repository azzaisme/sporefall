# SPOREFALL — release notes

## 1.0.0-rc.1 (2026-12-12): release candidate for the owner's playtest

This is the first complete build of the full specification (`docs/SPEC.md`, milestones M0–M7). The ZIP is ready to upload to itch.io: `release/sporefall-itch.zip`, about 0.85 MB, with `index.html` at the root. Before this build is published, the owner playtests it ([QA_REPORT.md → owner playtest checklist](QA_REPORT.md#owner-playtest-checklist)). Every balance and performance number so far comes from bots and headless software rendering, not from people or real GPUs.

### What's in the game
- **Seven seeded miniature worlds** with spherical gravity: Safehaven, Glass Reef, Cinder Bloom, The Graft, Violet Lung, Marrow Knot and Last Light. Each has its own biome, landmarks, deposits and wildlife. Every generated belt is validated: graph connectivity, reachable hearts and extraction, safe landings and clear flight corridors.
- **Seamless interplanetary travel.** Launch pads fire you on a real flight through space to the neighbouring world, with no loading screen. The destination grows as you approach, and landing is safe. Worlds keep their state: mined deposits stay mined and wildlife persists.
- **A radial FPS controller** that walks around tiny planets and over the poles, with sprint (hold or toggle), jump with coyote time and buffering, an air dash, slopes and collision against props.
- **Mining and economy.** The mining beam breaks deposits through visible damage stages. Shattered deposits drop orbs that a magnet collects. All of it pays out exactly once.
- **Three weapons**: Rivet Carbine (automatic), Scatter Drill (8-pellet shotgun with falloff) and Arc Driver (chaining arc). Each has reload, switching and real hit detection, including weak spots and armour.
- **Fourteen upgrades** at the terminal (Weapon Power, Cycle Accelerator, Quick Loader, Expanded Magazine, Armour Plating, Shield Capacitor, Sprint Actuator, Dash Capacitor, Extraction Coil, Magnet Array, High-Yield Refining, Emergency Repair, plus the Scatter Drill and Arc Driver unlocks). Every purchase changes the actual gameplay stats, and purchases are atomic.
- **Five enemy species**: Skitter, Sporeling, Leaper, Bulwark (armoured front) and Nodekeeper (elite). Each telegraphs its attacks, and melee attacks are staggered. Spore-pod hazards are in play too, and a capped spawn director runs the ambient pressure.
- **Two layers of hostility.** Local alarm per world rises with mining and gunfire and decays when you are quiet. Global hostility tiers are permanent and rise with each harvested heart, which changes spawns, enemy stats, the network visuals and the music.
- **Three heart encounters** in any order: cut the tendrils, survive the waves, channel the core. Story lines reveal what connects the worlds.
- **Extraction.** Activate the beacon, hold out until the shuttle lands (35 / 45 / 55 s by difficulty), then board under fire. An escape cinematic follows.
- **Victory and defeat results** with score, seed, Copy Seed, retry with the same seed, a new belt, and a local best-score history. Test or debug runs are never saved.
- **Three difficulties**: Surveyor (Easy), Contractor (Normal) and Extinction (Hard).
- **Presentation.** Original procedural art (models, materials, sky, VFX, decals) and original procedural audio: SFX with variations, positional sound, and layered music that follows alarm, encounters and hostility tier. The HUD, title, briefing, pause, How to Play, Credits and onboarding hints all use the live key bindings.
- **Settings and accessibility**: volumes and mute, sensitivity, invert Y, FOV, key remapping, quality presets (Low / Medium / High), render scale, fullscreen, reduced motion, high contrast, damage numbers, camera shake, head bob, tutorial hints and system messages. Settings are saved locally and the game handles blocked storage.
- **Robustness.** Pausing on blur, pointer unlock or a hidden tab freezes the run with no time jump. The game shows clear screens for missing WebGL 2, touch-only devices and a failed loading stage (with Retry). Restarting ten times leaves no leaked entities, listeners or loops.

### World look pass (chunk 16a)
- The world moved toward the owner's target-look image: dusky violet ambient and fills, a purple-black nebula sky with a large orange-gold sun and drifting asteroid debris, glowing magenta fungi with orange gills and translucent stalks, denser glowing ground cover, gem-like cyan crystals with sparkle, glowing fungal veins and pods over rocks and arches, purple-magenta creatures (the Skitter has glowing pustules and a fanged maw), an orange / white / charcoal Rivet Carbine with cyan light strips, hotter muzzle flash and impact sparks, slanted damage numbers and a faint spore drift. Gameplay, collision and balance are unchanged. Comparison sheets: `qa/screenshots/m16a-compare-*.jpg`; details in `IMPLEMENTATION_STATUS.md` §33.

### World look pass 2 (chunk 16c)
- Denser, front-lit worlds closer to the target image: the key light now comes from behind the spawn camera (the sun stays in the sky as a warm rim light), so the purple ground, creatures and the neighbour planetoids read lit instead of backlit. Visual-only set dressing on every world — towering mushroom groves, frost-blue decorative crystal outcrops and vein-covered rock piles rooted in existing rock clusters, glowing ground veins and glowing meadows — and a framed Safehaven first view (groves on one side, the terminal and crystals on the other, the first deposit clear ahead). Neighbour worlds are crowned with mushrooms and crystals. Every creature species now has glowing orange-yellow spots and a glowing maw or eyes, a cooler periwinkle rim that separates it from magenta mushrooms, and is brighter in high-contrast mode. Mining deposits remain the only cyan crystals. Gameplay, collision and balance are unchanged. Comparison sheets: `qa/screenshots/m16c-compare-*.jpg`, `m16c-creatures.jpg`; details in `IMPLEMENTATION_STATUS.md` §34.

### Rendering and geometry quality (chunk 17)
- **Anti-aliasing everywhere.** Medium and High previously had no anti-aliasing on the world at all (the post chain rendered to a single-sample target), and the gun was drawn outside the post chain. Every preset now renders the world *and* the weapon through one HDR frame with SMAA, at the screen's native resolution (the render-scale slider now scales only the 3D image, not the whole canvas, and zooming or moving the window to another monitor re-reads the pixel ratio).
- **Colour and light.** Neutral tone mapping keeps glowing colours their own hue (magenta caps, orange gills, cyan crystals no longer drift to yellow-white); bloom only catches genuinely glowing surfaces; one shared set of surface definitions gives rock, wax, chitin, crystal and metal distinct, softer highlights (the sun's rim light no longer adds plastic-looking edge streaks).
- **Shapes.** Creature legs, claws, fangs and mycelium strands are smooth, tapered, slightly curved organic shapes instead of stretched boxes; caps, stalks and creature bodies shade smoothly over their ruffles and knobs; big mushroom caps are rounder (High); the dense High ground lost its checkerboard noise. Every prop now sits in the ground with baked contact shading, and shadows sit tighter under objects (High: sharper 4096 × 3-cascade shadows).
- **Smoother first fights.** Creature and muzzle-flash shaders compile at the start of play instead of at the first enemy and the first shot. Medium and High lower their 3D resolution automatically if frames stay slow (common when Chrome picks the laptop's integrated GPU), and recover when there is headroom.
- **Tip for laptops with two GPUs:** Chrome often runs games on the integrated GPU. On Windows, set Chrome to "High performance" in Settings → System → Display → Graphics.
- Gameplay, collision and balance are unchanged (a collision digest test proves it). Details and before / after sheets: `IMPLEMENTATION_STATUS.md` §37, `qa/screenshots/m17-*.jpg`.

### Composition and material richness (chunk 18)
- **Surfaces with grain.** The ground, rocks, mushroom caps, crystals and creatures get procedural detail generated in the shaders: gritty, dusty ground with pebbles and dark cracks, banded and worn rock, speckled caps that glow through when the sun is behind them, crystals with bright edges (on High also inner refraction and sparkle) and speckled creature carapaces. Low keeps the previous shading; Medium adds only cheap colour detail; High adds surface grit.
- **Depth and framing.** A violet haze hugs the ground and the space between worlds, so the horizon separates from the sky; the sun has a soft glow. The Safehaven first view looks a little further down, with dark rubble in the lower corners, low crystals, rocks and glowing mushrooms breaking the horizon, and a glowing pod growth on a nearby rock. Decorative crystals are now violet amethyst, so the cyan deposits remain the only minable crystals. The glowing threads between worlds are brighter.
- Gameplay, collision and balance are unchanged. Details: `IMPLEMENTATION_STATUS.md` §38, `qa/screenshots/m18-*.jpg`.

### HUD restyle (chunk 16b)
- The HUD now follows the target image's layout: a SPOREFALL wordmark over an OBJECTIVES checklist (cores n/3, extraction, guidance, world, clock, seed) top-left; a segmented magenta FUNGAL HOSTILITY bar (local alarm, with the global response tier underneath) top-centre; a resources panel (Mycelite, cores, kills) top-right; chunky health / shield / dash bars bottom-left; weapon slot cards with drawn silhouettes (locked ones dimmed) bottom-centre; the magazine and a belt-map key chip bottom-right. Every block has a dark translucent backing (solid in high contrast), and prompts show drawn key caps with the live key bindings. The Safehaven framing mushrooms and rocks are now solid. Comparison: `qa/screenshots/m16b-compare-reference.jpg`; details in `IMPLEMENTATION_STATUS.md` §35.
- **High quality** now builds much denser geometry (4× terrain, rounded ribbed mushroom caps that glow from within, magenta stalks with glowing veins, finer rocks, 2–3× creature detail, darker gritty ground with rubble). Low and Medium keep the lighter geometry. Applies from the next contract after changing quality. Details in `IMPLEMENTATION_STATUS.md` §36.

### Packaging
- `npm run package` builds the ZIP and verifies it (relative paths, no source maps, no test hooks). `npm run package:smoke` boots the extracted ZIP from a nested path and inside a cross-origin iframe, with pointer lock, focus/blur pause and fullscreen.
- Third-party code: PlayCanvas Engine 2.24.4 (MIT) only. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### Deployment
- `.github/workflows/deploy-itch.yml` tests, packages, smoke-tests and pushes the ZIP to itch.io with butler on every push to `main` (or manually). It uses the `ITCH_KEY` and `ITCH_URL` repository secrets; the channel is `html5` by default. See [README → Automatic deployment](README.md#automatic-deployment-to-itchio-github-actions).

### Known limitations
- **No human playtest yet** (owner decision). Run length, difficulty feel, "first 90 seconds enjoyable" and the audio mix are unverified by people. Nobody has listened to the audio; previews are in `qa/audio/`.
- **No real-GPU measurement.** All frame and draw-call numbers come from headless Chromium with SwiftShader (software GL).
- **The economy pays above the spec's 500–850 M band**: the bot earns about 1,070–1,450 M on Normal and buys its whole 14-item list. **Hard may be too forgiving** for a strong player (the bots win 5/5).
- **The High quality preset uses about 327 draw calls** (the 250 aim is for Medium; SSAO's depth prepass redraws opaque meshes). If High struggles on real hardware, turn off SSAO in High first.
- **Retained JS heap grows about 0.2 MB per restart** (bounded and tested; the cause has not been identified).
- The first seconds after deploying can hitch while shaders compile (4–9 s in SwiftShader; not measured on hardware).
- Desktop only: mouse and keyboard, WebGL 2. Tested only in headless Chromium. Firefox, Safari and real Chrome/Edge have not been tested.
- The e2e suite takes about 23–25 minutes on a 4-vCPU machine and must run on an idle machine.
