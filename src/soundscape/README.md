# Soundscape (proof of concept)

A dynamic ambience mixer. The user sets *intensities* (weather: rain, wind,
thunder; surroundings: fire, water, crowd) and *where they are* (outside, under
a roof, inside, cave); the engine decides which recordings play, how loud, and
how they're filtered.

- `definitions.ts`: the data. Each loop element has layers with volume curves
  over its slider; thunder is event-based; locations define muffling, reverb
  and their own ambience; scenes are just saved combinations of the controls.
  `STORM` maps the "Overall weather" slider onto rain, wind and thunder.
- `engine.ts`: the Web Audio mixer (layer gains, gusts and flicker, thunder
  strikes cut from the recording, synthetic room/cave reverb, smooth
  transitions, manual effects).

To add an element (wildlife, sea...), add an entry to `ELEMENTS` with its
layers and drop the files in `public/sounds/`. Things worth knowing:

- **Levelling:** every loop is measured and brought to a common loudness
  before its curve applies, so a curve value of 1 means "a typical layer at
  full volume" whatever the recording's own level.
- **`rate`:** the same recording at another speed can be its own layer
  (a slowed campfire is the bonfire roar; a sped-up river is the trickle).
- **`local`:** sounds where you are (fire, crowd) aren't muffled by walls.
- **Lazy loading:** an element's files load the first time its slider goes
  above zero, and effects load on first use. Decoded audio is about 1 MB per
  second, so loading everything up front would take ~600 MB.

User-saved scenes live in `localStorage` (`soundscape-scenes`).

## Sounds: POC only

`public/sounds/` is git-ignored. Run `scripts/fetch-poc-sounds.sh` to download
the files from [Moodist](https://github.com/remvze/moodist). Its sounds are a
mix of the Pixabay Content License and CC0, with no record of which file is
which. That's fine for trying the concept locally, but **not** for publishing or
a commercial product. Before shipping, replace each file with one whose source
and licence are known (e.g. Freesound filtered to CC0) and keep a credits list.
