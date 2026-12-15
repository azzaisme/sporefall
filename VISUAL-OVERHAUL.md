# SPOREFALL 0.32.1 · Hanging veils and tissue lighting

Each of the five cap profiles grows 32–45 mesh filaments in uneven groups, with tapered threads, curved ends and occasional droplets. The medium model retains one principal strand per group at the same anchor. Distant meshes omit them. Animation follows the existing reduced-motion clock. The strands share the mushroom instance buffers and do not participate in collision. The springcap and mobile enemy silhouettes keep their existing cues.

fruit.ts measures local thickness between the cap profile and the underside before uploading the mesh. art.ts uses that measurement to attenuate transmitted light, with vein shadows, warm light from the gills and stronger transmission toward the sun. The material retains depth writes. It approximates scattering through tissue and does not refract background objects. No new external assets or dependencies.

The visual review compares 0.32.0 on the left with 0.32.1 on the right. Start with pairs/specimen-side.png and pairs/specimen-plain.png, then inspect pairs/grove-0.png and pairs/photo-surface.png in play. The new geometry test checks all five variants, medium-detail anchors, distance culling and the thickness gradient.

## SPOREFALL 0.32 · Fruiting bodies

The 0.32 replacement supersedes the original phase 3 mushrooms described below. All profiles are original procedural artwork. No external models, textures or new dependencies are used. The primary reference is 02_target_surface.png.

## Showcase and production geometry

With the development server running, set BASE to its URL. Run the following command from a second terminal.

```sh
SHOTS="specimen-side specimen-top specimen-gills specimen-player specimen-plain specimen-side-1 specimen-side-2 specimen-side-3 specimen-side-4" node gallery.mjs showcase
```

The showcase uses the live PlayCanvas camera, material, post stack and first-person model. The first inspection exposed a cropped crown, uniform spacing and stray HUD labels. The second added raised veil remnants, deepened the folds, staggered intercalary gills, changed the profile framing and excluded world markers. Compare specimen-plain with specimen-gills to see the same mesh with bloom disabled. The gills are visible without it. The concept still has more dangling filaments, translucent tissue and irregular clustered growth. The shader approximates transmission and preserves opaque depth.

- fruit.ts builds five continuous root-to-crown profiles. Each close mesh has 80 angular samples, 52 rows including the stem, 128 curved lamellae with 14 longitudinal intervals and five points across each blade, and 84 small veil remnants. Wrapped indices, differentiated normals and a closed rolled margin keep the silhouette smooth. vectors.ts shares the simulation's existing vector helpers.
- grove.ts keeps authored transforms, preserves the generation stream, bakes simplified silhouettes into the existing shadow map, culls occluded and off-camera colonies and draws up to 15 instanced groups per detailed world. It refills buffers only on membership changes. Medium-distance meshes have 56 blades. Distant clusters retain rib shading. The finest mesh is used on large plants inside 1.18, 1.75, 2.45 and 3.2 times the plant height from the centre on Low through Ultra, with hysteresis.
- art.ts shades the rolled lip, skin, recessed underside, amber gills and fibrous stalk independently. Springcaps and spore carriers retain their gameplay colours. sunlight.ts filters shaft edges across the cone, masks the composite by scene depth and preserves the local eclipse rim. Live fungi no longer inherit the rock blackout.
- The 0.32 review compares against 0.31.1. Open pairs/grove-0.png and pairs/grove-1.png for aligned backlit views, then pairs/photo-surface.png and pairs/photo-plain.png for the approach. The older 0.31 comparison below uses the original 0.30 baseline. See before/frames.json and after/frames.json for hardware-independent command counts and software rendering times.

# SPOREFALL 0.31 · Surface and orbit

## Release notes

The belt now has fractured mineral shelves, spore gardens, folded caps, cut crystal faces and a moving pulse along the strands between worlds. Watch the light move down a strand after taking a heart. Settings adds Bloom and Flashes. Reduced motion still suppresses camera and particle effects. Retry keeps the belt and its vegetation.

## Implementation record and asset manifest

All new art is original procedural code covered by the repository license. The reference images served as visual direction only. Nothing new is downloaded at runtime. Existing self-hosted Space Grotesk and Barlow Condensed, the ElevenLabs recordings and music are unchanged. No new package dependencies. The lockfile changes the game version only.

