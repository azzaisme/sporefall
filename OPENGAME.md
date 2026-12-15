# SPOREFALL 0.36 · OpenGame review

## Installation

A checkout includes [43 OpenGame skills](.agents/skills) at [069c09c](https://github.com/opengamehq/opengame/tree/069c09c57d6dbf159be2bdcc43ccc2dcbe1dd16f). The [lockfile](skills-lock.json) records each tree hash. See the [Apache 2.0 license](.agents/OPEN-GAME-LICENSE). The PlayCanvas renderer uses the fixed lighting pool. The build includes its license in OpenGame.txt. Skill documents, audits and test drivers stay outside the shipped game.

Open the repository root in a client with project skill discovery. A running session can retain its original skill list until reopened. Individual skills have names such as `opengame-router` and `opengame-scene-audit`. Clients decide which command picker they expose.

Run `npm run skills:check` with Node 24 to check all 558 files, including the bundled reference copies. To use the same versions across projects under one computer account, run `npm run skills:global`. It copies missing skills into the user's .agents/skills directory and reports conflicting versions without overwriting them. No npm login, remote download or publishing rights are required for these two commands.

## Reproduce

1. Run `npm ci`, `npm run typecheck`, `npm test` and `npm run pack`.
2. Install Chromium through Playwright if needed. Set CHROME to its executable path or use the default /usr/bin/chromium.
3. Run `npm run dev -- --port 5182 --host 127.0.0.1` and `npm run audit:opengame` in separate terminals. Set BASE for a different origin. Screenshots go to release/access and release/audit.
4. See [release checks](.github/workflows/deploy-itch.yml) for gameplay, the production keyboard and mining route and the iframe test against the extracted ZIP. [Visual review](.github/workflows/visual-review.yml) also captures multiple worlds, cinematics, stationary and moving cameras, browser timings and a ten-minute stability run. Both workflows verify the installation before running helpers.

## Findings and regression tests

[View the current gameplay HUD](evidence/release36/gameplay.jpg) with the objectives aligned to the resource panel. [Compare the earlier subtitle layout before and after](evidence/release36/hud.jpg). The lower image uses standard controller prompts. The screenshot uses reduced motion and Low quality to reproduce the crowded 640 × 360 case.

| Area | Observed issue and change | How to check |
|---|---|---|
| Menus, access and HUD | Pip covered the mining label at 640 × 360. The subtitle now stops above it. At 880 × 560 the belt panel scrolled. Short desktop layouts use a nine-button waypoint grid and show the route below it. Settings actions stay visible while the options scroll. Arrow keys work on the rebinding screen and focus follows a keyboard selection. P pauses and H clears gameplay HUD elements. | audit-controls.mjs, mapcheck.mjs, endurance.mjs |
| Input and game feel | Added standard controller navigation, stick dead zones, camera turning, actions, pause on disconnect and device prompts. Old keys survive P and H conflicts. | tests.mjs, audit-controls.mjs, movement.mjs, mobile.mjs |
| Light and surfaces | Distance sorting reassigned lamps at full brightness and short impacts evicted local sources. Fixed slots cross-fade through zero with separate capacity for impacts. The pool fixture measured zero lit jumps and zero pops across 600 frames at 4, 7 and 10 local slots. | audit-tools.mjs, gallery.mjs, sun.mjs |
| Loading, performance and stability | Buffers for visited patches previously stayed allocated until the player left the planet. Hidden patches now expire after five seconds. A failed browser save warns the player. Graphics loss pauses input until restoration. | stability.mjs, launch.mjs, audit-context.mjs, audit-controls.mjs |
| Maps and physics | The old audit omitted fungal nodes. The expanded run covered 1,258 solid proxies and 420 routes across nine worlds each on VANTA-07, MICA and FOXGLOVE. | audit-world.mjs --opengame, endurance.mjs |
| Sound, enemies and progression | The browser audit samples the post-compressor mix and checks movement using positions. Existing checks exercise the soundtrack files, individual crystals, armour, enemy moves, boss phases, upgrade routes, both rescue choices and earnings. | audit-controls.mjs, tests.mjs, shard-check.mjs, armour.mjs, frontier.mjs, matrix.mjs, story.mjs |

## Limits of the evidence

Scene checks use tangent-plane bounds for ground contact and colliders. Overlap and routes use spherical distances. The game has no staircases. The stair and brush-style fixtures test the instruments only. A pass cannot certify every triangle, seed or animation. Numbered frame times on shared software Chromium measure this runner. The 30-second watchdog catches stalls and is separate from a hardware FPS target.

Controller and touch events are simulated. Physical controller feel, real iOS memory, sustained Intel Arc frame rates and subjective sound balance still need device or listening tests. The single-player PlayCanvas game has no network lobbies, rhythm chart or OpenGame jam entry. Alternative art styles, marketing video workflows and platform submission tools are installed for separate work.
