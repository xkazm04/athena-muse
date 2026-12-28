# Everything she needs, written as data/*.js: pictures as webp, numbers as gzip
import numpy as np, cv2, pickle, base64, gzip, io, json, os, sys
from PIL import Image
from cloth import build, N, KU, KV, PAD
from face import FB, MB, PART, dense
from scipy.ndimage import gaussian_filter1d
OUT=os.environ['OUT']+'/'; os.makedirs(OUT,exist_ok=True)
def webp(rgb,q=92,lossless=False):
    f=io.BytesIO(); Image.fromarray(np.uint8(np.clip(np.round(rgb),0,255))).save(f,'WEBP',quality=q,method=6,lossless=lossless,exact=True); return base64.b64encode(f.getvalue()).decode()
def gz(a): return base64.b64encode(gzip.compress(a.tobytes(),9,mtime=0)).decode()
def put(name,v):
    s="(window.AVATAR_DATA=window.AVATAR_DATA||{})['battoulah/%s']=%s;\n"%(name,json.dumps(v,separators=(',',':'))); open(OUT+name+'.js','w',newline='\n').write(s); print(name,len(s)//1024,'KB')
pts=lambda s:np.array([[float(q) for q in p.split(',')] for p in s.split()])
SHUT={False:(pts('478,454 490,461 500,466.3 510,471.3 520,475.7 530,479.2 540,481.7 550,483.3 560,484 570,483.7 580,482.6 590,480.9 600,479.6 610,479.6 620,482.8 626,487 640,490'),pts('700,490 706,487 712,483.5 720,482.3 730,483.6 740,486 750,488 757,488.6 764,487 770,483.5 776,480')),
 True:(pts('478,459 490,466 500,471.4 510,476.2 520,480.4 530,483.8 540,486.6 550,488.7 560,489.8 570,490 580,489.5 590,488.2 600,486.6 610,485 620,484 630,484.5 640,486'),pts('700,486 706,485.6 712,486 720,487.6 730,489.6 740,490 750,489.6 757,488.3 764,486 770,482.5 776,479'))}
KIND=dict(up=0,cap=1,neck=2,lie=3); KIND['in']=4
for day in(False,True):
    pre='day-' if day else ''; sfx='-day' if day else ''
    rec,at,so,(bq,hw)=build(day); H,W=at.shape[:2]
    put(pre+'cloth',webp(at*255,93)); low=cv2.resize(np.sqrt(np.clip(so,0,1)),(W//4,H//2),interpolation=cv2.INTER_AREA)*255; put(pre+'soft',webp(low,96))
    far=lambda P:np.minimum(np.hypot(P[:,None,0]-bq[None,40:,0],P[:,None,1]-bq[None,40:,1]).min(1),900.) # how far each place is from the plait: its light falls on the cloth beside it
    G=np.stack([np.concatenate([r['A'],r['B']],1) for r in rec]+[np.stack([r['ha'],r['hb'],far(r['A']),far(r['B'])],1) for r in rec]) # strip, node, (ax ay bx by); then the hems
    # a fold whose end lies on another one passes over into it softly
    seen=np.zeros((1402,1122),np.uint8); ends=[]
    for r in rec:
        m=np.zeros_like(seen); q=np.concatenate([r['A'],r['B'][::-1]]); cv2.fillPoly(m,[np.int32(np.round(q*16))],1,cv2.LINE_8,4); h=0
        for b,(i0,i1) in enumerate(((0,int(np.ceil(14/r['L']*64))+1),(64-int(np.ceil(14/r['L']*64)),65))):
            P=np.concatenate([r['A'][i0:i1]*(1-v)+r['B'][i0:i1]*v for v in(.1,.5,.9)]); x=np.clip(np.round(P).astype(int),0,[1121,1401]); 
            if seen[x[:,1],x[:,0]].mean()>.93: h+=1<<b
        h|=dict(c1=3,c0=3,c4=2,i3=1,i4=1).get(r['e']['n'],0); ends.append(h); seen|=m
    print('ends',{r['e']['n']:h for r,h in zip(rec,ends)})
    meta=[[r['e']['n'],*r['at'],*r['size'],round(r['L'],1),('A' in r['e']['own'])+2*('B' in r['e']['own']),KIND[r['e']['kind']],h] for r,h in zip(rec,ends)]
    # beside her temple the plait is only a cord of gold: its course is read by eye, the measure would take the mask for it
    j=int(np.argmin(((bq-[771,300])**2).sum(1)+1e6*(np.arange(len(bq))>400))); cord=dense(pts('783.6,436 783.4,420 782.6,400 781.6,380 780.4,360 778.6,340 775.6,320 771,300')+([1.2,0] if day else [0,0]),1.); f=np.linspace(0,len(cord)-1,j+1); c=np.c_[np.interp(f,np.arange(len(cord)),cord[:,0]),np.interp(f,np.arange(len(cord)),cord[:,1])]; m=np.clip((j-np.arange(j+1))/30.,0,1)[:,None]; bq=bq.copy(); hw=hw.copy(); bq[:j+1]=bq[:j+1]*(1-m)+c*m; hw[:j+1]=hw[:j+1]*(1-m[:,0])+np.linspace(1.5,3.2,j+1)*m[:,0]
    i=np.linspace(0,len(bq)-1,500); k=np.arange(len(bq)); q=np.stack([np.interp(i,k,gaussian_filter1d(bq[:,0],3,mode='nearest')),np.interp(i,k,gaussian_filter1d(bq[:,1],3,mode='nearest')),np.interp(i,k,hw),np.zeros(500)],1)
    im=cv2.imread('pictures/battoulah%s.png'%sfx).astype(np.float32)/255; lm=cv2.GaussianBlur(im@np.array([.3,.4,.3],np.float32),(0,0),4); q[:,3]=gaussian_filter1d(cv2.remap(lm,q[:,0].astype(np.float32)[None],q[:,1].astype(np.float32)[None],cv2.INTER_LINEAR)[0],4)*32
    d=pickle.load(open(f'work/face{sfx}.pkl','rb')); E=[]
    for n,sh in zip('LR',SHUT[day]):
        xs,t,b=d['eyes'][n]; s=gaussian_filter1d(np.interp(np.linspace(sh[0,0],sh[-1,0],200),sh[:,0],sh[:,1]),4,mode='nearest'); s=np.interp(xs,np.linspace(sh[0,0],sh[-1,0],200),s); E.append(np.stack([t,b,s],1))
    rgb=lambda a:np.clip(a[...,::-1],0,1)*255; lid=d['lid']; fx,fy=FB[0],FB[1]; c=lambda x0,x1,y0=430,y1=505:lid[(y0-fy)*2:(y1-fy)*2,(x0-fx)*2:(x1-fx)*2]
    sheet=np.zeros((FB[3]*2+158,FB[2]*2,3),np.float32); sheet[:FB[3]*2]=d['face']; sheet[FB[3]*2:FB[3]*2+8]=d['face'][-1:]; sheet[-150:,:360]=c(470,650); sheet[-150:,360:368]=c(470,650)[:,-1:]; sheet[-150:,368:368+172]=c(700,786); sheet[-150:,540:]=c(700,786)[:,-1:]
    put(pre+'face',webp(rgb(sheet),92))
    sh=np.full((FB[3]*2,FB[2]*2,3),-10.,np.float32); sh[...,0]=d['fs']; x,y=(MB[0]-fx)*2,(MB[1]-fy)*2; sh[y:y+MB[3]*2,x:x+MB[2]*2,1]=d['ms']; sh[y:y+MB[3]*2,x:x+MB[2]*2,2]=d['rs']
    put(pre+'shape',webp(128+np.clip(sh,-10,10)*12.5,lossless=True))
    mk=np.concatenate([d['mask'],d['ridge'][:,(660-MB[0])*2:(724-MB[0])*2]],1); put(pre+'mask',webp(rgb(mk),92))
    p=dense(PART,1.); part=np.interp(np.linspace(614,725,24),p[:,0],p[:,1])
    put(pre+'numbers',dict(atlas=[W,H],strips=meta,nodes=gz(np.round(G*16).astype('<i2').reshape(-1)),braid=gz(np.round(q*16).astype('<i2').reshape(-1)),eyes=[[float(d['eyes'][n][0][0].round(2)),float(d['eyes'][n][0][-1].round(2))] for n in 'LR'],lids=[[round(float(v),2) for v in e.reshape(-1)] for e in E],part=[round(float(v),2) for v in part]))
