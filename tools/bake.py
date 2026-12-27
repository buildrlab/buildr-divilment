"""Turns OpenStreetMap data (via Overture Maps, ODbL) into the game's world.
Towns keep their real streets and building footprints at full size; the road between
them follows its real line but is shortened, so the whole trip takes minutes, not an hour.
Usage: python3 bake.py <folder with roads.json, bld.json, water.json, ocean.wkt> <out folder>"""
import json, math, sys, gzip, numpy as np, networkx as nx, shapely
from shapely.geometry import LineString, Polygon, Point, box
from shapely.strtree import STRtree
from shapely.ops import unary_union
from shapely import affinity
from scipy import ndimage as nd
SRC, OUT = sys.argv[1], sys.argv[2]
LON0, LAT0 = -8.795, 53.963
KX, KY = 111320*math.cos(math.radians(54.12)), 111200
def P(c): return ((c[0]-LON0)*KX, -(c[1]-LAT0)*KY)
# name: lon, lat, world x, world z, crop radius
TOWNS = {
 'Knock Airport': (-8.8185,53.9103, -900, 1900, 1050),
 'Charlestown': (-8.795,53.9635, 0, 0, 620),
 'Curry': (-8.773,54.0022, 640,-1450, 330),
 'Tubbercurry': (-8.729,54.0535, 1290,-3070, 680),
 'Ballinacarrow': (-8.5583,54.1346, 3300,-4750, 330),
 'Collooney': (-8.4895,54.184, 4850,-6050, 520),
 'Ballysadare': (-8.509,54.2095, 4350,-7450, 520),
 'Sligo': (-8.4735,54.2715, 5200,-9900, 1080),
 'Strandhill': (-8.5995,54.2705, 2350,-9900, 560),
 'Rosses Point': (-8.568,54.3065, 3350,-11700, 520),
}
ROUTES = [('Knock Airport','Charlestown'),('Charlestown','Curry'),('Curry','Tubbercurry'),('Tubbercurry','Ballinacarrow'),
 ('Ballinacarrow','Collooney'),('Collooney','Ballysadare'),('Ballysadare','Sligo'),('Sligo','Strandhill'),('Sligo','Rosses Point'),('Ballysadare','Strandhill')]
WIDTH = dict(trunk=9.5,primary=9,secondary=8.5,tertiary=8,unclassified=7,residential=7,living_street=6,pedestrian=6,service=6)
KEEP = set(WIDTH)-{'service'}
R = json.load(open(SRC+'/roads.json'))
T = {}
for n,(lo,la,wx,wz,r) in TOWNS.items():
    x,z = P((lo,la)); T[n]=dict(c=(x,z),w=(wx,wz),r=r)
for r in R: r['p']=[P(c) for c in r['g']]
# ---------- routing graph on the real map
G = nx.Graph(); COST=dict(trunk=1,primary=1.1,secondary=1.3,tertiary=1.6,unclassified=2.4,residential=2.4)
key=lambda p:(round(p[0],1),round(p[1],1))
for r in R:
    k=COST.get(r['cls'])
    if not k: continue
    for a,b in zip(r['p'],r['p'][1:]): G.add_edge(key(a),key(b),w=math.dist(a,b)*k)
G=G.subgraph(max(nx.connected_components(G),key=len)).copy()
nodes=list(G); NA=np.array(nodes)
near=lambda p: nodes[int(np.argmin(((NA-np.array(p))**2).sum(1)))]
def resample(p,step):
    l=LineString(p); n=max(2,int(l.length/step)+1)
    return np.array([l.interpolate(i/(n-1),normalized=True).coords[0] for i in range(n)])
ways=[]   # dict(p, w, cls, name, ow, bridge)
def crop(town):
    t=T[town]; c=Point(t['c']).buffer(t['r'],64); dx,dz=t['w'][0]-t['c'][0],t['w'][1]-t['c'][1]
    air=town=='Knock Airport'
    for r in R:
        if r['cls'] not in KEEP and not (air and r['cls']=='service'): continue
        l=LineString(r['p'])
        if l.length<4 or not l.intersects(c): continue
        i=l.intersection(c)
        for g in getattr(i,'geoms',[i]):
            if g.geom_type!='LineString' or g.length<3: continue
            q=[(x+dx,z+dz) for x,z in g.coords]
            ways.append(dict(p=q,w=WIDTH[r['cls']]-(1.5 if r['ow'] and r['cls']!='trunk' else 0),cls=r['cls'],name=r['name'],ow=r['ow'],bridge=r['bridge'],town=town))
    return t
