# itch.io store page — draft

Ready-to-copy text for the SPOREFALL itch.io page (from spec §17.2, updated to match the finished build). **The owner should check these before publishing:** the play-time claim (still the design target, not measured on people), jam rules and AI-disclosure requirements, and the screenshot choice.

---

**Title:** SPOREFALL

**Tagline / short description** (itch "Short description or tagline", ≤ 140 characters):
> Mine the worlds. Wake the organism. Escape the belt. A first-person mining shooter across seven tiny planets.

**Classification:** Game · **Kind of project:** HTML · **Genre:** Shooter (secondary: Action)

**Suggested tags** (itch allows up to 10): `fps`, `first-person`, `shooter`, `space`, `sci-fi`, `aliens`, `mining`, `procedural-generation`, `arcade`, `singleplayer`

**Embed:** 1280 × 720, fullscreen button on, "Mobile friendly" off, SharedArrayBuffer off. Platform: web (desktop browser with WebGL 2).

---

## Description

A routine mining contract takes you into a belt of miniature alien planets. Harvest luminous Mycelite, fight off increasingly hostile wildlife, and launch yourself across space to recover three valuable cores.

But the planets aren't independent. Something connects them, and every core you take makes it more determined to stop you. Upgrade your suit, choose your route and survive long enough to escape.

### Features
- **Seven real miniature worlds** with spherical gravity. Walk all the way around them, over the poles, under a sky full of the neighbouring planets.
- **Seamless interplanetary leaps.** Step onto a launch pad, aim and fly through real space to the next world, with no loading screens.
- **Three industrial weapons**: the automatic Rivet Carbine, the Scatter Drill shotgun and the chaining Arc Driver.
- **A mining and upgrade economy.** Break crystal deposits for Mycelite and spend it on 14 suit and weapon upgrades.
- **Five alien species** that telegraph their attacks, from swarming Skitters to the armoured Bulwark and the elite Nodekeeper.
- **A living fungal network** that escalates as you harvest hearts: more aggressive spawns, stronger wildlife, and visual and musical changes across the whole belt.
- **A complete, replayable contract**: three heart encounters in any order, a final extraction holdout and a shuttle escape. Three difficulties, a new seeded belt every run, and shareable seeds.
- **All art, sound and music are original and generated in code.**

*(Design target: a full contract takes about 12–20 minutes. Replace this line with measured playtest times before publishing, or delete it.)*

### Controls
| | |
|---|---|
| Move | WASD |
| Look | Mouse (click the game to capture it) |
| Shoot / Mine | Left mouse / Right mouse (hold) |
| Jump / Sprint / Dash | Space / Shift / Q |
| Reload | R |
| Interact · launch · channel | E (hold Space on a pad also launches) |
| Weapons | 1 / 2 / 3 or mouse wheel |
| Belt map | Tab |
| Pause | Esc |

Desktop mouse and keyboard are required. Keys can be remapped in Settings → Controls. For the best experience use the fullscreen button (or Settings → Display → Fullscreen).

### Accessibility
- Reduced-motion mode (no camera shake, head bob, strong vignette or rapid pulses).
- High-contrast colours: solid HUD backings, brighter markers, warning-yellow ground telegraphs.
- Remappable keys. Every menu is fully keyboard-navigable.
- Separate master, music and SFX volumes and a global mute. Every important sound also has a visual cue.
- Toggles for damage numbers, camera shake, head bob, tutorial hints and story/system messages (objectives and warnings always show).
- Adjustable field of view, mouse sensitivity, invert Y, quality preset and render scale.

### Technical
- Runs in the browser with WebGL 2: current Chrome, Edge or Firefox recommended. The download is under 1 MB.
- If it runs slowly, choose Settings → Display → Quality **Low** or lower the render scale. F3 shows the frame rate.
- Settings and best scores are stored locally in your browser.

### Credits
Made with the PlayCanvas Engine (MIT). All models, textures, sound effects and music are original and procedurally generated. Full notices are in `THIRD_PARTY_NOTICES.txt` inside the game files and on the in-game Credits screen.

*(Add the AI-use disclosure required by the jam or by itch's current policy here, if applicable. The owner should check the current rules.)*

---

## Screenshot picks (from `qa/screenshots/`, real captures from the e2e/QA suites at Medium quality)

itch shows 3–5 screenshots most prominently; the first one is the cover candidate.

| # | File | Shows |
|---|---|---|
| 1 | `m6-title.png` | Title screen over the live orbital backdrop (cover / first screenshot) |
| 2 | `m6-safehaven-fp.png` | First-person on Safehaven: curvature, crystals, weapon, neighbouring planets |
| 3 | `m6-fire-scatter.png` | Combat with the Scatter Drill |
| 4 | `m3-transfer-midflight.png` | Mid-flight between worlds, destination growing |
| 5 | `m6-heart-channel.png` | Channelling a fungal heart core |
| 6 | `m5-extraction-holdout.png` | Extraction holdout: the shuttle coming in over Last Light |
| 7 | `m4-upgrade-menu.png` | Upgrade terminal |
| 8 | `m3-belt-map.png` | Belt map with the route to a heart |

**Cover image** (630 × 500): not generated yet. Crop it from `m6-title.png` or `m6-belt-overview.png`, or make one by hand. Don't use concept renders that are not in the game.
