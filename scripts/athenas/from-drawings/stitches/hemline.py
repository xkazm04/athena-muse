import numpy as np, json, cv2
from scipy.ndimage import map_coordinates as mc, gaussian_filter1d as g1
out={}
for name,start in [('stitches',(600,228)),('stitches-day',(600,232))]:
    z=np.load(f'work/{name}-hem.npz'); R,A=z['R'],z['A']; C,S=np.cos(2*A),np.sin(2*A)
    def th(p,d):
        a=.5*np.arctan2(mc(S,[[p[1]],[p[0]]],order=1)[0],mc(C,[[p[1]],[p[0]]],order=1)[0]); v=np.array([np.cos(a),np.sin(a)]); return v if v@d>0 else -v
    def go(p,d,stop):
        o=[]
        for _ in range(2000):
            p=p+d*2; n=np.array([-d[1],d[0]]); k=np.arange(-4,4.1,.5); q=p[:,None]+n[:,None]*k; v=mc(R,q[::-1],order=1,mode='constant'); p=p+n*k[int(np.argmax(v))]*.5; nd=th(p,d); d=.75*d+.25*nd; d/=np.linalg.norm(d)
            if v.max()<9 or not(5<p[0]<1117 and 5<p[1]<1397): break
            if stop(p): break
            o.append(p.copy())
        return o
    s=np.array(start,float); a=go(s,np.array([1.,0]),lambda p:p[1]>445); b=go(s,np.array([-1.,0]),lambda p:False)
    P=np.array(a[::-1]+[s]+b); P=np.stack([g1(P[:,0],4,mode='nearest'),g1(P[:,1],4,mode='nearest')],1); out[name]=np.round(P[::3],2).tolist(); print(name,len(P)*2,P[0],P[-1])
json.dump(out,open('work/hem.json','w'))
# band along the hem, to see how it is made
rows=[]
for name in out:
    im=cv2.imread(f'pictures/{name}.png').astype(np.float32); P=np.array(out[name]); d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; s=np.arange(0,d[-1],.25); X=np.interp(s,d,P[:,0]); Y=np.interp(s,d,P[:,1]); tx,ty=np.gradient(X),np.gradient(Y); l=np.hypot(tx,ty); tx/=l; ty/=l; v=np.arange(-14,14,.25)
    B=cv2.remap(im,(X[None]-ty[None]*v[:,None]).astype(np.float32),(Y[None]+tx[None]*v[:,None]).astype(np.float32),cv2.INTER_CUBIC)
    n=1600; rows+= [B[:,i:i+n] if B[:,i:i+n].shape[1]==n else np.pad(B[:,i:i+n],((0,0),(0,n-B[:,i:i+n].shape[1]),(0,0))) for i in (0,1600,3200,4800)]
cv2.imwrite('work/hemband.png',np.vstack(rows).clip(0,255).astype(np.uint8))