for n in T: crop(n)
for a,b in ROUTES:
    A,B=T[a],T[b]
    path=nx.shortest_path(G,near(A['c']),near(B['c']),weight='w')
    # last point inside A, first point inside B afterwards
    ia=max(i for i,p in enumerate(path) if math.dist(p,A['c'])<A['r'])
    ib=min(i for i,p in enumerate(path) if i>ia and math.dist(p,B['c'])<B['r'])
    def cut(p,q,t):
        l=LineString([p,q]).intersection(Point(t['c']).buffer(t['r'],64).exterior)
        g=list(getattr(l,'geoms',[l])); return g[0].coords[0]
    pa=cut(path[ia],path[ia+1],A); pb=cut(path[ib-1],path[ib],B)
    mid=[pa]+path[ia+1:ib]+[pb]
    wa=np.array(pa)-A['c']+A['w']; wb=np.array(pb)-B['c']+B['w']
    m=resample(mid,40).astype(float)
    # similarity from the real ends to the world ends
    zr=complex(*(m[-1]-m[0])); zw=complex(*(wb-wa)); s=zw/zr
    q=(m[:,0]-m[0,0]+1j*(m[:,1]-m[0,1]))*s+complex(*wa)
    q=resample(np.c_[q.real,q.imag],14)
    # leave each town in the direction the real road leaves it
    ta=np.array(mid[1])-mid[0]; tb=np.array(mid[-2])-mid[-1]
    ta=ta/np.linalg.norm(ta); tb=tb/np.linalg.norm(tb)
    n=len(q)
    for i in range(n):
        d=i*14
        k=max(0,1-d/150)**2; q[i]=q[i]*(1-k)+(wa+ta*d)*k
        d=(n-1-i)*14
        k=max(0,1-d/150)**2; q[i]=q[i]*(1-k)+(wb+tb*d)*k
    for _ in range(14):
        q[2:-2]=(q[1:-3]+2*q[2:-2]+q[3:-1])/4
    q[0]=wa;q[-1]=wb
    ways.append(dict(p=[tuple(x) for x in q],w=9.5,cls='trunk',name='N17' if a!='Collooney' and a!='Ballysadare' and a!='Sligo' else ('N4' if b in('Ballysadare','Sligo') else 'R292' if b=='Strandhill' else 'R291'),ow=0,bridge=False,town=None,route=a+'>'+b))
    print(a,b,'real',round(LineString(mid).length),'world',round(LineString(q).length),'scale',round(abs(s),2),'turn',round(math.degrees(math.atan2(s.imag,s.real))))
# The airport's own road stands in for the real one from the N17, which the shortened map cuts off
n17=next(w for w in ways if w.get('route')=='Knock Airport>Charlestown'); j0=min(n17['p'],key=lambda p:abs(p[1]-1330)); j1=min((p for w in ways if w['cls']=='service' for p in w['p']),key=lambda p:math.dist(p,(-638,1932)))
def own(p,cls,w,name): ways.append(dict(p=p,w=w,cls=cls,name=name,ow=0,bridge=False,town=None))
own([j0,(80.,1326.),(-60.,1318.),(-200.,1326.),(-330.,1340.),(-515.,1340.)],'secondary',8.5,'Airport Road')
own([(-515.,1340.),(-640.,1340.),(-652.,1352.),(-652.,1413.),(-640.,1425.),(-515.,1425.)],'residential',7,'Airport Road')
own([(-515.,1340.),(-515.,1425.),(-517.,1600.),(-545.,1700.),(-600.,1840.),j1],'service',7,'Runway Road')
# ---------- graph: split at shared points
use={}
for i,w in enumerate(ways):
    w['p']=[p for j,p in enumerate(w['p']) if j==0 or math.dist(p,w['p'][j-1])>.3]
    for j,p in enumerate(w['p']):
        k=key(p); use[k]=use.get(k,0)+(2 if j in(0,len(w['p'])-1) else 1)
