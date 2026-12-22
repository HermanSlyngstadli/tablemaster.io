#!/bin/bash
# Downloads the soundscape POC sounds from Moodist (github.com/remvze/moodist)
# into public/sounds/. They are git-ignored on purpose: Moodist's sounds are a
# mix of Pixabay Content License and CC0 with no per-file record, so they are
# fine for a local proof of concept but not cleared for redistribution or a
# product. Replace with sounds you can trace (e.g. Freesound CC0) before shipping.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p public/sounds
base="https://raw.githubusercontent.com/remvze/moodist/main/public/sounds"
for f in rain/light-rain rain/rain-on-leaves rain/heavy-rain rain/rain-on-tent rain/rain-on-window rain/thunder \
         nature/wind nature/wind-in-trees nature/howling-wind nature/droplets \
         animals/wolf animals/owl animals/crows animals/horse-gallop animals/seagulls \
         things/singing-bowl things/bubbles \
         nature/campfire nature/river nature/waterfall \
         places/cafe places/restaurant places/crowded-bar urban/crowd; do
    out="public/sounds/$(basename "$f").mp3"
    [ -f "$out" ] && continue
    echo "Downloading $f"
    curl -sfL -o "$out" "$base/$f.mp3"
done
echo "Done: $(ls public/sounds | wc -l | tr -d ' ') files in public/sounds"
