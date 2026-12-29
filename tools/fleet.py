"""Turns the vehicle models (glTF, all CC BY; credits in README) into the game's own small format.
python3 -I tools/fleet.py <folder of .glb files named by the first 8 letters of their id> src/fleet
Each vehicle becomes a body, a lighter body for far away, its glass, and its front and rear wheels, standing on y = 0 with z = 0 halfway between the axles, facing +z."""
import json,struct,sys,io,zlib,os,numpy as np
from PIL import Image
import fast_simplification as fs
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
T={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; K={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def load(f):
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); B=b[28+n:]
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; t=T[a['componentType']]; k=K[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',0); sz=np.dtype(t).itemsize*k
        if st and st!=sz: r=np.frombuffer(B,np.uint8,offset=o,count=st*(a['count']-1)+sz); r=np.lib.stride_tricks.as_strided(r,(a['count'],sz),(st,1)).copy().view(t).reshape(-1,k)
        else: r=np.frombuffer(B,t,a['count']*k,o).reshape(-1,k)
        return r
    out=[]
    def walk(i,M):
        q=j['nodes'][i]; L=np.eye(4)
        if 'matrix' in q: L=np.array(q['matrix']).reshape(4,4).T
        else:
            x,y,z,w=q.get('rotation',[0,0,0,1]); R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]); L[:3,:3]=R*np.array(q.get('scale',[1,1,1])); L[:3,3]=q.get('translation',[0,0,0])
        M=M@L
        if 'mesh' in q:
            for p in j['meshes'][q['mesh']]['primitives']:
                if p.get('mode',4)!=4: continue
                P=acc(p['attributes']['POSITION']).astype(float); P=P@M[:3,:3].T+M[:3,3]; I=acc(p['indices']).ravel().astype(int) if 'indices' in p else np.arange(len(P)); I=I[:len(I)//3*3].reshape(-1,3)
                if np.linalg.det(M[:3,:3])<0: I=I[:,::-1]
                uv=acc(p['attributes']['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in p['attributes'] else np.zeros((len(P),2)); m=j['materials'][p['material']] if 'material' in p else {'name':''}; out.append(dict(n=q.get('name',''),m=m.get('name',''),mat=m,P=P,uv=uv,I=I))
        for c in q.get('children',[]): walk(c,M)
    for r in j['scenes'][j.get('scene',0)]['nodes']: walk(r,np.eye(4))
    pics={}
    def pic(i):
        if i not in pics: v=j['bufferViews'][j['images'][j['textures'][i]['source']]['bufferView']]; o=v.get('byteOffset',0); pics[i]=np.asarray(Image.open(io.BytesIO(B[o:o+v['byteLength']])).convert('RGB').resize((512,512),Image.LANCZOS))
        return pics[i]
    return out,pic
# what a surface is made of: 0 paint the owner chose, 1 rubber and dull plastic, 2 shiny plastic, 3 metal, 4 headlamp, 5 tail lamp, 6 indicator, 7 painted in its own colour, 9 glass
def srgb(c): c=np.clip(np.asarray(c,float),0,1); return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)
def weld(P,I,C=None,e=1e-4,keep=False):
    k=np.round(P/e).astype(np.int64); _,a,b=np.unique(k,axis=0,return_index=True,return_inverse=True); I=b.ravel()[I]; ok=(I[:,0]!=I[:,1])&(I[:,1]!=I[:,2])&(I[:,0]!=I[:,2]); I=I[ok]; return (P[a],I,(None if C is None else C[a]))+((ok,) if keep else ())
def thin(P,I,C,n):
    P,I,C=weld(P,I,C)
    if len(I)>n*1.1 and len(I)>40:
        p,i=fs.simplify(P.astype(np.float32),I.astype(np.int32),target_reduction=min(.98,1-n/len(I)),agg=5.0); d,q=cKDTree(P).query(p); return p.astype(float),i.astype(int),C[q]
    return P,I,C
def corners(P,I,C,deg,E=None):
    F=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]); L=np.linalg.norm(F,axis=1); k=L>1e-12; I=I[k]; F=F[k]; E=None if E is None else E[k].reshape(-1,4); U=F/L[k][:,None]; n=len(I); V=I.ravel(); t=np.repeat(np.arange(n),3); o=np.argsort(V,kind='stable'); vs=V[o]; ts=t[o]; cut=np.flatnonzero(np.diff(vs))+1; N=np.zeros((n*3,3)); cos=np.cos(np.radians(deg))
    for g in np.split(np.arange(len(vs)),cut):
        q=ts[g]; S=(U[q]@U[q].T>cos).astype(float)@F[q]; N[o[g]]=S/np.maximum(1e-12,np.linalg.norm(S,axis=1))[:,None]
    CC=C[V] if E is None else E; key=np.column_stack([V,np.round(N*60).astype(int)]+([] if E is None else [np.round(E).astype(int)])); _,a,b=np.unique(key,axis=0,return_index=True,return_inverse=True); return P[V[a]],N[a],CC[a],b.reshape(-1,3)
