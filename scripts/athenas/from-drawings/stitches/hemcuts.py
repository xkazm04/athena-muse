# the hem is a rope: where one turn ends and the next begins, and how they lean, both read off the drawing -> work/hem-turns.json
import numpy as np, cv2, json, sys
from scipy.ndimage import gaussian_filter1d as g1, median_filter as mf
out={}
H=.25; V=np.arange(-6.5,6.51,H)
for name in ('stitches','stitches-day'):
    day='day' in name; im=cv2.imread(f'pictures/{name}.png').astype(np.float32); P=np.array(json.load(open('work/hem.json'))[name]); P=P[::-1]
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; s=np.arange(0,d[-1],H); P=np.stack([np.interp(s,d,P[:,0]),np.interp(s,d,P[:,1])],1); P=np.stack([g1(P[:,k],20,mode='nearest') for k in (0,1)],1); n_=len(P)
    t=np.gradient(P,axis=0); t=np.stack([g1(t[:,k],24,mode='nearest') for k in (0,1)],1); t/=np.linalg.norm(t,axis=1)[:,None]; n=np.stack([-t[:,1],t[:,0]],1)
    M=cv2.remap(im.min(2) if day else im.min(2),(P[:,0][None]+n[:,0][None]*V[:,None]).astype(np.float32),(P[:,1][None]+n[:,1][None]*V[:,None]).astype(np.float32),cv2.INTER_CUBIC)
    vs=np.where(np.abs(V)<=4.2)[0]; shs=np.r_[np.arange(-3.4,-.9,.15),np.arange(1.,3.45,.15)]; E=[];Q=[]
    for sh in shs:
        q=np.stack([np.interp(np.arange(n_)+sh*V[k]/H,np.arange(n_),M[k]) for k in vs]).mean(0); q=g1(q,3); hp=q-g1(q,60); Q.append(hp); E.append(g1(hp*hp,150))
    E=np.array(E); Q=np.array(Q); pick=E.argmax(0); sh=shs[pick]; sg=np.sign(g1(np.sign(sh)*(E.max(0)/E.max()),120)); mag=g1(np.abs(sh),160); mag=np.clip(mag,1.5,2.9); SH=sg*mag
    q=np.array([np.interp(1,[0,1],[0,1])*0+Q[np.abs(shs-SH[i]).argmin(),i] for i in range(n_)]); q=g1(q,3); loc=np.sqrt(g1(q*q,120))+1e-3; g=np.clip(-q/loc,-1.2,2.2)
    typ=17.5; ks=np.arange(int(.62*typ/H),int(1.45*typ/H)); pen=2.6*np.log(ks*H/typ)**2; D=np.full(n_,-1e9); B=np.full(n_,-1); st=int(.8*typ/H); D[:st]=g[:st]
    for i in range(ks[0],n_):
        j=i-ks; ok=j>=0; c=D[j[ok]]-pen[ok]; z=int(np.argmax(c))
        if c[z]+g[i]>D[i]: D[i]=c[z]+g[i]; B[i]=j[ok][z]
    e=n_-st+int(np.argmax(D[n_-st:])); cut=[e]
    while B[cut[-1]]>=0: cut.append(int(B[cut[-1]]))
    cut=np.array(cut[::-1]); print(name,len(cut),'turns, pitch',np.percentile(np.diff(cut)*H,[5,50,95]),'lean',[(round(float(SH[c]),1)) for c in cut[::4]],'len',n_*H)
    out[name]=dict(P=np.round(P[::4],3).tolist(),cut=(cut*H).tolist(),sh=[float(SH[int((a+b)/2)]) for a,b in zip(cut[:-1],cut[1:])],L=n_*H)
    R=cv2.imread(f'pictures/{name}.png'); R=cv2.resize(R,None,fx=2,fy=2)
    for c in cut: 
        a=P[c]+n[c]*6+t[c]*6*SH[c]; b=P[c]-n[c]*6-t[c]*6*SH[c]; cv2.line(R,tuple(int(round(v*2)) for v in a),tuple(int(round(v*2)) for v in b),(0,0,255) if day else (0,255,0),1)
    cv2.imwrite(f'work/hemcut-{"d" if day else "n"}.png',R[840:1500,380:1080] )
    cv2.imwrite(f'work/hemcut2-{"d" if day else "n"}.png',R[430:1000,1000:1560] )
json.dump(out,open('work/hem-turns.json','w'))
