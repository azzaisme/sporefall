# SPOREFALL · visual review

Worktree 0.42, following 5114fb0. No deployment. The source and target plates remain separate under SPOREFALL_Visual_Passes/current and targets outside the runtime. These are visual goals. World and encounter data win where they diverge.

## Reproduce

Use Node 24, npm ci, npm run typecheck, npm test, npm run pack. Run npm run dev -- --host 127.0.0.1 --port 5247 and set BASE=http://127.0.0.1:5247 for browser checks. Use CHROME to override /usr/bin/chromium. Run TAKE=pick-a-new-name node visual.mjs. ONLY=04,06 restricts the shot list. W=1280,1672 is the default. Pass SHOTS as a JSON array of [name,command] pairs for diagnostics. Each PNG has a JSON record of camera pose, game and render state. Completed records are skipped. Run npx vite preview --host 127.0.0.1 to inspect dist. QA requires a development build and ?qa#capture. The pose driver calls real land, spawn, enemy and orbitBud, simulates 8 ticks at 60 Hz plus 16 windup ticks for crowns. The comparison camera uses radial up, the ordinary player camera and input are untouched. Still intro uses the master cue times 3.18, 5.92 and 9.06 seconds. Seed VANTA-07. No TAA, no temporal bloom accumulation. Quaternions are xyzw, perspective vertical FOV in degrees. Cosmetic noise, colonies and masks have separate seeded streams. Native browser capture includes DOM and the effects canvas. Original 0.41 portrait driver recovered from the earlier local shoot. The rejected-title attempt is excluded because the menu hid the WebGL canvas.

## Shared foundation

| Step | Implementation and dependency | Evidence / follow-up |
|---|---|---|
| 00A | package-lock.json, main.ts render/reset, world.ts World/Item, visual.mjs. PlayCanvas 2.24.4, WebGL2, no WebGPU code path. 1 unit per metre. | baseline, both requested widths |
| 00B | art.ts init, strata.ts strataMap, sky.ts Optics. Vertex colours decoded once. Linear RG slope, B cavity and A bedding in local triplanar coordinates. No tangent UV seam. GGX roughness with ceramic paint, metal wear, mineral and tissue branches. HDR when supported, one display conversion. | cal00. Swatches from top left are grey, dark metal, stone, resin, mineral, lamella, bone and cap. White UI chip at 8,8. |
| 00C | sunlight.ts sunDirection, strata.ts shadowAtlas, main.ts localLights. Fixed directional bake per planet at construction, 2048 on High and Ultra, 1024 otherwise. Reused local light slots and analytical contacts. Native UI sits above post processing. SSAO separated from bloom. | Check dark limbs and contact against the old bake. |
| 00D | world.ts World.point, ground and show. Existing collision, radial sampler and anchors retained. Frustum and horizon culling, instanced nearby shelves, lazy resident mycelium.ts patches with hysteresis, seeded colonies, distant links. Navigation IDs moved above all material IDs. | Check ledges, wing and cap silhouettes. |
| 00E | fruit.ts fruitGeometry and grove.ts Grove with 128, 56 and baked gill levels. Shape sweep, triplanar basalt, fracture.ts and shards.ts Deposit. Local procedural source, no third-party meshes. | Individual hardware and actor details follow in 01–09. |
| 00F | intercom.ts filmFrame and main.ts filmOpening. Barlow Condensed and Space Grotesk from local Fontsource, SVG-free native canvas branching, same skip button. | Three timed cuts and reduced motion. |
| 00G | Same browser, preset, viewport and device per comparison. Submitted primitive counts include secondary passes, not post-clip visibility. Static shadows are baked on CPU. | See measured results below. |

## Production identities

| ID | Existing route | Binding |
|---|---|---|
|01|Last Light, world 6|beacon, intro.mp3, 0–4 s|
|02|Safehaven orbit|ship, 4–7.45 s|
|03|Safehaven, world 0|descent 7.45–10.1 s to enterPlay|
|04/05|Rimefall, world 9 via Glass Reef or 7|Rimewing N strain 5, Whiteout B strain 8|
|06/07|Honeydeep, world 10 via 2 or 8|Stingbud N strain 6, Queen Vesper B strain 9|
|08/09|Ossuary, world 11|Rattleback N strain 7, The Sexton B strain 10|

main.ts spawn selects the outer.ts specialist or guardian. World.Item creates a normal enemy then replaces its shared mesh with cachedMesh using i + 20 × strain + 5 × broken. damage selects the broken variant. world.ts restart destroys actor entities and restores initial placements. No separate boss-spawn condition based on time or camera. Each paired bud is a real target maintained by orbitBud, not a decoration. The six supplied shots are staged in-world portraits rather than ordinary gameplay HUD views. The three opening shots are production cutscenes.

