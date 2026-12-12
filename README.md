# SPOREFALL

*Mine the worlds. Wake the organism. Escape the belt.*

SPOREFALL is a first-person arcade mining shooter set on a belt of seven miniature planets. You walk all the way around each tiny world under its own spherical gravity, mine luminous Mycelite, fight alien wildlife and launch yourself through real space from one planet to the next. Your contract: recover the cores of three fungal hearts. The planets are connected, though. Every heart you harvest makes the organism that links them more hostile, until the last holdout at the extraction beacon. A full contract is designed to take about 12–20 minutes. That target has not been checked against human play yet (see [QA_REPORT.md](QA_REPORT.md)).

- **Build:** `1.0.0-rc.1`, a release candidate waiting for the owner's playtest. The version is shown on the title screen.
- **Engine:** PlayCanvas Engine 2.24.4 (standalone), TypeScript, Vite.
- **Assets:** every model, texture, sound effect and music stem is original and generated procedurally in code. No third-party assets are included ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- **Release ZIP:** [`release/sporefall-itch.zip`](release/sporefall-itch.zip) (≈ 0.85 MB), ready to upload to itch.io.

The full product specification is in [`docs/SPEC.md`](docs/SPEC.md). [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md) has the evidence for every milestone. [`QA_REPORT.md`](QA_REPORT.md) covers tests, performance, balance and the owner playtest checklist. [`RELEASE_NOTES.md`](RELEASE_NOTES.md) summarises features and known issues.

## Gameplay overview
1. **Deploy** on Safehaven, the quiet starting world. Mine crystal deposits (RMB) for Mycelite (M, the currency) and shoot the wildlife that mining wakes up (LMB).
2. **Upgrade** at the terminal: damage, fire rate, magazines, armour, shields, mobility, mining and magnet upgrades, plus two more weapons (Scatter Drill and Arc Driver).
3. **Travel** by stepping onto a launch pad, aiming at the target world and pressing E (or holding Space). The flight is a real arc through space, with no loading screen. Tab opens the belt map, which shows the route to whichever heart you select.
4. **Harvest three fungal hearts.** You can take them in any order. Cut both tendrils, survive the waves, then hold E to channel the core. Each harvest raises the network's global hostility for the rest of the run.
5. **Extract.** Once you have all three cores, activate the beacon, hold out until the shuttle lands (35 / 45 / 55 s on Easy / Normal / Hard), then board it.

There are five enemy species: Skitter, Sporeling, Leaper, Bulwark and the elite Nodekeeper. Each one telegraphs its attacks. Local alarm builds as you mine and fight on a world; global hostility tiers come from harvested hearts. Difficulty is chosen per contract: Easy "Surveyor", Normal "Contractor" or Hard "Extinction". **Seeds:** leave the seed empty for a random belt, or type one to replay the same layout. The results screen shows the seed and has a Copy Seed button, and RETRY SAME SEED restarts the same belt.

## Controls (defaults)
| Action | Key |
|---|---|
| Move | W A S D |
| Look | Mouse (click the game to capture the pointer) |
| Fire | Left mouse button |
| Mine | Right mouse button (hold) |
| Jump | Space |
| Sprint | Shift (hold or toggle, in Settings) |
| Dash | Q |
| Reload | R |
| Interact / launch from a pad / channel a heart | E (hold where needed); holding Space on a pad also launches |
| Switch weapon | 1 / 2 / 3 or mouse wheel |
| Belt map | Tab |
| Pause / release the mouse | Esc |
| Diagnostics overlay (fps, draw calls) | F3 |

Movement, Jump, Sprint, Dash, Reload, Interact, Fire and Mine can be remapped under **Settings → Controls**. If a new key is already in use, the two actions swap. Esc, Tab, 1/2/3, the wheel and F3 cannot be remapped. All menus work with the keyboard alone (Tab / arrow keys / Enter / Esc).

## Accessibility
These are under Settings → Accessibility / Display / Audio:
- reduced motion (no shake, bob, strong vignette or rapid pulses)
- high-contrast colours (solid HUD backings, brighter markers, warning-yellow ground telegraphs)
- damage numbers on/off, camera shake and head bob toggles, FOV, mouse sensitivity, invert Y
- tutorial hints, subtitles / system messages (objectives and warnings always show)
- master/music/SFX volume and a global mute (every audio cue also has a visual)

