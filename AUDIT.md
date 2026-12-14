# SPOREFALL 0.19.0 • PlayCanvas audit

The reference asks for a luminous, legible alien landscape, a visible threat and a clear objective from the first-person camera. The build should preserve the 47-person rescue, original Pip dialogue, seed routes, five enemy identities and all existing movement options.

[Opening](evidence/audit19/still.jpg) · [First hit](evidence/audit19/contact.jpg) · [Flight](evidence/audit19/flight.jpg) · [Heart](evidence/audit19/arena.jpg) · [Defenders](evidence/audit19/defenders.jpg) · [Settings](evidence/audit19/settings.jpg)

The gameplay stills use the development fixed-step driver to hold a camera or stage an encounter. Settings comes from an extracted production-style build. Stills cannot establish smoothness.

## Editorial assessment

These are my estimates out of 100 against the supplied target. The scores describe readiness for the next review. No player survey or automated scoring was performed.

| Area | Estimate | Evidence and open questions |
| --- | ---: | --- |
| Visual fidelity | 77 | Gills, sun, bright ore, arch, core and distinct figures read well. The reference has more varied silhouettes, convincing reflected light and richer surface detail. |
| Play and depth | 74 | All eight scripted route scenarios finished. Timing, mobility and encounters have distinct rewards. Natural first-time difficulty, pacing and desire to replay still need human runs. |
| World integrity | 78 | The default belt passed the radial checks below. Finite approximations still differ from individual bends in stems, cap rims and decorative rocks. |
| Presentation | 79 | An independent visual review confirmed that armour guidance no longer covers the exposed shoulder. Music transitions and speech playback passed software checks. Listening and small-screen comfort remain open. |
| Technical readiness | 55 | Correctness tests passed locally. Software rendering missed interactive frame times by a large margin. No physical GPU benchmark or long cross-browser soak. |

## Findings and changes

| OpenGame review | Finding and response |
| --- | --- |
| Quality bar | Compared actual views to the supplied composition. The first independent review prioritised grounding, the next flagged combat text. A final read found the teal target clear in both close encounters. |
| Look and lighting | Added static occlusion under scree and roots, coloured falloff on basalt, reflective grit and internal crystal veins. Replaced angular sky coordinates with direction sampling to remove the rear wrap. Check shimmer on real hardware. |
| Scene audit, maps and world physics | Moved a mushroom away from the approach ore on worlds 3, 4 and 5. Aligned stem cover with local gravity, resolved exact-centre collisions, permitted clearance above obstacles and checked cover before incoming damage. |
| Enemies and characters | Added spawn clearance checks, a sideways escape for stalled pursuers and offscreen-only distant recovery. Reduced recoil washout and scaled brace animation with reduced motion. The cast is procedural and has no imported humanoid skeletons. |
| Game feel and depth | Extended jump buffering, clarified the last tendril, exposed destination powers before committing to travel, corrected first-upgrade advice and added a bearing to the last distant wave enemy. |
| Front end and accessibility | Consolidated weak-spot labels, added arrow navigation and contrast focus rings. System motion preference supplies the initial default. A desktop mouse and keyboard remain required. |
| Audio | Prioritised danger and player feedback under saturation, added stereo attack bearings and pause fades, routed dialogue through the compressor and retried failed sample requests. No new paid generation. |
| Performance and loading | Capped high-resolution 3D pixel counts, added optional adaptive resolution and skipped idle pause rendering. Added a world still and retry path during boot. The main script remains large at around 585 KB compressed. |
| Stability and verification | Validate stored settings and best scores, time out stalled pointer capture, pause on graphics context loss and request a frame after restoration. Physical GPU loss and cross-browser recovery still need reproduction. |

## Scope and reproducibility

- Run the commands in README.md. The new CI check exercises the movement solver against 308 rock and trunk proxies and checks 91 interaction anchors on the seven VANTA-07 worlds. It checks spawn clearance and overlap by spherical chord distance. The optional OpenGame helper adds planted-defect checks for float, burial, coplanarity, colliders and invisible walls on flattened proxies. The initial burial test missed its plant when every rock was labelled a small prop. Classifying rocks as structures gave it a real supporting surface. All applicable plants were then caught. No stairs exist. A clean proxy report does not certify every triangle, seed or animation.
- The route driver ran all six Surveyor orders plus Contractor and Extinction on order 345. It controls aim and traversal. The endurance driver ran 36,000 simulated movement ticks and persisted a remap across reload. These are scripted scenarios.
- A Chromium software WebGL sample at 1280 × 720 on two virtual CPUs measured a median 1,183 ms between animation callbacks and a slowest interval of 1,483 ms over 15 intervals on Low with reduced motion. No external requests were needed. The sample is too short to assess long tails and hardware acceleration was unavailable. Do not extrapolate it to a laptop GPU.
- The audio, lighting and game-feel helper self-tests check their own instruments. The game uses its own PlayCanvas implementations. A separate offline Chromium audio test checked transitions and mute. Human listening is outstanding.
- The trailer and montage review skills require edited cuts. The available mining and armour clips are short development demonstrations. There is no trailer or montage to score.
