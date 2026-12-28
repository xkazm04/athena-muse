# tile.py x0 y0 x1 y1 zoom out [night|day|both] : a crop with a grid of picture points on it, for reading coordinates
import sys, numpy as np, cv2
x0,y0,x1,y1,z=map(int,sys.argv[1:6]); out=sys.argv[6]; w=sys.argv[7] if len(sys.argv)>7 else 'both'
ov=sys.argv[8] if len(sys.argv)>8 else None
n=cv2.imread('pictures/battoulah.png').astype(np.float32)/255; d=cv2.imread('pictures/battoulah-day.png').astype(np.float32)/255
n=np.clip(n,0,1)**.55
ims=[]
for im in ([n,d] if w=='both' else [n] if w=='night' else [d]):
    c=cv2.resize(im[y0:y1,x0:x1],None,fx=z,fy=z,interpolation=cv2.INTER_CUBIC); c=np.clip(c*255,0,255).astype(np.uint8)
    lay=c.copy()
    for x in range((x0+19)//20*20,x1,20):
        cv2.line(lay,((x-x0)*z,0),((x-x0)*z,c.shape[0]),(0,255,255) if x%100==0 else (90,200,90),1)
    for y in range((y0+19)//20*20,y1,20):
        cv2.line(lay,(0,(y-y0)*z),(c.shape[1],(y-y0)*z),(0,255,255) if y%100==0 else (90,200,90),1)
    c=cv2.addWeighted(c,.72,lay,.28,0)
    for x in range((x0+39)//40*40,x1,40): cv2.putText(c,str(x),((x-x0)*z+2,11),0,.42,(255,255,255),2,cv2.LINE_AA);cv2.putText(c,str(x),((x-x0)*z+2,11),0,.42,(0,0,200),1,cv2.LINE_AA)
    for y in range((y0+39)//40*40,y1,40): cv2.putText(c,str(y),(2,(y-y0)*z-2),0,.42,(255,255,255),2,cv2.LINE_AA);cv2.putText(c,str(y),(2,(y-y0)*z-2),0,.42,(0,0,200),1,cv2.LINE_AA)
    ims.append(c)
cv2.imwrite(out,np.hstack(ims))
