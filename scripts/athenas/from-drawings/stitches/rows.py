# cleans the traced rows, gives each one its kind, smooths it
import numpy as np, cv2, json, sys
from scipy.interpolate import splprep, splev
from scipy.ndimage import gaussian_filter1d as g1
name=sys.argv[1]; day='day' in name
im=cv2.imread(f'pictures/{name}.png').astype(np.float32); hem=np.array(json.load(open('work/hem.json'))[name]); H=np.zeros((1402,1122),np.uint8); cv2.polylines(H,[np.round(hem*16).astype(np.int32)],False,255,14 if not day else 15,cv2.LINE_8,4)
gold=np.zeros((1402,1122),np.uint8); poly=np.array([[333,374],[766,374],[768,500],[760,590],[725,655],[660,712],[590,745],[575,752],[560,745],[470,710],[400,660],[345,590],[330,500]],np.int32); cv2.fillPoly(gold,[poly],255)
def resample(p,step=2.):
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; n=max(2,int(round(d[-1]/step))+1); s=np.linspace(0,d[-1],n); return np.stack([np.interp(s,d,p[:,0]),np.interp(s,d,p[:,1])],1)
def smooth(p,sg):
    q=resample(p,2.); 
    if len(q)<8: return q
    pad=int(sg*3)+2; a=2*q[0]-q[pad:0:-1] if len(q)>pad else q[:1].repeat(pad,0); b=2*q[-1]-q[-2:-pad-2:-1] if len(q)>pad+1 else q[-1:].repeat(pad,0); e=np.vstack([a,q,b]); f=np.stack([g1(e[:,0],sg),g1(e[:,1],sg)],1)[len(a):len(a)+len(q)]; return f
def length(p): return np.hypot(*np.diff(p,axis=0).T).sum()
def inside(p,M,r=0): x=np.clip(np.round(p[:,0]).astype(int),0,1121); y=np.clip(np.round(p[:,1]).astype(int),0,1401); return M[y,x]>0
def cuthooks(p):
    # an end that turns away sharply has jumped to a neighbour
    q=resample(p,3.); t=np.diff(q,axis=0); a=np.unwrap(np.arctan2(t[:,1],t[:,0])); a=g1(a,1.5) if len(a)>6 else a; k=np.abs(np.diff(a))/3; n=len(k); lo,hi=0,len(q)
    for i in range(min(n,14)):
        if k[i]>.045: lo=i+2
        if k[n-1-i]>.045: hi=len(q)-i-2
    return q[lo:hi]
rows=[]
for r in json.load(open(f'work/{name}-rows.json')):
    p=np.array(r['p'])
    # parts: cut away what lies in the hem, in the eyes, on the ridge
    bad=inside(p,H); 
    for (x,y,rx,ry) in [(466,470,66,24),(665,470,64,24)]: bad|=((p[:,0]-x)/rx)**2+((p[:,1]-y)/ry)**2<1
    bad|=(np.abs(p[:,0]-575)<13)&(p[:,1]>362)&(p[:,1]<752)
    i=0
    while i<len(p):
        if bad[i]: i+=1; continue
        j=i
        while j<len(p) and not bad[j]: j+=1
        if j-i>3: rows.append(dict(p=p[i:j],v=r['v']))
        i=j
out=[]
for r in rows:
    p=cuthooks(r['p'])
    if len(p)<4 or length(p)<16: continue
    g=inside(p,gold).mean(); c=np.array([im[int(y),int(x)] for x,y in p.clip(0,1121)]); 
    mid=resample(p,1.); smp=cv2.remap(cv2.GaussianBlur(im,(0,0),1.2),mid[:,0].astype(np.float32),mid[:,1].astype(np.float32),cv2.INTER_LINEAR).reshape(-1,3); m=smp.mean(0); warm=m[2]>m[0]*1.25
    kind='mask' if g>.7 and warm else 'veil'
    if kind=='mask' and (p[:,1].max()<410): kind='brow'
    L=length(p); 
    if p[:,0].min()>700 and p[:,1].min()>815 and p[:,1].max()<990 and L<230 and warm or (p[:,0].min()>695 and 880<p[:,1].min()<960 and p[:,1].max()<972 and L<260): kind='open'
    elif L<(44 if not day else 30): continue
    out.append(dict(p=smooth(p,4 if kind!='open' else 2),kind=kind,v=r['v'],L=L))
# what runs beside a longer one all the way is an echo of it
out.sort(key=lambda r:-r['L']); keep=[]; from scipy.spatial import cKDTree
for r in out:
    ok=True
    if keep:
        T=cKDTree(np.vstack([k['p'] for k in keep])); d,_=T.query(r['p']); near=d<(2.6 if not day else 4.2)
        if near.mean()>.7: ok=False
        elif near.any():
            i=np.where(~near)[0]; a,b=i[0],i[-1]+1; r['p']=r['p'][a:b]; ok=length(r['p'])>(40 if r['kind']!='open' else 10)
    if ok: keep.append(r)
for r in keep:
    if r['kind'] not in('mask','brow'): continue
    p=r['p']; p=p if p[0,0]<p[-1,0] else p[::-1]; left=p[:,0].mean()<575
    e=p[-1] if left else p[0]; d=(p[-1]-p[-9]) if left else (p[0]-p[8]); d=d/np.linalg.norm(d); g=(575-9.5-e[0]) if left else (e[0]-575-9.5)
    if 0<g<26: q=e+d*(g/abs(d[0])); p=np.vstack([p,q]) if left else np.vstack([q,p])
    r['p']=p
json.dump([dict(id=i,p=np.round(resample(r['p'],4.),2).tolist(),kind=r['kind'],v=r['v']) for i,r in enumerate(keep)],open(f'work/{name}-clean.json','w')); import collections; print(name,collections.Counter(r['kind'] for r in keep),int(sum(length(r['p']) for r in keep)))
