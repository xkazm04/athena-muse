# the lower right corner of the mask by night, read off the drawing by hand: the tracing joined the wrong rows there
import json, numpy as np
D=json.load(open('work/stitches-clean.json')); keep=[]
for r in D:
    p=np.array(r['p']); foot=p[np.argmin(np.abs(p[:,0]-584))]
    if r['kind']=='mask' and p[:,0].min()>578 and 630<foot[1]<727 and not (p[:,0].min()<590 and foot[1]>728): 
        if not (p[:,1].min()<545): continue
        p=p[p[:,1]<668] if p[np.argmin(p[:,0]),1]>655 else p; r=dict(r,p=p.tolist())
    keep.append(r)
H=[[(135,85),(220,74),(290,73),(370,70),(450,70),(520,70),(590,62),(650,45),(720,18),(790,-14),(850,-50)],[(135,135),(190,130),(250,125),(325,118),(410,118),(482,104)],[(138,174),(215,172),(275,168),(335,162),(400,160),(440,155),(500,135),(565,125),(620,110),(680,92),(735,72),(790,44),(838,10)],
[(138,226),(200,215),(280,208),(365,205),(450,195),(525,185),(595,170),(655,150),(710,130),(765,96)],[(138,281),(195,268),(245,265),(325,257),(405,250),(475,242),(535,232),(590,218),(640,200),(692,170)],[(138,336),(190,322),(245,318),(310,315),(375,310),(460,297),(530,280),(582,262),(632,238)],[(138,392),(200,380),(250,378),(310,363),(370,352),(408,346)],[(138,443),(190,428),(240,415),(272,408)],[(138,493),(195,475),(240,455),(285,425),(350,405),(410,375),(465,345),(518,318)]]
for h in H: q=np.array(h,float)/5+[560,620]; q=np.stack([np.interp(np.linspace(0,1,60),np.linspace(0,1,len(q)),q[:,k]) for k in (0,1)],1); keep.append(dict(id=0,p=np.round(q,2).tolist(),kind='mask',v=60))
# the outer edge runs through to the right
json.dump([dict(r,id=i) for i,r in enumerate(keep)],open('work/stitches-clean.json','w')); print(len(D),'->',len(keep)); print([(np.array(r['p'])[0].round().tolist(),np.array(r['p'])[-1].round().tolist()) for r in keep if r['kind']=='mask' and np.array(r['p'])[:,0].min()>578 and np.array(r['p'])[:,1].max()>640])
