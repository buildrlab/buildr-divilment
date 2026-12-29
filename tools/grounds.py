"""What lies between the buildings, from OpenStreetMap (via Overture Maps, ODbL): car parks with their painted spaces, yards,
playing fields, graveyards, garden and field walls, and single trees. Goes on top of the map that bake.py made, and uses its roads and buildings.
Usage: python3 grounds.py <folder of map data> <out folder>"""
import gzip, json, math, pickle, random, sys, numpy as np, shapely
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import nearest_points, split, unary_union
from shapely.strtree import STRtree
SRC, OUT = sys.argv[1], sys.argv[2]
LON0, LAT0 = -8.795, 53.9635
KX, KY = 111320*math.cos(math.radians(54.12)), 111200
W = pickle.load(open('/tmp/bk/map.pkl', 'rb')) # what bake.py leaves behind for this
flat = lambda g: shapely.transform(g, lambda a: np.c_[(a[:, 0]-LON0)*KX, -(a[:, 1]-LAT0)*KY])
roads = [LineString(e['p']).buffer(e['w']/2 + (2.4 if e['town'] > 0 else .7), cap_style=2) for e in W['E']]; RT = STRtree(roads)
houses = [b[4] for b in W['B']]; HT = STRtree(houses); AREA = box(-4900, -47500, 24500, 8500)
becks = [LineString(p[i:j+1]).buffer(max(h[i:j+1])+2.3, cap_style=2) for p, y, h in W['brooks'] for i in range(0, len(p)-1, 3) for j in [min(len(p)-1, i+3)] if max(h[i:j+1]) > .5]; WT = STRtree(becks) # small rivers, with their banks
def clear(g, pad=0.0):
    near = [becks[i] for i in WT.query(g)] + [roads[i] for i in RT.query(g)] + [houses[i].buffer(pad) if pad else houses[i] for i in HT.query(g)]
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
TAR, STONES = {'parking', 'retail', 'commercial', 'industrial'}, {'brownfield', 'farmyard'}; KINDS = TAR | STONES | {'pitch', 'grave_yard', 'cemetery', 'wall', 'hedge', 'fence', 'tree', 'tree_row', 'parking_space'}
data = [(r['class'], r['name'], flat(shape(r['g']))) for r in json.load(open(f'{SRC}/infra.json')) if r['class'] in KINDS]
for f in ('f_land_use', 'f_land'): data += [(r['c'], r['n'], flat(shapely.from_wkt(r['g']))) for r in json.load(open(f'{SRC}/{f}.json')) if r['c'] in KINDS]
aisles = [flat(LineString(r['g'])) for r in json.load(open(f'{SRC}/segfull.json')) if r['subtype'] == 'road' and r['class'] in ('service', 'residential', 'unclassified', 'tertiary') and r['subclass'] != 'driveway']; AT = STRtree(aisles)
out = dict(tar=[], stones=[], bays=[], pitches=[], graves=[], walls=[], trees=[]); spaces = []
for k, n, g in data:
    if k != 'parking_space' or g.geom_type != 'Polygon' or not AREA.contains(g): continue
    x, z, dx, dz, l, w = frame(g); a = nearest_points(aisles[int(AT.nearest(g))], g)[0]; s = 1 if (a.x-x)*dx+(a.y-z)*dz > 0 else -1; spaces.append(Point(x, z)); out['bays'].append([round(x*10), round(z*10), round(math.atan2(dx*s, dz*s), 3)])
ST = STRtree(spaces); print('mapped parking spaces', len(spaces))
big = [LineString(e['p']) for e in W['E'] if e['c'] <= 3]; BT = STRtree(big)
AIRPORT = Polygon([(-1083.7, 5520.1), (-1096.4, 5455.8), (-1110, 5458.5), (-1097.4, 5522.8)]) # the paving before the doors of the terminal
near = [(n, x, z, r*1.25+80) for n, x, z, r in W['towns']]
got = {}
for k, nm, g in data:
    if k == 'parking_space' or not g.intersects(AREA): continue
    if not g.is_valid: g = g.buffer(0)
    c = g.centroid; town = any(math.hypot(c.x-x, c.y-z) < r for _, x, z, r in near)
    if k in ('retail', 'commercial', 'industrial', 'brownfield') and not town: continue
    if k in ('retail', 'commercial', 'industrial') and g.area > 60000: continue
    if k == 'farmyard':
        if not town and not len(BT.query(g, 'dwithin', 70)): continue # the rest are too far from the bigger roads for anybody to tell
        g = g.buffer(-1.5)
    if k == 'cemetery': k = 'grave_yard'
    got.setdefault(k, []).append((g, nm))
got.setdefault('parking', []).append((AIRPORT, ''))
un = lambda ks: unary_union([g for k in ks for g, _ in got.get(k, []) if g.geom_type in ('Polygon', 'MultiPolygon')])
fields = unary_union([g for g, _ in got.get('pitch', [])]); graves = un({'grave_yard'}); parks = un({'parking'}).difference(AIRPORT)
def each(ks, off): return [q for g in parts(un(ks), 'Polygon') for q in parts(clear(g).difference(unary_union([o for o in off if o.intersects(g)])), 'Polygon')]
fl, gl = parts(fields, 'Polygon'), parts(graves, 'Polygon'); tl = each(TAR, fl+gl); sl = each(STONES, fl+gl+tl); out['tar'] += [p for q in tl for p in pieces(q)]; out['stones'] += [p for q in sl for p in pieces(q)]
# painted bays in the car parks: pairs of rows with a lane between, along the longer side
for g in parts(parks, 'Polygon'):
    if g.area < 90 or len(ST.query(g, 'intersects')) > 2: continue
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
    by = [roads[i] for i in RT.query(g.buffer(40))]; edge = clear(g.exterior, 0.6).difference(built.buffer(4)).difference(g.buffer(9).boundary.buffer(0.01))
    if by: edge = edge.difference(nearest_points(g.exterior, unary_union(by))[0].buffer(2.4))
    for q in parts(edge.simplify(0.2), 'LineString'):
        if q.length > 1.5: out['walls'].append([3] + [round(v*10) for c in q.coords for v in c])
for g, _ in got.get('tree', []):
    if g.geom_type == 'Point' and not g.is_empty and not clear(g.buffer(0.3)).is_empty: out['trees'].append([round(g.x*10), round(g.y*10), 80])
for g, _ in got.get('tree_row', []):
    for q in parts(g, 'LineString'):
        for i in range(int(q.length/7)+1): p = q.interpolate(i*7); out['trees'].append([round(p.x*10), round(p.y*10), 80])
print({k: len(v) for k, v in out.items()})
z = gzip.compress(json.dumps(out, separators=(',', ':')).encode(), 9); open(OUT+'/grounds.bin', 'wb').write(z); print(len(z)//1024, 'KB')
print([p for p in out['pitches']][:12])
