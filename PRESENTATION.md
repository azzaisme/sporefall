# SPOREFALL 0.38 · Presentation checks

This pass follows OpenGame Verification, Weapons, Front End and Look. The game is PlayCanvas. The optical and composition checks apply to its own renderer. Scope views, third-person equipment, random loot boxes and cosmetic finish inventories are outside the current game.

## Start and retry

[Contract briefing](evidence/release38/brief.jpg) · [First contract guide](evidence/release37/tutorial.jpg)

The 1280 × 720 briefing used to scroll by 57 pixels, leaving Back below the fold. The briefing now pairs the story with controls and shows the tutorial status before descent. Press Enter from the title and again from the focused descent button. The difficulty selector stays available by keyboard or controller. Touch keeps the same two actions. The title stays off the gameplay HUD.

`node audit-front.mjs` checks title and briefing layouts on desktop at 640 × 360, 960 × 540, 1280 × 720 and 1920 × 1080 and with touch emulation at 640 × 360, 667 × 375 and 844 × 390. It checks the visible bounds of each action, keyboard focus, the tutorial switch and a setting across reload. Use BASE for the dev server, defaulting to port 5182. The existing controls check covers a simulated standard gamepad.

## First-person camera

[Equipment at rest and mid-animation](evidence/release38/models.jpg)

A strict comparison of the resting transforms found residual movement after equipment changes. The animation now settles to zero. A second check found vertices passing the camera's near plane at the midpoint of the old reload. The new pose moves away from the camera during that transition. Animated outer panels give the three fictional tools different silhouettes. The controls, combat timing, item prices and hit logic are unchanged.

`node audit-first-person.mjs` uses the development fixture to credit the exact cost of both locked tools, then purchases them through the station. It checks a locked slot, active model count, HUD selection, base mesh depth, idle stability, action and refill, plus the flight transition. The 31 inspected poses include narrow and wide views. The depth probe transforms mesh positions on the CPU before shader animation. The screenshots include the GPU animation. Missing and duplicate models, a clipped model, stationary movement and delayed frames are negative controls. The frame limit is a software-renderer watchdog. Do not interpret it as an FPS target. Repeat with REDUCED=1.

## Surface lighting

[Matched gameplay frames](evidence/release38/surface.jpg) show 0.37 on the left and 0.38 on the right. The reference favours small highlights in dark rock, luminous amber gill ridges with visible recesses, and cold glass facets that separate from the sky. The game retains its raised red fungal network and title-free HUD. The surface reference and the playable camera have different framing and growth density. The paired game captures use the same seed, camera commands and High preset.

The material pass uses pixel footprint filtering for thin crystal caustics and cap striations. The gill crest carries transmitted light while the attachment stays in shade. Basalt reflects canopy colour selectively on raised damp areas. These are shared materials across the belt. No global bloom or saturation increase was applied. Visual review records the nine world views, plus the surface, cap, crystal and no-bloom controls.

## Release verification

`URL=http://127.0.0.1:8181/dist/ node audit-production.mjs` expects the extracted release ZIP served there and the matching local dist directory. It starts Chromium with an empty profile, network cache disabled and gesture-required autoplay. It checks the opening on a real key press, snapshots after control passes to the player, verifies received bytes against the build, rejects a deliberately stale document and exercises action, reload, tutorial dismissal and retry. CI also plays the ZIP through a nested iframe.

The checks use software WebGL. They do not measure the owner's Intel Arc, a physical controller or a phone GPU. Animation judgments are based on sampled frames. Sound levels are instrumented separately and these checks make no listening verdict.

## Measurements from the local check

High preset at 800 × 450, 1000 × 563 render buffer. The table uses the original PNGs, before combining them as JPEGs. Luma is the mean 8-bit greyscale value. Bright area counts pixels at 228 or higher. The surface reference has a different camera and more exposed sky, so it is a composition reference, not a per-pixel target.

| View | Mean luma 0.37 → 0.38 | Bright area 0.37 → 0.38 | Draws in both | Triangles 0.37 → 0.38 |
| --- | --- | --- | --- | --- |
| Surface | 64.50 → 65.59 | 0.98% → 0.98% | 135 | 1,174,061 → 1,174,317 |
| Gills | 51.20 → 52.14 | 0.65% → 0.65% | 107 | 1,080,962 → 1,081,218 |
| Crystal | 73.79 → 74.81 | 0.56% → 0.56% | 124 | 1,261,002 → 1,261,258 |

The largest visible difference is in the gill ridges. The crystal change is subtle in stills. The starting model adds 256 triangles. Across the 31 poses the closest sampled base vertex was 0.140 game units from the camera against a near plane of 0.045. The added geometry for the two purchasable models was measured separately by the first-person check. The capture host uses software rendering and the two builds shared CPU time with other tests. These readings support draw-count comparisons only.