## Iteration history and provenance

The supplied archive contains one shared foundation and nine visual briefs. The implementation uses the existing PlayCanvas project. The source archive includes the original build scripts, VANTA navigation and game data. Nothing has been deployed. All new shapes are generated locally by hardware.ts, fauna.ts and sculpt.ts. The comparison images have no runtime role. Existing artwork, audio, fonts and their licences stay with the game. No textures were extracted from the targets. Device tests used Linux, Chromium 156.0.8078.79 and WebGL2. The initial High reference capture was made on SwiftShader. Later High reviews use ANGLE OpenGL with Mesa llvmpipe LLVM 19. The visual comparisons span drivers. Timing captures use the same driver on both sides.

| Run | Decision |
|---|---|
| base00 | Recorded a fresh game baseline at 1280 × 720 and 1672 × 941 before the shared changes. The menu obscured the earliest attempt. Discarded that series, corrected the fixture and repeated. The first-size JSON in each pair has the original pose command. |
| cal00 / shared00 | Reviewed front, edge, back, unlit, no bloom and no AO. Checked the nine shots at reduced size for regressions. Fixed navigation IDs clashing with surface flags and separated the bloom and AO switches. |
| iter00 / finite | Rejected white tile artifacts on the alternate software driver. The shader now bounds the radiance entering the filter and recovers from non-finite samples. Cleared stale portrait transforms on specimen entry. Trimmed the left filament away from the caption. |
| storyA / storyB / frostA | A comma-separated uniform declaration was invalid for the engine shader parser. Split it and resolved the armour import to the game module explicitly. Excluded failed browser runs. Replaced the uninterrupted hot yellow cylinder with an amber lattice and darker interior. |
| hiveA | Too little variation on the limbs, lost far wing, stray diagonal station beam, missing moving cap. Corrected the hardware beam extent, added shell relief, widened the wings and restored the real moving cap on the enemy. |
| allA / allB | Checked all nine. Reworked the oracle's folded bell, renewed feet and horn profiles, changed orbiter framing, and checked the jets against the black sky. |
| review | Rendered both requested sizes on High, with native film bars for the intro and clean inspection portraits for outer encounters. Refined the lateral wing span and checked the near profile. |
| ossuary | Last geometry iteration targets 07–09. Added honey under lips, overlapping brow bones, tapered lower spirals and a simplified distant rig. |

## Evidence conventions

Open index.html from the unzipped review folder for the comparisons. The folders before, after, current and targets hold the baseline, actual game, supplied WebP and illustrated reference respectively. Match files by number. Each camera has a sidecar JSON. The framing percentages are estimates from the visual check. The full-frame display values in luma.csv include the UI. The gallery offers a 50 percent overlay and centre crops. This registration exposes differences in framing and silhouette. It does not map the perspective of the concepts onto the game. The 640 studies are a separate diagnostic run, so the geometry iteration ID matters.

Reproduce all angles with TAKE=study W=640 STUDY=hits,clay,noBloom,side,rear,lead,trail node visual.mjs. The angle previews orbit the existing cinematic subject. Damage contours use camera tangents to each exact gameplay sphere, including transformed shoulder spheres. Cyan represents body and moving cap, gold represents the plates, white represents buds. The foot projection uses the world radial equation and softens corrections over ticks. It is a visual contact solver with no gameplay authority. Tall ornament, outer legs, petals, antlers and wings are outside the playable body in places. The mask and the torso still belong to the same actor. Existing attack range, damage, pod locations and cap collision win over a concept silhouette.

## Per-shot verification ledger

All A stages depend on 00A and use the numbered fixture from visual.mjs. All B and C stages use 00B, 00C and 00E. D uses world placement and 00D. E uses 00F or live combat and 00G. A close assessment is directional. Remaining deviations are listed and should be carried forward.

