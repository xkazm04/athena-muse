# the last corrections by hand, on the finished rows, found by their place in the drawing (so that it can be run again)
import numpy as np
K=('x','y','a','l','w','sh','bow','up','lo')
def near(rows,kind,x,y,far=5):
    best=(1e9,None,None)
    for r,(k,S) in enumerate(rows):
        if k!=kind or not len(S['x']): continue
        d=np.hypot(S['x']-x,S['y']-y); j=int(d.argmin())
        if d[j]<best[0]: best=(d[j],r,j)
    assert best[0]<far,(kind,x,y,best); return best[1:]
def part(S,q): return {k:S[k][q].copy() for k in K}
def join(*P): return {k:np.concatenate([p[k] for p in P]) for k in K}
def new(L,w,sh,up,lo): L=np.array(L,float); n=len(L); return dict(x=L[:,0],y=L[:,1],a=L[:,2],l=L[:,3],w=np.full(n,w,float) if np.isscalar(w) else np.array(w,float),sh=np.full(n,sh,float),bow=np.zeros(n),up=np.array(up,float)*np.ones((n,1)),lo=np.array(lo,float)*np.ones((n,1)))
def drop(rows,kind,pts):
    for x,y in pts:
        r,j=near(rows,kind,x,y); S=rows[r][1]; q=np.arange(len(S['x']))!=j; rows[r]=(kind,part(S,q))
def night(rows):
    # the outline of the mask runs on without a break from the left edge to the foot; what the tracing took for its lower half is a row of its own
    r,j=near(rows,3,393.1,647.6); s,_=near(rows,3,428.7,676.7); A,B=rows[r][1],rows[s][1]; two=new([(404.4,658.6,.74,5.9),(415.9,667.7,.60,6.6)],A['w'][j],A['sh'][j],A['up'][j]*.4+B['up'][0]*.6,A['lo'][j]*.4+B['lo'][0]*.6)
    inner=part(A,slice(j+1,None)); inner['x'][0],inner['y'][0],inner['a'][0],inner['l'][0]=411.4,655.2,.47,6.2; rows[r]=(3,join(part(A,slice(0,j+1)),two,B)); rows[s]=(3,inner)
    drop(rows,3,[(384.4,577.9),(396.8,583.2),(389.1,592.9),(434.9,622.2),(436.4,647.4)])                              # dim rows laid double over their neighbours
    m=rows[s][1]; rows.append((3,new([(589.4,707.4,-.42,4.6),(599.4,703.7,-.28,4.7),(609.4,701.8,-.14,4.4)],2.4,-.35,(.95,.72,.34),(.58,.20,.01))))   # a short row at the right of the ridge that was missing
def day(rows):
    # the gold thread at her cheek and the violet one beside it: the tracing had mixed them
    r,j=near(rows,0,189.6,538.); g=part(rows[r][1],slice(0,j+1)); v=part(rows[r][1],slice(j+2,None)); s,i=near(rows,0,208.6,642.4); rest=part(rows[s][1],slice(i,None))
    g=join(g,new([(190.6,560.4,1.27,11.8),(194.2,584.2,1.25,11.6),(198.4,605.8,1.15,10.6),(204.,624.8,1.10,9.6)],[4.75,4.75,4.7,4.5],-1.,[(1.,.84,.42),(1.,.82,.38),(.98,.79,.34),(.97,.74,.40)],[(.74,.44,.10),(.74,.43,.08),(.72,.40,.08),(.66,.32,.16)]),rest)
    v=join(new([(200.2,563.4,1.20,10.4)],3.9,-1.,(.62,.32,.68),(.32,.08,.38)),v); rows[r]=(0,g); rows[s]=(0,v)
    drop(rows,0,[(201.2,608.3),(186.9,572.4)]); p,i=near(rows,0,208.1,626.1); S=rows[p][1]; S['x'][i],S['y'][i],S['w'][i]=211.2,629.,3.; S['up'][i]=(.62,.30,.62); S['lo'][i]=(.36,.10,.38)
    drop(rows,3,[(397.9,651.5),(425.,668.2),(445.6,685.2),(466.9,695.8)])                                              # tacks of the inner rows that lay across the outline
    drop(rows,0,[(734.8,1012.)])                                                                                       # lay across two row ends
    # two threads at her left temple that the tracing took for one, each from violet through a warm violet into gold and back
    GOLD=((1.,.80,.36),(.76,.45,.09)); WARM=((.82,.53,.78),(.40,.12,.42)); PLUM=((.62,.33,.68),(.30,.07,.38))
    def thread(P,w,c):
        P=np.array(P,float); t=np.gradient(P,axis=0); g=np.hypot(*np.diff(P,axis=0).T); l=np.r_[g[0],(g[1:]+g[:-1])/2,g[-1]]/2; a=np.unwrap(np.arctan2(t[:,1],t[:,0])); return new(np.stack([P[:,0],P[:,1],a,l],1),w,-1.,[q[0] for q in c],[q[1] for q in c])
    r,j=near(rows,0,198.,447.8); s,i=near(rows,0,215.,318.5); assert r==s
    A=thread([(194.8,431.4),(194.2,414.6),(194.6,398.),(196.2,381.6),(199.,365.),(203.,348.4),(208.,332.6)],[4.4,4.4,4.4,4.4,4.2,4.,4.],[PLUM,WARM,GOLD,GOLD,WARM,PLUM,PLUM]); rows[r]=(0,join(part(rows[r][1],slice(0,j+1)),A,part(rows[r][1],slice(i,None))))
    rows.append((0,thread([(217.8,480.),(213.2,464.8),(209.4,448.6),(206.6,431.),(204.8,412.2),(205.4,393.),(207.,375.8),(209.4,359.),(212.8,342.6),(217.,327.4)],[2.4,3.8,4.2,4.4,4.6,4.6,4.6,4.4,3.8,3.4],[PLUM,PLUM,PLUM,WARM,GOLD,GOLD,GOLD,GOLD,WARM,PLUM])))
