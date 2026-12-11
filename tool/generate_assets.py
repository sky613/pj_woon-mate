"""Generate WoonMate's original pixel sprites and synthesized PCM effects."""
import json
import math
from pathlib import Path
import struct
import wave
import zlib

ROOT = Path(__file__).resolve().parents[1] / 'assets'
SIZE = 64
ANIMATIONS = {
    'Idle': [0, 1, 0, 2], 'Ready': [0, 3, 0, 3], 'Squat': [0, 4, 5, 4, 0],
    'PushUp': [6, 7, 8, 7, 6], 'DumbbellCurl': [9, 10, 11, 10, 9],
    'Crunch': [12, 13, 14, 13, 12], 'Plank': [7, 6, 7, 6],
    'Rest': [15, 16, 15, 17], 'DrinkWater': [15, 18, 19, 18],
    'Celebrate': [3, 20, 21, 20], 'Wave': [0, 22, 23, 22],
    'Stretch': [0, 24, 3, 24], 'Wipe': [15, 16, 25, 16],
}
PALETTE = {
    'edge': (91, 54, 37, 255), 'fur': (193, 115, 62, 255),
    'shade': (153, 81, 45, 255), 'light': (225, 151, 84, 255),
    'cream': (255, 202, 143, 255), 'pink': (227, 127, 101, 255),
    'eye': (61, 42, 39, 255), 'mint': (86, 126, 85, 255),
    'white': (247, 234, 192, 255), 'blue': (89, 155, 176, 255),
    'metal': (76, 77, 89, 255),
}


def png(width, height, pixels):
    def chunk(kind, data):
        return (struct.pack('>I', len(data)) + kind + data
                + struct.pack('>I', zlib.crc32(kind + data)))
    rows = b''.join(b'\0' + pixels[y * width * 4:(y + 1) * width * 4] for y in range(height))
    header = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def bear(frame, pixels, width, origin_x, origin_y):
    def paint(x, y, color):
        if 0 <= x < SIZE and 0 <= y < SIZE:
            start = ((origin_y + y) * width + origin_x + x) * 4
            pixels[start:start + 4] = bytes(PALETTE[color])

    def rect(x, y, w, h, color):
        for py in range(y, y + h):
            for px in range(x, x + w):
                paint(px, py, color)

    def oval(x, y, rx, ry, edge, fill=None):
        for py in range(y - ry, y + ry + 1):
            for px in range(x - rx, x + rx + 1):
                dx, dy = px - x, py - y
                if (dx / rx) ** 2 + (dy / ry) ** 2 <= 1.05:
                    inside = fill and (dx / max(1, rx - 2)) ** 2 + (dy / max(1, ry - 2)) ** 2 <= 1.1
                    paint(px, py, fill if inside else edge)

    low = {1: 1, 4: 4, 5: 8, 15: 9, 16: 10, 17: 9, 18: 9, 19: 8, 25: 9}
    horizontal = frame in (6, 7, 8, 12, 13, 14)
    cx = 32 if not horizontal else (19 if frame < 12 else 45)
    hy = 23 + low.get(frame, 0)
    if horizontal:
        hy = {6: 34, 7: 35, 8: 40, 12: 43, 13: 37, 14: 31}[frame]
    if frame in (20, 21):
        hy -= 4 if frame == 20 else 7
    body_x = (40 if frame < 12 else 27) if horizontal else 32
    body_y = min(46, hy + 19)
    grounded = 55 if frame not in (20, 21) else (51 if frame == 20 else 48)
    for x in ([18, 46] if horizontal else [23, 41]):
        oval(x, grounded, 8, 5, 'edge', 'shade')
        rect(x - 4, grounded - 1, 7, 2, 'fur')
    oval(body_x, body_y, 20 if horizontal else 15, 10 if horizontal else 15, 'edge', 'fur')
    oval(body_x + (3 if horizontal else 0), body_y + 3, 11, 8, 'light', 'cream')
    for side in (-1, 1):
        ax = body_x + side * (18 if horizontal else 13)
        ay = body_y + 1
        if frame in (3, 20, 21, 24) or (side == 1 and frame in (22, 23)):
            ax += side * 5
            ay -= 14 if frame in (3, 20, 22, 24) else 20
        if frame in (10, 11):
            ay -= (frame - 9) * 7
        if frame in (18, 19, 25) and side == 1:
            ax, ay = cx + 8, hy + 9
        oval(ax, ay, 5, 7, 'edge', 'fur')
        if frame in (9, 10, 11):
            rect(ax - 6, ay + 2, 12, 3, 'metal')
            rect(ax - 7, ay, 4, 7, 'metal')
            rect(ax + 4, ay, 4, 7, 'metal')

    for side in (-1, 1):
        oval(cx + side * 12, hy - 12, 6, 6, 'edge', 'shade')
        oval(cx + side * 12, hy - 12, 3, 3, 'pink')
    oval(cx, hy, 16, 14, 'edge', 'fur')
    oval(cx - 2, hy - 3, 12, 8, 'light')
    for side in (-1, 1):
        rect(cx + side * 7 - 1, hy - 2, 3, 1 if frame in (2, 16, 21) else 4, 'eye')
        rect(cx + side * 11 - 1, hy + 4, 3, 2, 'pink')
    oval(cx, hy + 6, 7, 5, 'cream')
    rect(cx - 2, hy + 3, 5, 3, 'eye')
    rect(cx, hy + 6, 1, 2, 'eye')
    rect(cx - 2, hy + 8, 5, 1, 'eye')
    if frame in (18, 19):
        rect(cx + 7, hy + (3 if frame == 19 else 11), 4, 8, 'blue')
        rect(cx + 8, hy + (2 if frame == 19 else 10), 2, 2, 'white')
    if frame == 25:
        rect(cx + 7, hy + 5, 7, 8, 'white')
    if frame in (20, 21):
        for x, y in ((7, 17), (55, 12), (51, 31), (11, 35)):
            rect(x - 2, y, 5, 1, 'cream')
            rect(x, y - 2, 1, 5, 'white')