| Phase | Implementation | How to inspect |
| --- | --- | --- |
| 0 · Audit | Baseline 17c0024, PlayCanvas 2.24.4, WebGL 2. The scene used vertex colour, one grit texture, RGBA8 post targets, a direction-mapped sky, static surface batches, blended ore and a second camera for shafts. | gallery.mjs records the canvas and DOM together, including real prompts and ammo. |
| 1 · Light | art.ts, strata.ts and sky.ts. Decode authored RGB at the vertex, compute direct GGX and Schlick response in linear space, add a 64² per-face linear sky cube with roughness mips and a separate giant reflection. One fixed sun vector drives light, the eclipse and permanent shadows. | photo-grid, photo-neutral, photo-surface. Neutral brought up the blacks on steel. The default fitted ACES curve retains stronger separation. |
| 2 · Surface | strata.ts packs the signed slope pair, fault cavity and lamination into a periodic 512² map. Reorient the three projections before normalizing. Basalt, dusty stone, mineral, crust and spore colours share masks. world.ts derives terrain normals from the unchanged height function. Nine compound shelf meshes use hardware instancing by spatial cell. | photo-plain, photo-terrain, photo-near, photo-high, photo-south and photo-side. Inspect the margins around ore and the station. |
| 3 · Organisms | art.ts varies five cap profiles and three smaller profiles, branches 36 raised gills per hero, and adds lip drops. Eleven crystal growth axes retain the original segment boundaries and mining stages. The body writes opaque depth. Refracted interior coordinates, inclusions and bright cuts suggest glass without sorting shells. | photo-cap, photo-canopy, photo-gem, chip and fracture. |
| 4 · Flight | sky.ts, planet.ts, sunlight.ts and world.ts. A textured disc, masked corona, darker clouds, 13 chipped debris profiles, far landmark proxies and tapered branching tubes. The second UV channel component carries cumulative normalized strand length plus link phase. | flight, arena and sun.mjs. The giant remains at its seed-dependent bearing. |
| 5 · Equipment and combat | art.ts gives the station a ribbed chamber and cable feet, the pad a segmented landing ring, all three tools worn paint and cuff panels, all five enemy rigs overlapping leg plates, and the heart breathing chambers inside the existing cage. Retains the existing shot ray, recoil, hand motion, plate destruction, weak spots and counters. | photo-station, photo-pad, contact, plate:0 through plate:4 and arena. |
| 6 · Presentation | A separate viewmodel material compresses clip depth without clearing world depth. The DOM remains outside post. style.css adds steel edges, stable numbers and state-based hostility accents. impacts.ts reuses spray vectors and adds impact dust. Existing radial chips, collapse animation, slam and launch cues remain event driven. | Compare photo-surface and photo-plain. Play with reduced motion, then change the new settings during a run. |
| 7 · Delivery | Shared materials, per-cell bounds, horizon tests, cached meshes, prebuilt world LODs and transition-only coverage shading. The world owns its maps and instance buffers. Retry reuses scenery. | stability.mjs, gallery.mjs, npm test, npm run typecheck and npm run pack. |

## Renderer and limits

The existing PostEffect queue supports a half-float input on devices with filtered HDR targets. The fallback uses RGBA8 with less highlight range. The custom path preserves the inverse distance in alpha used for short contact occlusion and the shaft mask. The scene uses one display transform. Shafts remain a final additive display-space effect beneath the HUD. Bloom extracts channels above 0.74–1.62 scene units into quarter- and sixteenth-resolution targets. Turning Bloom off also bypasses the contact and edge filter passes. The normal shafts switch is independent. The edge filter uses a four-tap tent on contrast edges. The queue and shader helpers are supported by this pinned engine but issue deprecation warnings in development.

The directional map is rasterized once per generated body from static triangles into packed RG8 depth. The light remains fixed relative to each planet. The 64 m span gives 6.25 cm texels, with a 6.1 cm normal offset, 8.7 cm depth bias and four comparisons. Moving objects use live contact proxies. This saves rendering the scene to a shadow map each frame. It cannot reproduce exact moving limb shadows. All nine maps occupy 18 MiB. Microgeometry uses contact shading. The 58–76 m transition staggers the detailed static surface and orbital mesh with complementary screen coverage. Small actors switch separately. Some silhouette changes remain visible.

| Preset | Desktop scale before adaptive reduction | Cap in pixels | Shelf reach plus bounds | Light slots including contact proxies | Post |
| --- | --- | --- | --- | --- | --- |
| Low | 0.6 | 921600 | 4 m | 4 | direct, contact masks |
| Medium | 0.8 | 1620000 | 8 m | 7 | 3 contact pairs, filtered shadows |
| High | 1.25 | 5760000 | 13 m | 10 | 5 contact pairs, micro normals and layered clouds |
| Ultra High | 1.5 | 8294400 | 18 m | 10 | High plus half-size solar targets |

High on touch retains 1.0 scale and a 3686400 pixel ceiling. Shafts default off on coarse pointers. Adaptive resolution retains the existing 0.7–1.0 multiplier and recovery cooldown. Target limits are internal pixels, independent of DOM size. Material data is generated locally, with the same deterministic seed and an independent stream for the added shelves.

## Reproduction

Use Node 24.22 or later and Chromium. Run npm ci and launch Vite on port 5182. Set CHROME to the Chromium executable if needed. Development-only camera commands are omitted from the production bundle.

