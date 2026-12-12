# SPOREFALL audio previews (chunk 12)

Rendered offline from the game's own procedural recipes and score (nothing recorded or downloaded) by
`AUDIO_PREVIEW=1 npx vitest run tests/unit/audioPreview.test.ts`. Mono, 20 kHz, 16-bit WAV, each file
peak-normalised to −1 dBFS (the balance within a file is the game's: definition volumes, distance model and
default bus gains). The game itself renders at the device rate (SFX) / 32 kHz stereo (score); these are
reduced previews to keep the repository small. Nobody has listened to them yet.

| File | Length | What it is |
|---|---|---|
| `music-title.wav` | 20.0 s | Title screen: exploration bed + the SPOREFALL leitmotif on glass bell (one 20 s loop, 96 BPM, D minor). |
| `music-tour.wav` | 60.0 s | Adaptive score driven by the real MusicDirector: 0s explore → 9s alert → 15s agitated → 20s hostile → 27s heart → 35s channel → 39s holdout → 46s countdown → 53s escape (1.6 s cross-fades, stems never restart). |
| `music-stings-ornaments.wav` | 20.0 s | Success sting, failure sting, then a bar-line ornament (a bell phrase the director drops over the exploration bed). |
| `mix-hostile-combat.wav` | 10.0 s | Hostile-band music with a scripted skirmish at default volumes: skitter tell/bite, shield hit, carbine + hit ticks/crit/kill, sporeling tell/spit, HP damage, leaper tell/landing, scatter + armour deflect, bulwark tell/impact, pickup notes. Checks that telegraphs and hit feedback read above the music. |
| `sfx-weapons-mining.wav` | 12.6 s | Weapons (carbine ×3 variations, dry click, reload phases, swap, scatter boom, arc crackle + chain), mining (loop excerpt, sparks, crystal fracture, final chime). |
| `sfx-creatures.wav` | 20.1 s | Per species: telegraph → attack → death for Skitter, Sporeling, Leaper (landing), Bulwark (impact); Nodekeeper spawn, wave tell, fan tell, death. |
| `sfx-player-ui.wav` | 18.0 s | Footsteps ×2 per surface (rock, glass, cinder, fungal), jump + soft landing, dash + heavy landing; hit / crit / armour / kill, shield hit / break, HP damage, heal; the ascending pickup motif; purchase, unaffordable, click, back, objective complete. |
| `sfx-hearts-escape.wav` | 22.9 s | Network-wake bass hit, shield break / heart reveal, heart pulse (harvest), beacon start, countdown warning, shuttle arrival, launch. |
| `ambience-beds.wav` | 18.7 s | Ambience (2.2 s excerpts of the 12 s seamless loops): deep space drone, distant sun hum, biome beds — calm (Safehaven), glass reef, cinder vents, organic heart worlds, Last Light outpost — then an alien chirp. |

Total: 7.72 MB.
