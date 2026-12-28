# last hand on the rows: gold and violet are never one row; the few single stitches at the right stand as read off the drawing
import json, numpy as np, cv2, sys
from scipy.ndimage import gaussian_filter1d as g1
name=sys.argv[1]; day='day' in name; im=cv2.GaussianBlur(cv2.imread(f'pictures/{name}.png').astype(np.float32),(0,0),1.5); D=json.load(open(f'work/{name}-clean.json'))
poly=np.array([[333,374],[766,374],[768,500],[760,590],[725,655],[660,712],[590,745],[575,752],[560,745],[470,710],[400,660],[345,590],[330,500]],np.float32)
def res(p,step=2.): p=np.asarray(p,float); d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; s=np.linspace(0,d[-1],max(2,int(d[-1]/step)+1)); return np.stack([np.interp(s,d,p[:,0]),np.interp(s,d,p[:,1])],1)
out=[]
for r in D:
    p=res(r['p'])
    if r['kind']=='open' and p[:,0].min()>915: continue
    c=np.array([im[int(np.clip(round(y),0,1401)),int(np.clip(round(x),0,1121))] for x,y in p]); warm=(c[:,2]-c[:,0])/(c.max(1)+8); ins=np.array([cv2.pointPolygonTest(poly,(float(x),float(y)),True)>-3 for x,y in p]); g=(g1(np.where(ins,warm,-.3),6,mode='nearest')>.12)
    i=0
    while i<len(p):
        j=i
        while j<len(p) and g[j]==g[i]: j+=1
        q=p[i:j]; L=np.hypot(*np.diff(q,axis=0).T).sum() if len(q)>1 else 0; k=('brow' if q[:,1].max()<411 else 'mask') if g[i] else ('open' if r['kind']=='open' else 'veil')
        if L>(26 if k!='open' else 12): out.append(dict(p=np.round(q,2).tolist(),kind=k,v=r['v']))
        i=j
json.dump([dict(id=i,**r) for i,r in enumerate(out)],open(f'work/{name}-clean.json','w')); import collections; print(name,collections.Counter(r['kind'] for r in out))
