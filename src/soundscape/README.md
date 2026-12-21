# Soundscape (proof of concept)

A dynamic ambience mixer. The user sets *intensities* (rain, wind, thunder) and
*where they are* (outside, under a roof, inside, cave); the engine decides which
recordings play, how loud, and how they're filtered.

- `definitions.ts`: the data. Each loop element has layers with volume curves
  over its slider; thunder is event-based; locations define muffling, reverb
  and their own ambience; scenes are just saved combinations of the controls.
- `engine.ts`: the Web Audio mixer (layer gains, wind gusts, thunder strikes
  cut from the recording, synthetic room/cave reverb, smooth transitions).

To add an element (fire, crowd, wildlife...), add an entry to `ELEMENTS` with
its layers and drop the files in `public/sounds/`.

## Sounds: POC only

`public/sounds/` is git-ignored. Run `scripts/fetch-poc-sounds.sh` to download
the files from [Moodist](https://github.com/remvze/moodist). Its sounds are a
mix of the Pixabay Content License and CC0, with no record of which file is
which. That's fine for trying the concept locally, but **not** for publishing or
a commercial product. Before shipping, replace each file with one whose source
and licence are known (e.g. Freesound filtered to CC0) and keep a credits list.