# route ends must meet the clipped town way: snap within 6 m
ends=list({key(p) for w in ways if w['town'] for p in(w['p'][0],w['p'][-1])})
EA=np.array(ends)
for w in ways:
    if w.get('route'):
        for e in(0,-1):
            p=np.array(w['p'][e]); d=((EA-p)**2).sum(1); 
            own=key(w['p'][e]); o=np.argsort(d)
            for j in o[:12]:
                if d[j]**.5<14: 
                    w['p'][e]=ends[j]; use[ends[j]]+=2; break
            else: print('LOOSE',w['route'],e,d[o[0]]**.5)
E_=[];
for w in ways:
    cur=[w['p'][0]]
    for j in range(1,len(w['p'])):
        cur.append(w['p'][j])
        if j==len(w['p'])-1 or use[key(w['p'][j])]>1:
            if LineString(cur).length>.5: E_.append({**w,'p':cur})
            cur=[w['p'][j]]
g=nx.MultiGraph()
for i,e in enumerate(E_): g.add_edge(key(e['p'][0]),key(e['p'][-1]),key=i)
comp=max(nx.connected_components(g),key=len)
E_=[e for e in E_ if key(e['p'][0]) in comp]
print('edges',len(E_),'kept of',g.number_of_edges(),'missing towns',[n for n in T if not any(e['town']==n for e in E_)])
nid={}; edges=[]
for e in E_:
    a,b=[nid.setdefault(key(p),len(nid)) for p in(e['p'][0],e['p'][-1])]
    l=LineString(e['p']).simplify(.25)
    edges.append(dict(a=a,b=b,p=[(round(x,1),round(z,1)) for x,z in l.coords],w=e['w'],c=['trunk','primary','secondary','tertiary','unclassified','residential','living_street','pedestrian','service'].index(e['cls']),n=e['name'] or '',o=e['ow'],br=int(e['bridge'])))
roadshape=[LineString(e['p']).buffer(e['w']/2+.6,cap_style=2) for e in edges]; RT=STRtree(roadshape)
# ---------- buildings
B=json.load(open(SRC+'/bld.json')); blds=[]
BIG={'church','cathedral','chapel'}
def ground(lo,la): return P((lo,la))
polys=[]
for b in B:
    g=b['g']; c=g['coordinates'][0] if g['type']=='Polygon' else g['coordinates'][0][0]
    polys.append((b,[P(q) for q in c]))
for n,t in T.items():
    dx,dz=t['w'][0]-t['c'][0],t['w'][1]-t['c'][1]; k=0
    for b,q in polys:
        x0,z0=q[0]
        if math.dist((x0,z0),t['c'])>t['r']-6: continue
        s=Polygon([(x+dx,z+dz) for x,z in q])
        if not s.is_valid: s=s.buffer(0)
        if s.geom_type!='Polygon' or s.area<26: continue
        s=s.simplify(.45)
        hit=RT.query(s)
        for h in hit:
            if s.intersects(roadshape[h]): s=s.difference(roadshape[h])
            if s.geom_type!='Polygon': s=max(s.geoms,key=lambda a:a.area) if getattr(s,'geoms',None) and len(s.geoms) else Polygon()
            if s.is_empty or s.geom_type!='Polygon': break
        if s.is_empty or s.geom_type!='Polygon' or s.area<26: continue
        s=shapely.geometry.polygon.orient(s.simplify(.3),1); nm=b['name'] or ''; cl=b['class'] or ''
        kind=0
        if cl in BIG or any(w in nm for w in('Church','Cathedral','Saint ','St ','Oratory','Immaculate')) and s.area>120: kind=3
        elif s.area>700 or cl in('industrial','warehouse','retail','hangar','supermarket'): kind=2
        elif s.area<45: kind=4
        else:
            nr=RT.query(s.buffer(5)); 
            if len(nr) and s.area<420:
                rc=[edges[i] for i in nr]
                main=any(e['n'] and (any(w in e['n'] for w in('Main Street','Market','Square','Teeling','Humbert','Castle Street','Grattan','Connell','Wine Street','Bridge Street','Chapel Street','Church Street','Shore Road','Stephen','Rockwood','Lord Edward','High Street','Thomas','Union Street','Quay')) or e['c']<=2) for e in rc)
                if main: kind=1
        blds.append(dict(k=kind,h=round(b['height'] or 0,1),f=b['num_floors'] or 0,p=[(round(x,1),round(z,1)) for x,z in s.exterior.coords[:-1]],n=nm if kind==3 or 'Station' in nm or 'Abbey' in nm else '')); k+=1
    print(n,'buildings',k)
