# by day: the ends of the rows of the mask that the tracing left out, where they run into the outer edge, read off the drawing by hand
import json, numpy as np
D=json.load(open('work/stitches-day-clean.json')); o=np.array([575,520.]); l=np.array([325,540.])
R={100:[(785,345),(822,305),(850,262)],101:[(775,400),(815,350),(842,305)],102:[(765,436),(800,396)],104:[(742,512),(780,468),(812,425)],115:[(560,672),(620,642),(680,600),(722,560)],114:[(565,706),(610,678),(648,648)],119:[(440,796),(480,780),(520,756),(556,732)]}
L={103:[(420,545),(368,522),(330,494)],108:[(530,622),(482,598),(436,572)],109:[(560,664),(520,646)],117:[(662,704),(622,684)]}
for ids,off,z in ((R,o,5.),(L,l,4.5)):
    for i,q in ids.items():
        p=np.array(D[i]['p']); q=np.array(q,float)/z+off; a=np.hypot(*(p[0]-q[0])); b=np.hypot(*(p[-1]-q[0])); p=np.vstack([p,q]) if b<a else np.vstack([q[::-1],p]); print(i,D[i]['kind'],round(min(a,b),1)); D[i]['p']=np.round(p,2).tolist()
json.dump(D,open('work/stitches-day-clean.json','w'))
