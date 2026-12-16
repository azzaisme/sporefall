# SPOREFALL 0.43 · Reopened review

All nine numbered art passes are open for review. The renders are real PlayCanvas frames. The supplied targets are separate illustrations. None was projected onto a model, composited into the game or used as a runtime texture. Exact image equivalence is unachieved.

## Comparing frames

Open index.html after extracting the archive. Select a scene, choose the supplied original, 0.42 baseline or art target at left, and compare it with the 0.43 game at right. The overlay lets you check edges and proportions. Pick locked for the prior camera transform. Each screenshot has a JSON record. The hero captures use the cinematic cameras for 01–03 and the ordinary world with a development inspection camera for 04–09. Combat portraits freeze the existing actor simulation, hide the HUD and hold the pose. In normal play you see these bodies while moving, fighting and changing equipment. The three animated camera moves in main.ts are production changes.

The 0.42 and 0.43 primary comparison set uses High, 1280 × 720 and 1672 × 941, VANTA-07, DPR 1 and adaptive resolution disabled. The nine locked frames reuse 0.42 cameras at 720 × 405. current contains the supplied originals, targets contains the illustrations, before and after contain game renders. luma.csv uses full-frame Rec. 709 luma on display values. Frame timing was explicitly deprioritised. This review used Chromium and Mesa llvmpipe software OpenGL via ANGLE. No physical GPU benchmark or cross-browser performance claim.

## Implementation and review history

The previous 00–09 ledger is preserved in previous-042.md. Its release results, version numbers and image counts refer to that earlier run. In 0.43, scripts/bake.py reads the same procedural models as PlayCanvas using sculpt-export.mjs, welds shared positions, removes duplicate windings and builds a Blender BVH. It traces 32 finite rays per welded point. The resulting visibility and a small amount of neighbour filtering create the contact gradient between plates, around joints and in cavities. occlusion.ts decodes the generated occlusion.json table into the mesh before the damage attachments are added. Wings and gills retain their own lighting. Articulated parts carry the baked value with them. Overlap shadows during movement are approximate. No Blender installation is required to play.

- Shared 00. art.ts implements material-specific rim transmission, cavity variation, smaller reflected highlights, fracture planes and recess shading. sky.ts integrates paired depth samples, short-range light bounce and local contrast in the existing pipeline. mycelium.ts grows thinner runners after the original growth stream. Grounding reuses the terrain, rock and shelf probes. The first shader test failed on the crystal branch because it referenced a paint-only variable. Corrected and discarded the failed frame.
- iterations/lightB43 exposed bright washed-out caps, hollow arm rims, a crowded orbital approach and an occluded Vesper mask. iterations/form43 adds curved shield sections with backs and ridges, revised arm volume, honey cells, facial plates and horn turns. iterations/angles43 evaluates alternative lenses. iterations/crest43 includes the widened canopy, sculpted masks, refitted roots, biome lighting and added depth sampling. The final set corrects claw overlap, lantern gaps, arm digits, overhead light on stone and the foreground obstruction in 08.
- hardware.ts models the transmitter cage and the segmented cabin, gasket, visor, hatch, engine collars and exhaust. fauna.ts supplies the new fused armour profiles, crest, hive, keratin, striped abdomen, mask and root forms. main.ts changes the cinematic approach and landing. No changes to gameplay reach, encounter data, health, damage, movement, travel or progression.


## Side-by-side assessment

All images under after are live renders. These are the largest remaining differences in the new frames. Matched elements indicate visible components, not pixel identity.

| Scene and status | Confirmed visually | Still different from target |
|---|---|---|
| 01 · Close | Centered beam, three plus two cues, metal gaskets, reflected lattice and warm emission, foreground framing. | Outer shards are taller and the right ring is more occluded. The canopy overlaps the upper left more. |
| 02 · Close | Four nacelles, short hull, darker underside, visor and hatch. Exhaust now clears the landing ridge. | Tower, crystals and ring remain identifiable below the craft. The target shows a larger globe and a simpler grove. |
| 03 · Close | Curved horizon, raised red branches on charcoal plates, both harvestable deposits and the launch ring. The station is almost entirely out of frame. | Two extra caps cross the left edge. Central ore and ring are larger. The right arrow is lower. |
| 04 · Close | Blue crown, gills, narrow cyan spikes, layered feet, chartreuse sockets and staggered teeth. | The cap is paler. The cheek openings are more regular and the moon is smaller. |
| 05 · Open | Broad hands, violet-lined geodes, inset eye and paired buds. Digits read individually beneath the arm. | The circular rims are still more prominent than in the artwork. The right fist reaches the lower crop. Brow and shoulder plates retain cleaner edges. |
| 06 · Open | Pointed mask, four wings, amber lenses, hooked limbs and a curved striped abdomen. | The near wing covers more of the background planet. The comb wall is denser and the silhouette of the collar differs. |
| 07 · Open | Face visible against dark collar, paired live buds, arm serrations, layered hive, cyan shard at lower left and gold right arrow. | Larger buds, more symmetric shell and less honey volume in the lower abdomen. |
| 08 · Close | Two open horns with surface rings, visible eyes, swept tusks, separated ribs, distinct shelves and planted forefeet. | Narrower stance, lighter face, shorter nose and closer background arch than the illustration. |
| 09 · Open | Branched antlers, visible eye triad, longer beak standing clear of gills, curling roots and two lit targets. | Mantle hangs lower and the roots are more symmetric. The sky shows a smaller green crescent. |

