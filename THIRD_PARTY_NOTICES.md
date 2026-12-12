# Third-party notices

SPOREFALL's art, audio, music and fonts are **original and generated procedurally in code** at runtime. The release ZIP contains no third-party art, audio or font files.

## Software shipped in the release build

The release bundle (`release/sporefall-itch.zip` → `assets/index-*.js`) contains exactly one third-party runtime package. The same notice ships inside the ZIP as `THIRD_PARTY_NOTICES.txt` (source: `public/THIRD_PARTY_NOTICES.txt`) and is shown on the in-game **Credits** screen.

| Package | Version | Licence | Copyright | How it is used |
|---|---|---|---|---|
| [PlayCanvas Engine](https://github.com/playcanvas/engine) (`playcanvas`) | 2.24.4 (pinned) | MIT | © 2011–2026 PlayCanvas Ltd. | Rendering, scene graph, math; bundled from `node_modules/playcanvas/build/playcanvas.mjs` |

### How this list was checked (chunk 14b)
- `package.json` `dependencies` has one entry, `playcanvas` (exact version 2.24.4). Its own `dependencies` (`@types/webxr`, `@webgpu/types`) are TypeScript type packages only and emit no code.
- Every bare import in `src/` is `from 'playcanvas'` (`grep -rhoE "from '[^.][^']*'" src`); there are no other runtime imports.
- The only licence header in PlayCanvas's ESM build is its own MIT header. Optional engine parts carrying third-party notices (for example the dynamic-sky cloud shader adapted from MIT-licensed Godot demo code) are **not** in the bundle (tree-shaken; checked by searching the built bundle for their identifiers).
- `tests/unit/ui.test.ts` ("credits stay in sync") fails if a runtime dependency is added without being credited, or if the credited version drifts from `package.json`.

### PlayCanvas Engine — MIT License

```
Copyright (c) 2011-2026 PlayCanvas Ltd.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## Acknowledgement (no licence obligation)
- The seeded 3D simplex noise in `src/math/noise.ts` follows Stefan Gustavson's public-domain reference implementation ("Simplex noise demystified", 2005).

## Development tools (not shipped)
Used to build and test the game; none of their code is in the release ZIP: Vite (MIT), TypeScript (Apache-2.0), Vitest (MIT), Playwright (Apache-2.0), fflate (MIT, used by the packaging scripts), @types/node (MIT).
