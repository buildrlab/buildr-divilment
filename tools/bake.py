"""Turns open map data into the game's world, at its true size: every public road from Knock airport to Rosses Point,
with its real line, lanes, limit and height, the buildings beside them, and the hills, lakes, rivers and coast.
Roads, buildings, water and land cover: OpenStreetMap (ODbL) via Overture Maps. Heights: Copernicus DEM GLO-30.
Usage: python3 -I bake.py <folder of map data> <out folder>"""
import collections, gzip, json, math, struct, sys, time
import networkx as nx, numpy as np, scipy.sparse as sp, scipy.sparse.linalg as sl, shapely, tifffile
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree
from PIL import Image, ImageDraw
SRC, OUT = sys.argv[1], sys.argv[2]; T0 = time.time()
def say(*a): print(f'{time.time()-T0:5.0f}s', *a, flush=True)
# Charlestown's square is the middle of the world; x runs east and z south, in metres
LON0, LAT0 = -8.795, 53.9635
KX, KY = 111320*math.cos(math.radians(54.12)), 111200
P = lambda c: ((c[0]-LON0)*KX, -(c[1]-LAT0)*KY)
def flat(g): return shapely.transform(g, lambda a: np.c_[(a[:, 0]-LON0)*KX, -(a[:, 1]-LAT0)*KY])
X0, Z0, X1, Z1, C = -5000, -47600, 24600, 8600, 10
NX, NZ = (X1-X0)//C+1, (Z1-Z0)//C+1
AREA = box(X0+60, Z0+60, X1-60, Z1-60)
load = lambda n: json.load(open(f'{SRC}/{n}.json'))
# name, lon, lat, radius of the built-up middle
TOWNS = [('Knock Airport', -8.8185, 53.9103, 1050), ('Charlestown', -8.795, 53.9635, 620), ('Curry', -8.773, 54.0022, 330), ('Tubbercurry', -8.729, 54.0535, 680),
 ('Ballinacarrow', -8.5583, 54.1346, 330), ('Collooney', -8.4895, 54.184, 620), ('Ballysadare', -8.509, 54.2095, 620), ('Sligo', -8.4735, 54.2715, 1500), ('Strandhill', -8.5995, 54.2705, 700),
 ('Rosses Point', -8.568, 54.3065, 620), ('Swinford', -8.9498, 53.9435, 0), ('Ballaghaderreen', -8.5789, 53.9014, 480), ('Ballymote', -8.5155, 54.0885, 520), ('Coolaney', -8.6024, 54.1731, 330),
 ('Grange', -8.5241, 54.3924, 0), ('Ballygawley', -8.4465, 54.1914, 220), ('Drumcliff', -8.4935, 54.3260, 260), ('Toorlestraun', -8.8429, 54.0383, 200), ('Carracastle', -8.6925, 53.9503, 230),
 ('Kilmovee', -8.6883, 53.8888, 220), ('Gurteen', -8.5108, 53.9928, 300), ('Cloonacool', -8.7777, 54.1006, 200), ('Bunnanaddan', -8.6054, 54.0521, 220), ('Monasteraden', -8.4978, 53.9431, 200), ('Kesh', -8.4459, 54.0507, 200)]
TOWNS = [(n, *[round(v, 1) for v in P((a, b))], r) for n, a, b, r in TOWNS if r]
CLS = ['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'pedestrian', 'service']

# ---------------------------------------------------------------- roads
seg = load('segfull'); osm = load('osmways'); key = lambda p: (round(p[0], 1), round(p[1], 1)); ways = []; skipped = collections.Counter()
def spread(rules, value):
    """What a rule says between which parts of the way: a list of (from, to, value)."""
    return [(*(r.get('between') or (0, 1)), value(r)) for r in rules or []]
for s in seg:
    if s['subtype'] != 'road': continue
    c = s['class']; sub = s['subclass']; flags = [f for r in s['road_flags'] or [] for f in r['values']]
    if c not in CLS or sub in ('driveway', 'parking_aisle', 'alley') or 'is_under_construction' in flags: skipped[c if c not in CLS else sub or 'unbuilt'] += 1; continue
    deny = [r for r in s['access_restrictions'] or [] if r['access_type'] == 'denied']
    one = 0
    for r in deny:
        w = r.get('when') or {}
        if w.get('heading') and not w.get('during') and not w.get('mode') or (w.get('heading') and {'motor_vehicle', 'car', 'vehicle'} & set(w.get('mode') or [])): one = 1 if w['heading'] == 'backward' else -1
    p = [P(q) for q in s['g']]; l = LineString(p)
    if l.length < .5: continue
    nm = s['names'] or {}; refs = []
    for r in s['routes'] or []:
        if r.get('ref'): refs.append(r['ref'])
    tags = {}
    for q in s['sources'] or []:
        rid = q.get('record_id') or ''
        if rid.startswith('w') and rid[1:].split('@')[0] in osm: tags = osm[rid[1:].split('@')[0]]['tags']; break
    ref = tags.get('ref') or (refs[0] if refs else '') or next((r['value'] for r in nm.get('rules') or [] if r['variant'] == 'short'), '') or ''
    lim = spread(s['speed_limits'], lambda r: ((r['max_speed'] or {}).get('value') or 0)); surf = spread(s['road_surface'], lambda r: r['value'])
    br = [(r.get('between') or (0, 1)) for r in s['road_flags'] or [] if 'is_bridge' in r['values']]; tun = [(r.get('between') or (0, 1)) for r in s['road_flags'] or [] if 'is_tunnel' in r['values']]
    cuts = sorted({round(q['at'], 9) for q in s['connectors']} | {round(v, 9) for r in lim+surf for v in r[:2]} | {round(v, 9) for r in br+tun for v in r} | {0., 1.})
    L = l.length; d = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(p, p[1:])])]/L
    for a, b in zip(cuts, cuts[1:]):
        if (b-a)*L < .25: continue
        q = [l.interpolate(a*L).coords[0]] + [p[i] for i in range(len(p)) if a*L+.05 < d[i]*L < b*L-.05] + [l.interpolate(b*L).coords[0]]; m = (a+b)/2; inn = lambda R: any(u <= m <= v for u, v in R)
        if one < 0: q = q[::-1]
        ways.append(dict(p=q, c=CLS.index(c), n=nm.get('primary') or '', ref=ref.split(';')[0], one=int(one != 0), lim=next((v for u, w, v in lim if u <= m <= w), 0), surf=next((v for u, w, v in surf if u <= m <= w), ''), br=inn(br), tun=inn(tun), link=sub == 'link', tags=tags, id=s['id']))