## Review procedure

Run npm ci on Node 24 in the source root. Use npm run typecheck, npm test and npm run pack. Start the development server and set BASE to its loopback URL. The Playwright drivers use Chromium. MESA=1 uses ANGLE OpenGL in a Linux X display. Without that switch the drivers use headless SwiftShader. The evidence here used Mesa. The camera controls require a development build.

- TAKE=primary W=1280,1672 QUICK=1 node visual.mjs produces the two High sizes.
- TAKE=detail ONLY=06 Q=3 W=1920 QUICK=1 node visual.mjs produces the optional Ultra High shot.
- TAKE=diagnostic W=640 STUDY=ink,hits,noBloom,clay,side,rear,lead,trail QUICK=1 node visual.mjs captures diagnostic views. lead and trail are sample offsets. They do not establish continuous animation quality.
- TAKE=compare LOCKED=release/review/before QUICK=1 node visual.mjs adds the locked exposures and checks both spawn orders and distance swaps. The original 0.42 lens JSON must be present before launching this comparison.
- node sculpt-export.mjs and blender --background --factory-startup --python-exit-code 1 --python scripts/bake.py regenerate the raw visibility table and Blender workbench. node sculpt-check.mjs checks the decoded samples and exports the cap and wings for blender --background --factory-startup --python-exit-code 1 --python scripts/complete.py. The Blender file is an editable model inspection scene with vertex pigment. Game shaders, animated deformations, cameras and effects run in PlayCanvas.


## Ultra High portrait · Stingbud in Honeydeep

In scene 06 choose First Ultra · 1080p on the left and Ultra High · 1080p on the right. Toggle Overlay and drag the opacity control. The original PNGs and PlayCanvas records are under ultra. Both frames use world 10 at tick 138, a 43° vertical field of view, a 1920 × 1080 viewport and a 2880 × 1620 internal surface. The game runs WebGL 2 with ambient occlusion, bloom and shafts enabled, the HUD hidden and the actor paused for inspection. The JSON records match on pose, tick, camera, lighting and world. No external repainting or upscaling was used.

The first render showed uniform cell edges and a heavy plated collar. The second uses overlapping tapered guard hairs, longer wing membranes, irregular veins, a more pronounced sting, and revised legs and abdomen. The folded far wing still meets the comb, the collar reads stiffer and the abdomen sits higher than in the reference. The High pair in after for 06 and 07 includes the latest meshes. The prior pair lives in iterations/firstHoneydeep. The diagnostic study and silhouettes for 06 and 07 predate this last refinement. Use the main comparison for their revised appearance.

## Verification

- TypeScript passed. All 55 automated tests passed. The Blender workbench reopened with 12 mesh objects. The decoded samples were checked across the damage variants. Blender logged a read-only extension cache warning.
- The review test checked 18 before, 18 after, 75 diagnostic and two Ultra High capture records, image dimensions, camera alignment for the locked views, image decoding and gallery controls. The character hit overlays show the designed gameplay regions. Antlers, wing tips and other silhouette ornaments extend beyond those regions.
- The production browser test used the Low preset for the input sequence. It verified first play, intro skip, tutorial, firing, reload, tutorial dismissal and restart. The browser received 61 matching resources. All 95 ZIP entries excluding directories matched dist byte for byte. The browser JavaScript digest matched the ZIP. The production bundle excludes the review controls. See tests/production-test.txt and tests/verification.
- The initial concurrent browser tests lost focus. Isolated displays resolved that. The development regression also needed a wait for pointer lock after the extraction choice. The input test now waits for control to return before continuing. No gameplay timing was changed.

- The isolated development run passed. It exercised five skip times, repeated restarts, six rigs in both spawn orders, the damaged and intact distance swaps, three world encounters, the route sweep, mining, the three-heart bypass, extraction, return to menu and loss. These are scripted paths. They do not demonstrate every combat pose, device or narrative branch.
- Vite reported a large JS chunk (about 2.7 MB minified). Chromium logged PlayCanvas deprecation notices for custom shaders and camera post effects. The review used software rendering and measures no physical GPU frame rates.
