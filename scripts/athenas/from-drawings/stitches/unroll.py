# the hem, unrolled along its middle line: to see and to measure each turn. unroll.py -> work/un-n.png, work/un-d.png
import numpy as np,cv2,json
Z=json.load(open('work/hem-turns.json')); z=4; H=14
def frame(P):
    q=np.arange(len(P)); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; return T,np.stack([-T[:,1],T[:,0]],1)
def strip(im,P,z=4,H=14):
    s=np.arange(0,len(P)-1,1/z); v=np.arange(-H,H,1/z); X=np.stack([np.interp(s,np.arange(len(P)),P[:,k]) for k in(0,1)],1); T,N=frame(P); N=np.stack([np.interp(s,np.arange(len(P)),N[:,k]) for k in(0,1)],1)
    return cv2.remap(im,(X[None,:,0]+N[None,:,0]*v[:,None]).astype(np.float32),(X[None,:,1]+N[None,:,1]*v[:,None]).astype(np.float32),cv2.INTER_CUBIC)
if __name__=='__main__':
    for n,k in(('stitches','n'),('stitches-day','d')):
        im=cv2.imread(f'pictures/{n}.png'); P=np.array(Z[n]['P']); S=strip(im,P); R=[]
        for c in Z[n]['cut']: cv2.line(S,(int(c*z),0),(int(c*z),10),(0,0,255) if k=='d' else (0,255,0),2)
        W=1520
        for a in range(0,S.shape[1],W):
            q=S[:,a:a+W]; q=np.pad(q,((0,0),(0,W-q.shape[1]),(0,0))); q=q.copy()
            for t in range(0,W,200): cv2.putText(q,str((a+t)//z),(t+2,S.shape[0]-3),0,.4,(0,160,255),1)
            R.append(q)
        cv2.imwrite(f'work/un-{k}.png',np.vstack(R)); print(n,len(P),len(Z[n]['cut']),[round(x) for x in Z[n]['cut']]); print([round(x,1) for x in Z[n]['sh']])
