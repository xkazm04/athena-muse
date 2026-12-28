# Face, lids, mask, ridge, threads, leaves: outlines (read by eye, laid onto the light line), pictures at twice the size, distances to the edge
import numpy as np, cv2, sys, json
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates, distance_transform_edt
from curves import dense, snap, ridge, load, lum, curves
pts=lambda s:np.array([[float(q) for q in p.split(',')] for p in s.split()])
M=dict(
 strapL=pts('409,372 407,382 405.3,433 405.4,470 406,488 409,520 411.5,537 419.5,583 428,609 437,623 444,631'),
 low=pts('447.5,631 460,641.7 480,650 500,655 520,656.7 540,656 560,651.7 580,645 600,636.7 620,628 640,619 660,611.7 680,609.7 693,613 700,617'),
 lowR=pts('716.7,615 723,614.7 733,620 743,630 750,641.7 754,653 755,663 749,674.5'),
 out=pts('749,674.5 755,670 758,663 765,648 771.7,630 776.7,610 781,585 783,560 784.7,535 785,510 785,460 784,428'),
 bandT=pts('414,383 440,377.5 480,372.5 520,369 560,368 600,369 640,371.5 668,373.5'),
 bandTR=pts('686,374.5 720,376.5 740,379.5 760,384.5 773,390 779,396 782,404 784,426'),
 bandB=pts('414,421 440,417.5 480,413 520,411.5 560,411 600,413 640,416 668,419'),
 bandBR=pts('692,420 720,420.5 740,420.5 760,421 773,424 780,430 782,437'),
 inR=pts('781.5,437 782.3,460 782.5,500 781.5,514 779,522 775,526 763,526.5 747,522.5 727,516 715,513 706,516'),
 up=pts('413,424 420,442 430,460 440,475 460,493 480,505 500,512 520,516 540,518 560,518 580,516 600,513.7 620,510 640,509 660,511 671.7,516 681,524'),
 inL=pts('416,383 414.5,400 413,422'))
RIDGE=pts('677.5,367.5 668,374 668,418 675,480 681.7,526.7 688,560 696.7,605 698,613 709,623.5 718.7,614 716.7,593 711.7,560 706.7,526.7 701.7,493 695.8,443 690.8,401.7 686.7,375')
EYES=dict( # upper and lower edge of the light, from the left corner to the right one
 L=(pts('513,456 530,453.5 545,452 560,452 575,453.5 590,458 600,463.5 610,471 618,481'),pts('513,456 525,461 540,468 555,473.5 570,475.5 585,475.7 600,477 610,479 618,481')),
 R=(pts('706,486.5 718,477 730,469.5 742,465 754,463 764,464.5 772,469'),pts('706,486.5 718,484.5 732,484 745,484.5 756,483 765,477 772,469')))
CHIN=pts('750,671 743,690 736.5,707.4 728,725 719,741 710,755.5 699.5,766.3 686.5,774 673,776.8 658,775.5 636,770.7 614,762.4 592,752 570.6,741 549,731 530,722 512,713 495,703 470,690 435,672 405,640')
PART=pts('614,670.5 624,671.8 634,672.5 645,671.5 655,670 666,669.4 676,669.8 688,671.8 697,671.5 706,671.6 713,673.5 719,674.5 725,671.5')
THR=[pts('682,857 700,881 720,900 740,918 760,933 780,944 800,949.5 812,949'),pts('694,894 715,915 740,935 765,953 790,966 815,973 845,974 870,970 900,960 925,948 945,943 960,942 978,946')]
THR_D=[pts('684,857 700,881 720,900 740,919 760,935 780,947 798,952 812,952'),pts('694,894 715,914 740,934 765,952 790,964 815,973 842,976 870,971 900,960 925,948 945,942 962,940.5 978,946')]
LEAF=[pts('800,949 812,944 826,939 838,935 848,939 838,946 826,951 812,951'),]
FB=(396,276,404,516); MB=(396,360,400,324) # boxes: x, y, w, h of the face and of the mask
def soft(q,k): return np.c_[gaussian_filter1d(q[:,0],k,mode='nearest'),gaussian_filter1d(q[:,1],k,mode='nearest')]
DAY=dict(bandB=(0,5.5),bandBR=(0,3.5),bandT=(0,-1.),bandTR=(0,-1.),low=(0,.5),lowR=(0,1.),up=(0,-.5),out=(1.,0),inR=(.5,-.5),strapL=(-.5,0),inL=(0,0))
def outline(im,day):
    from braid import frame
    l=np.power(np.clip(lum(im),0,1),.5); R=ridge(l,1.1); out={}
    s={'strapL':1,'low':1,'lowR':1,'out':1,'bandT':-1,'bandTR':-1,'bandB':1,'bandBR':1,'up':-1,'inR':1}
    for k,p in M.items():
        q=dense(p+(np.array(DAY[k]) if day else 0),1.)
        if k!='inL':
            q=snap(q,R,2.5,4.); t,n=frame(soft(q,4)); n=n*s[k]; o=np.arange(0,4.01,.2); Q=q[:,None]+n[:,None]*o[None,:,None]; v=map_coordinates(l,[Q[...,1],Q[...,0]],order=1,mode='nearest')
            if day and k=='out': v=-v # there the paper is lighter than the rim
            pk=v[:,:6].max(1) if not(day and k=='out') else v[:,:6].max(1); mn=v[:,7:].min(1); h=(pk+mn)/2; d=np.array([o[np.argmax(r<z)] if (r<z).any() else 1.3 for r,z in zip(v,h)])
            from scipy.ndimage import median_filter
            d=gaussian_filter1d(median_filter(np.clip(d,.6,2.4),25,mode='nearest'),9,mode='nearest'); q=soft(q+n*d[:,None],2.5)
        out[k]=q
    return out