say('ways', len(ways), 'left out', dict(skipped))
# snap ends that belong to one connector to exactly the same place
E_ = []
for w in ways:
    l = LineString(w['p'])
    if not l.intersects(AREA): continue
    if not AREA.contains(l):
        g = l.intersection(AREA); g = max(getattr(g, 'geoms', [g]), key=lambda q: q.length)
        if g.geom_type != 'LineString' or g.length < 3: continue
        w = {**w, 'p': list(g.coords)}
    E_.append(w)
g = nx.MultiGraph()
for i, e in enumerate(E_): g.add_edge(key(e['p'][0]), key(e['p'][-1]), key=i)
comp = max(nx.connected_components(g), key=len); lost = [e for e in E_ if key(e['p'][0]) not in comp and CLS[e['c']] in ('service', 'pedestrian')]; 
far = [e for e in E_ if key(e['p'][0]) not in comp and CLS[e['c']] not in ('service', 'pedestrian')]; E_ = [e for e in E_ if key(e['p'][0]) in comp]+far
say('drawn, though they join the rest only beyond the edge of the map', len(far))
km = lambda l: round(sum(LineString(e['p']).length for e in l)/1000, 1)
say('roads', len(E_), km(E_), 'km; joined to nothing', len(lost), km(lost), 'km', collections.Counter(CLS[e['c']] for e in lost))
# join pieces that only meet end to end and are alike, so that a road is not broken up more than it has to be
alike = lambda e: (e['c'], e['n'], e['ref'], e['one'], e['lim'], e['br'], e['tun'], e['link'], e['tags'].get('lanes'), e['tags'].get('junction'), e['tags'].get('sidewalk'), e['tags'].get('lit'), e['tags'].get('overtaking'))
ends = collections.defaultdict(list)
for i, e in enumerate(E_): ends[key(e['p'][0])].append(i); ends[key(e['p'][-1])].append(i)
dead = set()
for k in list(ends):
    l = ends[k]
    if len(l) != 2 or l[0] == l[1]: continue
    a, b = l
    if alike(E_[a]) != alike(E_[b]): continue
    A, B = E_[a]['p'], E_[b]['p']
    if E_[a]['one']:
        if key(A[-1]) == k and key(B[0]) == k: q = A+B[1:]
        elif key(B[-1]) == k and key(A[0]) == k: q = B+A[1:]
        else: continue
    else: q = (A if key(A[-1]) == k else A[::-1])+(B if key(B[0]) == k else B[::-1])[1:]
    if LineString(q).length > 1500: continue
    E_[a] = {**E_[a], 'p': q}; dead.add(b)
    for m in (key(B[0]), key(B[-1])): ends[m] = [a if i == b else i for i in ends[m]]
    ends[k] = []
E_ = [e for i, e in enumerate(E_) if i not in dead]; say('joined up', len(E_), km(E_), 'km')
landuse = load('f_land_use'); homes = [flat(shapely.from_wkt(q['g'])) for q in landuse if q['c'] in ('residential', 'retail', 'commercial') and 'POLYGON' in q['g']]; homes = [h.buffer(0) for h in homes]
HT = STRtree([h.buffer(12) for h in homes])
def width(e):
    """Metres from edge to edge of the tarmac. The map gives lanes for the bigger roads; the rest follow the usual Irish widths for their kind."""
    c = e['c']; t = e['tags']; n = int(t['lanes']) if t.get('lanes', '').isdigit() else 0; town = e['town'] >= 0
    if t.get('width', '').replace('.', '').isdigit() and float(t['width']) > 2.5: return float(t['width'])
    if t.get('junction') == 'roundabout' or e['round']: return max(6.5, n*4.2)
    if c == 7: return 5.
    if c == 8: return 5. if town else 4.
    if e['one']:
        if c <= 1: return (n or 1)*3.6+(1.4 if e['link'] else 2.8 if not town else .6)
        return max(4.2, (n or 1)*3.3)
    lane = 3.5 if c <= 1 else 3.2 if c == 2 else 3. if c == 3 else 2.8
    if n >= 2: return n*lane+((2.4 if e['lim'] >= 80 else .8) if c <= 1 else .4)
    if n == 1: return 3.8
    if c <= 1: return 9.4 if not town else 7.6
    if c == 2: return 6.8
    if c == 3: return 6.
    if c == 4: return 5.6 if town else 4.4
    return 6. if town else 4.8
nid = {}; edges = []
for e in E_:
    p = [q for i, q in enumerate(e['p']) if i == 0 or math.dist(q, e['p'][i-1]) > .15]
    if len(p) < 2: p = [e['p'][0], e['p'][-1]]
    a, b = key(p[0]), key(p[-1]); l = LineString(p).simplify(.2); mid = l.interpolate(.5, normalized=True)
    e['round'] = e['tags'].get('junction') == 'roundabout' or (e['one'] and a == b and l.length < 260)
    T = [(math.hypot(mid.x-x, mid.y-z)-r, i) for i, (n, x, z, r) in enumerate(TOWNS)]; d, i = min(T); built = len(HT.query(mid, 'intersects')) > 0
    e['town'] = i if d < 0 or (built and d < 1600 and e['c'] >= 3 and (e['lim'] or 50) <= 60) else -1; e['w'] = round(width(e), 1)
    q = [key(v) for v in l.coords]; edges.append({**e, 'a': nid.setdefault(a, len(nid)), 'b': nid.setdefault(b, len(nid)), 'p': q, 'L': l.length})