FLEET={}
def vehicle(k,**o): FLEET[k]=o
vehicle('saloon',id='bf29aca0',back=1,len=4.75,only=lambda q:q['m'] not in('Background','FloorTiles','FloorChrome','FloorColour','NumberPlateF','NumberPlateR','Logo','Mesh') and np.abs(q['P'][:,[0,2]]).max()<3.2,tyre='Tire',tris=15000,
 kinds={'Paint':0,'Chrome':3,'GlossBlack':2,'Tire':1,'BlackWheel':(2,'#24262a'),'MatteBlack':1,'RearLED':5,'RearLightInner':5,'SilverWheel':3,'LightGlass':9,'IndicatorLED':6,'BrakeDisc':3,'Glass':9,'Caliper':(7,'#3a3c40'),'material':4})
vehicle('hatch',id='66697669',drop=lambda a,b,k:k!=0 and abs(a[0]+b[0])<.12 and b[0]-a[0]<.5 and b[1]-a[1]<.3 and (a[2]>1.9 or b[2]<-1.95) and a[1]>.42,len=4.3,only=lambda q:q['P'][:,0].max()<100,tyre='black',rim='gray',tris=14000,
 kinds={'main_body':0,'black':1,'gray':3,'metal':3,'headlights_texture':4,'tail_lights':5,'yellow':6,'glass':9,'number_plate':None,'plate_letters':None})
vehicle('sport',id='f17b9d37',len=4.4,tyre='rubber___tires.001',tris=17000,skip=('Material.001x',),
 kinds={'body_color_supra.001':0,'chrome':3,'plasticBlur':1,'rims.001':(2,'#1b1c1f'),'brakeCalipers':(7,'#3c3e42'),'Material.001':5,'plasticShiny':2,'rubber___tires.001':1,'blockers':1,'headlightCovers':9,'metal_1.001':3,'tireProtector':1,'chrome_turnlight':4})
vehicle('jeep',id='02f808ab',lamps=[(59,79.5,-49.6,8.6,'lens','chrome.001',10.2),(70.2,87.2,-49.6,2.7,'amber','chrome.001',3.2),(47.6,87.2,-49.6,2.7,'side','chrome.001',3.2)],len=4.4,only=lambda q:q['P'][:,0].max()<120 and 'logo' not in q['n'],tyre='rubber___tires.001',tris=17000,
 kinds={'body_color_supra.001':0,'plasticMatte':1,'glass':9,'chrome_StopLight':5,'stoplightCover':5,'Material.001':(7,'#e2e3e0'),'rim.001':(3,'#8f9498'),'Material.003':1,'brakeCalipers':(7,'#3c3e42'),'metal_1.001':3,'chrome.001':3,'bumpers':(2,'#26282b'),'rubber_trim':1,'Material.004':1,'Material':1,'blockers':1,'tireProtector':1,'rubber___tires.001':1,'lens':4,'amber':6,'side':4})
