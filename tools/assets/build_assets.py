"""Build GameForge's ready-to-use asset library.

  python3 tools/assets/build_assets.py [kenney_src_dir]

Writes assets/models/<id>.glb and assets/catalog.json (thumbnails come from tools/assets/thumbs.mjs).
- Building Blocks: Kenney models (CC0) from Kenney's own GitHub starter kits. Each .glb gets its
  texture packed inside and its size baked in (a root node scale) so 1 unit = 1 metre next to PIP (1.6 m).
- GameForge Originals: procedural lava-world models from originals.py.
Each catalog entry carries source, creator, licence, worlds, category, behaviours and Remix support.
"""
import json, os, sys, hashlib
import numpy as np
import glb
from originals import ORIGINALS

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
SRC = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/assets-src'
OUT = os.path.join(REPO, 'assets', 'models')
ALL = ['lava', 'space', 'candy', 'jungle', 'snow', 'city', 'haunted']
STONE = ['lava', 'jungle', 'haunted', 'snow']
KIT = {
    'plat': ('Starter-Kit-3D-Platformer/models', 'https://github.com/KenneyNL/Starter-Kit-3D-Platformer', 'Kenney 3D Platformer Kit'),
    'fps': ('Starter-Kit-FPS/models', 'https://github.com/KenneyNL/Starter-Kit-FPS', 'Kenney FPS Kit'),
    'arena': ('Starter-Kit-Basic-Scene/sample/Mini Arena/Models/GLB format', 'https://github.com/KenneyNL/Starter-Kit-Basic-Scene', 'Kenney Mini Arena'),
    'city': ('Starter-Kit-City-Builder/models', 'https://github.com/KenneyNL/Starter-Kit-City-Builder', 'Kenney City Builder Kit'),
    'race': ('Starter-Kit-Racing/models', 'https://github.com/KenneyNL/Starter-Kit-Racing', 'Kenney Racing Kit'),
}
# kit, file, id, name, category, scale, default behaviour, other behaviours, worlds
KENNEY = [
    ('plat', 'platform', 'kn-platform', 'Platform', 'platforms', 1.5, 'platform', ['move', 'bounce', 'crumble', 'solid', 'deco'], ALL),
    ('plat', 'platform-medium', 'kn-platform-medium', 'Platform (medium)', 'platforms', 1.5, 'platform', ['move', 'bounce', 'crumble', 'solid', 'deco'], ALL),
    ('plat', 'platform-large', 'kn-platform-large', 'Platform (large)', 'platforms', 1.5, 'platform', ['move', 'solid', 'deco'], ALL),
    ('plat', 'platform-grass-large-round', 'kn-platform-round', 'Round Grass Platform', 'platforms', 1.4, 'platform', ['move', 'solid', 'deco'], ['jungle', 'candy', 'city']),
    ('plat', 'platform-falling', 'kn-platform-falling', 'Falling Platform', 'platforms', 1.5, 'crumble', ['platform', 'move', 'deco'], ALL),
    ('plat', 'brick', 'kn-brick', 'Brick Block', 'obstacles', 1.5, 'solid', ['platform', 'crumble', 'deco'], ALL),
    ('plat', 'block-coin', 'kn-block-coin', 'Coin Block', 'interactive', 1.5, 'solid', ['platform', 'bounce', 'deco'], ALL),
    ('plat', 'coin', 'kn-coin', 'Coin', 'collectibles', 2.0, 'coin', ['deco'], ALL),
    ('plat', 'flag', 'kn-flag', 'Finish Flag', 'interactive', 1.6, 'goal', ['deco', 'checkpoint'], ALL),
    ('plat', 'cloud', 'kn-cloud', 'Puffy Cloud', 'effects', 2.0, 'deco', ['platform', 'bounce'], ['candy', 'snow', 'city', 'lava']),
    ('plat', 'grass', 'kn-grass', 'Grass Tuft', 'vegetation', 2.0, 'deco', [], ['jungle', 'city', 'candy']),
    ('fps', 'wall-high', 'kn-wall-high', 'Tall Wall', 'buildings', 1.5, 'solid', ['deco', 'platform'], ALL),
    ('fps', 'wall-low', 'kn-wall-low', 'Low Wall', 'buildings', 1.5, 'solid', ['deco', 'platform'], ALL),
    ('fps', 'platform-large-grass', 'kn-platform-grass', 'Grassy Platform', 'platforms', 1.5, 'platform', ['move', 'solid', 'deco'], ['jungle', 'candy', 'city']),
    ('fps', 'enemy-flying', 'kn-enemy-flying', 'Flying Bot', 'enemies', 1.4, 'danger', ['deco', 'move'], ['space', 'city', 'haunted', 'lava']),
    ('arena', 'block', 'kn-stone-block', 'Stone Block', 'platforms', 2.0, 'platform', ['move', 'solid', 'crumble', 'bounce', 'deco'], STONE),
    ('arena', 'stairs', 'kn-stairs', 'Stone Stairs', 'platforms', 2.0, 'platform', ['solid', 'deco'], STONE),
    ('arena', 'bricks', 'kn-rubble', 'Rubble', 'decorations', 2.0, 'deco', ['solid'], STONE),
    ('arena', 'column', 'kn-column', 'Stone Column', 'buildings', 2.0, 'solid', ['platform', 'deco'], STONE),
    ('arena', 'column-damaged', 'kn-column-broken', 'Broken Column', 'buildings', 2.0, 'platform', ['solid', 'deco'], STONE),
    ('arena', 'wall', 'kn-stone-wall', 'Stone Wall', 'buildings', 2.0, 'solid', ['deco', 'platform'], STONE),
    ('arena', 'wall-gate', 'kn-stone-gate', 'Stone Gate', 'buildings', 2.0, 'deco', ['solid'], STONE),
    ('arena', 'wall-corner', 'kn-wall-corner', 'Wall Corner', 'buildings', 2.0, 'solid', ['deco'], STONE),
    ('arena', 'statue', 'kn-statue', 'Statue', 'decorations', 2.0, 'solid', ['deco'], STONE),
    ('arena', 'trophy', 'kn-trophy', 'Trophy', 'collectibles', 2.0, 'goal', ['coin', 'deco'], ALL),
    ('arena', 'banner', 'kn-banner', 'Banner', 'decorations', 2.0, 'deco', [], STONE),
    ('arena', 'tree', 'kn-tree', 'Tree', 'vegetation', 2.0, 'deco', ['solid'], ['jungle', 'snow', 'city', 'candy', 'haunted']),
    ('city', 'building-small-a', 'kn-building-a', 'House', 'buildings', 4.0, 'solid', ['platform', 'deco'], ['city']),
    ('city', 'building-small-b', 'kn-building-b', 'Shop Building', 'buildings', 4.0, 'solid', ['platform', 'deco'], ['city']),
    ('city', 'building-small-c', 'kn-building-c', 'Tall Building', 'buildings', 4.0, 'solid', ['platform', 'deco'], ['city']),
    ('city', 'building-small-d', 'kn-building-d', 'Corner Shop', 'buildings', 4.0, 'solid', ['platform', 'deco'], ['city']),
    ('city', 'building-garage', 'kn-garage', 'Garage', 'buildings', 4.0, 'solid', ['platform', 'deco'], ['city']),
    ('city', 'grass-trees', 'kn-park', 'Park Trees', 'vegetation', 4.0, 'deco', ['solid'], ['city', 'jungle']),
    ('city', 'grass-trees-tall', 'kn-park-tall', 'Tall Park Trees', 'vegetation', 4.0, 'deco', ['solid'], ['city', 'jungle']),
    ('city', 'pavement-fountain', 'kn-fountain', 'Fountain', 'decorations', 4.0, 'solid', ['deco', 'bounce'], ['city', 'candy']),
    ('city', 'road-straight-lightposts', 'kn-street', 'Street with Lights', 'terrain', 4.0, 'platform', ['deco'], ['city']),
    ('race', 'vehicle-truck-red', 'kn-truck-red', 'Red Truck', 'vehicles', 1.6, 'solid', ['platform', 'move', 'deco'], ['city']),
    ('race', 'vehicle-truck-yellow', 'kn-truck-yellow', 'Yellow Truck', 'vehicles', 1.6, 'solid', ['platform', 'move', 'deco'], ['city']),
    ('race', 'vehicle-motorcycle', 'kn-motorcycle', 'Motorcycle', 'vehicles', 1.5, 'solid', ['deco', 'move'], ['city']),
    ('race', 'track-bump', 'kn-bump', 'Jump Ramp', 'interactive', 1.0, 'bounce', ['platform', 'deco'], ['city', 'candy', 'space']),
]
# engine items: drawn by the game itself (no model file); the editor turns them into spec entries
ENGINE = [
    ('gf-spawn', 'PIP Start', 'interactive', 'spawn'), ('gf-goal', 'Goal Flag', 'interactive', 'goal'),
    ('gf-coin', 'Coin', 'collectibles', 'coin'), ('gf-checkpoint', 'Checkpoint', 'interactive', 'checkpoint'),
    ('gf-robot', 'Robot', 'enemies', 'enemy:robot'), ('gf-slime', 'Slime', 'enemies', 'enemy:slime'),
    ('gf-drone', 'Drone', 'enemies', 'enemy:drone'), ('gf-monster', 'Monster', 'enemies', 'enemy:monster'),
    ('gf-ghost', 'Ghost', 'enemies', 'enemy:ghost'), ('gf-spikes', 'Spike Trap', 'obstacles', 'hazard:spikes'),
    ('gf-spinner', 'Spinning Bar', 'obstacles', 'hazard:spinner'), ('gf-box', 'Block Platform', 'platforms', 'platform'),
    ('gf-bounce', 'Bounce Pad', 'interactive', 'platform:bounce'), ('gf-crumble', 'Crumbly Block', 'platforms', 'platform:crumble'),
]
SCULPT_OPS = ['sculpt', 'smooth', 'flatten', 'paint', 'tint', 'add-shapes', 'resize-parts', 'effects']


