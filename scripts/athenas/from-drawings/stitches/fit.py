# puts every stitch exactly where it lies in the drawing: the model of the shader, turned round
import numpy as np, cv2, json, sys, torch, time
torch.set_num_threads(int(__import__('os').environ.get('TH','12'))); torch.manual_seed(1)
name=sys.argv[1]; day='day' in name; steps=int(sys.argv[2]) if len(sys.argv)>2 else 260
im=cv2.imread(f'pictures/{name}.png')[:,:,::-1].astype(np.float32)/255; D=json.load(open(f'work/{name}-cuts.json')); rows,cells=D['rows'],D['cells']; paper=np.median(im.reshape(-1,3),0) if day else np.zeros(3,np.float32)
from scipy.ndimage import gaussian_filter1d as g1
ORD=dict(veil=0,open=1,mask=3,brow=4,ridge=5)
S=[]
for i,c0,c1 in cells:
    r=rows[i]; P=np.array(r['p']); s=np.arange(len(P))*1.0; m=(c0+c1)/2; at=lambda q:np.array([np.interp(q,s,P[:,0]),np.interp(q,s,P[:,1])]); a,b=at(max(c0,0)),at(min(c1,s[-1])); c=at(m); d=b-a; L=np.hypot(*d); 
    if L<3: continue
    S.append([c[0],c[1],np.arctan2(d[1],d[0]),L/2,ORD[r['kind']],i,m,r['sh'],r['typ']])
S=np.array(S); o=np.lexsort((S[:,6],S[:,5],S[:,4])); S=S[o]; N=len(S); kind=S[:,4]; print(N,'stitches')
W0=np.where(kind>=3,2.4,1.9) if not day else np.where(kind==5,4.1,np.where(kind>=3,3.1,2.9))
cen=torch.tensor(S[:,:2],dtype=torch.float32); ang=torch.tensor(S[:,2]+(np.where(kind==5,0,-.10) if not day else np.where(kind==5,0,-.25)),dtype=torch.float32); l0=torch.tensor(S[:,3]*(.90 if not day else 1.06),dtype=torch.float32); w0=torch.tensor(W0,dtype=torch.float32); shr=np.clip(S[:,7]*(.8 if not day else .5),-1.6,1.); sh0=torch.tensor(shr,dtype=torch.float32)
# the points of the picture each stitch may reach
pi=[];ps=[]; Hh,Ww=im.shape[:2]
for k in range(N):
    R=S[k,3]+4.5; x0,x1=int(max(0,S[k,0]-R)),int(min(Ww-1,S[k,0]+R+1)); y0,y1=int(max(0,S[k,1]-R)),int(min(Hh-1,S[k,1]+R+1)); y,x=np.mgrid[y0:y1+1,x0:x1+1]; dx,dy=x-S[k,0],y-S[k,1]; c,s=np.cos(S[k,2]),np.sin(S[k,2]); u,v=dx*c+dy*s,-dx*s+dy*c; m=(np.abs(u)<S[k,3]+4)&(np.abs(v)<7.5); pi.append((y[m]*Ww+x[m])); ps.append(np.full(m.sum(),k))
