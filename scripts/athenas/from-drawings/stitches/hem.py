# the silver hem alone: its middle line and its width
import numpy as np, cv2, json, sys
from ridge import field
for name in ['stitches','stitches-day']:
    im=cv2.imread(f'pictures/{name}.png').astype(np.float32); mx=im.max(2); mn=im.min(2); day='day' in name
    if day: sat=(mx-mn); m=((mx<222)&(sat<16)&(mx>40)).astype(np.float32); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((2,2)))
    else: m=((mn>60)&((mx-mn)/(mx+1)<.22)).astype(np.float32)
    for (x,y,rx,ry) in [(466,470,62,26),(665,470,60,26)]: cv2.ellipse(m,(x,y),(rx,ry),0,0,360,0,-1)
    m=cv2.GaussianBlur(m,(0,0),1.5); cv2.imwrite(f'work/{name}-silver.png',(m*255).clip(0,255).astype(np.uint8))
    R,A,_=field(m*100,up=1,sw=5,sl=16,n=48); np.savez_compressed(f'work/{name}-hem.npz',R=R,A=A); cv2.imwrite(f'work/{name}-hemr.png',(R*3).clip(0,255).astype(np.uint8))