| Pass | State | Implementation, evidence and next check |
|---|---|---|
|01A|Close|stillIntro 3.18. The centre beam is on x50. The gold marker is right of centre at about x65. The near crystals cover more of the foot than in the concept.|
|01B|Close|hardware.transmitter replaces the drum with an octagonal base, catches, channelled uprights, fasteners, slotted collars and a stepped socket. Check the lower skirt against rock at grazing angles.|
|01C|Close|signal uses the five existing times. Separate thin lattice and ribs, amber interior and a pale axial core. The sleeve is approximated by edge shading and highlight diffusion.|
|01D|Close|Original grove and deposit anchors retained. The extra foreground cap and high shards differ from the target. No changes to the collection radius.|
|01E|Matched for labels and cue|intercom.caption, filmFrame and endOpening. Three plus two timed ticks. Skip checks at five times, unchanged player position. Human voice timing on external devices remains unverified.|
|02A|Close|stillIntro 5.92. Craft centred over the approach. Kept the trajectory. World fills less horizontal space than in the drawing.|
|02B|Close|hardware.rescueShip uses four painted housings, four collar stacks, segmented visor, ceramic access panels, fasteners, dark seals and hoses. Less hatch wear than reference.|
|02C|Close|Depth-tested additive exhaust follows the cradle, length follows flight progress. Reduced motion uses steady length. No separate exhaust particle emitter.|
|02D|Close|Kept real belt geometry, left and right space and pink strands. Shortened the cyan terminal beacon that bisected the sky. Check small upper silhouettes on alternate seeds.|
|02E|Matched for labels and cue|The exact knock line is separate from the prior beat. No five-block indicator on shot 02. Reuses the ascent hull and the existing opening teardown.|
|03A|Close|stillIntro 9.06. Central shard near x48, target ring projects to the right. Larger gap above the ridge than the target.|
|03B|Close|filmOpening changes lens and camera offset with a vanishing endpoint. Actual eye and FOV are retained. Existing distance-based approach detail. No synthetic ore.|
|03C|Close|Triplanar strata, broken edges, red world-projected root geometry and pulsing branches. The exact fork locations are procedural. Check minor root penetration on uneven rock.|
|03D|Close|Segmented platform and double arrows use the painted metal family. The station at lower left still peeks into the approach. No hidden interaction anchors.|
|03E|Close|No text in the lower strip. Regression exercises skips, travel and extraction. A full real-time input and voice comparison on a second seed is outstanding.|
|04A|Close|portrait 9 N. Low suspended head and front teeth occupy the middle. Slight oblique view retained to include the chevrons.|
|04B|Close|fauna.spider and soles. Four staggered pairs, violet joints, black points, flexing jaw and radial stance. Check fast lateral slips at terrain ridges.|
|04C|Close|Five lens cluster, chipped guards, paired hooks, upper and lower teeth, throat lamellae, fan and an actual attached cap. The gill canopy is smaller than in the drawing.|
|04D|Close|biomes.formation and kind 44 give frost spires dark teal planes. Planet, leading roots and sun share the gameplay scene.|
|04E|Close|Distinct native dispatch with the existing volley and no boss buds. Inspect airborne contacts through a complete cycle on hardware.|
|05A|Close|portrait 9 B. Real opening cast. Dark arch, two hands and a centre crystal ridge replace the former enlarged spider.|
|05B|Close|fauna.bruiser has recessed arm beds, raised agate rims, inward violet crystals, rear legs and basalt digits. The far digits overlap at a shallow angle.|
|05C|Close|Single pupil, short mandibles, brow and crystalline peak. Live buds follow orbitBud. Rind is smoother and more regular than in the target.|
|05D|Close|Hands use ground samples, brace and impact follow the actor. Shadow and ice-light response verified in the forward render. No additional attack.|
|05E|Close|Same armour, phase change and cast cancellation. Check first-use frame cost of damaged geode meshes on discrete GPUs.|
|06A|Close|portrait 10 N. Head left of centre and sloping stripe tail. The far wing is foreshortened beside the wax tower.|
|06B|Close|fauna.scout has pointed mask, amber eyes, two curved feelers, tapered abdomen, pointed collar tufts and six hooks. Compare the contact height with the real venom pool.|
|06C|Close|fauna.wings uses four curved membranes, separate depth-tested blend, leading veins and analytic hex pattern. The far edges are less intricate. 30 and 60 Hz flicker tests are unverified.|
|06D|Close|Biomes share open wax geometry and gravity-aligned drops. Wings transmit the planet colour. Stronger backlighting on the collar and local airborne dust remain possible.|
|06E|Close|Sting and legs follow gait, wings follow time, damage dissolves with the body. No pathing change or new flight capability.|
|07A|Close|portrait 10 B. Upright royal silhouette centred under the sun. Existing paired live targets are larger than decorative blossoms.|
|07B|Close|fauna.vesper has broad low hive, comb fan, swept petals, mask and folding serrated arms. The arms are spread farther apart at windup.|
|07C|Close|Raised wax rims, amber resin, small eyes and blossoms. Check the depth of the gold folds at distance.|
|07D|Close|Honeydeep retains left hive and right tower. Bright rear cells can meet the outer silhouette as the camera turns.|
|07E|Close|Mantle and arms use existing brace and attack events. Crown hits retain original guard release. Check visual timing on low-refresh displays.|
|08A|Close|portrait 11 N. Three-quarter charge view. Near paw and tusks are lower than in the drawing.|
|08B|Close|fauna.ram replaces lateral legs with four planted limbs, split hooves, hooked tusks and ridged open horn curls. Compare foot clearance during turns.|
|08C|Close|Separate warm horn, porous skull, rib plates and shelf fungi. The skull remains brighter than the reference on its lit side.|
|08D|Close|Eroded arch segments, dark cavities, green grooves, basalt and pink tendrils in the real Ossuary. Ring and right arc remain readable.|
|08E|Close|Original leap and wave preserved. Foot compensation deliberately leaves the ground during the leap. Inspect extreme terrain slopes during landing.|
|09A|Close|portrait 11 B. Antlers above the bell, crescent left, launch rim right. Real paired lanterns anchor to host sockets.|
|09B|Close|fauna.oracle and maskFace use a split muzzle, three lime eyes, forks, small shelves and upper tines. The pods are tighter and more opaque than in the target.|
|09C|Close|mantle uses folded radial sections, gold edge, pink lamellae and curling roots with bounded flex. The silhouette is wider through the gill curtain.|
|09D|Close|Warm sun haze, real green giant, arch cavities and cyan mineral cluster remain world-bound. Some strands intersect under the centre in perspective.|
|09E|Close|Live guardian cast, breakable pods and guard interrupt retained. Verify the tallest projections against hit contours in additional gameplay viewing angles.|


