# Credits

SPOREFALL uses the supplied design and visual direction. OpenAI Codex generated the project code, procedural models, shader, user interface and synthesised audio. No external art or music is loaded.

- PlayCanvas Engine 2.24.4, PlayCanvas Ltd., MIT. See public/PlayCanvas.txt.
- Barlow Condensed by the Barlow project authors and Space Grotesk by the Space Grotesk project authors. Both are bundled from Fontsource under SIL Open Font License 1.1. See public/barlow-condensed.txt and public/space-grotesk.txt.

All three third-party notices are also at the root of the runtime archive. Review applicable AI disclosure requirements before entering a jam.

## Pip

The 23 original English dialogue lines in dialogue.json were rendered locally with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) using a blend of the af_heart and af_bella synthetic voices, the [ONNX Community full-precision conversion](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) and kokoro-js 1.2.1. The model and rendering library are Apache-2.0 licensed. The game distributes the processed MP3 recordings. Playback uses no speech service or voice model at runtime.