Z=8
def fill(shape,polys,box,z=2,ss=4):
    """polygons (union) in the box, z texels per point, as a distance: + inside"""
    x,y,w,h=box; im=np.zeros((h*z*ss,w*z*ss),np.uint8)
    for sign,p in polys: cv2.fillPoly(im,[np.int32(np.round((p-[x,y])*z*ss*16))],255 if sign>0 else 0,cv2.LINE_8,4)
    d=(distance_transform_edt(im>0)-distance_transform_edt(im==0))/(z*ss); return cv2.resize(d.astype(np.float32),(w*z,h*z),interpolation=cv2.INTER_AREA)
def crop(im,box,z=2):
    x,y,w,h=box; u=(np.arange(w*z)+.5)/z-.5+x; v=(np.arange(h*z)+.5)/z-.5+y; X,Y=np.meshgrid(u,v); return cv2.remap(im,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
def grow(im,ok,n=0):
    """what is not good takes the nearest good value, softly"""
    i=distance_transform_edt(~ok,return_distances=False,return_indices=True); f=im[i[0],i[1]]; g=gaussian_filter(f,(2.5,2.5,0)); m=gaussian_filter((~ok).astype(np.float32),1.)[...,None]; return im*(1-m)+g*m if im.ndim==3 else None
def masks(day):
    """areas in the picture, for the cloth: what is gold mask, face, thread"""
    im=load(day); o=outline(im,day); sfx='-day' if day else ''; H,W=im.shape[:2]; a=np.zeros((H,W),np.uint8)
    poly=np.concatenate([o['strapL'],o['low'],[[709,624]],o['lowR'],o['out'],[[784,404],[784,380]],o['bandTR'][::-1],[[677,368]],o['bandT'][::-1]]); cv2.fillPoly(a,[np.int32(np.round(poly*16))],255,cv2.LINE_8,4); a=cv2.dilate(a,np.ones((5,5),np.uint8)); cv2.imwrite(f'work/maskarea{sfx}.png',a)
    f=np.zeros((H,W),np.uint8); cv2.fillPoly(f,[np.int32(np.round(np.concatenate([dense(CHIN,1.),[[430,560],[425,408]],np.c_[curves(day)['P1'][::4]+[0,4.6]]-np.c_[np.clip((curves(day)['P1'][::4,0]-660)/60,0,1)*4.5,np.zeros(len(curves(day)['P1'][::4]))],[[780,400],[780,600]]])*16))],255,cv2.LINE_8,4); cv2.imwrite(f'work/facearea{sfx}.png',cv2.dilate(f,np.ones((5,5),np.uint8)))
    t=np.zeros((H,W),np.uint8)
    for q in(THR_D if day else THR): cv2.polylines(t,[np.int32(dense(q,1.)*16)],False,255,5,cv2.LINE_AA,4)
    cv2.imwrite(f'work/threadarea{sfx}.png',t); return o
def register(ref,mov,ok):
    """lays a new drawing onto the old one, by the places that did not change"""
    a=np.power(ref.astype(np.float32)@np.array([.3,.4,.3],np.float32),.6);b=np.power(mov.astype(np.float32)@np.array([.3,.4,.3],np.float32),.6); w=np.eye(2,3,dtype=np.float32)
    r,w=cv2.findTransformECC(a,b,w,cv2.MOTION_AFFINE,(3,400,1e-7),ok.astype(np.uint8)*255,5); return r,cv2.warpAffine(mov,w,(ref.shape[1],ref.shape[0]),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE),w

def golden(im,o,day,box=MB):
    loop=np.concatenate([[[409,366]],o['strapL'],o['low'],[[709,622]],o['lowR'],o['out'],o['bandTR'][::-1],[[677,370]],o['bandT'][::-1],[[415,366]]])
    holeL=np.concatenate([o['inL'][-1:],o['bandB'],[[684,440],[694,525]],o['up'][::-1]]); holeR=np.concatenate([o['bandBR'],o['inR'],[[690,520],[680,440]]])
    return gaussian_filter(fill(None,[(1,loop),(-1,holeL),(-1,holeR)],box),.8)
def eyes(im,day):
    """the edge of the light in every column"""
    z=6; out={}
    for n,(x0,x1,y0,y1) in dict(L=(498,626,444,492),R=(700,777,456,496)).items():
        c=np.clip(crop(im,(x0,y0,x1-x0,y1-y0),z),0,1); l=gaussian_filter(c.min(-1) if day else c[...,1],1.); f=l>(.55 if day else .52); nn,lb,st,_=cv2.connectedComponentsWithStats(f.astype(np.uint8)); f=lb==1+st[1:,4].argmax(); cols=np.where(f.any(0))[0]; X=x0+(cols+.5)/z-.5; T=y0+(f[:,cols].argmax(0))/z-.5; B=y0+(f.shape[0]-f[::-1,cols].argmax(0))/z-.5
        xs=np.linspace(X[0],X[-1],48); t=np.interp(xs,X,gaussian_filter1d(T,4,mode='nearest'));b=np.interp(xs,X,gaussian_filter1d(B,4,mode='nearest')); m0=(T[0]+B[0])/2;m1=(T[-1]+B[-1])/2; t[0]=b[0]=m0;t[-1]=b[-1]=m1; out[n]=(xs,t,b)
    return out
def build(day):
    im=load(day); o=masks(day); sfx='-day' if day else ''; e=eyes(im,day); chin=dense(CHIN,1.); l=np.power(np.clip(lum(im),0,1),.5)
    chin=snap(chin,(ridge(l,1.1) if not day else np.hypot(gaussian_filter(l,1.2,order=(0,1)),gaussian_filter(l,1.2,order=(1,0)))),3.5,2.)
    if not day: 
        from braid import frame
        t,n=frame(soft(chin,4)); chin=chin+n*-1*(1.2 if ((n[20]*[1,0]).sum()<0) else -1.2)
    ms=golden(im,o,day); rg=RIDGE+([-.6,.2] if day else [0,0]); rs=fill(None,[(1,rg)],MB)
    top=np.array([[425,470],[418,400],[430,340],[480,300],[560,285],[640,280],[720,290],[765,330],[776,380],[777,420],[782,430],[783,460],[783,490],[782.5,512],[780,524],[776,560],[771,600],[762,640],[752,668]])
    fs=fill(None,[(1,np.concatenate([chin,top]))],FB)
    # the face: what is seen comes from the drawing, what the mask hides from the drawing without it
    bare=cv2.imread(f'draw/bare{sfx}.png').astype(np.float32)/255; H,W=im.shape[:2]; vis=np.zeros((H,W),bool); gd=cv2.imread(f'work/maskarea{sfx}.png',0)>0; fa=cv2.imread(f'work/facearea{sfx}.png',0)>0; hole=np.zeros((H,W),np.uint8)
    x,y,w,h=MB; md=np.full((H,W),-9.,np.float32); md[y:y+h,x:x+w]=cv2.resize(ms,(w,h),interpolation=cv2.INTER_AREA); rd=np.full((H,W),-9.,np.float32); rd[y:y+h,x:x+w]=cv2.resize(rs,(w,h),interpolation=cv2.INTER_AREA); near=np.maximum(md,rd)
    free=fa&(near<-2.5)&(np.arange(H)[:,None]>330); reg=free.copy(); r,b2,wm=register(im,bare,cv2.erode(reg.astype(np.uint8),np.ones((3,3)))>0); print('bare',sfx,round(float(r),3),wm.round(3).tolist())
    # tone of the new drawing brought to the old one, by the places both show
    a=gaussian_filter(np.where(free[...,None],im,0),(9,9,0));bb=gaussian_filter(np.where(free[...,None],b2,0),(9,9,0)); k=gaussian_filter(np.clip(a/(bb+.004),.6,1.6),(12,12,0)); wt=gaussian_filter(free.astype(np.float32),14)[...,None]; b2=b2*(1+(k-1)*np.clip(wt*3,0,1))
    s=np.clip((-near-2.)/3.5,0,1); from curves import curves
    p1=curves(day)['P1']; s=np.where(np.arange(H)[:,None]>np.interp(np.arange(W),p1[:,0],p1[:,1])[None]+4,s,0); s[:330]=0; s=s[...,None]; s=gaussian_filter(s,(.8,.8,0)); s=np.where(((np.arange(W)[None]>770)&(np.arange(H)[:,None]>428)&(np.arange(H)[:,None]<520))[...,None],(near<-1.5)[...,None]*1.,s); face=im*s+b2*(1-s)
    # above the brow the folds of the cap lie on her: take the drawing without mask up there
    f2=crop(face.astype(np.float32),FB); inside=fs>1.
    # the veil lies on her cheek: what is under its edge takes the skin beside it
    i1=curves(day)['I1']; i1=i1[(i1[:,0]<560)&(i1[:,1]>560)]; vm=np.zeros((H,W),np.uint8); q=np.concatenate([[[560,1000]],i1[np.argsort(-i1[:,1])],[[380,540],[380,1000]]]); cv2.fillPoly(vm,[np.int32(np.round(q*16))],255,cv2.LINE_8,4); vm=cv2.dilate(vm,np.ones((13,13),np.uint8)); inside&=cv2.resize(vm[FB[1]:FB[1]+FB[3],FB[0]:FB[0]+FB[2]],None,fx=2,fy=2)<128; 
    if day: # no paper may shine through between her cheek and the tip of the mask: there it is dark
        X,Y=np.meshgrid(FB[0]+(np.arange(FB[2]*2)+.5)/2-.5,FB[1]+(np.arange(FB[3]*2)+.5)/2-.5); pap=((f2.min(-1)>.20)&(((X>725)&(Y>535))|((X>776.5)&(Y>484)))).astype(np.uint8); pap=cv2.dilate(pap,np.ones((9,9),np.uint8))>0; inside&=~pap
    f2=grow(f2,inside)
    # lids
    sh=cv2.imread(f'draw/shut{sfx}.png').astype(np.float32)/255; reg=free.copy(); reg[436:500,480:640]=False; reg[446:500,696:782]=False; r,s2,wm=register(im,sh,cv2.erode(reg.astype(np.uint8),np.ones((3,3)))>0); print('shut',sfx,round(float(r),3),wm.round(3).tolist())
    lid=crop(s2.astype(np.float32),FB); lid=grow(lid,inside&(np.maximum(ms,rs).repeat(1,0).shape[0]>0))
    mk=crop(im,MB); okm=(ms>(np.where((np.arange(MB[2]*2)[None]>(752-MB[0])*2)&(np.arange(MB[3]*2)[:,None]>(519-MB[1])*2),2.6,.9) if day else .9))&(rs<-2.5); 
    band=grow(mk,okm); rid=grow(mk,rs>.7)
    return dict(face=f2,lid=lid,mask=band,ridge=rid,fs=fs,ms=ms,rs=rs,eyes=e,chin=chin,o=o)
if __name__=='__main__' and 'areas' in sys.argv: masks(False); masks(True)
elif __name__=='__main__':
    import pickle
    for day in(False,True):
        d=build(day); sfx='-day' if day else ''; pickle.dump(d,open(f'work/face{sfx}.pkl','wb')); u=lambda a:np.uint8(np.clip(a**(.6 if not day else 1)*255,0,255))
        cv2.imwrite(f'work/p-face{sfx}.png',np.hstack([u(d['face']),u(d['lid'])])); sd=lambda a:np.repeat(np.uint8(np.clip(a*2.+.5,0,1)*255)[...,None],3,2); cv2.imwrite(f'work/p-mask{sfx}.png',np.vstack([np.hstack([u(d['mask']),u(d['ridge'])]),np.hstack([sd(d['ms']),sd(d['rs'])])])); print({k:[tuple(np.round(v[0][[0,-1]],1)),float(v[1].min().round(1)),float(v[2].max().round(1))] for k,v in d['eyes'].items()})
