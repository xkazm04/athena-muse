# oriented line filter: where a row runs, even through its gaps
import cv2, numpy as np, sys
def field(img, up=2, sw=1.5, sl=11, n=36):
    h,w=img.shape; I=cv2.resize(img,(w*up,h*up),interpolation=cv2.INTER_CUBIC).astype(np.float32)
    sw*=up; sl*=up; r=int(sl*2.6)|1; y,x=np.mgrid[-r:r+1,-r:r+1].astype(np.float32)
    best=np.full(I.shape,-1e9,np.float32); ang=np.zeros(I.shape,np.float32); allr=[]
    for k in range(n):
        a=np.pi*k/n; c,s=np.cos(a),np.sin(a); u=x*c+y*s; v=-x*s+y*c
        g=np.exp(-u*u/(2*sl*sl))*(1-v*v/(sw*sw))*np.exp(-v*v/(2*sw*sw)); g-=g.mean(); g/=np.abs(g).sum()/2
        R=cv2.filter2D(I,-1,g,borderType=cv2.BORDER_REPLICATE); m=R>best; best[m]=R[m]; ang[m]=a; allr.append(R)
    return best,ang,np.stack(allr)
if __name__=='__main__':
    for name in (sys.argv[1:] or ['stitches','stitches-day']):
        im=cv2.imread(f'pictures/{name}.png').astype(np.float32)
        if name.endswith('day'):
            from body import body; import os; bg=np.median(im.reshape(-1,3),0); L=body(im)*120 if not os.environ.get('DARK') else np.clip((np.abs(im-bg).max(2)-34)/40,0,1)*120
        else: L=np.log1p(im.max(2)/10)*50
        R,A,S=field(L, sw=1.6 if 'day' not in name else 2.5, sl=9 if 'day' not in name else 10)
        np.savez_compressed(f'work/{name}-ridge.npz',R=R,A=A)
        v=np.clip(R*(6 if 'day' not in name else 5),0,255).astype(np.uint8); cv2.imwrite(f'work/{name}-ridge.png',v); print(name,R.max(),np.percentile(R,[50,90,95,99]))