nodes = list(nid); say('nodes', len(nodes), 'roundabout pieces', sum(e['round'] for e in edges), 'one way', sum(e['one'] for e in edges), 'bridges', sum(e['br'] for e in edges))

# ---------------------------------------------------------------- heights
gx = X0+np.arange(NX)*C; gz = Z0+np.arange(NZ)*C; parts = []
for n in (54, 53):
    parts.append(tifffile.imread(f'{SRC}/dem/Copernicus_DSM_COG_10_N{n}_00_W009_00_DEM.tif'))
dem = np.vstack(parts); lat = LAT0-gz/KY; lon = LON0+gx/KX; r0 = (55-lat)*3600-.5; c0 = (lon+9)*2400-.5
a, b = int(r0.min())-40, int(r0.max())+40; d0, d1 = max(0, int(c0.min())-40), int(c0.max())+40; dem = dem[a:b, d0:d1].astype(np.float32); raw = dem.copy()
# the survey saw the tops of trees and houses: take the ground between them where it is flat enough for that to be the reason
low = nd.gaussian_filter(nd.grey_opening(dem, (3, 4)), 1.1); bump = np.clip(dem-low, 0, None); soft = nd.gaussian_filter(dem, .8); k = np.clip((bump-9)/6, 0, 1); dem = low*(1-k)+soft*k
def onto(a_): return nd.map_coordinates(a_, np.meshgrid(r0-a, c0-d0, indexing='ij'), order=1, mode='nearest', output=np.float32)
H = nd.gaussian_filter(onto(dem), 1.6); say('heights', H.shape, H.min(), H.max())

# ---------------------------------------------------------------- water
def paint(shapes, size=(NX, NZ), c=C, sub=1):
    """Which squares lie inside: shapes drawn on a picture, with their holes left out."""
    im = Image.new('1', (size[0]*sub, size[1]*sub)); dr = ImageDraw.Draw(im); f = lambda q: [((x-X0)/c*sub+sub/2-.5, (z-Z0)/c*sub+sub/2-.5) for x, z in q]
    for s in shapes:
        for q in getattr(s, 'geoms', [s]):
            if q.geom_type != 'Polygon' or q.is_empty: continue
            if q.interiors:
                b_ = q.bounds; i0, j0 = int((b_[0]-X0)/c*sub)-2, int((b_[1]-Z0)/c*sub)-2; W_, H_ = int((b_[2]-b_[0])/c*sub)+5, int((b_[3]-b_[1])/c*sub)+5; t = Image.new('1', (max(1, W_), max(1, H_))); td = ImageDraw.Draw(t); m = lambda l: [(x-i0, z-j0) for x, z in f(l)]
                td.polygon(m(q.exterior.coords), fill=1)
                for h in q.interiors: td.polygon(m(h.coords), fill=0)
                im.paste(1, (i0, j0), t)
            else: dr.polygon(f(q.exterior.coords), fill=1)
    a_ = np.asarray(im, np.uint8)
    return a_.astype(bool) if sub == 1 else a_.reshape(size[1], sub, size[0], sub).mean((1, 3))
water = load('f_water'); whole = box(X0-500, Z0-500, X1+500, Z1+500)
W_ = [(q, flat(shapely.from_wkt(q['g']))) for q in water]
sea_ = [g.buffer(0).intersection(whole) for q, g in W_ if q['c'] == 'ocean' and 'POLYGON' in q['g']]; sea_ += [g.buffer(0) for q, g in W_ if q['c'] == 'tidal_channel' and 'POLYGON' in q['g']]
sea = paint(sea_); still = [g.buffer(0) for q, g in W_ if q['s'] in ('lake', 'pond', 'reservoir', 'water') and 'POLYGON' in q['g'] and q['c'] not in ('wastewater',)]; still = [g for g in still if g.area > 260]
flow = [g.buffer(0) for q, g in W_ if (q['c'] == 'river' or q['s'] == 'river') and 'POLYGON' in q['g']]; slim = [g for g in flow if 2*g.area/g.length < 14.5]; flow = [g for g in flow if 2*g.area/g.length >= 14.5]; ft = STRtree(flow) if flow else None # the slim ones are cut as channels in brooks()
thin = [(q['n'] or '', g) for q, g in W_ if q['c'] == 'river' and 'LINESTRING' in q['g'] and g.intersects(whole)] # too narrow for this grid: brooks(), below
lake = paint(still) & ~sea; river = paint(flow) & ~sea & ~lake; say('sea', sea.sum()/1e4, 'km2 lakes', lake.sum()/1e4, 'rivers', river.sum()/1e4)
R0 = onto(raw); level = np.full(H.shape, np.nan, np.float32); lab, n = nd.label(lake, np.ones((3, 3)))
if n:
    ix = np.arange(1, n+1); lv = np.array(nd.labeled_comprehension(R0, lab, ix, lambda v: np.percentile(v, 30), float, 0)); level[lake] = lv[lab[lake]-1]
# a river runs downhill: the lowest ground close by, smoothed along it
lo_ = nd.minimum_filter(np.where(sea, 0, np.minimum(R0, H)), 9); m = river.astype(np.float32); s = nd.gaussian_filter(np.where(river, lo_, 0), 9)/np.maximum(nd.gaussian_filter(m, 9), 1e-6); level[river] = s[river]
wet = lake | river; level[sea] = 0
# where fresh water meets the sea it comes down to it
near = nd.distance_transform_edt(~sea)*C; k = np.clip(near/160, 0, 1); level = np.where(river, level*k, level); level = np.where(river, np.maximum(level, 0), level)