# ---------- sea, rivers, heights on a 10 m grid
X0,Z0,X1,Z1,C=-2600,-14400,7400,3600,10
nx_,nz_=(X1-X0)//C+1,(Z1-Z0)//C+1
gx,gz=np.meshgrid(X0+np.arange(nx_)*C,Z0+np.arange(nz_)*C)
wat=np.zeros(gx.shape,bool)
ocean=shapely.from_wkt(open(SRC+'/ocean.wkt').read())
WJ=json.load(open(SRC+'/water.json')); wp=[]
for w in WJ:
    if w['g']['type'] in('Polygon','MultiPolygon'):
        s=shapely.from_geojson(json.dumps(w['g']))
        wp.append(s.buffer(0))
rw=[(shapely.from_geojson(json.dumps(w['g'])).buffer(5/80000)) for w in WJ if w['g']['type']=='LineString' and w['class'] in('river',)]
real=unary_union([ocean]+wp+rw)
real=shapely.transform(real,lambda a:np.c_[(a[:,0]-LON0)*KX,-(a[:,1]-LAT0)*KY])
near_town=np.full(gx.shape,1e9)
for n,t in T.items():
    d=np.hypot(gx-t['w'][0],gz-t['w'][1]); near_town=np.minimum(near_town,d-t['r'])
    if n in('Knock Airport',): continue
    m=d<t['r']+60
    pts=shapely.points(gx[m]-t['w'][0]+t['c'][0],gz[m]-t['w'][1]+t['c'][1])
    loc=real.intersection(Point(t['c']).buffer(t['r']+90)); shapely.prepare(loc)
    wat[m]=shapely.contains(loc,pts)
# the bay beyond the towns: everything west of Strandhill, and the inlet to Sligo and round Rosses Point
bay=Polygon([(-2600,-14400),(-2600,-8900),(300,-9000),(1500,-9250),(1930,-9500),(1880,-10250),(2300,-10480),(2900,-10520),(3700,-10650),(4270,-10440),(4330,-10800),(3850,-11200),(3880,-11600),(3500,-12250),(3300,-12900),(3000,-13400),(2300,-13900),(1900,-14400)])
rivers=[LineString([(6190,-9720),(6500,-9600),(7400,-9900)]).buffer(28)]
shapely.prepare(bay); f=near_town>40
wat[f]|=shapely.contains(bay,shapely.points(gx[f],gz[f]))
for r in rivers: wat|=shapely.contains(r,shapely.points(gx,gz))
wat=nd.binary_opening(wat,iterations=1)|(wat&(near_town<0))
# keep roads dry unless they are bridges
road=np.zeros(gx.shape,bool); rd=np.full(gx.shape,False)
for e in edges:
    for x,z in resample(e['p'],5): 
        i,j=int(round((z-Z0)/C)),int(round((x-X0)/C)); rd[i,j]=True
        if not e['br']: road[i,j]=True
