# by day: where there is thread, its bright top included, and where there is paper
import cv2, numpy as np
def body(im):
    im=im.astype(np.float32); p=np.median(im.reshape(-1,3),0); up=cv2.resize(im,None,fx=2,fy=2,interpolation=cv2.INTER_CUBIC); d=np.abs(up-p).max(2); sat=up.max(2)-up.min(2)
    m=np.clip((np.maximum(d,sat*1.1-8)-40)/24,0,1); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(4,4))); return cv2.resize(m,(im.shape[1],im.shape[0]),interpolation=cv2.INTER_AREA)
if __name__=='__main__': cv2.imwrite('work/day-body.png',(body(cv2.imread('pictures/stitches-day.png'))*255).astype(np.uint8))
