"""Cut the tiles Route Ranger needs out of SirMalo's "HGSS for RMXP" sheets and pack them into a small atlas.

Run from the repo root (Pillow required):
    python -I games/route-ranger/tools/cut_tiles.py [vendor_dir] [--preview out.png]

Reads vendor/hgss-tiles/{NatureRMXP,UrbanRMXP}.png (git-ignored, never shipped) and writes
games/route-ranger/assets/tiles.png + tiles.json (name -> x, y, w, h). Only this cut-down atlas is committed.
Same sheet rules as games/legendary-hunt/tools/cut_tiles.py: 16 px grid, content columns 128 px wide at
x = 16 + 144 * k, pink = transparent key, yellow = empty tile (never cut).

Route Ranger draws the atlas at 1x (one 32 px route tile = one RMXP 32 px autotile cell; the camera zoom does the 2x).
Its forest is one tree per route tile, so single trees are rebuilt from the forest-clump blocks (four identical
interlocking trees on a 32 px lattice): the top half of each tree comes from the top row of the clump (crowns over
pink), the bottom half and trunk from the front row, left half from the left tree and right half from the right tree,
so no neighbour's pixels leak in. Flat route grass behind the trunks is keyed out (the darker shadow stays).
An autumn copy of the light tree is recoloured here (green hues -> orange/red); winter uses the sheet's snowy clump.
"""

import colorsys
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
args = sys.argv[1:]
PREVIEW = None
if '--preview' in args:
    i = args.index('--preview')
    PREVIEW = args[i + 1]
    del args[i : i + 2]
VENDOR = args[0] if args else os.path.join(REPO, 'vendor', 'hgss-tiles')
OUT = os.path.join(HERE, '..', 'assets')

KEYS = {'NatureRMXP.png': (240, 91, 161), 'UrbanRMXP.png': (240, 91, 161)}
YELLOW = (255, 245, 104)
GRASS = {(112, 216, 168), (112, 208, 168)}

N = 'NatureRMXP.png'
U = 'UrbanRMXP.png'

# name: (sheet, x0, y0, x1, y1)
PIECES = {
    # ground
    'grass_0': (N, 16, 0, 32, 16),
    'grass_1': (N, 32, 0, 48, 16),
    'grass_2': (N, 48, 0, 64, 16),
    'grass_3': (N, 16, 80, 32, 96),
    'grass_4': (N, 32, 80, 48, 96),
    'tuft': (N, 48, 80, 64, 96),
    'flower_o': (N, 64, 0, 80, 16),
    'flower_w': (N, 80, 0, 96, 16),
    'at_sand': (N, 80, 96, 144, 160),
    'fill_sand': (N, 32, 112, 64, 144),
    'at_dirt': (N, 80, 176, 144, 240),
    'fill_dirt': (N, 32, 192, 64, 224),
    'at_pond': (N, 80, 624, 144, 688),
    'fill_pond': (N, 32, 640, 64, 672),
    'at_tall': (N, 224, 96, 288, 160),
    'fill_tall': (N, 176, 112, 208, 144),
    # props
    'bush_a': (N, 640, 832, 672, 864),
    'bush_b': (N, 672, 832, 704, 864),
    'dead_tree': (N, 544, 704, 576, 768),
    'stump': (N, 512, 704, 544, 768),
    'rock_s1': (N, 448, 432, 464, 448),
    'rock_s2': (N, 464, 432, 480, 448),
    'bush_s': (N, 480, 432, 496, 448),
    'lilies': (N, 688, 720, 720, 752),
    'bridge': (U, 320, 720, 432, 816),
}

# forest clumps (sheet y of the block): rebuilt into single trees, see the docstring
CLUMPS = {'tree_dark': 0, 'tree_light': 96, 'tree_snow': 768}
TREE_X = 320  # left tree of the clump; the right one is at +32
OVER = 4  # crowns overhang their 32 px tile by 4 px each side

GUTTER = 2
ATLAS_W = 512


def near(c, k, tol):
    return abs(c[0] - k[0]) + abs(c[1] - k[1]) + abs(c[2] - k[2]) <= tol


def key_out(im, key):
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            p = px[x, y]
            if p[:3] == key or p[:3] == YELLOW:
                px[x, y] = (0, 0, 0, 0)
    return im


def cut(sheets, name, spec):
    sheet, x0, y0, x1, y1 = spec
    for v in (x0, y0, x1, y1):
        assert v % 16 == 0, f'{name}: {v} not on the 16 px grid'
    col0 = (x0 - 16) // 144
    assert x0 >= 16 + col0 * 144 and x1 <= 16 + col0 * 144 + 128, f'{name}: crosses a column divider'
    src = sheets[sheet]
    for ty in range(y0, y1, 16):
        for tx in range(x0, x1, 16):
            n = sum(1 for yy in range(ty, ty + 16) for xx in range(tx, tx + 16) if src.getpixel((xx, yy))[:3] == YELLOW)
            assert n in (0, 256), f'{name}: tile {tx},{ty} is partly yellow ({n})'
    return key_out(src.crop((x0, y0, x1, y1)).copy(), KEYS[sheet])