def sprites():
    folder = ROOT / 'characters' / 'bear'
    folder.mkdir(parents=True, exist_ok=True)
    columns = 8
    width, height = columns * SIZE, 4 * SIZE
    pixels = bytearray(width * height * 4)
    for frame in range(26):
        bear(frame, pixels, width, frame % columns * SIZE, frame // columns * SIZE)
    (folder / 'bear.png').write_bytes(png(width, height, pixels))
    motions = {}
    for name, frames in ANIMATIONS.items():
        motion = {'frames': frames}
        if name in ('Squat', 'PushUp', 'DumbbellCurl', 'Crunch'):
            motion['phaseA'] = frames[:3]
            motion['hold'] = frames[2:3]
            motion['phaseB'] = frames[2:]
        if name == 'Plank':
            motion['hold'] = frames
        motions[name] = motion
    metadata = {'frameSize': SIZE, 'columns': columns, 'anchor': [32, 59], 'animations': motions}
    (folder / 'animations.json').write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf-8')


def tones():
    folder = ROOT / 'audio'
    folder.mkdir(parents=True, exist_ok=True)
    for name, frequencies in {
        'tick': [392], 'rep': [523], 'set': [523, 659], 'countdown': [784],
        'complete': [523, 659, 784, 1047],
    }.items():
        with wave.open(str(folder / f'{name}.wav'), 'wb') as sound:
            rate = 22050
            sound.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
            length = 0.055 if name in ('tick', 'countdown') else 0.085
            for frequency in frequencies:
                count = int(rate * length)
                for index in range(count):
                    envelope = min(1, index / 100, (count - index) / 280)
                    sample = int(6200 * envelope * math.sin(2 * math.pi * frequency * index / rate))
                    sound.writeframesraw(struct.pack('<h', sample))


def launcher_icon():
    """Square 1024 px app icon for Expo; the launcher applies its own mask."""
    sprite = bytearray(SIZE * SIZE * 4)
    bear(0, sprite, SIZE, 0, 0)
    dimension = 1024
    icon = bytearray(dimension * dimension * 4)
    for y in range(dimension):
        for x in range(dimension):
            u = int((x + 0.5) / dimension * 55) + 5
            v = int((y + 0.5) / dimension * 55)
            source = (v * SIZE + u) * 4
            color = sprite[source:source + 4]
            start = (y * dimension + x) * 4
            icon[start:start + 4] = color if color[3] else bytes((225, 233, 213, 255))
    folder = ROOT / 'icons'
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'bear.png').write_bytes(png(dimension, dimension, icon))


if __name__ == '__main__':
    sprites()
    tones()
    launcher_icon()
