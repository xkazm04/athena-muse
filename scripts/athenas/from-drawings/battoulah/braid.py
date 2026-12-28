# The braid: its true middle and half width, measured by colour (silver and gold against violet)
import numpy as np, cv2
from scipy.ndimage import map_coordinates, gaussian_filter1d, median_filter
from curves import curves, load
def frame(q):
    t=np.gradient(q,axis=0); t/=np.hypot(*t.T)[:,None]+1e-9; return t,np.c_[-t[:,1],t[:,0]]
def even(q,step=1.):
    L=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; n=int(L[-1]/step)+1; s=np.linspace(0,L[-1],n); return np.c_[np.interp(s,L,q[:,0]),np.interp(s,L,q[:,1])]
def braid(day,cs=None):
    q=even((cs or curves(day))['BR']); im=load(day); lo=None
    for it in range(3):
        t,n=frame(np.c_[gaussian_filter1d(q[:,0],8,mode='nearest'),gaussian_filter1d(q[:,1],8,mode='nearest')]); o=np.arange(-17,17.01,.5); P=q[:,None]+n[:,None]*o[None,:,None]
        c=np.stack([map_coordinates(im[...,k],[P[...,1],P[...,0]],order=1,mode='nearest') for k in range(3)],-1) # b g r
        metal=np.clip((c[...,1]/(c[...,0]+.04)-.42)/.3,0,1)*np.clip(c[...,1]/.12,0,1)
        if day: metal*=(np.abs(c-np.array([232,240,244])/255).max(-1)>.05) # the paper is no metal
        g=gaussian_filter1d(metal,6,axis=0); a=np.zeros(len(q));b=np.zeros(len(q)); mid=len(o)//2
        for i in range(len(q)):
            r=g[i]>.45; k=mid+int(np.argmax(g[i][mid-10:mid+11]))-10; x=k
            while x>0 and r[x-1]: x-=1
            y=k
            while y<len(o)-1 and r[y+1]: y+=1
            a[i],b[i]=o[x],o[y]
        a=gaussian_filter1d(median_filter(a,41),14,mode='nearest');b=gaussian_filter1d(median_filter(b,41),14,mode='nearest'); q=q+n*((a+b)/2)[:,None]; hw=(b-a)/2; L=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; e=even(q); hw=np.interp(np.linspace(0,1,len(e)),L/L[-1],hw); q=e
    return q,hw
def straight(q,im,z=4,h=14):
    t,n=frame(np.c_[gaussian_filter1d(q[:,0],6,mode='nearest'),gaussian_filter1d(q[:,1],6,mode='nearest')]); s=np.arange(0,len(q)-1,1/z); o=np.arange(-h,h,1/z); i=lambda a:np.interp(s,np.arange(len(q)),a)
    X=i(q[:,0])[None]+i(n[:,0])[None]*o[:,None]; Y=i(q[:,1])[None]+i(n[:,1])[None]*o[:,None]; return cv2.remap(im,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_CUBIC)
if __name__=='__main__':
    for day in(False,True):
        q,hw=braid(day); print(len(q),'half width',[round(float(hw[i]),1) for i in range(0,len(q),100)]); im=load(day); s=np.clip(straight(q,im)*255,0,255).astype(np.uint8)
        rows=[s[:,i:i+1600] for i in range(0,s.shape[1],1600)]; rows[-1]=np.pad(rows[-1],((0,0),(0,1600-rows[-1].shape[1]),(0,0))); cv2.imwrite('work/braid-%s.png'%('day' if day else 'night'),np.vstack(rows))