## Final corrections and tests

- Hit contours exposed an overly high face on the nectar scout. The seat function now fits the face and forewings lower, without moving the existing damage spheres. The taller masks also sit lower between the collar and comb. The orbital bud transform initialises even if the family's planet was not visible on the previous frame. This matters when a boss is the first portrait after load.
- The original diagnostics showed almost featureless rear masses on 04, 05, 07 and 08. The dorsal builder continues crystal scales over the two frost backs, the royal comb round the abdomen and fossil scutes down the ram's back. The front and rear shots were requested again. The original stone median was high in 03, 04 and 08. Rock shading now preserves vein highlights while darkening the surrounding basalt. This is local to the surface shader.
- Run a comparison at the original pose with LOCKED=release/review/before TAKE=matched QUICK=1 node visual.mjs. This uses the baseline JSON transforms. The main final frames have the art-directed lenses. For isolated diagnostics set SHOTS to a JSON array. The matched verification sweep also renders the adjusted backs and checks near and far body meshes. The development-only camera controls are stripped by Vite.
- The shader and rig code lives in art.ts, hardware.ts, fauna.ts, sculpt.ts, main.ts, world.ts, impacts.ts and biomes.ts. Shape.tri fixes winding against the supplied outward normal. Local triplanar surfaces and world normals avoid any dependence on mesh tangents. Shared cached meshes are keyed by type, species, strain and armour bits. The optional wing child shares the host transform and receives the same gait and dissolution event. Shadow and depth targets remain on Optics. Hardware, rig and study builders have no random calls that consume gameplay RNG.
- For gameplay QA run Q=0 node visual-regression.mjs on the dev host. This covers all six strains in both orders, radial traversal, mining and the lift. Run the static audit with python3 -m http.server 5262 --bind 127.0.0.1 from the project directory and URL=http://127.0.0.1:5262/dist/ node audit-production.mjs. MESA=1 denotes Chromium using ANGLE GL on a running X display. Default is headless Chromium with SwiftShader. No additional browsers or physical GPU were tested in this run.
- The real console reported deprecated PlayCanvas post-effect and shader-construction APIs. The pinned engine supports both. The Vite build also warns that the main JS chunk exceeds 500 kB. Treat engine upgrades and startup size as follow-up risks.
- The earlier reg00 gameplay attempt lacked pointer lock. The repeat uses an actual browser pointer lock and the original traversal functions. rigReg records the five intro skips, two sets of five restarts, outer variant swaps, 36,000-tick lap, mining, all hearts, extraction and defeat. The QA driver simulates gameplay ticks. These are not 36,000 captured video frames.

## Timing sample

