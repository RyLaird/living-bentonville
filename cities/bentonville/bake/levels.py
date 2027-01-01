"""Our own difficulty ratings (cities/bentonville/trail_levels.json), as OpenStreetMap's mtb:scale:imba numbers."""
import json, os

CITY_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
IMBA = {'easiest': '0', 'easy': '1', 'intermediate': '2', 'difficult': '3', 'extreme': '4'}


def own_levels(merged):
    """Trail id -> our rating, for the merged trails (trails_merged.geojson) that we rate. Says which listed names match none."""
    read = lambda f: json.load(open(os.path.join(CITY_DIR, f), encoding='utf8'))
    label = read('systems.json').get('labels', {})
    want = {(s, n): IMBA[lv] for s, by in read('trail_levels.json')['systems'].items() for lv, names in by.items() for n in names}
    out, met = {}, set()
    for t in merged:
        p = t['properties']
        k = (label.get(p.get('system', ''), p.get('system', '')), p.get('name'))
        if k in want:
            out[t['id']] = want[k]
            met.add(k)
    for s, n in sorted(set(want) - met):
        print(f'  trail_levels.json: no trail named "{n}" in {s}')
    return out
