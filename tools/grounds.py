"""What lies between the buildings in the towns, from OpenStreetMap (via Overture Maps, ODbL): car parks, yards,
playing fields, graveyards, garden and field walls, woods and single trees. Goes on top of the map that bake.py made.
Usage: python3 grounds.py <folder with landuse.json, infra.json, land.json> <folder with world.bin>"""
import gzip, json, math, random, sys, shapely
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import nearest_points, split, transform, unary_union
from shapely.strtree import STRtree
SRC, OUT = sys.argv[1], sys.argv[2]
LON0, LAT0 = -8.795, 53.963
KX, KY = 111320*math.cos(math.radians(54.12)), 111200
# name: lon, lat, world x, world z, radius, as in bake.py
TOWNS = {
 'Knock Airport': (-8.8185,53.9103, -900, 1900, 1050), 'Charlestown': (-8.795,53.9635, 0, 0, 620), 'Curry': (-8.773,54.0022, 640,-1450, 330),
 'Tubbercurry': (-8.729,54.0535, 1290,-3070, 680), 'Ballinacarrow': (-8.5583,54.1346, 3300,-4750, 330), 'Collooney': (-8.4895,54.184, 4850,-6050, 520),
 'Ballysadare': (-8.509,54.2095, 4350,-7450, 520), 'Sligo': (-8.4735,54.2715, 5200,-9900, 1080), 'Strandhill': (-8.5995,54.2705, 2350,-9900, 560),
 'Rosses Point': (-8.568,54.3065, 3350,-11700, 520)}
W = json.loads(gzip.open(OUT+'/world.bin').read())
roads = []
for a, b, w, c, n, o, br, p in W['edges']:
    l = LineString(list(zip(p[::2], p[1::2]))); roads.append(l.buffer(w/2 + 2.4, cap_style=2))
RT = STRtree(roads)
houses = [Polygon(list(zip(b[4][::2], b[4][1::2]))).buffer(0) for b in W['b']]; HT = STRtree(houses)
def clear(g, pad=0.0):
    near = [roads[i] for i in RT.query(g)] + [houses[i].buffer(pad) if pad else houses[i] for i in HT.query(g)]
    return g.difference(unary_union(near)) if near else g
def parts(g, kind): return [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == kind and not q.is_empty]
def pieces(g, size=9):
    """A shape cut into small pieces without holes, so that each can follow the ground."""
    x0, z0, x1, z1 = g.bounds; out = []
    for i in range(math.floor(x0/size), math.floor(x1/size)+1):
        for j in range(math.floor(z0/size), math.floor(z1/size)+1):
            todo = parts(g.intersection(box(i*size, j*size, (i+1)*size, (j+1)*size)), 'Polygon')
            while todo:
                q = todo.pop()
                if q.area < 0.25: continue
                if q.interiors:
                    h = Polygon(q.interiors[0]).centroid; a = q.bounds; todo += [r for r in split(q, LineString([(h.x, a[1]-1), (h.x, a[3]+1)])).geoms if r.geom_type == 'Polygon']; continue
                out.append([round(v*10) for c in q.exterior.coords[:-1] for v in c])
    return out
def frame(g):
    """Middle, direction of the long side, length and width of the best rectangle."""
    c = list(g.minimum_rotated_rectangle.exterior.coords); e = [(c[k+1][0]-c[k][0], c[k+1][1]-c[k][1]) for k in (0, 1)]; l = [math.hypot(*q) for q in e]; k = 0 if l[0] >= l[1] else 1; m = g.minimum_rotated_rectangle.centroid
    return m.x, m.y, e[k][0]/l[k], e[k][1]/l[k], l[k], l[1-k]