vehicle('tractor',id='e9e844f2',back=1,len=4.3,tyre='Tires',tris=20000,wheel=6500,kinds={'Tires':7,'lambert1':7,'Color2':7},green=True)
vehicle('quad',id='aa9d4651',len=2.15,tris=13000,wheel=5000,kinds={'Material_28':7,'Material_29':7},white=True)
vehicle('van',id='70f8556e',len=4.3,tris=17000,kinds={'material':1,'material_2':5,'material_9':6,'material_11':None,'material_12':None,'.001':7,'material_3':0,'material_5':9,'material_8':3,'material_13':3})
vehicle('icecream',id='7fd81f08',len=4.8,tris=20000,centre='BODY',other=7,kinds={'BODY':0,'BODY.001':0,'Material.003':9,'material_0':9,'material':(2,'#eceee6'),'kOLESA':1,'material_6':(2,'#a83440'),'xolodilnik':3,'Material':5,'opravafar':3,'Material.002':4,'Material.010':3,'Material.011':6,'1.001':3,'Material.012':(2,'#b8405a'),'Material.001':(2,'#e8c65a')})
vehicle('bus',id='fda12812',whole=(-4.95,5.35),pane=('bodi3',lambda c:(c[:,2]<-5.6)&(abs(c[:,0])<.93)&(c[:,1]>2.2)&(c[:,1]<3.0),'hitam'),len=11,tris=27000,less={7:.12},plug=((1.16,.45,3.05,-5.98),'hitam_abu'),dark=('putih',-5.9),kinds={'hitam_abu':1,'kaca':9,'Lamp.001':10,'hitam':(2,'#121417'),'inter':(7,'#4a5058'),'putih':(2,'#e3e4e1'),'bodi3':0,'bodi':None})
vehicle('lorry',id='656908d5',len=6.1,spin=223.3,tris=16000,crisp=1,box=.76,kinds={'Material.001':7},white=True)
vehicle('pickup',id='ca196284',drop=lambda a,b,k:k==3 and b[1]>1.25 and b[2]<0,len=5.0,tris=17000,kinds={'body':0,'body_secondary':0,'body_secondary_0':0,'plastic':1,'chrome':3,'krm_lgtbdy_chrome':3,'chrome_0':3,'headlights':4,'headlights_glass':9,'glass':9,'void':1,'void_0':1,'doorshut':1,'bottom':1,'rims':3,'tiers':1})
vehicle('fire',id='656908d5',drop=lambda a,b,k:b[1]>3.6,len=7.2,spin=223.3,tris=16000,crisp=1,kinds={'Material.001':7},white=True)
vehicle('plane',id='cedc8a07',len=7.8,keep=True,back=1,crisp=1,fine=2,wheels=False,tris=20000,other=7,kinds={'windows':9})
def hexa(h): return np.array([int(h[i:i+2],16) for i in(1,3,5)])
def finer(q,t,deep):
    # cuts up triangles that have a painted edge running through them, so that the edge survives as corner colours
    for _ in range(deep):
        I=q['I']; w=q['uv'][I]; B=np.array([[.9,.05,.05],[.05,.9,.05],[.05,.05,.9],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3],[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]]); s=np.mod(np.einsum('bk,tkc->tbc',B,w),1); c=t[(s[...,1]*511).astype(int),(s[...,0]*511).astype(int)].astype(float); size=np.linalg.norm(np.cross(q['P'][I[:,1]]-q['P'][I[:,0]],q['P'][I[:,2]]-q['P'][I[:,0]]),axis=1); cut=((c.max(1)-c.min(1)).max(1)>70)&(size>np.percentile(size,99)*.004)
        if not cut.any(): return
        J=I[cut]; n=len(q['P']); m=len(J); mid=lambda a,b,v:(v[J[:,a]]+v[J[:,b]])/2; a,b,d=n+np.arange(m),n+m+np.arange(m),n+2*m+np.arange(m)
        for v in('P','uv'): q[v]=np.vstack([q[v],mid(0,1,q[v]),mid(1,2,q[v]),mid(2,0,q[v])])
        q['I']=np.vstack([I[~cut],np.column_stack([J[:,0],a,d]),np.column_stack([a,J[:,1],b]),np.column_stack([d,b,J[:,2]]),np.column_stack([a,b,d])])