def baked(j, s):
    """Wrap the scene's root nodes in one node scaled by s (bakes the size into the file)."""
    sc = j['scenes'][j.get('scene', 0)]
    j['nodes'].append({'name': 'GF_Root', 'scale': [s, s, s], 'children': list(sc['nodes'])})
    sc['nodes'] = [len(j['nodes']) - 1]
    return j


def entry(id_, name, cat, beh, behs, worlds, lib, lo, hi, tris, tex, size, src=None, creator='GameForge', lic='GameForge Original (owned by the site owner)', rigged=False):
    d = hi - lo
    e = {'id': id_, 'name': name, 'lib': lib, 'cat': cat, 'model': 'assets/models/' + id_ + '.glb', 'thumb': 'assets/thumbs/' + id_ + '.png',
         'worlds': worlds, 'kinds': ['race', 'boss', 'coins'], 'style': 'stylized',
         'dims': [round(float(d[0]), 2), round(float(d[1]), 2), round(float(d[2]), 2)],
         'lb': [round(float(x), 3) for x in list(lo) + list(hi)],
         'beh': beh, 'behs': [beh] + [b for b in behs if b != beh], 'collision': 'box',
         'place': 'ground' if beh in ('platform', 'solid', 'deco', 'danger', 'bounce', 'crumble') else 'surface',
         'remix': not rigged, 'ops': [] if rigged else SCULPT_OPS,
         'tris': int(tris), 'tex': int(tex), 'kb': round(size / 1024, 1),
         'source': src, 'creator': creator, 'license': lic, 'version': 1}
    flags = []
    if size > 2 * 1024 * 1024:
        flags.append('over 2 MB')
    if tex > 1024:
        flags.append('texture over 1024')
    if tris > 20000:
        flags.append('over 20k triangles')
    if flags:
        e['flags'] = flags
    return e