wetroad=wat&nd.binary_dilation(road,iterations=1)
lab,k=nd.label(wat); size=nd.sum(wat,lab,range(1,k+1)); 
print('water cells',wat.sum(),'wet road cells',wetroad.sum())
wat&=~nd.binary_dilation(road,iterations=2) | (lab==0)
dsea=nd.distance_transform_edt(~wat)*C; din=nd.distance_transform_edt(wat)*C
droad=nd.distance_transform_edt(~rd)*C
rng=np.random.default_rng(17)
def noise(wl,seed):
    r=np.random.default_rng(seed); s=(nz_*C//wl+4,nx_*C//wl+4); a=r.random(s)*2-1
    return nd.map_coordinates(a,[(gz-Z0)/wl+1,(gx-X0)/wl+1],order=3,mode='nearest')
base=9+9*noise(900,1)+5*noise(420,2)+1.6*noise(170,3)
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def hill(cx,cz,rx,rz,h,rot=0,flat=0.,p=1.):
    c,s=math.cos(rot),math.sin(rot); u=(gx-cx)*c+(gz-cz)*s; v=-(gx-cx)*s+(gz-cz)*c
    r=np.hypot(u/rx,v/rz)+.10*noise(260,int(abs(cx)+h))+.05*noise(110,int(abs(cz)+h))
    t=np.clip((1-r)/(1-flat),0,1); return h*(t*t*(3-2*t))**p
away=smooth(25,420,droad)*smooth(0,350,near_town)
rough=noise(130,9)*2+noise(330,8)*9
hills=np.zeros(gx.shape)
kn=hill(3300,-9290,760,700,215,0,.25)          # Knocknarea
bb=hill(5600,-13500,1500,620,330,.12,.62,1.25)  # Benbulben, flat on top with steep sides
ox=hill(1500,-6400,1900,900,260,-.6)+hill(-300,-4700,1500,900,240,-.5)+hill(3000,-7900,900,650,150,-.4)
ea=hill(6900,-7600,800,1500,140)+hill(6500,-4200,1300,1000,120)+hill(3600,-1500,1500,1200,110)+hill(-1900,-900,900,1700,130)+hill(4900,900,1900,1300,140)
rim=smooth(500,0,np.minimum(gx-X0,X1-gx))*60*(1-smooth(0,900,(gx<2600)*(gz<-8700)*1e4+0))
hills=np.maximum.reduce([kn,bb])+ox+ea+rim*0
h=base+hills*smooth(30,330,droad)*smooth(-40,200,near_town)+rough*away
# airport on its hill: a flat plateau
da=np.hypot(gx+900,gz-1900); 
h=h*(smooth(900,1500,da))+ (22+0*h)*(1-smooth(900,1500,da))
# ease the ground under towns
s8=nd.gaussian_filter(h,14); k=1-smooth(-60,220,near_town); h=h*(1-k)+s8*k
rs=nd.gaussian_filter(h,5); k=1-smooth(14,70,droad); h=h*(1-k)+rs*k
h=np.maximum(h,2.2)
# shores
beach=smooth(0,140,dsea); h=np.where(wat,-np.minimum(din*.12+.9,7),1.1+(h-1.1)*beach)
bigsea=nd.gaussian_filter(h,.8); h=np.where((dsea<40)&~nd.binary_dilation(rd,iterations=2)|wat,bigsea,h)
print('height range',h.min(),h.max(),'under roads',h[road].min())
q=np.round(h*20).astype(np.int16)
d=q.copy(); d[:,1:]=q[:,1:]-q[:,:-1]; d[1:,0]=q[1:,0]-q[:-1,0]
raw=d.astype('<i2'); by=np.concatenate([(raw&255).astype(np.uint8).ravel(),((raw>>8)&255).astype(np.uint8).ravel()]).tobytes()
z=gzip.compress(by,9); open(OUT+'/height.bin','wb').write(z)
W=dict(x0=X0,z0=Z0,c=C,nx=nx_,nz=nz_,nodes=[None]*len(nid),edges=[[e['a'],e['b'],e['w'],e['c'],e['n'],e['o'],e['br'],[v for p in e['p'] for v in p]] for e in edges],
 b=[[b['k'],b['h'],b['f'],b['n'],[v for p in b['p'] for v in p]] for b in blds],towns=[[n,*t['w'],t['r']] for n,t in T.items()])
for k,i in nid.items(): W['nodes'][i]=[round(k[0],1),round(k[1],1)]
s=json.dumps(W,separators=(',',':'),ensure_ascii=False).encode(); z2=gzip.compress(s,9); open(OUT+'/world.bin','wb').write(z2)
print('height',len(z)//1024,'KB world',len(z2)//1024,'KB buildings',len(blds),'edges',len(edges))
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
fig=plt.figure(figsize=(11,20)); ax=fig.gca(); ax.imshow(np.where(h<0,-60,h),extent=(X0,X1,Z1,Z0),cmap='terrain')
ax.add_collection(LineCollection([e['p'] for e in edges],colors='k',linewidths=.7)); ax.add_collection(PolyCollection([b['p'] for b in blds],facecolors='r'))
for n,t in T.items(): ax.text(*t['w'],n,color='b')
fig.tight_layout(); fig.savefig(SRC+'/map.png',dpi=70)