def tree(sheets, y0):
    """One 40x64 tree (32 px tile + 4 px overhang each side), bottom = trunk base."""
    src = sheets[N]
    out = Image.new('RGBA', (32 + 2 * OVER, 64), (0, 0, 0, 0))
    po = out.load()
    for v in range(64):
        for u in range(-OVER, 32 + OVER):
            # the right tree's 4 px overhang runs into the sheet's colour swatches, so mirror the left one instead
            right = 16 <= u < 32
            x = TREE_X + (31 - u if u >= 32 else u) + (32 if right else 0)
            y = y0 + v if v < 32 else y0 + 32 + v  # top row for the crown top, front row below
            p = src.getpixel((x, y))
            if p[:3] == KEYS[N] or p[:3] == YELLOW or (v >= 48 and p[:3] in GRASS):
                continue
            if v >= 48 and min(p[:3]) >= 170:  # the snowy clump stands on snow, not grass: key that out too
                continue
            po[u + OVER, v] = p
    return out


def autumn(im):
    """green crown -> autumn orange / red (trunk browns and shadows keep their hue)"""
    out = im.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if not a:
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if 0.12 < h < 0.36 and s > 0.25 and y < 52:
                k = (x * 7 + y * 3) % 11 / 11
                nh = 0.07 + 0.04 * k if v > 0.45 else 0.02
                nr, ng, nb = colorsys.hsv_to_rgb(nh, min(1, s * 1.15), min(1, v * 1.08))
                px[x, y] = (int(nr * 255), int(ng * 255), int(nb * 255), a)
    return out


def main():
    sheets = {f: Image.open(os.path.join(VENDOR, f)).convert('RGBA') for f in (N, U)}
    imgs = {n: cut(sheets, n, s) for n, s in PIECES.items()}
    for n, y0 in CLUMPS.items():
        imgs[n] = tree(sheets, y0)
    imgs['tree_autumn'] = autumn(imgs['tree_light'])
    imgs['tree_autumn2'] = autumn(imgs['tree_dark'])
    order = sorted(imgs, key=lambda n: (-imgs[n].height, -imgs[n].width, n))
    x = y = GUTTER
    shelf = 0
    rects = {}
    for n in order:
        im = imgs[n]
        if x + im.width + GUTTER > ATLAS_W:
            x = GUTTER
            y += shelf + GUTTER
            shelf = 0
        rects[n] = (x, y, im.width, im.height)
        x += im.width + GUTTER
        shelf = max(shelf, im.height)
    h = (y + shelf + GUTTER + 15) // 16 * 16
    atlas = Image.new('RGBA', (ATLAS_W, h), (0, 0, 0, 0))
    for n, (ax, ay, w, hh) in rects.items():
        atlas.paste(imgs[n], (ax, ay))
    bad = 0
    apx = atlas.load()
    for i in range(atlas.width * atlas.height):
        p = apx[i % atlas.width, i // atlas.width]
        if p[3] and any(near(p, k, 30) for k in ((240, 91, 161), YELLOW)):
            bad += 1
    assert bad == 0, f'{bad} pink/yellow-ish pixels left in the atlas'
    os.makedirs(OUT, exist_ok=True)
    atlas.save(os.path.join(OUT, 'tiles.png'), optimize=True)
    with open(os.path.join(OUT, 'tiles.json'), 'w', encoding='utf-8') as f:
        json.dump({n: {'x': r[0], 'y': r[1], 'w': r[2], 'h': r[3]} for n, r in sorted(rects.items())}, f, indent=1)
    print(f'atlas {ATLAS_W}x{h}, {len(rects)} pieces, 0 key-colour pixels')
    if PREVIEW:
        # a 6x4 forest patch on grass, painted back to front like the game does, at 3x
        pv = Image.new('RGBA', (8 * 32, 7 * 32), (112, 216, 168, 255))
        for name, ox in (('tree_dark', 0), ('tree_autumn', 4)):
            for r in range(5):
                for c in range(3 + (r % 2)):
                    t = imgs[name if (r + c) % 4 else 'tree_light' if name == 'tree_dark' else 'tree_autumn2']
                    pv.alpha_composite(t, ((ox + c) * 32 - OVER + 8, r * 32 + 32 - 64 + 40))
        pv.resize((pv.width * 3, pv.height * 3), Image.NEAREST).save(PREVIEW)


if __name__ == '__main__':
    main()
