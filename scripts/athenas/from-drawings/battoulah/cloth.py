# The cloth: every strip gets its own piece of the drawing, laid out straight (u along the course, v across), without what lies on it, and with a hem that goes on under the neighbour.
# The drawing is parted into violet cloth and gold light: C = cloth + gold(E); E = env (soft, glides) x thread (stays)
import numpy as np, cv2, sys, json
from scipy.ndimage import map_coordinates, gaussian_filter1d, gaussian_filter, distance_transform_edt
from strips import strips, arc
from curves import load, lum
from braid import braid, frame
N=65; KU,KV,PAD=1.25,1.8,7; AW=2048; GU=8
def push(P,im,out,day,least=.6):
    """moves an edge from the light line to its outer half: there the fold ends"""
    l=np.power(np.clip(lum(im),0,1),.5); o=np.arange(0,5.01,.25); Q=P[:,None]+out[:,None]*o[None,:,None]; s=map_coordinates(l,[Q[...,1],Q[...,0]],order=1,mode='nearest')
    pk=s[:,:7].max(1); mn=(s.max(1) if False else s[:,8:].min(1)); half=(pk+mn)/2; d=np.array([o[np.argmax(r<h)] if (r<h).any() else 1.2 for r,h in zip(s,half)]); d=np.where(pk-mn<.05,max(1.,least),np.clip(d,least,2.6)); return P+out*gaussian_filter1d(d,3,mode='nearest')[:,None]
def figure():
    """where she is, from the drawing on paper"""
    im=load(True); f=((np.array([232,240,244])/255-im).max(-1)>.27).astype(np.uint8); f[440:500,490:780]=1; f=cv2.morphologyEx(f,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3))); # darker than paper: the drawing has a white fringe that is not hers
    n,l,s,_=cv2.connectedComponentsWithStats(f); o=np.zeros_like(f); cv2.drawContours(o,cv2.findContours((l==1+s[1:,4].argmax()).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0],-1,1,-1); return o # and without holes: the silver of the plait is as light as paper
def hems(rec,day):
    """how far each side may go on under its neighbour before it would look out behind her"""
    f=figure(); f[1290:]=1
    for r in rec:
        for k,P,n in(('ha',r['A'],r['na']),('hb',r['B'],r['nb'])):
            o=np.arange(0,18.1,.5); Q=P[:,None]+n[:,None]*o[None,:,None]; v=map_coordinates(f.astype(np.float32),[Q[...,1],Q[...,0]],order=1,mode='nearest')>.5; h=np.array([o[-1] if v[i].all() else o[np.argmax(~v[i])] for i in range(len(P))])-2.; from scipy.ndimage import minimum_filter1d
            r[k]=np.clip(np.minimum(h,gaussian_filter1d(minimum_filter1d(h,3),1.)),0,r['e'].get('hem',16))
def outline():
    """her outline as one closed line, a hair inside"""
    f=cv2.resize(cv2.GaussianBlur(figure().astype(np.float32),(0,0),1.1),None,fx=4,fy=4,interpolation=cv2.INTER_CUBIC); c=max(cv2.findContours((f>.52).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0],key=len)[:,0].astype(float); return (c+.5)/4-.5
# a narrow hem along all of her outline, behind everything: where two folds meet at the edge there is no step
RIMS=[('r1',(83,1042),(177,772),'up'),('r2',(177,772),(181,662),'up'),('r3',(181,662),(185,481),'up'),('r4',(185,481),(521,124),'up'),('r5',(521,124),(706,213),'up'),('r6',(37,1118),(83,1042),'lie'),('r7',(852,1006),(1079,1290),'lie')]
def rims():
    c=outline(); n=len(c); f=cv2.GaussianBlur(figure().astype(np.float32),(0,0),5); gy,gx=np.gradient(f); out=[]
    for name,a,b,kind in RIMS:
        i,j=[int(((c-q)**2).sum(1).argmin()) for q in(a,b)]; k=(j-i)%n; x=32; q=c[(i-x+np.arange(k+1+2*x))%n] if k<=n-k else c[(i+x-np.arange(n-k+1+2*x))%n]
        L=arc(q); t=np.linspace(0,L[-1],N); A=np.c_[np.interp(t,L,gaussian_filter1d(q[:,0],5,mode='nearest')),np.interp(t,L,gaussian_filter1d(q[:,1],5,mode='nearest'))]
        g=np.c_[map_coordinates(gx,A.T[::-1],order=1),map_coordinates(gy,A.T[::-1],order=1)]; g/=np.hypot(*g.T)[:,None]+1e-9; g=np.c_[gaussian_filter1d(g[:,0],2),gaussian_filter1d(g[:,1],2)]
        out.append(dict(n=name,A=None,B=None,own='A',kind=kind,rim=1,PA=A,PB=A+g*15*np.minimum(1,.3+np.minimum(np.arange(N),N-1-np.arange(N))/6)[:,None]))
    return out