Run TAKE=benchAfter Q=0 node visual-perf.mjs, once per build on the same display with no simultaneous scene captures. The perf command uses the live QA route. It advances gameplay to each of four repeatable states then measures rendering with the simulation frozen. A WebGL fence includes completion, browser scheduling and polling. This isolates the rendering cost and does not measure continuous play FPS. The viewport was 1280 × 720 DPR 1 and the Low preset produced a 768 × 432 framebuffer. The captures use software ANGLE OpenGL on llvmpipe. The timing pair predates the last localised material and rig adjustments. The four rows in timings.json correspond, in order, to Safehaven, first contact, flight and the heart arena. Counts are submitted triangles including instances and passes, before clipping.

| Run | Frames | Sampled seconds | Median ms | P95 ms | Draws | Triangles by state |
|---|---:|---:|---:|---:|---|---|
| Before | 60 | 31.93 | 521.6 | 916.6 | 108 / 108 / 20 / 101 | 1,084,927 / 1,114,561 / 243,456 / 923,963 |
| After | 58 | 32.41 | 538.2 | 902.2 | 108 / 108 / 20 / 101 | 1,097,935 / 1,127,569 / 243,456 / 925,883 |

The median increased 3.2 percent and p95 fell 1.6 percent in this sample. These results demonstrate neither a reliable speedup nor a hardware frame-rate target. The CPU-backed renderer misses both real-time targets. The extra work on Safehaven came predominantly from transmitter and launch hardware. The native hardware cost of the new outer models and transparency is unmeasured. Check on representative physical GPUs before making a performance claim.

The diagnostic studies include earlier iterations to explain the fixes. Use after as authoritative for current appearance. The older clay, side, lead, trail and bloom-off captures are useful for structure and motion checks. The lead and trail labels for combat refer to two offsets after the staged pose. They are not frame-perfect brackets around the peak of every attack. No temporal ghosting conclusion can be drawn from them. The fixed-tick camera view is for inspection only. Active HUD play is recorded separately in tests/verification.


## Release review · 0.42.0

The source includes this ledger under docs/sporefall-visuals. The portable visual review contains the images and the same ledger. Open index.html or serve that directory with python3 -m http.server 5262 --bind 127.0.0.1 and visit http://127.0.0.1:5262/. The managed browser here blocks file URLs. I tested the gallery with a static localhost server. To repeat from the source root, put the review in release/review, serve the project root instead and run REVIEW_URL=http://127.0.0.1:5262/release/review/ node review-test.mjs.

- High captured at DPR 1. The 18 before and 18 after images use two viewport sizes. Nine additional locked images keep the baseline camera position, rotation and field of view. The diagnostic camera check allows a numerical error below 0.0001. The projections in study/*-hits-640.png confirm the two live pods for each guardian. The crown and antler tips are cosmetic. Portions of the upper mask on 07 and 09 exceed the body sphere, especially in the upright pose. I kept collision unchanged.
- Checked the revised rear views. Extra plates close the broad bare backs on 04, 05, 07 and 08. The shell layering remains more regular than the painted examples. See tests/matched.log for both spawn orders, armour state across detail swaps and the final triangle counts. The near and far body counts for 04–09 are 28,182 / 16,030, 31,084 / 17,630, 15,432 / 5,360, 62,200 / 32,548, 38,348 / 19,284 and 116,192 / 35,932. Wings and pod entities are additional draws.
- TypeScript passed. The automated suite passed 55 tests. tests/rigReg covers the longer regression before the final dorsal and pose adjustments. tests/releaseProd covers the final production intro, skip, first play, firing, reload and retry. The browser verified 61 matching files. All 95 packaged files match dist byte for byte. The final dev-only silhouette inspection control left the production JavaScript digest unchanged. The game archive contains no inspection images or camera commands.
- The visual results remain close studies, with the scene-specific differences above. Audio sync by ear, sustained 30 and 60 Hz motion, physical GPU performance, additional browser engines and mobile hardware have not been signed off. Recheck the HUD in normal play, the wing and rail edges in motion and the glancing ground contacts on 04, 05 and 08 on those devices before release.


### Combat silhouettes

See silhouettes.jpg in row order 04–05, 06–07 and 08–09. Reproduce with TAKE=shapeCheck STUDY=ink W=640 QUICK=1 node visual.mjs. This uses the same native rendered shapes, a dark actor material override and neutral terrain, with camera range from 7.5 to 10.46 metres along the tangent. The cap and splayed stance separate Rimewing from the broad crest and heavy arms of Whiteout. Stingbud has open space between its wings. Vesper reads as a mound with two raised pods, though some upper petals merge. The ram has a squat back and a distinct near horn opening. The oracle has a suspended branching crown with a root fringe. Dark sky behind the horn curls and the oracle's finest branches still reduces edge contrast. The in-game materials supply coloured edge light here. All six captures are included among 75 diagnostic images.

