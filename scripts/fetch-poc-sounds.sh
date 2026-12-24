#!/bin/bash
# Downloads the soundscape's sounds from Freesound into public/sounds/.
# Every file is CC0 1.0 (public domain); public/sounds/CREDITS.md lists the
# source and author of each. These are Freesound's HQ previews (128 kbps MP3),
# which need no login; the originals would need a Freesound account.
# Re-run with --force to replace files that are already there.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p public/sounds
force=${1:-}
cdn="https://cdn.freesound.org/previews"
# file name | Freesound preview path (sound id _ user id)
while IFS='|' read -r name path; do
    [ -z "$name" ] && continue
    out="public/sounds/$name.mp3"
    [ -f "$out" ] && [ "$force" != "--force" ] && continue
    echo "Downloading $name"
    id=${path%%_*}
    # In parallel: Freesound's CDN is slow per connection. Write to a temp
    # file so an interrupted download isn't mistaken for a finished one.
    (curl -sfL --retry 3 -o "$out.part" "$cdn/$((id / 1000))/$path-hq.mp3" && mv "$out.part" "$out" \
        || { echo "Failed: $name" >&2; rm -f "$out.part"; }) &
done <<'EOF'
light-rain|200273_2322692
rain-on-leaves|536843_2061858
heavy-rain|56311_91374
rain-on-tent|251233_2367966
rain-on-window|648529_457982
thunder|446753_1790434
wind|167684_1661766
wind-in-trees|150174_229898
howling-wind|250036_389377
campfire|729396_12863902
river|433589_5618682
waterfall|130231_865981
cafe|482990_8972317
restaurant|28204_43834
crowded-bar|178525_2200015
crowd|178247_2103700
droplets|177958_985466
wolf|398430_3862281
owl|465697_9159316
crows|214869_3749344
horse-gallop|165532_1799601
seagulls|353416_1149179
singing-bowl|400819_4118562
bubbles|361540_914016
EOF
wait
echo "Done: $(ls public/sounds/*.mp3 | wc -l | tr -d ' ') sounds in public/sounds"
