# the day's rows: the veil from one tracing, the mask from the other, everything set onto the middle of the thread
import json, numpy as np, cv2, sys
from body import body
from scipy.ndimage import gaussian_filter1d as g1
A=json.load(open('work/day-A.json')); C=json.load(open('work/day-C.json')); g=lambda D,i:np.array(next(r for r in D if r['id']==i)['p'])
def res(p,step=2.): p=np.asarray(p,float); d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; s=np.linspace(0,d[-1],max(2,int(d[-1]/step)+1)); return np.stack([np.interp(s,d,p[:,0]),np.interp(s,d,p[:,1])],1)
out=[dict(p=np.array(r['p']),kind=r['kind']) for r in C if r['kind'] in('veil','open')]
out+=[dict(p=np.array(r['p']),kind=r['kind']) for r in A if r['kind'] in('mask','brow') and r['id'] not in(55,121,90,110,68,105,26,29,75,58,116)]
a=g(A,68); b=g(A,105); e=g(A,58); f=g(A,116); h=g(A,26); [x.sort(axis=0) if 0 else None for x in ()]
lr=lambda p:p if p[0,0]<p[-1,0] else p[::-1]
a,b,e,f,h=map(lr,(a,b,e,f,h))
out+=[dict(p=g(C,24),kind='mask',c=1),dict(p=g(C,32),kind='mask',c=1),dict(p=h[(h[:,0]>388)&(h[:,1]>600)],kind='mask'),dict(p=np.vstack([e[e[:,0]<440],f]),kind='mask'),dict(p=e[e[:,0]>462],kind='mask')]
out+=[dict(p=g(C,46),kind='mask',c=1),dict(p=np.vstack([g(C,103),g(C,105)]),kind='mask',c=1),dict(p=np.vstack([a[a[:,0]<418],b]),kind='mask'),dict(p=a[a[:,0]>443],kind='mask')]
M=body(cv2.imread('pictures/stitches-day.png')); V=np.arange(-7,7.01,.25)
for r in out:
    p=res(r['p']); 
    if p[-1,0]<p[0,0]: p=p[::-1]
    q=np.stack([g1(p[:,0],6,mode='nearest'),g1(p[:,1],6,mode='nearest')],1) if len(p)>30 else p; q[0],q[-1]=p[0],p[-1]; p=q
    own=r['kind'] in('mask','brow') and not r.get('c')
    if own: p=p+np.array([-.3,-2.])
    for it in range(1 if own or r.get('c') else 2):
        t=np.gradient(p,axis=0); t/=np.linalg.norm(t,axis=1)[:,None]+1e-9; n=np.stack([-t[:,1],t[:,0]],1)
        B=cv2.remap(M,(p[:,0][None]+n[:,0][None]*V[:,None]).astype(np.float32),(p[:,1][None]+n[:,1][None]*V[:,None]).astype(np.float32),cv2.INTER_LINEAR); B=g1(B,7 if it==0 else 5,axis=1,mode='nearest')
        O=np.arange(-1.75,.76,.25) if own else np.arange(-2.5,2.51,.25) if r.get('c') else np.arange(-4,3.01,.25) if it==0 else np.arange(-1.5,1.51,.25); sc=[]
        for o in O: w=np.where(np.abs(V-o)<2.6,1/21.,np.where((np.abs(V-o)>3.1)&(np.abs(V-o)<5.2),-1/17.,0)); sc.append((B*w[:,None]).sum(0)-.012*abs(o))
        sc=np.array(sc); o=O[np.argmax(sc,0)]; k=max(3,min(12,len(o)//6)); o=np.array([np.median(o[max(0,i-k):i+k+1]) for i in range(len(o))]); p=p+n*g1(o,4,mode='nearest')[:,None]
    r['p']=p
out.sort(key=lambda r:-len(r['p'])); L=lambda p:np.hypot(*np.diff(p,axis=0).T).sum()
# once more: nobody runs on top of a longer one
from scipy.spatial import cKDTree
keep=[]
for r in out:
    if keep and r['kind']!='open':
        d,_=cKDTree(np.vstack([k['p'] for k in keep])).query(r['p']); near=d<3.4
        if near.mean()>.6: continue
        i=np.where(~near)[0]; r['p']=r['p'][i[0]:i[-1]+1]
        if L(r['p'])<24: continue
    if r['kind']=='open' and keep:
        T=[k for k in keep if k['kind']=='open']
        if T and cKDTree(np.vstack([k['p'] for k in T])).query(r['p'])[0].mean()<4: continue
    keep.append(r)
json.dump([dict(id=i,kind=r['kind'],p=np.round(r['p'],2).tolist(),v=60) for i,r in enumerate(keep)],open('work/stitches-day-clean.json','w')); print(len(keep),'rows',int(sum(L(r['p']) for r in keep)))