# ---------------------------------------------------------------- how each road rises and falls
AIR = 0, 0
RUNWAYS = [((-2739.1, 6158.9), (-280.1, 5664.8), 45, 'Runway'), ((-1014.3, 5536.3), (-893.5, 5524), 98, 'Apron'), ((-927, 5566), (-889.6, 5758.6), 23, 'Taxiway'), ((-889.6, 5758.6), (-885, 5786), 23, 'Taxiway'), ((-2068, 5721.3), (-1953.3, 5698.5), 105, 'Apron'), ((-1998, 5788.8), (-1961.4, 5973.1), 18, 'Taxiway'), ((-1961.4, 5973.1), (-1952, 6000), 26, 'Taxiway')]
da = np.hypot(gx[None]-TOWNS[0][1]-450, gz[:, None]+0-TOWNS[0][2]); k = np.clip((1050-da)/350, 0, 1); near_air = k > 0; j0, j1 = np.where(near_air.any(1))[0][[0, -1]]; i0, i1 = np.where(near_air.any(0))[0][[0, -1]]
sub = np.s_[j0:j1+1, i0:i1+1]; calm = nd.gaussian_filter(H[j0-60:j1+61, i0-60:i1+61], 14)[60:-60, 60:-60]; H[sub] = H[sub]*(1-k[sub])+calm*k[sub]; say('airport stands at', round(float(H[int((5530-Z0)/C), int((-960-X0)/C)]), 1), 'm')
def level_out(x0, z0, x1, z1, edge=30):
    j0, j1, i0, i1 = [round(v) for v in ((z0-edge-Z0)/C, (z1+edge-Z0)/C, (x0-edge-X0)/C, (x1+edge-X0)/C)]; q = H[j0:j1+1, i0:i1+1]; jj, ii = np.mgrid[j0:j1+1, i0:i1+1]; x, z = X0+ii*C, Z0+jj*C; A = np.c_[x.ravel()-x0, z.ravel()-z0, np.ones(x.size)]; f = (A@np.linalg.lstsq(A, q.ravel(), rcond=None)[0]).reshape(q.shape)
    d = np.maximum(np.maximum(np.maximum(x0-x, x-x1), np.maximum(z0-z, z-z1)), 0); k = np.clip(1-d/edge, 0, 1); H[j0:j1+1, i0:i1+1] = q*(1-k)+f*k
level_out(2570, -7200, 2706, -7060)
at = lambda A, x, z: nd.map_coordinates(A, [(np.asarray(z)-Z0)/C, (np.asarray(x)-X0)/C], order=1, mode='nearest')
xs, zs, wt, tgt = [], [], [], []; rows, cols, val = [], [], []; rn = 0; N = len(nodes)
for q in nodes: xs.append(q[0]); zs.append(q[1])
runs = []
for e in edges:
    n = max(1, round(e['L']/10)); l = LineString(e['p']); L = l.length; ids = [e['a']]
    for i in range(1, n):
        q = l.interpolate(i/n, normalized=True); ids.append(len(xs)); xs.append(q.x); zs.append(q.y)
    ids.append(e['b']); runs.append((ids, L/n))
xs, zs = np.array(xs), np.array(zs); D = at(H, xs, zs).astype(float); weight = np.ones(len(xs)); LV = np.where(np.isnan(level), -99, level); overw = nd.map_coordinates(LV, [(zs-Z0)/C, (xs-X0)/C], order=0, mode='nearest')
for e, (ids, st) in zip(edges, runs):
    if e['br']:
        for i in ids[1:-1] or []: weight[i] = .002
        for i in (ids[0], ids[-1]): weight[i] = min(weight[i], .15)
        for i in ids:
            if overw[i] > -90: D[i] = max(D[i], overw[i]+2.6); weight[i] = .3
STIFF = [900, 500, 160, 70, 30, 25, 20, 10, 12]
def solve(D, weight):
    r, c, v = [], [], []; n = 0
    for e, (ids, st) in zip(edges, runs):
        k = math.sqrt(STIFF[e['c']])*min(1, 10/st)**0
        for a, b, d in zip(ids, ids[1:], ids[2:]): r += [n]*3; c += [a, b, d]; v += [k, -2*k, k]; n += 1
    # the bigger road carries straight on through a junction
    for i, l in enumerate(join):
        for (a, ka, _), (b, kb, _) in l: r += [n]*3; c += [a, i, b]; k = math.sqrt(min(ka, kb)); v += [k, -2*k, k]; n += 1
    A = sp.csr_matrix((v, (r, c)), shape=(n, len(D))); M = (A.T@A+sp.diags(weight)).tocsc(); return sl.spsolve(M, weight*D)
arms = [[] for _ in nodes]
for e, (ids, st) in zip(edges, runs):
    for i, o in ((ids[0], ids[1]), (ids[-1], ids[-2])): d = math.hypot(xs[o]-xs[i], zs[o]-zs[i]) or 1; arms[i].append((o, STIFF[e['c']], ((xs[o]-xs[i])/d, (zs[o]-zs[i])/d)))
join = []
for l in arms:
    got = []
    for i in range(len(l)):
        for j in range(i+1, len(l)):
            if l[i][2][0]*l[j][2][0]+l[i][2][1]*l[j][2][1] < -.85: got.append((l[i], l[j]))
    join.append(got)
Y = solve(D, weight); say('road heights', len(xs))
lines = [LineString(e['p']) for e in edges]; ET = STRtree(lines); over = []
for i, e in enumerate(edges):
    if not e['br']: continue
    for j in ET.query(lines[i], 'crosses'):
        f = edges[j]
        if f['br'] or {e['a'], e['b']} & {f['a'], f['b']}: continue
        q = lines[i].intersection(lines[j]).centroid; over.append((i, j, q.x, q.y))
for _ in range(3):
    more = 0
    for i, j, x, z in over:
        def pick(r): return min(r, key=lambda k: math.hypot(xs[k]-x, zs[k]-z))
        a, b = pick(runs[i][0]), pick(runs[j][0]); gap = Y[a]-Y[b]
        if gap < 5.6: more += 1; D[a] = Y[a]+(6-gap)*.75; weight[a] = 40; D[b] = Y[b]-(6-gap)*.25; weight[b] = max(weight[b], 4)
    if not more: break
    Y = solve(D, weight)