TAR, STONES = {'parking', 'retail', 'commercial', 'industrial'}, {'brownfield', 'farmyard'}
data = [r for f in ('landuse', 'infra', 'land') for r in json.load(open(f'{SRC}/{f}.json'))]
out = dict(tar=[], stones=[], bays=[], pitches=[], graves=[], walls=[], trees=[])
for name, (lo, la, wx, wz, rad) in TOWNS.items():
    if name == 'Knock Airport': continue # the airport is laid out by hand
    cx, cz = (lo-LON0)*KX, -(la-LAT0)*KY; town = Point(wx, wz).buffer(rad-8, 48); got = {}
    for r in data:
        k = r['class']
        if k not in TAR | STONES | {'pitch', 'grave_yard', 'wall', 'hedge', 'fence', 'tree', 'tree_row', 'wood', 'forest', 'scrub'}: continue
        g = transform(lambda x, z: ([(v-LON0)*KX-cx+wx for v in x], [-(v-LAT0)*KY-cz+wz for v in z]) if hasattr(x, '__len__') else ((x-LON0)*KX-cx+wx, -(z-LAT0)*KY-cz+wz), shape(r['g']))
        if g.distance(Point(wx, wz)) > rad: continue
        if not g.is_valid: g = g.buffer(0)
        if k == 'pitch':
            if town.contains(g.centroid): got.setdefault(k, []).append((g, r['name']))
        else: got.setdefault(k, []).append((g.intersection(town), r['name']))
    un = lambda ks: unary_union([g for k in ks for g, _ in got.get(k, []) if g.geom_type in ('Polygon', 'MultiPolygon')])
    fields = unary_union([g for g, _ in got.get('pitch', [])]); graves = un({'grave_yard'}); parks = un({'parking'})
    tar = clear(un(TAR)).difference(unary_union([fields, graves])); stones = clear(un(STONES)).difference(unary_union([fields, graves, tar]))
    out['tar'] += pieces(tar) if not tar.is_empty else []; out['stones'] += pieces(stones) if not stones.is_empty else []
    # painted bays in the car parks: pairs of rows with a lane between, along the longer side
    for g in parts(parks, 'Polygon'):
        if g.area < 90: continue
        ok = clear(g, 0.8).buffer(-0.2); mx, mz, dx, dz, l, w = frame(g); v = -w/2 + 2.7; rows = []
        while v < w/2 - 2.4: rows.append((v, 1)); v += 11.2; rows.append((v, -1)); v += 5.0
        for v, s in rows:
            u = -l/2 + 1.6
            while u < l/2 - 1.4:
                x, z = mx+dx*u-dz*v, mz+dz*u+dx*v; b = affinity.translate(affinity.rotate(box(-1.25, -2.4, 1.25, 2.4), math.atan2(dz, dx), origin=(0, 0), use_radians=True), x, z)
                if ok.contains(b): out['bays'].append([round(x*10), round(z*10), round(math.atan2(-dz*s, dx*s), 3)])
                u += 2.5
    for g, nm in got.get('pitch', []):
        x, z, dx, dz, l, w = frame(g)
        if g.area > 60 and not any(g.intersects(roads[i]) and g.intersection(roads[i]).area > 25 for i in RT.query(g)): out['pitches'].append([round(x, 1), round(z, 1), round(math.atan2(dz, dx), 3), round(l, 1), round(w, 1)])
    for g in parts(clear(graves, 2), 'Polygon'):
        g = g.buffer(-1.5)
        for q in parts(g, 'Polygon'):
            _, _, dx, dz, _, _ = frame(q); a, b, c, d = affinity.rotate(q, -math.atan2(dz, dx), origin=(0, 0), use_radians=True).bounds; rnd = random.Random(5); v = b+1
            while v < d:
                u = a+0.8
                while u < c:
                    p = Point(u*dx-v*dz, u*dz+v*dx)
                    if q.contains(p) and rnd.random() < 0.78: out['graves'].append([round(p.x*10), round(p.y*10), round(math.atan2(dx, -dz), 2)])
                    u += 2.3
                v += 3.9
    for k in ('wall', 'hedge', 'fence'):
        for g, _ in got.get(k, []):
            if 'Polygon' in g.geom_type: g = g.boundary
            for q in parts(clear(g, 0.3).simplify(0.2), 'LineString'):
                if q.length > 1.5: out['walls'].append([('wall', 'hedge', 'fence').index(k)] + [round(v*10) for c in q.coords for v in c])
    # a graveyard has a wall round it, unless the map has one there already, with a gap on the side of the nearest road
    built = unary_union([g for k in ('wall', 'hedge', 'fence') for g, _ in got.get(k, [])])
    for g in parts(graves, 'Polygon'):
        if g.area < 300: continue
        near = [roads[i] for i in RT.query(g.buffer(40))]; edge = clear(g.exterior, 0.6).difference(built.buffer(4)).difference(g.buffer(9).boundary.buffer(0.01))
        if near: edge = edge.difference(nearest_points(g.exterior, unary_union(near))[0].buffer(2.4))
        for q in parts(edge.simplify(0.2), 'LineString'):
            if q.length > 1.5: out['walls'].append([3] + [round(v*10) for c in q.coords for v in c])
    for ks, each, lo_, hi_ in (({'wood', 'forest'}, 80, 60, 105), ({'scrub'}, 230, 32, 55)):
        rnd = random.Random(9)
        for q in parts(clear(un(ks), 3).difference(unary_union([tar, stones, fields, graves])), 'Polygon'):
            a, b, c, d = q.bounds
            for _ in range(int((c-a)*(d-b)/each)):
                p = Point(rnd.uniform(a, c), rnd.uniform(b, d))
                if q.contains(p): out['trees'].append([round(p.x*10), round(p.y*10), rnd.randint(lo_, hi_)])
    for g, _ in got.get('tree', []):
        if g.geom_type == 'Point' and not g.is_empty and not clear(g.buffer(0.3)).is_empty: out['trees'].append([round(g.x*10), round(g.y*10), 80])
    for g, _ in got.get('tree_row', []):
        for q in parts(g, 'LineString'):
            for i in range(int(q.length/7)+1): p = q.interpolate(i*7); out['trees'].append([round(p.x*10), round(p.y*10), 80])
    print(name, {k: len(v) for k, v in out.items()})
z = gzip.compress(json.dumps(out, separators=(',', ':')).encode(), 9); open(OUT+'/grounds.bin', 'wb').write(z); print(len(z)//1024, 'KB')
print([p for p in out['pitches']][:12])