def dye(o,kind,C,z=None):
    if o.get('green'): # its own green becomes the owner's paint, and yellow rims become cream
        h=C.max(1)-C.min(1); gr=(C[:,1]>=C[:,0]*1.12)&(C[:,1]>C[:,2]*1.12)&(h>14); ye=(C[:,0]>90)&(C[:,2]<C[:,0]*.62)&(C[:,1]>C[:,0]*.68)&~gr; y=C@[.3,.59,.11]; C[ye]=np.stack([y,y*.96,y*.86],1)[ye]*1.05; Kv=np.where(gr,8,7); C[gr]=np.clip(y[gr,None]*2.1,40,255)
    elif o.get('white'): y=C@[.3,.59,.11]; w=(y>105)&(C.max(1)-C.min(1)<40); Kv=np.where(w,8,7); C[w]=np.clip(y[w,None]*1.0,40,255)
    elif kind==10: Kv=np.where(z,4,5)
    else: Kv=np.full(len(C),kind)
    return np.column_stack([C,Kv])
def build(k,o,src):
    parts,pic=load(f'{src}/{o["id"]}.glb'); parts=[q for q in parts if o.get('only',lambda q:1)(q)]; G=[]
    if o.get('dark'):
        for q in list(parts):
            if q['m']==o['dark'][0]: f=q['P'][q['I']][...,2].max(1)<o['dark'][1]; parts.append(dict(q,I=q['I'][f],m='hitam_abu')); q['I']=q['I'][~f]
    if o.get('pane'): # a window that the model painted over
        for q in list(parts):
            if q['m']==o['pane'][0]: f=o['pane'][1](q['P'][q['I']].mean(1)); parts.append(dict(q,I=q['I'][f],m=o['pane'][2])); q['I']=q['I'][~f]
    if o.get('plug'): (x,y,Y,z),m=o['plug']; parts.append(dict(n='plug',m=m,mat=next(q['mat'] for q in parts if q['m']==m),P=np.array([[-x,y,z],[x,y,z],[x,Y,z],[-x,Y,z]]),uv=np.zeros((4,2)),I=np.array([[0,2,1],[0,3,2]])))
    for x,y,z,r,m,rim,R in o.get('lamps',[]): # round lamps in a bright ring, where the model only had a picture of them
        a=np.arange(20)*np.pi/10; c,s_=np.cos(a),np.sin(a); j=(np.arange(20)+1)%20; i=np.arange(20)
        for sx in(-1,1):
            dome=np.vstack([[[sx*x,y,z+r*.32]],np.c_[sx*x+c*r*.6,y+s_*r*.6,np.full(20,z+r*.22)],np.c_[sx*x+c*r,y+s_*r,np.full(20,z+.2)]]); parts.append(dict(n='lamp',m=m,mat={'name':m},P=dome,uv=np.zeros((41,2)),I=np.vstack([np.c_[i*0,1+i,1+j],np.c_[1+i,21+i,21+j],np.c_[1+i,21+j,1+j]])))
            ring=np.vstack([np.c_[sx*x+c*q,y+s_*q,np.full(20,z+h)] for q,h in((r,.4),(R,r*.2),(R*1.04,-1.5))]); parts.append(dict(n='ring',m=rim,mat={'name':rim},P=ring,uv=np.zeros((60,2)),I=np.vstack([np.vstack([np.c_[k*20+i,k*20+20+i,k*20+20+j],np.c_[k*20+i,k*20+20+j,k*20+j]]) for k in(0,1)])))
    A=np.vstack([q['P'] for q in parts]); turn=np.eye(3)
    if o.get('spin'):
        a=np.radians(o['spin']); Q=np.array([[np.cos(a),0,np.sin(a)],[0,1,0],[-np.sin(a),0,np.cos(a)]]); A=A@Q.T
        for q in parts: q['P']=q['P']@Q.T
    S=A.max(0)-A.min(0)
    if S[0]>S[2] and not o.get('keep'): turn=np.array([[0,0,1],[0,1,0],[-1,0,0]],float)
    if o.get('back'): turn=np.diag([-1,1,-1])@turn
    s=o['len']/(S[2] if o.get('keep') else max(S[0],S[2]))
    for q in parts:
        d=o['kinds'].get(q['m'],o.get('other',1))
        if d is None: continue
        kind,c=d if isinstance(d,tuple) else (d,None); pb=q['mat'].get('pbrMetallicRoughness',{})
        if o.get('fine') and kind==7 and 'baseColorTexture' in pb: finer(q,pic(pb['baseColorTexture']['index']),o['fine'])
        C=np.tile(hexa(c) if c else srgb(pb.get('baseColorFactor',[.5,.5,.5,1])[:3])*255,(len(q['P']),1))
        if kind==1: C=np.minimum(C,46); C=np.maximum(C,22)
        if kind==3 and not c: C=np.clip(C,150,205)
        if kind==10: z=(q['P']@turn.T)[:,2]>((A@turn.T)[:,2].min()+(A@turn.T)[:,2].max())/2; C=np.where(z[:,None],[176,184,188],[150,16,14]).astype(float)
        if kind==5: C[:]=(150,16,14)
        if kind==4: C[:]=(176,184,188)
        if kind==6: C[:]=(205,110,24)
        if 'baseColorTexture' in pb and c is None and kind==7: t=pic(pb['baseColorTexture']['index']); u=np.mod(q['uv'],1); C=t[(u[:,1]*511).astype(int),(u[:,0]*511).astype(int)].astype(float)
        u=np.mod(q['uv'],1) if 'baseColorTexture' in pb and kind==7 else None
        C=dye(o,kind,C,z if kind==10 else None); E=None
        if o.get('crisp') and u is not None: # colours belong to each face, so painted edges stay sharp
            w=q['uv'][q['I']]; w=np.mod(w*.8+w.mean(1,keepdims=True)*.2,1); E=dye(o,kind,t[(w[...,1]*511).astype(int),(w[...,0]*511).astype(int)].astype(float).reshape(-1,3)); 
            if o.get('box'): y=(q['P']@turn.T)[q['I'].ravel()]; Z=(A@turn.T)[:,2]; Y=(A@turn.T)[:,1]; b=((y[:,2]<Z.min()+(Z.max()-Z.min())*o['box'])|(y[:,1]>Y.min()+(Y.max()-Y.min())*.8))&(E[:,3]==8); E[b]=(226,227,222,7)
            E[:,:3]=np.round(E[:,:3]/20)*20; E=E.reshape(-1,3,4)
        G.append(dict(m=q['m'],kind=kind,P=q['P']@turn.T*s,I=q['I'],C=C,E=E))
    A=np.vstack([g['P'] for g in G]); lo,hi=A.min(0),A.max(0); mid=(lo+hi)/2; mid[1]=lo[1]; H=(hi-lo)/2
    if o.get('centre'): v=np.vstack([g['P'] for g in G if g['m']==o['centre']]); mid[0]=(v[:,0].min()+v[:,0].max())/2; H[0]=(v[:,0].max()-v[:,0].min())/2
    # split everything into connected pieces, and find the wheels: pieces that sit inside a tyre
    pieces=[]
    for g in G:
        P,I,C,ok=weld(g['P']-mid,g['I'],g['C'],1e-4,True); E=None if g['E'] is None else g['E'][ok]
        if not len(I): continue
        n,l=connected_components(coo_matrix((np.ones(len(I)*2),(np.r_[I[:,0],I[:,1]],np.r_[I[:,1],I[:,2]])),shape=(len(P),)*2),directed=False); t=l[I[:,0]]; o_=np.argsort(t,kind='stable'); 
        for idx in np.split(o_,np.flatnonzero(np.diff(t[o_]))+1):
            J=I[idx]; v=np.unique(J); b=P[v]; pieces.append(dict(E=None if E is None else E[idx],kind=g['kind'],P=P,C=C,I=J,lo=b.min(0),hi=b.max(0),c=np.array([g['kind']])))
    ty=[]
    for q in pieces:
        d=q['hi']-q['lo']; c=(q['hi']+q['lo'])/2
        if abs(c[0])>H[0]*.5 and q['lo'][1]<.12 and .5<d[1]<2 and abs(d[1]-d[2])<.12*d[1] and d[0]<d[1]*.85 and len(q['I'])>60: ty.append((d[1]/2,c,d[0]))
    W={}
    if o.get('wheels') is False: ty=[]
    for sx in(-1,1):
        for sz in(-1,1):
            c=[t for t in ty if np.sign(t[1][0])==sx and np.sign(t[1][2])==sz]
            if c: W[sx,sz]=max(c,key=lambda t:t[0])
    ax={-1:(-1.5,.3,.3),1:(1.5,.3,.3)} if o.get('wheels') is False else {sz:(np.mean([W[x,sz][1][2] for x in(-1,1) if (x,sz) in W]),np.mean([W[x,sz][0] for x in(-1,1) if (x,sz) in W]),np.mean([W[x,sz][1][1] for x in(-1,1) if (x,sz) in W])) for sz in(-1,1)}
    B={'body':[],'glass':[],'front':[],'rear':[]}
    if o.get('drop'): # makers' badges
        gone=[q for q in pieces if o['drop'](q['lo'],q['hi'],q['kind'])]; print('   without',[(q['kind'],q['lo'].round(2).tolist(),q['hi'].round(2).tolist()) for q in gone]); pieces=[q for q in pieces if not any(q is g for g in gone)]
    for q in pieces:
        where='glass' if q['kind']==9 else 'body'; c=(q['lo']+q['hi'])/2
        for (sx,sz),(r,wc,w) in W.items():
            if np.sign(c[0])==sx and q['lo'][0 if sx>0 else 0]>wc[0]-w/2-.1 and q['hi'][0]<wc[0]+w/2+.1:
                v=q['P'][np.unique(q['I'])]
                if np.hypot(v[:,1]-wc[1],v[:,2]-wc[2]).max()<r*1.03: where='front' if sz>0 else 'rear'
        if where in('front','rear') and o.get('white'): q['C']=q['C'].copy(); q['C'][:,3]=7; q['C'][:,:3]=np.minimum(q['C'][:,:3]*.6,70)
        B[where].append(q)
    zc=(ax[1][0]+ax[-1][0])/2; print(k,'size',(H*2).round(2),'axles',{a:np.round(b,3).tolist() for a,b in ax.items()},{a:sum(len(q['I']) for q in b) for a,b in B.items()})
    info=dict(len=round(H[2]*2,3),wid=round(H[0]*2,3),hgt=round(H[1]*2,3),base=round(ax[1][0]-ax[-1][0],3),front=round(ax[1][2],3),rear=round(ax[-1][2],3),shift=round(-zc,3),parts={})
    def pack(L,n,deg,off):
        light=o.get('less',{}); tot=sum(len(q['I'])*light.get(q['kind'],1) for q in L); by={}
        for q in L: by.setdefault(q['kind'],[]).append(q)
        V=[];Nn=[];Cc=[];Kk=[];Ii=[];at=0
        for kind,l in by.items():
            P=[];I=[];C=[];a=0
            for q in l: v,j=np.unique(q['I'],return_inverse=True); P.append(q['P'][v]);C.append(q['C'][v]);I.append(j.reshape(-1,3)+a);a+=len(v)
            P=np.vstack(P);I=np.vstack(I);C=np.vstack(C); E=np.vstack([q['E'] for q in l]) if l[0]['E'] is not None and deg==38 else None
            if E is None and o.get('whole') and n==o['tris']: # the ends are left as it was drawn: thinning tears it
                m=(P[I][...,2].max(1)<o['whole'][0])|(P[I][...,2].min(1)>o['whole'][1]); P1,I1,C1=weld(P,I[m],C); P,I,C=thin(P,I[~m],C,int(n*len(I)*light.get(kind,1)/tot)); I=np.vstack([I,I1+len(P)]); P=np.vstack([P,P1]); C=np.vstack([C,C1]); print('   whole',kind,m.sum())
            elif E is None: P,I,C=thin(P,I,C,int(n*len(I)*light.get(kind,1)/tot))
            p,nn,c,j=corners(P,I,C,deg,E); V.append(p-off);Nn.append(nn);Cc.append(c);Kk.append(c[:,3].astype(int));Ii.append(j+at);at+=len(p)
        return np.vstack(V),np.vstack(Nn),np.vstack(Cc),np.concatenate(Kk),np.vstack(Ii)
    n=o['tris']; off=np.array([0,0,zc]); w=o.get('wheel',2600); R={'body':pack(B['body'],n,38,off),'far':pack(B['body'],2600,50,off),}
    for a,e in(('front',1),('rear',-1)):
        if B[a]: R[a]=pack(B[a],w,38,np.array([0,ax[e][2],ax[e][0]]))
    if B['glass']: R['glass']=pack(B['glass'],1400,38,off)
    return info,R