say('roads over roads', len(over), 'still too low', more); grade = []
for e, (ids, st) in zip(edges, runs): grade += list(np.abs(np.diff(Y[ids]))/st)
say('steepness of the roads: middle, 95th, 99.9th', [round(float(v)*100, 1) for v in np.percentile(grade, [50, 95, 99.9])], '%; moved from the survey by', round(float(np.abs(Y-at(H, xs, zs)).mean()), 2), 'm')
# the ground beside a road is brought to the height of the road
rx, rz, rw, ry = [], [], [], []
def lay(ids, st, w):
    n = max(1, round(st/5))
    for a, b in zip(ids, ids[1:]):
        for t in range(n): f = t/n; rx.append(xs[a]+(xs[b]-xs[a])*f); rz.append(zs[a]+(zs[b]-zs[a])*f); ry.append(Y[a]+(Y[b]-Y[a])*f); rw.append(w)
for e, (ids, st) in zip(edges, runs):
    if not e['br']: lay(ids, st, e['w'])
for (ax, az), (bx, bz), w, _ in RUNWAYS:
    n = round(math.dist((ax, az), (bx, bz))/10); t = np.linspace(0, 1, n+1); x, z = ax+AIR[0]+(bx-ax)*t, az+AIR[1]+(bz-az)*t; y = nd.gaussian_filter1d(at(H, x, z), 12, mode='nearest')
    for i in range(n+1): rx.append(x[i]); rz.append(z[i]); ry.append(y[i]); rw.append(w)
