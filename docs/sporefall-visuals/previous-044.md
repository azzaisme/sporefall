# SPOREFALL 0.44 · Surface and character review

## Comparing the textures

Open index.html in the extracted review. Choose 06 Stingbud, then Before texture cleanup. The right image automatically switches to Clean texture. Enable Overlay and slide the opacity to see the difference in the wings, wax, head and legs. The same control works on every scene. The two views in surface-study.jpg show the earlier materials above and the cleaned ones below. The original captures in iterations/polish and iterations/clean are lossless. All nine pairs use identical render metadata at 1008 × 567. The cleanup includes a change to sharpening.

For the complete model pass, choose 0.43 baseline and 0.44 render. The locked view reuses the earlier camera at 720 × 405. The main High comparisons use 1280 × 720 and 1672 × 941, DPR 1, fixed resolution and seed VANTA-07. The original screenshots and concept illustrations are separate from the game. See the current and targets folders. The art remains a reference. The largest visible differences are recorded below.

The first three scenes are frames from the opening. In the other six, a development camera hides the HUD and freezes the live PlayCanvas actor in its biome. Each PNG comes with capture metadata. Select Ultra High in 06 for the 1920 × 1080 frame. It uses 2880 × 1620 internal resolution. The 0.43 and locked Ultra captures use the same lens, camera position, tick 138 and lighting controls. The 0.44 model floats 0.036 world units farther along its local up vector. Both 0.44 Ultra views capture that same pose.

## Shared changes and iteration history

- 00 · Replaced the rock fracture field on carapace, resin, wax and other organic materials with a periodic texture generated in cuticle.ts. Its four channels encode slope, pores and pigment. art.ts uses gentler normal perturbation and less random glare. The transparent membrane has a smooth colour gradient with antialiased veins. Added trilinear mip filtering and anisotropy for fine patterns. Reduced final sharpening from 0.27 to 0.115 in sky.ts. Damage clipping still has a separate noise path. No screen-wide softening filter was added.
- 00 · Added variations in branching, diameter and tiny pin fungi in mycelium.ts. biomes.ts shapes the wax shelves and dripping tips at Honeydeep. Surface detail follows the existing terrain. Retained collision geometry, player and enemy rules, narrative and rewards.
- Blender 4.3.2 · Regenerated occlusion.json from the production geometry with sculpt-export.mjs and scripts/bake.py. Blender traces 32 finite directions at each welded position and filters neighbouring samples. The value travels with the vertex. It approximates contact when parts articulate. scripts/complete.py saved and reopened the 12 editable meshes in Sporefall-044.blend. Blender reported an unwritable extension cache. It saved the model and reopened it successfully.
- iterations/tuft tests the collar and wing pass. framing and detail test cameras, silhouette and joints. select compares camera options. polish holds the new models with earlier noisy surfaces. clean isolates the final material and sharpening changes. The preceding logs remain in previous-042.md and previous-043.md. Their file counts and paths describe those earlier archives.
- surface.py checks all nine metadata pairs and measures the median absolute four-neighbour luminance Laplacian on unscaled pixels. In the wax sample it fell from 16 to 3, in the wing from 13 to 3, on the face from 14 to 9 and on the leg from 7 to 3. This measures change in local pixel contrast, including real edges. It cannot distinguish detail from noise by itself. Surface coordinates are in surface.csv. The full-frame luminance table in luma.csv uses Rec. 709 weights applied to display values.

## Comparison with the illustrations

| Scene | Changes visible in the render | Remaining differences |
|---|---|---|
| 01 · Last Light | The lower view puts the transmitter between two mineral groups. The lattice catches the vertical beam. Warm gills frame the signal. | Shards at the edges rise higher and hide more of the right ring. |
| 02 · Vanta | The approach uses a 31° lens and a changed flight path. The engine plumes clear the horizon. | The lower globe is smaller and more landing equipment remains visible. |
| 03 · Safehaven | A wider descent separates the mineral clusters and shows the path around the ring. | Additional caps overlap at left and the ring crosses the right crystal. |
| 04 · Rimewing | Blue canopy, lit gills, graduated fangs, pink limb bands and a deeper throat. | The ice crown is smaller and the jaw is more regular. |
| 05 · Whiteout | Overlapping scutes, ridged torso, raised crown, single inset eye, indigo knuckles and recessed geodes. | The torso has clearer horizontal ribs and the fists have fewer sharp points. |
| 06 · Stingbud | Curved translucent wings with glowing veins, compound eyes, jointed legs, tapered abdomen, a layered ruff and dripping wax. The distant world shows through the right wing. | The far wing overlaps the wax. The ruff reads in larger locks and a few hair tips show tiny breaks at this resolution. |
| 07 · Queen Vesper | A fan of petals supports the crown. Serrated forelimbs, inset amber cells, drips and a wider skirt frame both targetable buds. | The buds sit wider and lower to preserve their gameplay positions. |
| 08 · Rattleback | Rebuilt the skull, curled horns, long tusks, ankle growths, dorsal ribs and toe contacts. | The front legs stand straighter and the horns curl lower. |
| 09 · The Sexton | The green mantle flares over pink folds. Forked antlers, irregular root scrolls and lanterns frame the mask. | The root curls follow more regular arcs. Lanterns keep their combat positions. |

### Stingbud construction

plumage.ts generates 77 sculpted locks across five rows. Each carries 25 curved guard hairs, giving 1,925 on the close model. The distant collar uses 30 locks and drops the individual fibres. The membrane grid goes from 44 × 10 to 12 × 4 at distance. The wing material tests scene depth and leaves depth and destination alpha intact. Wing flex, pollen and cosmetic lift follow the existing flight motion. Ground anchors and gameplay targeting are unchanged.

## Review correction

The first bloom-off image showed a triangular pattern on Stingbud. The development capture mode sent an undefined surface preset to the wing shader, so the diagnostic skipped the translucent branch. Changed that mode and the hit overlay to retain the regular material, then recaptured all 15 affected studies. The ordinary game already used the correct preset. The new production build matches the earlier tested distribution byte for byte.

## Verification

- Type checking and 55 unit tests passed. The mesh checks include four damage states. The browser regression covers five intro skips, ten restarts, near and far rigs, three outer encounters, gravity, mining, travel, heart collection, extraction, menu return and loss.
- The production test exercised first play, firing, reload, skip and retry. Chromium retrieved 61 matching responses. The script checksum matches the packaged JavaScript. All 95 production files match the tested build and ZIP. The production JavaScript excludes the review camera commands.
- The review includes High captures at two sizes, nine locked comparisons and 81 further diagnostic images. The studies include clay, unlit, bloom off, side, rear and adjacent times. Enemy studies add silhouette, hit and three-quarter views. The separate 1080p set covers Stingbud only. Chromium used Mesa llvmpipe via ANGLE on WebGL 2. This is software rendering. No hardware frame-rate or cross-browser result is inferred.
- tests contains the build, production, Blender, browser and capture reports. Use surface.py and measure.py from the review folder with Pillow and NumPy. To rerun the gallery test, extract the review into release/review under the source tree and run node review-test.mjs with Chromium installed.
- To reproduce captures, start the source with npm ci and npm run dev. Set BASE to its URL, LOCKED to release/review/before and QUICK to 1. Run Q=2 SUITE=1 TAKE=high-check node visual.mjs, then Q=3 ULTRA=1 TAKE=ultra-check node visual.mjs. Use a fresh TAKE name each time to avoid reusing captures. The Linux Mesa path also sets MESA=1 and needs a display.