def inside(P,tip=True):
    """no fold looks out beyond her outline"""
    f=figure(); d=cv2.GaussianBlur((distance_transform_edt(f)-distance_transform_edt(1-f)).astype(np.float32),(0,0),1.); gy,gx=np.gradient(d); s=map_coordinates(d,P.T[::-1],order=1,mode='nearest'); g=np.c_[map_coordinates(gx,P.T[::-1],order=1),map_coordinates(gy,P.T[::-1],order=1)]; g/=np.hypot(*g.T)[:,None]+1e-9; return P+g*(np.clip(.1-s,0,4)*(s>-6)*(np.minimum(1,np.minimum(np.arange(len(P)),len(P)-1-np.arange(len(P)))/2) if tip else 1))[:,None]
def build(day):
    st,cs=strips(day,N); st=rims()+st; im=load(day)[...,::-1].copy() # rgb
    H,W=im.shape[:2]; bq,hw=braid(day,cs); yy,xx=np.mgrid[0:H,0:W]
    # what lies on the cloth and does not belong to it
    foe=np.zeros((H,W),np.uint8)
    for i in range(0,len(bq)-1): 
        if i>40: cv2.circle(foe,(int(bq[i,0]*8),int(bq[i,1]*8)),int((hw[i]+2.2)*8),1,-1,cv2.LINE_8,3)
    gm=cv2.imread('work/maskarea%s.png'%('-day' if day else ''),0); foe[gm>0]=1
    face=cv2.imread('work/facearea%s.png'%('-day' if day else ''),0)
    if day: # paper
        pap=(im.min(-1)>.80); pap=cv2.morphologyEx(pap.astype(np.uint8),cv2.MORPH_OPEN,np.ones((5,5))); pap=cv2.dilate(pap,np.ones((3,3)),iterations=2); foe[pap>0]=1
    th=cv2.imread('work/threadarea%s.png'%('-day' if day else ''),0)
    out=[]; x=y=rowh=0
    order=sorted(range(len(st)),key=lambda i:-np.hypot(*(st[i]['PA']-st[i]['PB']).T).max()); rec=[None]*len(st)
    for i in order:
        e=st[i]; A,B=e['PA'],e['PB']; wv=B-A; w=np.hypot(*wv.T); mid=(A+B)/2; t=np.gradient(mid,axis=0); t/=np.hypot(*t.T)[:,None]+1e-9; nn=np.c_[-t[:,1],t[:,0]]; sg=np.sign((wv*nn).sum()); nn=nn*sg # from A to B across the course
        ta,na=frame(A); na*=np.sign((na*nn).sum()); tb,nb=frame(B); nb*=np.sign((nb*nn).sum())
        na=np.c_[gaussian_filter1d(na[:,0],2),gaussian_filter1d(na[:,1],2)];nb=np.c_[gaussian_filter1d(nb[:,0],2),gaussian_filter1d(nb[:,1],2)]
        A2=push(A,im[...,::-1],-na,day,e.get('out',.6)) if 'A' in e['own'] and 'rim' not in e and 'off' not in e else A; B2=push(B,im[...,::-1],nb,day,e.get('out',.6)) if 'B' in e['own'] and 'off' not in e else B
        if 'rim' not in e:
            for k,kk in((0,1),(-1,-2)): # a tip stays a tip
                if w[k]<2.5: A2[k],B2[k]=A[k],B[k]; A2[kk],B2[kk]=(A2[kk]+A[kk])/2,(B2[kk]+B[kk])/2
            tp=e['n'] not in('c2','c3'); A2,B2=inside(A2,tp),inside(B2,tp); m=(A2+B2)/2; g=((B2-A2)*nn).sum(1); bad=g<.35; A2=np.where(bad[:,None],m-nn*.18,A2); B2=np.where(bad[:,None],m+nn*.18,B2) # and never turns inside out
        L=arc((A2+B2)/2)[-1]; w2=np.hypot(*(B2-A2).T); tu=int(np.ceil(L*KU)); tv=max(10,int(np.ceil(w2.max()*KV)))
        rec[i]=dict(e=e,A=A2,B=B2,na=-na,nb=nb,L=float(L),w=w2,size=(tu,tv))
    shelves=[]
    for r in sorted(rec,key=lambda r:-r['size'][1]): # the highest first, each on the first shelf with room
        tu,tv=r['size']; tu+=2*GU
        for q in shelves:
            if q[1]+tu<=AW: break
        else: q=[(shelves[-1][0]+shelves[-1][2]) if shelves else 0,0,tv+2*PAD]; shelves.append(q)
        r['at']=(q[1]+GU,q[0]+PAD); q[1]+=tu
    AH=(shelves[-1][0]+shelves[-1][2]+15)//16*16; print('atlas',AW,AH)
    atlas=np.zeros((AH,AW,3),np.float32); soft_=np.zeros((AH,AW,3),np.float32)
    for r in rec:
        tu,tv=r['size']; f=(np.arange(tu)+.5)/tu*(N-1); k=np.clip(f.astype(int),0,N-2); a=(f-k)[:,None]; A=r['A'][k]*(1-a)+r['A'][k+1]*a; B=r['B'][k]*(1-a)+r['B'][k+1]*a; na=r['na'][k];nb=r['nb'][k]
        v=(np.arange(-PAD,tv+PAD)+.5)/tv; P=A[None]*(1-v[:,None,None])+B[None]*v[:,None,None]; w=np.hypot(*(B-A).T)
        smp=lambda I,o=cv2.INTER_CUBIC: cv2.remap(I,P[...,0].astype(np.float32),P[...,1].astype(np.float32),o,borderMode=cv2.BORDER_REPLICATE)
        c=smp(im.astype(np.float32)); bad=smp(foe.astype(np.float32),cv2.INTER_LINEAR)>.02; own=r['e']['own']; da=v[:,None]*w[None]; db=(1-v[:,None])*w[None]
        lim=np.minimum(3.2,w*.3)[None]; 
        if 'A' not in own: bad|=da<lim
        else: bad|=da<np.minimum(.9,w*.12)[None]
        if 'B' not in own: bad|=db<lim
        else: bad|=db<np.minimum(.9,w*.12)[None]
        if r['e']['n'] in('i0','k1','p2','p3','p5','p4') : bad|=smp(face.astype(np.float32),cv2.INTER_LINEAR)>2
        if r['e']['n']=='k4': bad|=smp(th.astype(np.float32),cv2.INTER_LINEAR)>2
        # fill along v, then along u where a whole column is lost
        good=~bad; full=good.sum(0)<2; 
        if full.any() and not full.all():
            idx=np.where(~full)[0]; near=idx[np.abs(np.arange(tu)[:,None]-idx[None]).argmin(1)]; c=np.where(full[None,:,None],c[:,near],c); good=np.where(full[None],good[:,near],good)
        nv=len(v); iv=np.arange(nv)
        for j in range(tu):
            g=np.where(good[:,j])[0]
            if len(g)==0: continue
            q=np.clip(iv,g[0],g[-1]); hole=~good[:,j]
            for ch in range(3): c[:,j,ch]=np.where(hole,np.interp(iv,g,c[g,j,ch]),c[:,j,ch])
            # past the last good place it sinks into the shade of the neighbour
            d=np.maximum(g[0]-iv,iv-g[-1]).clip(0)/KV; edge=(('A' not in own)&(iv<g[0]))|(('B' not in own)&(iv>g[-1])); c[:,j]*=np.where(edge,np.maximum(.45,1-d*.07),1)[:,None]
        soft=cv2.GaussianBlur(c,(0,0),2.2,sigmaY=.3); m=cv2.GaussianBlur((~good).astype(np.float32),(0,0),.8)[...,None]; c=c*(1-m)+soft*m
        X,Y=r['at']; atlas[Y-PAD:Y+tv+PAD,X-GU:X+tu+GU]=np.pad(c,((0,0),(GU,GU),(0,0)),mode='edge')
        # the soft part of the light, and the soft part of the cloth's own brightness: what is left over are the threads
        pw,am=(1.65,.9) if day else (1.6,1.); E=np.zeros(c.shape[:2],np.float32); q=np.clip(c,0,1)
        for _ in range(4): E=np.clip((q[...,0]-am*np.clip(q[...,2]-.38*E,0,1)**pw)/.95,0,1)
        lu=q@np.array([.3,.4,.3],np.float32); bl=lambda a:np.pad(cv2.GaussianBlur(a,(0,0),16.,sigmaY=4.5,borderType=cv2.BORDER_REPLICATE),((0,0),(GU,GU)),mode='edge')
        soft_[Y-PAD:Y+tv+PAD,X-GU:X+tu+GU,0]=bl(E); soft_[Y-PAD:Y+tv+PAD,X-GU:X+tu+GU,1]=bl(lu)
    hems(rec,day); return rec,atlas,soft_,(bq,hw)
if __name__=='__main__':
    for day in(False,True):
        rec,at,so,_=build(day); cv2.imwrite('work/soft%s.png'%('-day' if day else ''),np.uint8(np.sqrt(np.clip(so,0,1))*255)); cv2.imwrite('work/atlas%s.png'%('-day' if day else ''),np.clip(at[...,::-1]*255,0,255).astype(np.uint8))