if __name__=='__main__':
    src,out=sys.argv[1:3]; os.makedirs(out,exist_ok=True); names=sys.argv[3].split(',') if len(sys.argv)>3 else list(FLEET); meta={}; blob=b''
    for k in names:
        info,R=build(k,FLEET[k],src)
        for a,(P,N,C,Kd,I) in R.items():
            s=float(np.abs(P).max()); n=len(P); i=I.ravel(); u,f=np.unique(i,return_index=True); o=u[np.argsort(f)]; r=np.zeros(n,int); r[o]=np.arange(len(o)); i=r[i]; n=len(o); P,N,C,Kd=P[o],N[o],C[o],Kd[o]; p=np.round(P/s*32767).astype(np.int32); c=np.clip(C[:,:3],0,255).astype(np.uint8)
            assert n<65536,(k,a,n)
            info['parts'][a]=[len(blob),n,len(i),round(s,5)]
            # every column on its own, as steps from the row before: that packs far smaller
            def two(v): d=np.diff(v,prepend=0).astype(np.int64)&0xffffff; return b''.join(((d>>k)&255).astype(np.uint8).tobytes() for k in(0,8))
            for q in p.T: blob+=two(q)
            for q in np.round(N*127).astype(np.int32).T: blob+=(np.diff(q,prepend=0)&255).astype(np.uint8).tobytes()
            for q in np.column_stack([c,Kd]).T: blob+=np.asarray(q,np.uint8).tobytes()
            for q in range(3): blob+=two(i[q::3])
            print('   ',a,n,len(i)//3)
        meta[k]=info
    z=zlib.compress(blob,9); open(f'{out}/fleet.bin','wb').write(z); json.dump(meta,open(f'{out}/fleet.json','w'),separators=(',',':')); print('bytes',len(blob),len(z))