pi=np.concatenate(pi); ps=np.concatenate(ps); o=np.lexsort((ps,pi)); pi,ps=pi[o],ps[o]; first=np.r_[True,pi[1:]!=pi[:-1]]; seg=np.cumsum(first)-1; upx=pi[first]; M=len(upx); print(len(pi),'samples',M,'points')
X=torch.tensor(pi%Ww,dtype=torch.float32); Y=torch.tensor(pi//Ww,dtype=torch.float32); ps_=torch.tensor(ps); seg_=torch.tensor(seg); tgt=torch.tensor(im.reshape(-1,3)[upx]); bg=torch.tensor(paper,dtype=torch.float32); last=torch.tensor(np.r_[np.where(first)[0][1:]-1,len(pi)-1])
near=[]; hi=[]
for k in range(N):   # the first guess of the colours: the middle and the bright end of what lies along the thread
    q=np.linspace(-.6,.6,7)*S[k,3]; w=np.linspace(-1.5,1.5,5); X_=np.clip(np.round(S[k,0]+np.cos(S[k,2])*q[:,None]-np.sin(S[k,2])*w).astype(int),0,Ww-1).ravel(); Y_=np.clip(np.round(S[k,1]+np.sin(S[k,2])*q[:,None]+np.cos(S[k,2])*w).astype(int),0,Hh-1).ravel(); z=im[Y_,X_]; o_=np.argsort(z.max(1)-(.0 if not day else .6)*z.min(1)); near.append(z[o_[8:22]].mean(0)); hi.append(z[o_[-9:]].mean(0))
near=torch.tensor(np.array(near)); hi=torch.tensor(np.array(hi))
par=dict(d=torch.zeros(N,2),da=torch.zeros(N),ll=torch.zeros(N),lw=torch.zeros(N),ds=torch.zeros(N),bow=torch.zeros(N),up=(hi*1.05).clamp(.02,1),lo=(near*.8).clamp(.01,1)); [p.requires_grad_(True) for p in par.values()]
lr=dict(d=.06,da=.012,ll=.012,lw=.012,ds=.02,bow=.03,up=.02,lo=.02); opt=torch.optim.Adam([dict(params=[par[k]],lr=lr[k]) for k in par]); PW=4. if not day else 2.7
def model(soft):
    c=cen+par['d']; a=(ang+par['da'])[ps_]; l=(l0*torch.exp(par['ll']))[ps_]; w=(w0*torch.exp(par['lw']))[ps_]; sh=(sh0+par['ds'])[ps_]; dx=X-c[ps_,0]; dy=Y-c[ps_,1]; ca,sa=torch.cos(a),torch.sin(a); u=dx*ca+dy*sa; v=-dx*sa+dy*ca; v=v-par['bow'][ps_]*(1-(u/l)**2)
    x=(u-sh*v)/l; y=v/w; ax=x.abs()+1e-4; F=ax**PW+y*y-1; gx=PW*ax**(PW-1)/l*torch.sign(x); gu=gx; gv=2*y/w-gx*sh; dist=F/torch.sqrt(gu*gu+gv*gv+.05/(w*w)); cov=torch.sigmoid(-dist/soft*2.2)
    t=v/w; m=torch.clamp((.45-t)/.8,0,1); m=m*m*(3-2*m); col=par['lo'][ps_]+(par['up']-par['lo'])[ps_]*m[:,None]
    if day: e=torch.sigmoid((dist+.95)/.28*1.1)*.80; col=col*(1-e)[:,None]
    return cov.clamp(0,.997),col
def over(cov,col):
    lg=torch.log1p(-cov); cs=torch.cumsum(lg.double(),0); after=(cs[last][seg_]-cs).float(); T=torch.exp(after); w=cov*T; out=torch.zeros(M,3).index_add(0,seg_,col*w[:,None]); tot=torch.zeros(M).index_add(0,seg_,lg); return out+bg*torch.exp(tot)[:,None]
row=torch.tensor(S[:,5].astype(int)); nr=len(rows); cnt=torch.zeros(nr).index_add(0,row,torch.ones(N)).clamp(min=1)
nx=torch.tensor(np.where(S[1:,5]==S[:-1,5])[0]); pv=nx+1
def rowmean(v): return (torch.zeros(nr).index_add(0,row,v)/cnt)[row]
t0=time.time()
for it in range(steps):
    soft=1.6 if it<steps*.35 else 1.0; cov,col=model(soft); C=over(cov,col); e=((C-tgt)**2).sum(1); loss=e.sum()/N
    th=par['da']; reg=.35*((th-rowmean(th))**2).mean()*4+(.10*((par['d'][nx]-par['d'][pv])**2).mean()+.006*(par['d']**2).mean()+.8*((par['lw'][nx]-par['lw'][pv])**2).mean()+.9*((par['da'][nx]-par['da'][pv])**2).mean()+.2*((par['bow'][nx]-par['bow'][pv])**2).mean())+.4*(par['ll']**2).mean()+.35*((par['lw']-rowmean(par['lw']))**2).mean()+.05*(par['lw']**2).mean()+.25*((par['ds']-rowmean(par['ds']))**2).mean()+.03*(par['ds']**2).mean()+.05*(par['bow']**2).mean()
    for g in opt.param_groups[-2:]: g['lr']=.002 if day and it<steps*.25 else .02
    opt.zero_grad(); (loss+reg*(3 if not day else 9)).backward(); opt.step()
    with torch.no_grad(): par['up'].clamp_(0,1.25); par['lo'].clamp_(0,1.1); par['bow'].clamp_(-1.6,1.6); par['ds'].clamp_(-.8,.8); par['d'].clamp_(-3.5,3.5)
    if it%40==0 or it==steps-1: print(it,round(float(loss),4),round(float(reg),4),round(time.time()-t0,1),'s',flush=True)
with torch.no_grad():
    cov,col=model(1.0); C=over(cov,col).numpy(); R=np.tile(paper,(Hh*Ww,1)).astype(np.float32); R[upx]=C; R=R.reshape(Hh,Ww,3); cv2.imwrite(f'work/{name}-fit.png',(R[:,:,::-1]*255).clip(0,255).astype(np.uint8))
    c=(cen+par['d']).numpy(); F=dict(x=c[:,0],y=c[:,1],a=(ang+par['da']).numpy(),l=(l0*torch.exp(par['ll'])).numpy(),w=(w0*torch.exp(par['lw'])).numpy(),sh=(sh0+par['ds']).numpy(),bow=par['bow'].numpy(),up=par['up'].numpy(),lo=par['lo'].numpy(),row=S[:,5].astype(int),s=S[:,6],kind=kind.astype(int)); np.savez(f'work/{name}-fit.npz',**F)
    for k in 'l w sh bow a'.split(): print(k,np.percentile(F[k],[2,25,50,75,98]).round(2))
