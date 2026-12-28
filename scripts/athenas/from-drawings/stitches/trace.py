# rows as curves: walks along the crest of the line filter
import numpy as np, cv2, json, sys
from scipy.ndimage import map_coordinates as mc
name=sys.argv[1]; day='day' in name; HI,LO=(30,12) if day else (26,9)
z=np.load(f'work/{name}-ridge.npz'); R,A=z['R'],z['A']; H,W=R.shape
# hem: silver, no colour. It is traced alone, the row filter must not see it
im=cv2.imread(f'pictures/{name}.png').astype(np.float32)
c2=np.stack([np.cos(2*A),np.sin(2*A)]).astype(np.float32)
def at(y,x): return mc(R,[[y],[x]],order=1,mode='nearest')[0]
def dirn(y,x,d):
    c=mc(c2[0],[[y],[x]],order=1,mode='nearest')[0]; s=mc(c2[1],[[y],[x]],order=1,mode='nearest')[0]; a=.5*np.arctan2(s,c); v=np.array([np.sin(a),np.cos(a)]); return v if v@d>=0 else -v
taken=np.zeros((H,W),np.uint8); tang=np.zeros((H,W),np.float32)
off=np.arange(-3,3.01,.5)
def snap(p,d):
    n=np.array([d[1],-d[0]]); q=p[:,None]+n[:,None]*off; v=mc(R,q,order=1,mode='nearest'); i=int(np.argmax(v-.25*np.abs(off)*4)); return p+n*off[i]*.6, v.max()
def hit(p,d):
    y,x=int(round(p[0])),int(round(p[1]))
    if not(2<=y<H-2 and 2<=x<W-2): return True
    if taken[y,x]:
        a=np.arctan2(d[0],d[1]); da=abs((a-tang[y,x]+np.pi/2)%np.pi-np.pi/2); return da<.45
    return False
def walk(p,d):
    out=[]; low=0; close=0
    for _ in range(4000):
        q=p+d*2; q,v=snap(q,d)
        nd=dirn(q[0],q[1],d)
        if nd@d<.80: nd=d
        d=.7*d+.3*nd; d/=np.linalg.norm(d)
        if hit(q,d): break
        low=low+1 if v<LO*2.2 else 0
        if low>5 or v<LO*.7: break
        out.append(q); p=q
    if low: out=out[:-low] if low<len(out) else out[:1]
    return out
rows=[]; order=np.argsort(-R.ravel())
seen=0
for i in order[:900000]:
    y,x=divmod(int(i),W)
    if R[y,x]<HI: break
    if taken[y,x] or not(6<y<H-6 and 6<x<W-6): continue
    a=A[y,x]; d=np.array([np.sin(a),np.cos(a)]); n=np.array([d[1],-d[0]])
    if R[y,x]<max(at(y+n[0]*1.5,x+n[1]*1.5),at(y-n[0]*1.5,x-n[1]*1.5)): continue
    p=np.array([y,x],float); f=walk(p,d); b=walk(p,-d); l=b[::-1]+[p]+f
    pts=np.array(l)
    if len(pts)*2<26*2/2: # shorter than 13 points
        cv2.circle(taken,(x,y),3,1,-1); tang[y,x]=np.arctan2(d[0],d[1]); continue
    rows.append(pts)
    dd=np.gradient(pts,axis=0); an=np.arctan2(dd[:,0],dd[:,1])
    for q,t in zip(pts,an):
        yy,xx=int(round(q[0])),int(round(q[1])); r=4
        taken[max(0,yy-r):yy+r+1,max(0,xx-r):xx+r+1]=1; tang[max(0,yy-r):yy+r+1,max(0,xx-r):xx+r+1]=t
out=[]
for pts in rows:
    p=pts[:,::-1]/2-.25 # to picture points, x y (centre of pixel 0 is 0 at both scales, up to the shift of cv2.resize)
    L=np.hypot(*np.diff(p,axis=0).T).sum()
    v=mc(R,pts.T,order=1).mean(); out.append(dict(p=np.round(p[::3],2).tolist()+[np.round(p[-1],2).tolist()],L=float(L),v=float(v)))
json.dump(out,open(f'work/{name}-rows.json','w')); print(name,len(out),'rows',int(sum(r['L'] for r in out)),'points long')
