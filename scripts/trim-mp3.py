#!/usr/bin/env python3
"""Cut an MP3 down to its first N seconds, without re-encoding.

    python3 scripts/trim-mp3.py file.mp3 120

MP3 is a run of independent frames, so keeping whole frames from the start
gives a valid, shorter file at the same quality. Handles MPEG-1/2/2.5 Layer
III, skips an ID3v2 tag, and fixes the frame and byte counts in a Xing/Info
header so players report the new length. Standard library only.
"""
import struct
import sys

BITRATES = {  # kbps, Layer III
    1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
}
RATES = {3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000]}


def frames(data, pos):
    """Yields (offset, length, samples) for each frame from pos."""
    while pos + 4 <= len(data):
        h = struct.unpack('>I', data[pos:pos + 4])[0]
        if (h >> 21) & 0x7FF != 0x7FF:
            raise ValueError(f'lost frame sync at byte {pos}')
        version = (h >> 19) & 3  # 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
        layer = (h >> 17) & 3
        bitrate_i = (h >> 12) & 15
        rate_i = (h >> 10) & 3
        padding = (h >> 9) & 1
        if layer != 1 or version == 1 or bitrate_i in (0, 15) or rate_i == 3:
            raise ValueError(f'not an MPEG Layer III frame at byte {pos}')
        mpeg1 = version == 3
        bitrate = BITRATES[1 if mpeg1 else 2][bitrate_i] * 1000
        rate = RATES[version][rate_i]
        samples = 1152 if mpeg1 else 576
        length = (samples // 8) * bitrate // rate + padding
        yield pos, length, samples, rate
        pos += length


def trim(path, seconds):
    data = open(path, 'rb').read()
    start = 0
    if data[:3] == b'ID3':
        size = data[6:10]
        start = 10 + ((size[0] << 21) | (size[1] << 14) | (size[2] << 7) | size[3])
    out = bytearray(data[:start])
    elapsed, kept, xing = 0.0, 0, None
    for i, (pos, length, samples, rate) in enumerate(frames(data, start)):
        frame = data[pos:pos + length]
        tag = max(frame.find(b'Xing'), frame.find(b'Info')) if i == 0 else -1
        if tag >= 0:
            xing = (len(out) + tag, frame[tag + 4:tag + 8])
        elif elapsed >= seconds:
            break
        else:
            elapsed += samples / rate
            kept += 1
        out += frame
    if xing:
        at, flags = xing
        flags = struct.unpack('>I', flags)[0]
        field = at + 8
        if flags & 1:  # frame count
            out[field:field + 4] = struct.pack('>I', kept)
            field += 4
        if flags & 2:  # byte count
            out[field:field + 4] = struct.pack('>I', len(out))
    open(path, 'wb').write(out)
    return elapsed


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    kept = trim(sys.argv[1], float(sys.argv[2]))
    print(f'{sys.argv[1]}: kept {kept:.1f} s')