Settings, best scores and tutorial progress are saved in `localStorage` on this device. If storage is blocked, the game says so and still runs.

## Requirements
- **To play:** a desktop browser with WebGL 2 and a mouse and keyboard. Chrome, Edge or Firefox (current versions) are recommended. Safari 15+ supports WebGL 2 but has not been tested. Touch-only devices get a "desktop required" screen. **SharedArrayBuffer and cross-origin isolation are not used**, so no COOP/COEP headers are needed.
- **To build:** Node.js ≥ 22.12 (see `.nvmrc`; Vite 8 needs it) and npm.
- **For e2e tests:** Chromium for Playwright 1.63 (`npx playwright install chromium` if it is not already installed).

## Run, build, test, package
| Command | What it does |
|---|---|
| `npm ci` | Installs the exact pinned dependencies from `package-lock.json`. |
| `npm run dev` | Starts the Vite dev server on port 5173 (open http://localhost:5173/). |
| `npm run typecheck` | Runs `tsc --noEmit` (strict). |
| `npm test` | Runs the Vitest unit and headless-simulation tests (`tests/unit`, about 1.5 min). |
| `npm run build` | Typechecks, then builds the production bundle into `dist/` with relative `./` asset paths, no source maps and no test hooks. |
| `npm run preview` | Serves `dist/` (http://localhost:4173/). |
| `npm run build:test` | Builds the test-mode bundle into `dist-test/`. This is the only build that exposes `window.__SPOREFALL_TEST__`. |
| `npm run test:e2e` | Builds both bundles, then runs Playwright (`tests/e2e`, one worker) against `vite preview` servers. About 23 min on a 4-vCPU machine; **run it on an otherwise idle machine**, because background CPU load starves the software renderer and causes timeouts. |
| `npm run package` | Builds, then writes **`release/sporefall-itch.zip`**: `index.html` at the ZIP root, relative paths, no source maps, no test hooks, `THIRD_PARTY_NOTICES.txt` included. The files are sorted with fixed timestamps (deterministic), and the archive is read back and verified. |
| `npm run package:smoke` | Extracts the ZIP to a temp directory, serves it from `/games/sporefall/` and inside an itch-like cross-origin iframe, and boots it to the title and into a run with Playwright (pointer lock, focus, fullscreen). |
| `npm run package:itch` | Zips an existing `dist/` without rebuilding. |
| `npm run balance` | Runs the balance bot (headless whole-contract runs; see QA_REPORT). Not part of `npm test`. |

Optional QA captures: `E2E_QUALITY=default npx playwright test` runs the suite at the shipping Medium quality (the default suite uses Low to save time). `QA_ART=1` adds the art screenshot set, written to `qa/screenshots/`.

## Uploading to itch.io
The GitHub Actions workflow below does this automatically on every push to `main`. To upload by hand:

1. Run `npm ci && npm run package && npm run package:smoke`, or use the committed `release/sporefall-itch.zip`.
2. On itch.io, choose **Create new project**, then set **Kind of project: HTML**.
3. Under **Uploads**, upload `sporefall-itch.zip` and tick **"This file will be played in the browser"**.
4. **Embed options:** set the viewport to **1280 × 720** (16:9) and tick **Fullscreen button**. You can leave "Mobile friendly" off (the game is desktop-only). Leave "Automatically start on page load" off so that the first click goes to the game, which is what pointer lock needs. **SharedArrayBuffer support: leave it off**, because the game does not use it.
5. Save, then open the page and test it **embedded**: click into the game, start a contract, check that the mouse locks, press Esc, and try itch's fullscreen button and the in-game Settings → Display → Fullscreen.
6. Copy the store text from [`docs/ITCH_LISTING.md`](docs/ITCH_LISTING.md) and the screenshots it names (from `qa/screenshots/`). Check any jam rules and AI-disclosure requirements yourself before publishing.

## Automatic deployment to itch.io (GitHub Actions)
`.github/workflows/deploy-itch.yml` deploys the game to itch.io on every **push to `main`**, and on demand.

- **Job `test`:** `npm ci`, typecheck, `npm test`, `npm run package`, then installs Playwright Chromium and runs `npm run package:smoke` against the ZIP. The ZIP is uploaded as the `sporefall-itch` workflow artifact (kept 14 days). The full e2e suite is **not** run in CI (about 25 min, and it needs an idle machine), so run `npm run test:e2e` locally before merging gameplay changes.
- **Job `deploy`** (only if `test` passes): downloads the ZIP, installs butler from itch.io's official endpoint (`broth.itch.zone`) and runs `butler push release/sporefall-itch.zip <user>/<game>:<channel> --userversion <package.json version>`.
- Only one deploy runs at a time; a newer push cancels an older run that is still in progress. The workflow has read-only repository permissions.

**Repository secrets** (GitHub → Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `ITCH_KEY` | A butler API key from https://itch.io/user/settings/api-keys. |
| `ITCH_URL` | The game: `user/game`, `user/game:channel`, `user.itch.io/game` or `https://user.itch.io/game`. |

The workflow fails with a clear error if either secret is missing or `ITCH_URL` is not in one of these forms. **Channel:** `html5` unless `ITCH_URL` ends in `:channel`. The normalisation lives in `scripts/itch-target.sh` and is tested by `bash scripts/test-itch-target.sh`.

**Run it manually:** GitHub → **Actions** → **Deploy to itch.io** → **Run workflow** (branch `main`).

**After the first push:** butler creates the upload, but itch.io does not mark it as playable. Once, on the game's **Edit game** page: set **Kind of project: HTML**, find the `html5` upload under **Uploads** and tick **"This file will be played in the browser"**, then set the embed options from step 4 above and **Save**. Later pushes to the same channel replace that upload and keep the setting. The project page must exist before the first push (butler does not create projects); it can stay a draft or restricted until you publish it.

## Architecture
- `src/main.ts`: capability check (WebGL 2, touch-only devices), then creates `GameApp`, the UI and diagnostics.
- `src/app/`: `GameApp` is the persistent engine app (phase/overlay state machine, one engine update path, pause/focus handling). `RunSession` holds everything one contract owns and disposes it on restart. Also here: `GameLoop` (fixed 1/60 s accumulator), `InputState`/`InputManager` (actions, rebinding, pointer lock), `EventBus`/`ResourceScope` (scoped teardown), the gameplay systems (`Gameplay`, `TravelSystem`, `TerminalSystem`, `HeartSystem`, `ExtractionSystem`, `Contract`) and the settings/score/tutorial stores.
- `src/config/`: every tuning table from the spec as typed data (player, weapons, enemies, hostility, upgrades, difficulty, world budgets, biomes, credits).
- `src/world/`: seeded belt generation and validation (`BeltGenerator`, `BeltValidator`, `BeltBuilder` time-slices it), per-planet terrain (`TerrainSampler`, the one surface function shared by rendering and collision), geodesic LOD meshes, placement, analytic collision, navigation graph, launch pads and transfer routes.
- `src/player/`: radial (spherical-gravity) FPS controller, camera and frame, weapons, mining beam, vitals, viewmodel, transfer flight.
- `src/combat/`: enemies and AI, spawn director, hostility (alarm / tiers), hazards, hitscan / projectiles, damage.
- `src/economy/`: deposits, pickups, currency ledger, rewards.
- `src/art/`, `src/fx/`, `src/scene/`: procedural models and materials, sky, lighting, particles and decals, render-quality presets (Low / Medium / High).
- `src/audio/`: procedural SFX and music, synthesised in a Web Worker; the mixer, spatial audio and the music director.
- `src/ui/`: DOM/CSS overlay (HUD, menus, settings, map, upgrades, results, notifications, onboarding).
- `src/debug/`: the F3 diagnostics overlay and the test-build-only hooks (compiled out of production by `__SPOREFALL_TEST_HOOKS__`).

## Known issues
See [QA_REPORT.md § Known issues](QA_REPORT.md#known-issues). In short: no human playtest or real-GPU measurement yet, the economy pays above the spec's band, Hard may be too forgiving, the High preset uses more than 250 draw calls (SSAO), retained heap grows slightly across restarts, and the e2e suite is slow (~23 min).

## Project decisions (owner, 2026-12-11)
- All art, audio and music are original and procedurally generated in code. No third-party assets.
- No jam deadline: build to the full spec, with quality and completeness first.
- The owner playtests the finished build; every pre-release balance and feel number comes from bots and tests (see QA_REPORT).