KT = cKDTree(np.c_[rx, rz]); rw, ry = np.array(rw), np.array(ry); J, I = np.mgrid[0:NZ, 0:NX]; hit = np.zeros((NZ, NX), bool); hit[np.clip(((np.array(rz)-Z0)/C).round().astype(int), 0, NZ-1), np.clip(((np.array(rx)-X0)/C).round().astype(int), 0, NX-1)] = True
for _ in range(1): hit = nd.binary_dilation(hit, np.ones((3, 3)), 5)
j, i = np.where(hit); px, pz = X0+i*C, Z0+j*C; best = np.full(len(j), 1e9); hy = np.zeros(len(j))
dd, ii = KT.query(np.c_[px, pz], k=6, distance_upper_bound=60, workers=4); ok = np.isfinite(dd); ii = np.where(ok, ii, 0); off = np.where(ok, dd-rw[ii]/2, 1e9)
w6 = np.where(off < off.min(1, keepdims=True)+3, 1/(np.maximum(off, .5)**2), 0); hy = (w6*ry[ii]).sum(1)/w6.sum(1); best = off.min(1)
h0 = H[j, i]; reach = 9+np.clip(np.abs(h0-hy)*2.6, 8, 34); t = np.clip((best-9)/(reach-9), 0, 1); t = t*t*(3-2*t); H[j, i] = hy*(1-t)+h0*t
road_off = np.full(H.shape, 99., np.float32); road_off[j, i] = best; wet |= sea; blocked = wet & (road_off < 1.5); wet &= ~blocked; level[blocked] = np.nan; say('water turned to ground under roads', blocked.sum(), 'squares')
# ---------------------------------------------------------------- the beds of the water, and its banks
din = nd.distance_transform_edt(wet)*C; dout, (a_, b_) = nd.distance_transform_edt(~wet, return_indices=True); dout *= C; nl = level[a_, b_]
bank = np.clip(dout/45, 0, 1); bank = bank*bank*(3-2*bank); shore = nl+1.05
H = np.where(wet, level-np.minimum(din*.12+.75, 7), np.where(dout < 45, np.maximum(shore, shore+(H-shore)*bank), H)); H = np.where(~wet & (H < .9), .9, H)
say('land', float(H[~wet].min()), float(H.max()))
# the level of fresh water, by squares of 200 m that hold any
TIDE = []; fresh = wet & ~sea; lf = np.where(fresh, level, np.nan)
for a in range(0, NZ-1, 20):
    for b in range(0, NX-1, 20):
        q = fresh[max(0, a-1):a+22, max(0, b-1):b+22]
        if q.any(): TIDE.append((b//20, a//20))
nlf, (a_, b_) = nd.distance_transform_edt(~fresh, return_indices=True); near_level = level[a_, b_]; near_level[nlf > 2.9] = -99.9
say('squares with fresh water', len(TIDE))

# ---------------------------------------------------------------- small rivers, each in a channel of its own
def brooks():
    """Rivers the map draws as a line: points about 6 m apart, how high the water stands and half its width (a guess, by river; nought where a road goes over it on a pipe)."""
    big = unary_union([g.buffer(4) for g in flow+still if g.area > 260]+[g.buffer(20) for g in sea_]); shapely.prepare(big); WIDE = {'Moy': 7, 'Owenmore': 5.5, 'Unshin': 5, 'Unshin River': 5, 'Owenmore River': 5.5, 'River Moy': 7, 'Garavogue River': 9}
    rows = [LineString(e['p']).buffer(e['w']/2+1.4) for e in edges if not e['br']]; RT = STRtree(rows); homes = [b[4] for b in B]; HT = STRtree(homes); inside = box(X0+30, Z0+30, X1-30, Z1-30); ST = STRtree(slim); out = []
    for n, g in thin:
        g = g.intersection(inside).difference(big)
        for l in getattr(g, 'geoms', [g]):
            if l.geom_type != 'LineString' or l.length < 12: continue
            m = max(2, round(l.length/6)); pts = [l.interpolate(i/m, normalized=True) for i in range(m+1)]; x = np.array([q.x for q in pts]); z = np.array([q.y for q in pts])
            h = np.full(m+1, float(WIDE.get(n, 2.8))); X, Z = x.copy(), z.copy()
            for i, q in enumerate(pts): # where the map has its outline, the middle and the width come from that
                for j in ST.query(q, 'dwithin', 3):
                    a, b = max(0, i-1), min(m, i+1); dx, dz = X[b]-X[a], Z[b]-Z[a]; L = math.hypot(dx, dz) or 1; cut = LineString([(X[i]-dz/L*16, Z[i]+dx/L*16), (X[i]+dz/L*16, Z[i]-dx/L*16)]).intersection(slim[j])
                    c_ = min([c for c in getattr(cut, 'geoms', [cut]) if c.length > .5], key=lambda c: c.distance(q), default=None)
                    if c_ is not None: h[i] = min(7.5, c_.length/2); mid = c_.interpolate(.5, normalized=True); x[i], z[i] = mid.x, mid.y; break
            f = lambda a: nd.gaussian_filter1d(a, 1, mode='nearest'); x[1:-1], z[1:-1], h = f(x)[1:-1], f(z)[1:-1], f(h); pts = shapely.points(x, z)
            low = np.minimum.reduce([at(H, x+a, z+b) for a, b in ((0, 0), (6, 0), (-6, 0), (0, 6), (0, -6))]); y = nd.gaussian_filter1d(low, 3, mode='nearest')-1.15
            if y[0] < y[-1]-1: y = np.minimum.accumulate(y[::-1])[::-1]
            else: y = np.minimum.accumulate(y)
            y = np.maximum(np.minimum(y, low-.75), low-2.6)
            for i, q in enumerate(pts):
                k = HT.query_nearest(q, return_distance=True)
                r_ = RT.query_nearest(q, max_distance=9, return_distance=True)
                if len(r_[1]) and h[i]: h[i] = max(1.1, min(h[i], r_[1][0]-1.2))
                if len(k[1]) and k[1][0] < h[i]+.6: h[i] = max(1.1, k[1][0]-.6) if k[1][0] > .6 else 0
                if any(rows[j].contains(q) for j in RT.query(q)): h[i] = 0
            h = np.where(h > 0, np.minimum(h, nd.uniform_filter1d(np.where(h > 0, h, 2.8), 3, mode='nearest')), 0); out.append((list(zip(x, z)), y, h))
    return out

# ---------------------------------------------------------------- what grows where, on a 20 m grid
cv = 20; cs = ((X1-X0)//cv, (Z1-Z0)//cv); cover = np.zeros((cs[1], cs[0]), np.uint8); land = load('f_land'); lc = load('f_land_cover')
def put(sel, code, only=None):
    global cover
    im = Image.new('1', cs); dr = ImageDraw.Draw(im); f = lambda q: [((x-X0)/cv-.5, (z-Z0)/cv-.5) for x, z in q]
    for g in sel:
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type != 'Polygon' or q.is_empty: continue
            dr.polygon(f(q.exterior.coords), fill=1)
            for h in q.interiors: dr.polygon(f(h.coords), fill=0)
    m = np.asarray(im, bool); cover[m if only is None else m & only] = code
G = lambda src, f: [flat(shapely.from_wkt(q['g'])) for q in src if 'POLYGON' in q['g'] and f(q)]
put(G(lc, lambda q: q['s'] in ('wetland', 'barren')), 1); put(G(lc, lambda q: q['s'] == 'shrub'), 7); put(G(lc, lambda q: q['s'] == 'forest'), 3)
hi = H[::2, ::2][:cs[1], :cs[0]]; put([box(X0, Z0, X1, Z1)], 1, (hi > 230) & (cover != 3))
put(G(land, lambda q: q['c'] in ('grassland', 'grass')), 7); put(G(landuse, lambda q: q['s'] == 'agriculture'), 0); put(G(land, lambda q: q['c'] in ('wetland', 'heath')), 1); put(G(land, lambda q: q['c'] in ('scrub', 'shrub')), 4)
con = lambda q: (q['t'] or {}).get('leaf_type') == 'needleleaved' or (q['c'] == 'forest' and (q['t'] or {}).get('leaf_type') != 'broadleaved')
put(G(land, lambda q: q['c'] in ('wood', 'forest') and not con(q)), 3); put(G(land, lambda q: q['c'] in ('wood', 'forest') and con(q)), 2)
put(G(land, lambda q: q['c'] in ('bare_rock', 'scree', 'shingle', 'rock')), 6); put(G(land, lambda q: q['c'] in ('beach', 'sand')), 5); put(homes, 8)
put(G(landuse, lambda q: q['s'] == 'golf' and q['c'] in ('fairway', 'green', 'tee')), 9); say('cover', {i: round(float((cover == i).mean())*100, 1) for i in range(10)})

# ---------------------------------------------------------------- buildings
yards = [y.buffer(0) for y in G(landuse, lambda q: q['c'] == 'farmyard')]; YT = STRtree(yards); shapes = [LineString(e['p']).buffer(e['w']/2+.6, cap_style=2) for e in edges]; RT = STRtree(shapes); B = []; MAIN = ('Main Street', 'Market', 'Square', 'Teeling', 'Humbert', 'Castle Street', 'Grattan', 'Connell', 'Wine Street', 'Bridge Street', 'Chapel Street', 'Church Street', 'Shore Road', 'Stephen', 'Rockwood', 'Lord Edward', 'High Street', 'Thomas', 'Union Street', 'Quay', 'Lower Main', 'Barrack')
def one(s):
    if s.geom_type == 'Polygon': return s
    g = [q for q in getattr(s, 'geoms', []) if q.geom_type == 'Polygon']; return max(g, key=lambda a: a.area) if g else Polygon()
for b in load('bld'):
    g = b['g']; c = g['coordinates'][0] if g['type'] == 'Polygon' else g['coordinates'][0][0]; q = [P(v) for v in c]; x, z = q[0]
    if not (X0+80 < x < X1-80 and Z0+80 < z < Z1-80): continue
    s = Polygon(q); s = s if s.is_valid else one(s.buffer(0))
    if s.is_empty or s.area < 26: continue
    s = one(s.simplify(.45))
    for h in RT.query(s):
        if s.intersects(shapes[h]): s = one(s.difference(shapes[h]))
        if s.is_empty: break
    if s.is_empty or s.area < 26: continue
    s = shapely.geometry.polygon.orient(one(s.simplify(.3)), 1); nm = b['name'] or ''; cl = b['class'] or ''; m = s.centroid; kind = 0
    town = min((math.hypot(m.x-x_, m.y-z_)-r, i) for i, (_, x_, z_, r) in enumerate(TOWNS))
    if cl in ('church', 'cathedral', 'chapel') or any(w in nm for w in ('Church', 'Cathedral', 'Saint ', 'St ', 'Oratory', 'Immaculate')) and s.area > 120: kind = 3
    elif s.area > 700 or cl in ('industrial', 'warehouse', 'retail', 'hangar', 'supermarket'): kind = 2
    elif s.area < 45: kind = 4
    elif cl in ('farm', 'farm_auxiliary', 'barn', 'cowshed', 'stable', 'sty', 'shed', 'greenhouse', 'silo'): kind = 2 if s.area > 60 else 4
    elif town[0] < 60 and s.area < 420:
        if any((e['n'] and any(w in e['n'] for w in MAIN)) or e['c'] <= 2 for e in (edges[i] for i in RT.query(s.buffer(5)))): kind = 1
    B.append([kind, b['height'] or 0, b['num_floors'] or 0, nm if kind == 3 or 'Station' in nm or 'Abbey' in nm else '', s, cl])
# in a farmyard one building is the house, the one that looks like a house and stands nearest the road, and the rest are sheds
BT = STRtree([b[4] for b in B]); sheds = 0
for y in yards:
    l = [i for i in BT.query(y, 'intersects') if B[i][0] == 0]
    if len(l) < 2: continue
    def score(i):
        s = B[i][4]; n = ET.nearest(s); r = s.minimum_rotated_rectangle.exterior.coords; a, b = sorted((math.dist(r[0], r[1]), math.dist(r[1], r[2]))); return lines[n].distance(s)+(0 if 6 < a < 13 and s.area < 260 else 60)
    house = min(l, key=score)
    for i in l:
        if i != house: B[i][0] = 2; sheds += 1
say('buildings', len(B), collections.Counter(b[0] for b in B), 'farm sheds', sheds)

# ---------------------------------------------------------------- things beside the road that the map knows of
infra = load('infra'); marks = []; KIND = {'crossing': 0, 'traffic_signals': 1, 'stop': 2, 'give_way': 3, 'bus_stop': 4, 'street_lamp': 5}
for r in infra:
    k = KIND.get(r['class']);
    if k is None or r['g']['type'] != 'Point': continue
    x, z = P(r['g']['coordinates'])
    if not (X0+80 < x < X1-80 and Z0+80 < z < Z1-80): continue
    q = Point(x, z); i = int(ET.nearest(q)); d = lines[i].distance(q)
    if d > (12 if k in (4, 5) else 3): continue
    marks.append((k, round(x*10), round(z*10), i))
say('marks', collections.Counter(m[0] for m in marks))
wires = []
for r in infra:
    if r['class'] not in ('minor_line', 'power_line') or r['g']['type'] != 'LineString': continue
    l = LineString([P(c) for c in r['g']['coordinates']]).intersection(AREA)
    for q in getattr(l, 'geoms', [l]):
        if q.geom_type == 'LineString' and q.length > 30: wires.append((r['class'] == 'power_line', [(round(x*10), round(z*10)) for x, z in q.coords]))
rails = [(round(x*10), round(z*10)) for x, z in ()]
say('electric lines', len(wires), 'poles', sum(len(w[1]) for w in wires))

# ---------------------------------------------------------------- written out small: each number as the change from the one before, low bytes and high bytes apart
names = ['']; ni = {'': 0}
def name(s):
    if s not in ni: ni[s] = len(names); names.append(s)
    return ni[s]
secs = []; index = {}
def add(k, a, t):
    a = np.asarray(a).astype('<'+t); b = a.view(np.uint8).reshape(-1, a.itemsize).T.tobytes(); index[k] = [t, len(a)]; secs.append(b)
def chain(k, lists):
    """Points in tenths of a metre: where each list starts, and the steps along it."""
    s = np.array([v for l in lists for v in l[0]], np.int64).reshape(-1, 2); add(k+'s', np.diff(s, axis=0, prepend=np.zeros((1, 2), np.int64)).T.ravel(), 'i4'); d = [(b[0]-a[0], b[1]-a[1]) for l in lists for a, b in zip(l, l[1:])]; d = np.array(d, np.int64).reshape(-1, 2)
    assert np.abs(d).max() < 32768, k; add(k+'x', d[:, 0], 'i2'); add(k+'z', d[:, 1], 'i2'); add(k+'#', [len(l) for l in lists], 'u2')
BROOKS = brooks(); say('small rivers', len(BROOKS), round(sum(len(b[0]) for b in BROOKS)*6/1000), 'km')
dm = lambda p: [(round(x*10), round(z*10)) for x, z in p]; edges_ = sorted(range(len(edges)), key=lambda i: (int((edges[i]['p'][0][1]-Z0)//640), int((edges[i]['p'][0][0]-X0)//640))); place = {o: n for n, o in enumerate(edges_)}; E = [edges[i] for i in edges_]
def split(p):
    o = [p[0]]
    for a, b in zip(p, p[1:]):
        n = math.ceil(max(abs(b[0]-a[0]), abs(b[1]-a[1]))/30000); o += [(round(a[0]+(b[0]-a[0])*i/n), round(a[1]+(b[1]-a[1])*i/n)) for i in range(1, n+1)] if n else []
    return o if len(o) > 1 else [p[0], (p[0][0]+1, p[0][1])]
chain('e', [split(dm(e['p'])) for e in E]); add('ea', [e['a'] for e in E], 'u2'); add('eb', [e['b'] for e in E], 'u2'); add('ew', [round(e['w']*10) for e in E], 'u1'); add('ec', [e['c'] for e in E], 'u1'); add('el', [e['lim'] for e in E], 'u1'); add('et', [e['town'] for e in E], 'i1')
walk = lambda e: 0 if e['town'] <= 0 or e['c'] > 7 or e['link'] or e['tags'].get('sidewalk') in ('no', 'none') else 1
add('ef', [e['one'] | e['br'] << 1 | e['round'] << 2 | e['link'] << 3 | walk(e) << 4 | (e['tags'].get('lit') not in (None, 'no')) << 5 | (e['tags'].get('overtaking') == 'no') << 6 | (e['surf'] in ('gravel', 'unpaved', 'dirt', 'compacted', 'ground')) << 7 for e in E], 'u1')
add('eq', [int(e['tags'].get('lanes', '0')) if e['tags'].get('lanes', '0').isdigit() else 0 for e in E], 'u1'); add('en', [name(e['n']) for e in E], 'u2'); add('er', [name(e['ref']) for e in E], 'u2')
n_ = np.array([(round(x*10), round(z*10)) for x, z in nodes]); add('nx', n_[:, 0], 'i4'); add('nz', n_[:, 1], 'i4'); add('ny', np.round(Y[:N]*20), 'i2')
order = sorted(range(len(B)), key=lambda i: (int((B[i][4].centroid.y-Z0)//640), int((B[i][4].centroid.x-X0)//640))); BB = [B[i] for i in order]
chain('b', [dm(b[4].exterior.coords[:-1]) for b in BB]); add('bk', [b[0] for b in BB], 'u1'); add('bh', [min(255, round(b[1]*4)) for b in BB], 'u1'); add('bf', [min(40, int(b[2])) for b in BB], 'u1'); add('bn', [name(b[3]) for b in BB], 'u2')
marks = sorted((m[0], place[m[3]], m[1], m[2]) for m in marks); add('mk', [m[0] for m in marks], 'u1'); add('me', [m[1] for m in marks], 'u2'); add('mx', [m[2] for m in marks], 'i4'); add('mz', [m[3] for m in marks], 'i4')
chain('w', [w[1] for w in wires if len(w[1]) > 1]); add('wk', [w[0] for w in wires if len(w[1]) > 1], 'u1')
chain('r', [dm(b[0]) for b in BROOKS]); add('rl', np.concatenate([np.round(b[1]*20) for b in BROOKS]), 'i2'); add('rh', np.concatenate([np.round(b[2]*20) for b in BROOKS]), 'u1')
add('cv', cover.ravel(), 'u1'); add('ti', [t[0] for t in TIDE], 'u2'); add('tj', [t[1] for t in TIDE], 'u2'); tv = np.array([near_level[b*20:b*20+21, a*20:a*20+21] for a, b in TIDE]); tq = np.round(tv*20).astype(np.int32); tq = np.diff(tq.reshape(len(TIDE), -1), axis=1, prepend=0); add('tv', tq.ravel(), 'i2')
head = dict(x0=X0, z0=Z0, c=C, nx=NX, nz=NZ, cv=cv, cnx=cs[0], cnz=cs[1], towns=[[n, x, z, r] for n, x, z, r in TOWNS], air=[round(v, 1) for v in AIR], runways=[[ax, az, bx, bz, w, n] for (ax, az), (bx, bz), w, n in RUNWAYS], names=names, index=index)
h = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode(); raw_ = struct.pack('<I', len(h))+h+b''.join(secs); z = gzip.compress(raw_, 9); open(OUT+'/world.bin', 'wb').write(z); say('world', len(z)//1024, 'KB from', len(raw_)//1024)
for k, b in zip(index, secs):
    if len(b) > 60000: print('   ', k, len(b)//1024, 'KB', len(gzip.compress(b, 9))//1024)
# heights to a tenth of a metre: a grid of 40 m, drawn out smoothly, and what has to be added to it beside roads and water
q = np.round(H*10).astype(np.int32); CU = np.array([[0, 128, 0, 0], [-9, 111, 29, -3], [-8, 72, 72, -8], [-3, 29, 111, -9]]); BX, BZ = (NX-1)//4+1, (NZ-1)//4+2
def drawn(b):
    """The 40 m grid drawn out to 10 m. src/data.ts does the very same sums, in whole numbers."""
    b = np.pad(b, 1, mode='edge'); i = np.arange(NX); j = np.arange(NZ); a = sum(b[:, np.minimum(i//4+k, BX+1)]*CU[i % 4, k] for k in range(4)); return (sum(a[np.minimum(j//4+k, BZ+1)]*CU[j % 4, k][:, None] for k in range(4))+8192) >> 14
sm = np.pad(nd.gaussian_filter(H, 1.2), ((0, 8), (0, 8)), mode='edge')[::4, ::4][:BZ, :BX]; base = np.round(sm*10).astype(np.int32); up = drawn(base); rest = q-up; near_ = (road_off < 26) | nd.binary_dilation(wet & ~sea, np.ones((3, 3)), 3) | (sea & nd.binary_dilation(~sea, iterations=4)) | (~sea & (nd.distance_transform_edt(~sea) < 8)); near_ |= np.abs(rest) > 25; keep_ = nd.uniform_filter(near_.astype(np.float32), 3) > 0
rest = np.where(keep_, rest, 0); H = (up+rest)/10.; assert np.abs(rest).max() < 32768; two = lambda a: a.astype('<i2').view(np.uint8).reshape(-1, 2).T.tobytes()
bands = [gzip.compress(two(np.diff(base.ravel(), prepend=0)), 9)]+[gzip.compress(two(np.diff(b, axis=1, prepend=0).ravel()), 9) for b in np.array_split(rest, 12)]; out = struct.pack('<I', len(bands))+b''.join(struct.pack('<I', len(b)) for b in bands)+b''.join(bands); open(OUT+'/height.bin', 'wb').write(out); say('heights', len(out)//1024, 'KB, of which the wide grid', len(bands[0])//1024, 'corrected', round(float(keep_.mean())*100), '%')
np.savez('/tmp/bk/stage2.npz', H=H.astype(np.float32), level=np.where(wet, level, np.nan), cover=cover)
import pickle; pickle.dump(dict(E=E, nodes=nodes, B=BB, Y=Y[:N], towns=TOWNS, marks=marks, brooks=BROOKS), open('/tmp/bk/map.pkl', 'wb')); say('done')