def main():
    os.makedirs(OUT, exist_ok=True)
    cat = []
    for kit, f, id_, name, c, s, beh, behs, worlds in KENNEY:
        d, url, kitname = KIT[kit]
        p = os.path.join(SRC, d, f + '.glb')
        j, b = glb.read(p)
        j, b = glb.embed_images(j, b, os.path.dirname(p))
        j = baked(j, s)
        j.setdefault('asset', {})['copyright'] = 'Kenney (www.kenney.nl), CC0 1.0'
        data = glb.write(j, b)
        open(os.path.join(OUT, id_ + '.glb'), 'wb').write(data)
        lo, hi, tris, tex = glb.stats(*glb.read(data))
        cat.append(entry(id_, name, c, beh, behs, worlds, 'blocks', lo, hi, tris, tex, len(data), src=url + ' (' + kitname + ', models/' + f + '.glb)',
                         creator='Kenney (kenney.nl)', lic='CC0 1.0 (public domain): free to use, change and share, no credit needed'))
    for id_, maker, name, c, beh, behs, worlds in ORIGINALS:
        data = maker().glb(extras={'gfAsset': id_})
        open(os.path.join(OUT, id_ + '.glb'), 'wb').write(data)
        lo, hi, tris, tex = glb.stats(*glb.read(data))
        cat.append(entry(id_, name, c, beh, behs, worlds, 'originals', lo, hi, tris, tex, len(data), src='tools/assets/originals.py'))
    for id_, name, c, k in ENGINE:
        cat.append({'id': id_, 'name': name, 'lib': 'originals', 'cat': c, 'engine': k, 'worlds': ALL, 'remix': False, 'thumb': None,
                    'source': 'GameForge engine', 'creator': 'GameForge', 'license': 'GameForge Original', 'version': 1})
    h = hashlib.sha1(json.dumps(cat, sort_keys=True).encode()).hexdigest()[:10]
    out = {'version': 1, 'hash': h, 'libs': {'originals': 'GameForge Originals', 'blocks': 'Building Blocks', 'mine': 'My Creations'},
           'cats': ['terrain', 'platforms', 'buildings', 'vegetation', 'decorations', 'obstacles', 'enemies', 'collectibles', 'interactive', 'effects', 'vehicles'],
           'behaviours': ['deco', 'solid', 'platform', 'move', 'bounce', 'crumble', 'danger', 'coin', 'checkpoint', 'goal'],
           'assets': cat}
    json.dump(out, open(os.path.join(REPO, 'assets', 'catalog.json'), 'w'), indent=1)
    lava = [a for a in cat if 'lava' in a['worlds']]
    print(len(cat), 'assets,', len(lava), 'for Lava Volcano;', sum(1 for a in cat if a.get('flags')), 'flagged')


if __name__ == '__main__':
    main()
