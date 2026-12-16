# SPOREFALL 0.45 · Removing visible facets

Open index.html in the extracted review and drag the comparison line across the centre of the forehead. The left image shows the 0.44 release. The right image shows the new model. The larger image links open the original PNG files. The geometry and lighting records are beside them. The first three High views are frames of the intro. Enemy shots use the real PlayCanvas actors, animations and terrain with an inspection camera and a held simulation tick. They are not painted renders.

## What changed

- The head and socket geometry was too coarse. The head went from 86 distinct points to 926. The shared ellipsoid builder uses more sections for wider objects. It still reduces detail for distant actors.
- The forehead showed a fan of triangular reflections. A shared vertex now carries its normal and colour through the adjacent faces of each plate, wing, petal and tuft. The curved plates have a shaped underside and extra geometry at their ends. The wing ribs now follow the same stations as the wing membrane. In the second pass the colour thresholds that cut through red gradients became continuous blends.
- The old limb sections used a radial normal irrespective of taper. The new surface follows both the radius change and fluting along the limb. Stingbud's articulated legs now use continuous tangents through the knee and claw. A final three-quarter inspection led to a rounded return on the shoulder guards. Guards retain the same independent sockets and masks.
- The 1,925 fine collar hairs now share cross sections along each fibre. Hair width, tip curl and tint change continuously. Close-range surface highlights are softer near the fine tips. An edge filter in the final bloom composite follows high-contrast contours. The bloom-off check shows the actual underlying mesh.
- Honeycomb has rounded channels around recessed hexagonal cells. A second pass replaced overlapping front and rear shells with one wall and lips at both ends. The near mycelium runners have interpolated centre lines and a 16-sided main tube, with radial normals adjusted for fluting. Crystal facets, compound eye cells and the corners of the honeycomb are intentional.
- Shared curved surfaces also affect the other enemy rigs, face plates, antennae, horn tips, the folded mantle, the beacon and the ship. Blender regenerated the short-range occlusion samples. The editable model collection uses angle-based smooth shading. The browser uses the normals generated in TypeScript.

## Evidence and limits

The tests folder holds verification output. surface-check.mjs compares normals and rounded colour values at coincident positions. For the sampled crest petal, the duplicate vertex comparisons that disagreed on a normal fell from 180 to 0. Its colour mismatches fell from 199 to 0. The isolated membrane and collar checks also found no remaining mismatches. Separate materials and intersecting pieces can intentionally have different normals and colours at one position. A zero count on a continuous sheet does not measure all visible aliasing.

The comparison pairs use VANTA-07, DPR 1 and fixed resolution. High uses 1280 × 720. Ultra High uses 1920 × 1080 with a 2880 × 1620 internal render. The three additional Ultra High angles and lighting checks use 1280 × 720 output. The captures ran in Chromium using ANGLE and software Mesa on WebGL 2. The close meshes are heavier. Hardware frame rate, cross-browser behaviour and flicker during a full playthrough were not measured. Very fine hairs can still be narrower than a pixel.

The iterations directory preserves the first shaded rebuild and the second pass before the guard fix. See facets.png for the same native-pixel crop of both released versions. The raw screenshots were never used as runtime textures. The earlier 0.44 review is documented in the source under docs/sporefall-visuals/previous-044.md.

## Reproduction

With Node 24 and the installed dependencies, start Vite using npm run dev. Set BASE to the local address. Run node surface-check.mjs to check the generators. Use node sculpt-export.mjs, Blender in background mode with scripts/bake.py, node sculpt-check.mjs and Blender with scripts/complete.py to regenerate the full asset set. The checked-in occlusion.json is sufficient to play. Each damaged state shares the intact body's baked samples.

For the High gallery use W=1280 Q=2 TAKE=high node visual.mjs. For the Ultra portrait check use bash scripts/capture-stingbud.sh. The Linux Mesa test path sets MESA=1 and requires a display. To verify the extracted review, run python3 verify.py in the review directory with Pillow installed. To exercise the comparison controls, place the gallery under release/review in the source tree and run node review-test.mjs. The test starts a temporary loopback server.

## Verification record

The final model and package reports have Guard45 in their filenames. The earlier 45 logs are kept as an iteration record. Blender reopened the editable file with 12 objects. The high-resolution Stingbud body export has 73,962 welded positions and 110,834 faces. Its separate wing assembly has 15,568 positions and 29,808 faces. Mesh validation exercised all four damage masks for all six outer-belt actors. The compiler and 55 unit tests passed.

The gameplay regression ran on the second pass, before closing the two decorative shoulder ends. It covered the intro, creature rigs, damage transitions, routes, the three outer bosses, mining, extraction and defeat. Only the Stingbud guard mesh changed afterward. We recaptured that scene at both settings and repeated the mesh tests, unit tests and production smoke test on the packaged version. The browser comparison test opened all ten pairs and exercised the wipe control. The review contains local screenshots only and makes no publication or hardware performance claim.
