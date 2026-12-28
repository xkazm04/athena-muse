# tidies the measured stitches, adds the rope of the hem, writes data/night.js and data/day.js
import numpy as np, json, cv2, gzip, base64, sys, os
import hands
OUT=os.environ['OUT']; os.makedirs(OUT,exist_ok=True)
from scipy.ndimage import maximum_filter1d as maxf, median_filter as mf, gaussian_filter1d as g1
def tan0(S): a=np.unwrap(np.arctan2(np.gradient(S['y']),np.gradient(S['x']))); d=np.median(S['a']-a); return a+2*np.pi*np.round(d/2/np.pi)
for name,key in (('stitches','night'),('stitches-day','day')):
    day=key=='day'; F=dict(np.load(f'work/{name}-fit.npz')); R=json.load(open(f'work/{name}-cuts.json'))['rows']; im=cv2.imread(f'pictures/{name}.png')[:,:,::-1].astype(np.float32)/255; paper=np.median(im.reshape(-1,3),0)
    HP=np.array(json.load(open('work/hem-turns.json'))[name]['P']); HW=7.55 if day else 6.
    KIND=dict(veil=0,open=1,mask=3,brow=4,ridge=5); rows=[]
    for i in np.unique(F['row']):
        k=np.where(F['row']==i)[0]; k=k[np.argsort(F['s'][k])]; kind=KIND[R[i]['kind']]; S={q:F[q][k].astype(float).copy() for q in('x','y','a','l','w','sh','bow')}; S['up']=F['up'][k].astype(float); S['lo']=F['lo'][k].astype(float)
        ok=S['l']>2.6
        if kind==0:                                               # what the measuring took for thread of the veil and is a piece of the hem, or lies under it
            hd=np.hypot(S['x'][:,None]-HP[None,:,0],S['y'][:,None]-HP[None,:,1]).min(1); u_=np.maximum(S['up'],S['lo']); pale=(u_.max(1)-u_.min(1))<.30*u_.max(1); ok&=~((hd<HW*.72)|((hd<HW+4.5)&pale))
        if day: sat=np.maximum(S['up'].max(1)-S['up'].min(1),S['lo'].max(1)-S['lo'].min(1)); ok&=((sat>.16)|(S['lo'].max(1)<.45))&~((S['up'].min(1)>.72)&(S['l']<7))
        S={q:v[ok] for q,v in S.items()}; n=len(S['x'])
        if n<(3 if kind!=1 else 1): continue
        if n>4:
            m=lambda v,z=5:mf(v,z,mode='nearest')
            for q,t in (('w',.35 if kind<3 else .16),('sh',.25),('bow',.5)): S[q]=m(S[q])+np.clip(S[q]-m(S[q]),-t,t)
            c=np.unwrap(S['a']); S['a']=m(c)*0+c; tan=np.unwrap(np.arctan2(np.gradient(S['y']),np.gradient(S['x']))); d=(c-tan+np.pi)%(2*np.pi)-np.pi; md=m(d,7); S['a']=tan+md+np.clip(d-md,-.09,.09)
        if kind==3 or kind==4:
            S['w']=np.clip(S['w'],1.95,2.75) if not day else np.clip(S['w'],2.9,3.7)
            for q in('up','lo'): S[q]=mf(S[q],(3,1),mode='nearest') if n>3 else S[q]
        if kind==5: S['w'][:]=np.median(S['w']) if not day else 4.15
        if kind==0 and day: S['w']=np.clip(S['w']*1.06,2.0,4.5)
        if kind==0 and not day: S['w']=np.clip(S['w'],1.2,3.6)
        # the colours are read once more from the drawing itself, inside the stitch: the bright part and the shaded part
        for i in range(n):
            e=np.array([np.cos(S['a'][i]),np.sin(S['a'][i])]); f=np.array([-e[1],e[0]]); U,Vv=np.meshgrid(np.linspace(-.72,.72,13)*S['l'][i],np.linspace(-.8,.8,9)*S['w'][i]); G=U.ravel()[:,None]*e+Vv.ravel()[:,None]*f+[S['x'][i],S['y'][i]]; c=im[np.clip(G[:,1].round().astype(int),0,1401),np.clip(G[:,0].round().astype(int),0,1121)]
            if day: c=c[c.min(1)<.80] if (c.min(1)<.80).sum()>20 else c
            c=c[np.argsort(c.max(1)+.3*c.sum(1))]; m_=len(c); hi=c[int(.60*m_):int(.86*m_)].mean(0); low=c[int(.12*m_):int(.42*m_)].mean(0); t=.80 if day else 0.
            S['up'][i]=S['up'][i]*(1-t)+t*hi*(1.0 if day else 1.1); S['lo'][i]=S['lo'][i]*(1-t)+t*low*(.92 if day else .85)
        if kind>=3 and n>3:
            for q in('up','lo'): S[q]=S[q]*.6+.4*np.median(S[q],0)
        lum=lambda c:c@np.array([.3,.59,.11])
        if day and kind==0 and n>4:                               # a stitch that took in the paper beside it gets the colour of its row
            sat=lambda c:(c.max(1)-c.min(1))/np.maximum(c.max(1),.05); bad=sat(S['up'])<.72*mf(sat(S['up']),7,mode='nearest')
            for q in('up','lo'):
                for i in np.where(bad)[0]: z=[j for j in range(max(0,i-4),min(n,i+5)) if not bad[j]]; S[q][i]=np.median(S[q][z],0) if z else S[q][i]
        if not day and kind==3:                                   # the dim rows are deep orange, not pale
            k_=np.clip((.86-S['up'].max(1))/.12,0,1)[:,None]*.35
            for q in('up','lo'): S[q]=np.clip(S[q]+(S[q]-lum(S[q])[:,None])*k_,0,1.2)
        if day and kind<2:                                        # what is sewn is gold, or violet, or between them one warm violet: never red. t: 0 violet, 1 gold
            Lu=lum(S['up'])[:,None]; g_,v_=(np.array(q)/(np.array(q)@np.array([.3,.59,.11])) for q in((1.,.80,.36),(.50,.24,.72))); t=np.clip(((S['up']/np.maximum(Lu,.05)-v_)@(g_-v_))/((g_-v_)@(g_-v_)),0,1)[:,None]
            G_=(t>.60)*1.; u=S['up']; gu=np.stack([u[:,0],np.maximum(u[:,1],.76*u[:,0]),np.minimum(u[:,2],.42*u[:,0])],1); W_=np.clip((t-.30)/.10,0,1)*(1-G_)*(kind==0)*np.maximum(maxf(G_[:,0],5,mode='nearest'),t[:,0]>.50)[:,None]
            wu=np.clip(np.array([1.28,.86,1.36])*Lu,0,1.); wl=wu*[.48,.22,.52]; S['up']=np.where(G_>0,gu,u*(1-W_)+W_*wu); S['lo']=np.where(G_>0,.15*S['lo']+.85*gu*[.77,.56,.24],S['lo']*(1-W_)+W_*wl)
        if day and kind!=1 and n>2:
            dx,dy=np.diff(S['x']),np.diff(S['y']); g=np.hypot(dx,dy); ok=g<2.1*np.median(g); left=np.r_[np.nan,np.where(ok,g,np.nan)]; right=np.r_[np.where(ok,g,np.nan),np.nan]; pitch=np.nanmean(np.stack([left,right]),0); pitch=np.where(np.isnan(pitch),1.8*S['l'],pitch)
            ln,turn,lo_,hi_={0:(1.00,-.01,2.2,4.75),3:(.70,-.01,3.5,4.1),4:(.70,-.01,3.9,4.3),5:(.60,-.08,4.2,4.4)}[kind]; S['l']=np.minimum(pitch/2,1.05*S['l']); S['w']=np.clip(S['w']*1.10,lo_,hi_); S['sh']=-ln*np.clip(1+.5*(np.clip(-S['sh'],0,.6)-.2),.8,1.2); S['a']=tan0(S)+turn+.5*np.clip(S['a']-tan0(S)-np.median(S['a']-tan0(S)),-.1,.1); S['bow']=S['bow']*0
        elif day: S['sh'][:]=-.6
        rows.append((kind,S))
    # the point on top of the ridge
    for sg in(-1,1): rows.append((5,dict(x=np.array([573.2+sg*3.6]),y=np.array([369.2]),a=np.array([sg*.95]),l=np.array([5.4]),w=np.array([2.1 if not day else 3.0]),sh=np.array([0.]),bow=np.array([0.]),up=np.array([[1.05,.90,.50]]) if not day else np.array([[.95,.76,.36]]),lo=np.array([[.80,.45,.10]]) if not day else np.array([[.72,.46,.10]]))))
    for sg in(-1,1): rows.append((5,dict(x=np.array([576.2+sg*3.4]),y=np.array([742.2]),a=np.array([-sg*.98]),l=np.array([5.2]),w=np.array([2.0 if not day else 2.9]),sh=np.array([0.]),bow=np.array([0.]),up=np.array([[1.05,.88,.48]]) if not day else np.array([[.95,.76,.36]]),lo=np.array([[.80,.45,.10]]) if not day else np.array([[.72,.46,.10]]))))
    if day:                                                       # two gold stitches between two rows that the tracing took for one
        rows.append((0,dict(x=np.array([265.5,282.]),y=np.array([1020.,1032.]),a=np.array([.60,.64]),l=np.array([10.,9.6]),w=np.array([3.4,3.3]),sh=np.array([-.6,-.6]),bow=np.zeros(2),up=np.array([[.96,.74,.30]]*2),lo=np.array([[.74,.44,.10]]*2))))
    # the single stitches that leave her at the right, read off the drawing: middle, half length, angle
    for x,y,l,a in ((1056.5,827.5,16.5,-.60),(983,896.5,18.,-.55),(1026,887,8.2,-.62),(952.5,966,22.,-.50)): rows.append((1,dict(x=np.array([x]),y=np.array([y]),a=np.array([a]),l=np.array([l]),w=np.array([(2.9 if l>10 else 1.9)*(1.22 if day else 1.)]),sh=np.array([-.6]),bow=np.array([0.]),up=np.array([[1.08,1.02,.70]]) if not day else np.array([[1.,.86,.42]]),lo=np.array([[1.0,.72,.10]]) if not day else np.array([[.72,.46,.08]]))))
    # the hem is one rope: a stitch is one whole turn of it, from seam to seam (prep/turns.py). l: half a pitch, w: half the rope, sh and bow: how steep its first seam lies above and below the middle
    Z=json.load(open('work/hem-rope.json'))[name]; P=np.array(json.load(open('work/hem-turns.json'))[name]['P']); q=np.arange(len(P)); cut=np.array(Z['cut']); lean=np.abs(Z['lean']); tight=[1906,1922,1938,1954.5,1971,1987] if not day else [1905,1921,1937,1953,1969,1985]; cut=np.r_[cut[cut<1895],tight]; lean=g1(np.r_[lean,[lean[-1]]*9][:len(cut)],3.,mode='nearest'); half=np.r_[Z['half'],[Z['half'][-1]]*9][:len(P)]; mid=np.r_[Z['mid'],[Z['mid'][-1]]*9][:len(P)]
    T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; P=P+np.stack([-T[:,1],T[:,0]],1)*(g1(mid,25,mode='nearest')*(1 if not day else .8))[:,None]
    if day: cut,lean=cut[1:],lean[1:]
    cut=np.r_[cut[0]-(31 if day else 24),cut,cut[-1]+16]; lean=np.r_[lean[0],lean,lean[-1]]; cut[1:-1]=.5*cut[1:-1]+.25*(cut[:-2]+cut[2:])
    if day:                                                       # its end, read off the drawing: straight down, into the violet thread beside the mask
        k=np.where(P[:,1]>345)[0]; k=k[k>1700][0]; E_=np.vstack([P[k-24:k:6],[(764.5,372.),(767.6,390.),(769.8,408.),(771.4,424.),(772.6,441.),(773.2,456.)]]); g=np.r_[0,np.cumsum(np.hypot(*np.diff(E_,axis=0).T))]; u=np.arange(1,g[-1]); E_=np.stack([np.interp(u,g,E_[:,i]) for i in(0,1)],1); P=np.vstack([P[:k-24],E_]); P[k-60:]=np.stack([g1(P[:,i],7,mode='nearest')[k-60:] for i in(0,1)],1); q=np.arange(len(P)); m_=cut<q[-1]-12; more=np.arange(cut[-1]+16,q[-1]-12,16); cut=np.r_[cut[m_],more,q[-1]]; lean=np.r_[lean[m_],[lean[-1]]*(len(more)+1)]
    L=cut[-1]; X=lambda v:np.stack([np.interp(v,q,P[:,0]),np.interp(v,q,P[:,1])],-1)+np.minimum(v,0)*(P[6]-P[0])/6+max(v-q[-1],0)*(P[-1]-P[-7])/6; O=dict(x=[],y=[],a=[],l=[],w=[],sh=[],bow=[],up=[],lo=[]); sm=cv2.GaussianBlur(im,(0,0),.6); full=(6.3,7.55)[day]
    FL=((1192,1360),(1126,1394)) if not day else ((1206,1374),(1136,1402))      # between these places the lay is the other way round: the half above the middle and the half below it change one after the other, that makes the V-shaped turns at her cheek
    lean=.9*np.clip(lean,1.35,1.9)
    for c0,c1,ln in zip(cut[:-1],cut[1:],lean):
        p=c1-c0; m=(c0+c1)/2; H=float(np.interp(m,[-20,20,60,110,L-60,L-14],[.42,.62,.84,1,1,.72] if not day else [.42,.62,.84,1,.92,.60])); a_,b_=X(m-p*.7),X(m+p*.7); t=(b_-a_)/np.hypot(*(b_-a_)); n=np.array([-t[1],t[0]]); c=X(m); w=full*H; sa,sb=(-ln*min(1,.55+.45*H)*float(np.clip((c0-u0)/34,-1,1)*np.clip((c0-u1)/34,-1,1)) for u0,u1 in FL); sh=(sa+sb)/2
        U,Vv=np.meshgrid(np.linspace(-.95,.95,25)*p/2,np.linspace(-.85,.85,15)*w); U=U+sh*w*np.arcsin(Vv/w); G=c+U.ravel()[:,None]*t+Vv.ravel()[:,None]*n; col=sm[np.clip(G[:,1].round().astype(int),0,1401),np.clip(G[:,0].round().astype(int),0,1121)]; col=col[np.argsort(col.sum(1))]; k_=len(col); hi=col[int(.80*k_):int(.97*k_)].mean(0); low=col[int(.18*k_):int(.42*k_)].mean(0)
        O['x'].append(c[0]); O['y'].append(c[1]); O['a'].append(np.arctan2(t[1],t[0])); O['l'].append(p/2); O['w'].append(min(w,7.95)); O['sh'].append(sa); O['bow'].append(sb); O['up'].append(np.clip(hi*1.07,0,1.03)); O['lo'].append(low)
    S={k:np.array(v,float) for k,v in O.items()}; n=len(S['x'])
    for k in('up','lo'): S[k]=np.stack([g1(S[k][:,i],2.5,mode='nearest') for i in range(3)],1)*.75+S[k]*.25
    print(key,'hem up',np.median(S['up'],0).round(2),'lo',np.median(S['lo'],0).round(2),'pitch',(2*np.median(S['l'])).round(1))
    rows.append((2,S))
    getattr(hands,key)(rows)
    rows.sort(key=lambda r:({0:0,1:1,2:2,3:3,4:4,5:5}[r[0]],r[1]['up'].max(1).mean()+.5*r[1]['lo'].max(1).mean()))      # dim rows first
    cnt=[len(r[1]['x']) for r in rows]; cat=lambda q:np.concatenate([r[1][q] for r in rows]); wrap=lambda a:(a+np.pi)%(2*np.pi)-np.pi
    I=np.stack([cat('x')*20,cat('y')*20,wrap(cat('a'))*10000,cat('l')*512,cat('w')*4096,cat('sh')*8192,cat('bow')*4096],1).round().clip(-32768,32767).astype('<i2'); C8=np.concatenate([cat('up'),cat('lo')],1); C8=(np.clip(C8,0,1.2)/1.2*255).round().astype(np.uint8)
    head=np.array([len(I),len(rows)],'<u2').tobytes()+np.array([[r[0],c] for r,c in zip(rows,cnt)],'<u2').tobytes(); raw=head+I.T.tobytes()+C8.T.tobytes(); b=base64.b64encode(gzip.compress(raw,9,mtime=0)).decode(); open(f'{OUT}/{key}.js','w',newline='\n').write(f"(window.AVATAR_DATA = window.AVATAR_DATA || {{}})['stitches/{key}'] = '{b}';\n"); print(key,len(I),'stitches in',len(rows),'rows',len(b),'bytes; hem',n,'brightness',np.percentile(C8,[50,99]))