```sh
export BASE=http://127.0.0.1:5182
node gallery.mjs inspection
SHOTS="photo-surface photo-plain photo-vista" node gallery.mjs surface
SHOTS="photo-0 photo-1 photo-2 photo-3 photo-4 photo-5 photo-6 photo-7 photo-8 photo-swarm" node gallery.mjs belt
FRAMES=4 SHOTS="still contact flight arena photo-swarm" node gallery.mjs bench
node stability.mjs
npm run typecheck
npm test
npm run pack
unzip -t release/sporefall-itch.zip
```

The default seed is VANTA-07 at 65 degrees vertical FOV on High, automatic scaling disabled. photo-0 uses the live starting transform. photo-surface places the player on the normal through (0, radius, 3.4) with pitch −0.345 radians, advances seven seconds and keeps actual messages. photo-plain repeats the pose without the screen effects. The contact fixture mines the first ore, aims at the first approaching enemy and fires. Flight flies the first link for 94 simulation steps. Arena lands on the first heart world. The swarm fixture is a deliberate stress setup using existing enemies. It is excluded from normal gameplay.

## Last Light and the outer routes

The follow-up gameplay pass adds three short, skippable in-engine scenes in transmission.ts. They share the existing first, second and third Pip recordings. The text in the bottom bar is a transcript from the crew. There is no new crew voice track. The scene pauses the encounter clock. Space, Enter, click or Skip returns to play. The Story scenes preference skips the visual cutaway while preserving Pip's report.

The original seven positions and heart order choices are intact. rules.ts adds two optional routes. world.ts builds salt spires and vents, with their own cover and canopy. art.ts and main.ts extend two existing armour rigs with new silhouettes, timing, abilities and patrol bounties. No extra heart is required. Contractor and Extinction gain more pressure after the first harvest. Surveyor keeps its original mandatory waves. Run `node frontier.mjs` against the dev server to test return flights, both patrols, healing, spread, shockwave, payout, skip and cleanup. The capture harness suppresses automatic cutaways for unattended route tests. Use scene-1 through scene-3 for posed frames.

## Measurements and evidence

[Visual comparison and soak](https://github.com/azzaisme/sporefall/actions/runs/49434988328) uses the exact game source in 5545a06. Download sporefall-review and open pairs. Left is the original and right is the revision. The individual frames and samples live in before and after. The optional worlds, patrols and three scenes have no corresponding old frames. Their captures live in after. These are Chromium WebGL 2 renders with SwiftShader. For a hardware measurement use the in-game benchmark on a physical GPU.

The following interim measurements compare [original](https://github.com/azzaisme/sporefall/actions/runs/49431078462) with the [seven-world rendering pass](https://github.com/azzaisme/sporefall/actions/runs/49432841896) before adding the two destinations. The latter job captured all the revised frames and then failed while printing preview images to the log. The replacement workflow writes comparisons to disk. The independent 601 s soak passed 292 samples and the viewport checks through 2560 × 1440. Local testing of the expanded game passed typecheck, 33 unit tests, nine-world collision and retry audit, frontier test, production packaging and ZIP integrity.

| High, 1440 × 810 internal | Median ms before → revised | Draw calls | Approx. submitted triangles |
| --- | --- | --- | --- |
| Start | 1391 → 4936 | 87 → 110 | 288k → 630k |
| Combat | 997 → 4364 | 91 → 115 | 301k → 641k |
| Flight | 572 → 1199 | 18 → 18 | 50k → 103k |
| Heart | 1241 → 5093 | 91 → 109 | 264k → 506k |
| Peak | 1626 → 5864 | 110 → 132 | 377k → 637k |

Four timed frames per state after warmup, including a GPU fence. The CPU renderer is much slower with the layered materials and dense meshes. These samples measure cost and command volume, with too few frames for stable percentiles. They cannot predict hardware FPS. The browser tests cover Chromium. Physical Arc, mobile GPU, Firefox and Safari performance remain unverified.

## Art review

Subjective scores out of four, using photo-surface, photo-plain, photo-terrain, photo-gem, contact and flight. Geology 3, ground contact 3, mushroom anatomy 3, crystal optics 2, lighting and shadows 3, orbital depth 3, network 3, industrial detail 3, combat readability 3, composition and HUD 3. The clearest differences from the target are the uniform density of the crystal interiors and the cleaner, more angular tool panels. Crystal interiors sample a warped material field and reflection, so terrain cannot literally be seen through them. The depth-writing approach keeps fracture boundaries readable. Exact ray refraction, moving per-limb shadows and the illustrated target's microdetail remain outside this build.

### 0.31.1 · Field hints

The Bellback reticle now calls out its ring. The Choirmouth reticle calls out its heal. debrief.ts lists both attacks separately from the parent species, including counterplay. The 0.31.0 comparison archive predates those text changes. The geometry and settings are unchanged.

A separate live browser check called the heart completion handler in order 5, 3, 4 with reduced motion. The clock held at 0.5 seconds during the first cutaway, playback resumed automatically, Enter skipped the second, and the Story scenes toggle bypassed the third while preserving all three hearts. Nine map buttons had zero intersecting pairs at widths 768, 1280 and 1920.
