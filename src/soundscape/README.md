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
- **Crossfades:** switching soundscapes (a scene pad, or another ambience in
  run mode) fades over `SWITCH_FADE` (3 s); sliders follow straight away and
  cut a fade short.
- **`span`:** loop only part of a recording, for one that changes partway
  (rain easing off near the end).
- **Lazy loading:** an element's files load the first time its slider goes
  above zero, and effects load on first use. Decoded audio is about 1 MB per
  second, so loading everything up front would take ~600 MB.

User-saved scenes live in `localStorage` (`soundscape-scenes`).

## Sounds: all CC0

Every sound comes from Freesound under CC0 1.0 (public domain), so the set can
be shared and shipped freely, and the files are committed in `public/sounds/`.
`CREDITS.md` lists the source and recordist of each file. Long loops are cut to
their first two minutes (about 54 MB for the whole set): the engine decodes a
whole file, so a ten-minute loop costs players download and memory for nothing.
`scripts/fetch-poc-sounds.sh --force` rebuilds the set from Freesound, trims
included. When adding a sound, pick a CC0 recording, add it to the script and to
`CREDITS.md`, and commit the file.

Most recordings aren't cut as seamless loops, so a faint seam can be heard
where a loop wraps around.
