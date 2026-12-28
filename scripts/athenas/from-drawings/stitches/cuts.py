# where one stitch ends and the next begins: the best sequence of gaps, dark ones and evenly spaced ones
import numpy as np, cv2, json, sys
from scipy.ndimage import gaussian_filter1d as g1
from scipy.spatial import cKDTree
name=sys.argv[1]; day='day' in name; im=cv2.imread(f'pictures/{name}.png')[:,:,::-1].astype(np.float32); rows=json.load(open(f'work/{name}-clean.json')); paper=np.median(im.reshape(-1,3),0); H=.25; V=np.arange(-7,7.01,H)
def res(p,step):
    p=np.asarray(p,float); d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; s=np.arange(0,d[-1]+1e-6,step); return np.stack([np.interp(s,d,p[:,0]),np.interp(s,d,p[:,1])],1)
def frame(P,sg=6):
    t=np.gradient(P,axis=0); t=np.stack([g1(t[:,0],sg),g1(t[:,1],sg)],1); t/=np.linalg.norm(t,axis=1)[:,None]+1e-9; return t,np.stack([-t[:,1],t[:,0]],1)
def band(I,P,n,v): return cv2.remap(I,(P[:,0][None]+n[:,0][None]*v[:,None]).astype(np.float32),(P[:,1][None]+n[:,1][None]*v[:,None]).astype(np.float32),cv2.INTER_CUBIC)
# the ridge: straight columns
q=[[573.2,372],[576.2,740]]
for off in ([-6.6,.4,7.2] if not day else [-4.9,4.9]): rows.append(dict(kind='ridge',p=[[q[0][0]+off,q[0][1]+(8 if off and not day else 2)],[q[1][0]+off,q[1][1]-(7 if off and not day else 2)]],v=60))
for r in rows:
    p=np.array(r['p']); 
    if p[-1,0]<p[0,0] and r['kind']!='ridge': p=p[::-1]
    r['P']=res(p,H)
allp=[r['P'][::8] for r in rows]; ids=np.concatenate([[i]*len(a) for i,a in enumerate(allp)]); T=cKDTree(np.vstack(allp)); val=im.max(2) if not day else __import__('body').body(im[:,:,::-1])*100; mx=im.max(2)
def best_cuts(q,sh,n_,typ,beta):
    loc=np.maximum(g1(q,typ*1.2/H/2.4),1); g=1-q/loc; g=np.clip(g/ (np.percentile(g,92)+.03),-1,1.6)             # 1: as dark as a gap is in this row
    lo,hi=int(.6*typ/H),int(1.5*typ/H); D=np.full(n_,-1e9); B=np.full(n_,-1); start=int(.6*typ/H)
    for a in range(min(start,n_)): D[a]=.4*g[a]-.0*a
    ks=np.arange(lo,hi+1); pen=beta*np.log(ks*H/typ)**2
    for i in range(lo,n_):
        j=i-ks; ok=j>=0; 
        if not ok.any(): continue
        c=D[j[ok]]-pen[ok]; z=int(np.argmax(c)); 
        if c[z]+g[i]>D[i]: D[i]=c[z]+g[i]; B[i]=j[ok][z]
    e=n_-1; w=max(0,n_-start); e=w+int(np.argmax(D[w:])); cut=[e]
    while B[cut[-1]]>=0: cut.append(int(B[cut[-1]]))
    return cut[::-1],g
R_=[]; st=[]
for i,r in enumerate(rows):
    P=r['P']; n_=len(P); rid=r['kind']=='ridge'
    if not rid:
        for it in range(2):
            t,n=frame(P); B=band(val,P,n,V); w=np.exp(-(V/(1.7 if not day else 3.))**2)[:,None]*np.maximum(B,0)**1.2; m=(g1(w*V[:,None],24,axis=1).sum(0))/(g1(w,24,axis=1).sum(0)+1e-3); P=P+n*g1(m,24)[:,None]*(1.6 if it==0 else 1.)
    t,n=frame(P); M=np.maximum(band(mx,P,n,V),0); vs=np.where(np.abs(V)<=(1.6 if not day else 2.1))[0]
    best=None
    for sh in (np.arange(-3.,1.01,.2) if not rid else np.arange(-2,2.01,.2)) if not day else (np.arange(-3.4,.01,.2) if not rid else np.arange(-3,3.01,.25)):
        Q=np.stack([np.interp(np.arange(n_)+sh*V[k]/H,np.arange(n_),M[k]) for k in vs]).mean(0); q=g1(Q,2.); hp=q-g1(q,50); sc=hp.std()/(q.mean()+4)
        if best is None or sc>best[0]: best=(sc,sh,q)
    sc,sh,q=best; hp=g1(q,1.5)-g1(q,60); hp=hp/(np.sqrt(g1(hp*hp,120))+1e-3); 
    ac=np.array([(hp[:-l]*hp[l:]).mean() if l<n_-20 else -1 for l in range(1,int(26/H))]); lo=int(7.5/H); ty=(lo+int(np.argmax(ac[lo:int(22/H)])))*H if n_*H>60 else (13.); R_.append(dict(P=P,t=t,n=n,q=q,sh=sh,sc=sc,typ=ty,ac=float(ac[lo:].max()) if n_*H>60 else 0))
med=np.median([a['typ'] for a in R_ if a['ac']>.3]); print(name,'typical pitch',med,np.percentile([a['typ'] for a in R_ if a['ac']>.3],[10,90]))
for i,(r,a) in enumerate(zip(rows,R_)):
    P,n_=a['P'],len(a['P']); typ=a['typ'] if a['ac']>.22 else med; cut,g=best_cuts(a['q'],a['sh'],n_,typ,3.2 if r['kind']!='mask' else 5.)
    ge=np.mean(np.clip(g[cut],0,1)); cut=np.array(cut)*H; L=(n_-1)*H
    if cut[0]>.35*typ: cut=np.r_[0,cut]
    if L-cut[-1]>.35*typ: cut=np.r_[cut,L]
    r['typ']=float(typ); r['sh']=float(a['sh']); r['good']=float(ge)
    for c0,c1 in zip(cut[:-1],cut[1:]): st.append([i,float(c0),float(c1)])
json.dump(dict(rows=[dict(kind=r['kind'],p=np.round(a['P'][::4],3).tolist(),sh=r['sh'],typ=r['typ'],good=r['good']) for r,a in zip(rows,R_)],cells=st),open(f'work/{name}-cuts.json','w')); print(len(st),'stitches, gaps',np.percentile([r['good'] for r in rows],[5,25,50,75]).round(2),'slant',np.percentile([r['sh'] for r in rows],[5,25,50,75,95]).round(2),'pitch',np.percentile([c[2]-c[1] for c in st],[2,10,50,90,98]).round(1))
