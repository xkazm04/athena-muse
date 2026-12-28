# the turns of the rope: the dark seam between two of them has the form of an S (x = lean * R * asin(v/R)), as in any rope. Finds the places of the seams -> work/hem-rope.json
import numpy as np,cv2,json,sys
from unroll import strip
from scipy.ndimage import gaussian_filter1d as g1
Z=json.load(open('work/hem-turns.json')); z=4; H=14; out={}
def seam(v,R): return R*np.arcsin(np.clip(v/R,-.97,.97))
for n,k in(('stitches','n'),('stitches-day','d')):
    im=cv2.imread(f'pictures/{n}.png'); P=np.array(Z[n]['P']); S=strip(im,P,z,H).astype(np.float32); G=S.min(2) if k=='n' else S.max(2); v=np.arange(-H,H,1/z); m=G.shape[1]
    # middle and half width of the rope at every place
    B=(S.min(2)>95) if k=='n' else ((S.max(2)-S.min(2)<60)&(S.max(2)<205)); C=np.zeros((2,m)); s=np.arange(m)/z
    for i in range(m):
        q=np.where(B[:,max(0,i-26):i+27].any(1)&(np.abs(v)<9.5))[0]; C[:,i]=(v[q[0]],v[q[-1]]) if len(q) else (0,0)
    mid=g1(np.median(np.stack([np.roll(C.mean(0),j) for j in range(-40,41,8)]),0),50,mode='nearest'); half=g1(np.median(np.stack([np.roll((C[1]-C[0])/2,j) for j in range(-40,41,8)]),0),40,mode='nearest')
    best=[]
    for sg in(-1,1):
        for ln in np.arange(.9,2.6,.15):
            Q=np.zeros(m); vs=np.linspace(-.72,.72,19)
            for a in vs:
                y=mid+a*half; x=np.arange(m)+z*sg*ln*seam(a*half,half); xi=np.clip(x,0,m-1); yi=(y+H)*z; Q+=cv2.remap(G,xi.astype(np.float32)[None],yi.astype(np.float32)[None],cv2.INTER_LINEAR)[0]
            Q=g1(Q/len(vs),2); hp=Q-g1(Q,60); best.append((sg,ln,hp,np.sqrt(g1(hp*hp,140))))
    E=np.array([b[3] for b in best]); a=E[:len(E)//2]; b=E[len(E)//2:]; neg=a.max(0)>b.max(0); lean=np.where(neg,np.array([best[i][1] for i in a.argmax(0)]),-np.array([best[i][1] for i in b.argmax(0)]))
    q=np.array([best[a[:,i].argmax() if neg[i] else len(a)+b[:,i].argmax()][2][i] for i in range(m)]); g=np.clip(-q/(np.sqrt(g1(q*q,160))+1e-3),-1.,2.4)
    typ=24.5; ks=np.arange(int(.62*typ*z),int(1.5*typ*z)); pen=9*np.log(ks/z/typ)**2; D=np.full(m,-1e9); Bk=np.full(m,-1); st=int(typ*z); D[:st]=g[:st]
    for i in range(ks[0],m):
        j=i-ks; ok=j>=0; c=D[j[ok]]-pen[ok]; w=int(np.argmax(c))
        if c[w]+g[i]>D[i]: D[i]=c[w]+g[i]; Bk[i]=j[ok][w]
    e=m-st+int(np.argmax(D[m-st:])); cut=[e]
    while Bk[cut[-1]]>=0: cut.append(int(Bk[cut[-1]]))
    cut=np.array(cut[::-1]); print(n,len(cut),'seams, pitch',np.percentile(np.diff(cut)/z,[5,50,95]).round(1),'half width',np.percentile(half,[5,50,95]).round(2)); print('lean',[round(float(lean[c]),1) for c in cut]); print((cut/z).tolist())
    out[n]=dict(cut=(cut/z).tolist(),lean=[float(lean[c]) for c in cut],mid=mid[::z].round(3).tolist(),half=half[::z].round(3).tolist())
    U=np.clip(S,0,255).astype(np.uint8).copy(); vv=np.linspace(-.95,.95,24)
    for c in cut:
        y=(mid[c]+vv*half[c]+H)*z; x=c-z*lean[c]*seam(vv*half[c],half[c]); cv2.polylines(U,[np.stack([x,y],1).round().astype(np.int32).reshape(-1,1,2)],False,(0,0,255) if k=='d' else (0,255,0),1,cv2.LINE_AA)
    R=[]; W=1520
    for a_ in range(0,m,W):
        q_=np.pad(U[:,a_:a_+W],((0,0),(0,max(0,W-(m-a_))),(0,0))).copy()
        for t in range(0,W,200): cv2.putText(q_,str((a_+t)//z),(t+2,q_.shape[0]-3),0,.4,(0,160,255),1)
        R.append(q_)
    cv2.imwrite(f'work/un-{k}.png',np.vstack(R))
json.dump(out,open('work/hem-rope.json','w'))
