// A January walk, remembered from the entry about the kiosk.
function walkingScene({pen,day,ink,mid,light,gold,lamp,ground,wall,r,path,line,oval,box,halo,at,bird,tree,grass,land}){
  land(167)
  for(const [x,h] of [[61,93],[108,125],[197,83],[409,103],[466,114],[558,114]])tree(x,169,h,.37,(r()-.5)*.8)
  for(let i=0;i<80;i++){
    const x=r()*640,y=154+r()*22
    line(x,y,x+12+44*r(),y,r()>.7?light:mid,.3+r()*.6,.2+r()*.34)
  }
  tree(149,190,195,.84,-.14)
  tree(590,180,185,.72,.23)
  for(let i=0;i<6;i++)bird(240+i*24,20+r()*25,.3+r()*.43,.5+r()*.5)
  for(let i=0;i<4;i++)bird(426+i*19,62-i*10+(r()-.5)*12,.34+r()*.4,.66)
  grass(85,184,100,100,19);grass(160,189,90,90,19);grass(575,179,80,100,11)
  // lit kiosk, panels and shelves of folded papers
  at(452,85,.93,()=>{
    box(0,0,92,98,mid,1,1,ground)
    path([[92,0],[114,13],[114,96],[92,98]],light,.9,1,ground)
    for(let i=0;i<36;i++){
      line(92,2.7*i,114,13+i*2.35,mid,.71)
      line(0,2.7*i,92,2.7*i,light,.66,.72)
    }
    path([[-10,1],[18,-13],[92,-13],[124,4],[119,12],[96,5],[-10,5]],light,1.3,1,wall)
    for(let j=1;j<=6;j++)line(18-4*j,-13+2.25*j,92+j*.68,-13+2.25*j,mid,.9)
    box(5,13,82,55,gold,1.3,1,wall)
    halo(47,37,77,64,gold,.46)
    for(let i=0;i<21;i++)line(6,15+i*2,86,15+i*2,gold,1.1,.68)
    box(10,21,24,44,lamp,.94)
    for(let x of [38,62])box(x,21,20,43,lamp,.8)
    path([[-5,12],[96,12],[94,21],[-9,21],[-5,12]],lamp,.9,1,ground)
    for(let j=1;j<10;j++)line(j*10,13,j*10-4,20,gold,6)
    for(let j=0;j<2;j++)for(let i=0;i<5;i++){
      let x=6+i*16,y=49+j*18+r()*4
      box(x,y,15,21,light,.93,1,wall)
      for(let m=1;m<6;m++)line(x+2,y+m*3,x+4+r()*8,y+m*3,m===1?lamp:mid,m===1?1.66:.8)
    }
    line(-5,88,96,88,light,2)
  })
  // snowy path turns back towards the viewer
  for(let i=0;i<39;i++){
    let p=[]
    for(let j=0;j<70;j++){
      const u=j/69
      p.push([541-i*1.1-u*440+Math.sin(u*6)*42+Math.cos(u*4)*i*.25,179+i*.25+u*(9+i*1.12)+Math.sin(u*6)*4])
    }
    path(p,r()>.75?light:mid,i%3?.45:1,.17+r()*.41)
  }
  // figures in profile, in horizontal strokes. Clip each stroke to its contour.
  function hatch(points,c=mid,spacing=2,alpha=.87){
    pen.save()
    pen.beginPath()
    let last=points.at(-1),first=points[0]
    pen.moveTo((last[0]+first[0])/2,(last[1]+first[1])/2)
    for(let i=0;i<points.length;i++){
      const [x,y]=points[i],n=points[(i+1)%points.length]
      pen.quadraticCurveTo(x,y,(x+n[0])/2,(y+n[1])/2)
    }
    pen.closePath()
    pen.globalAlpha=1
    pen.fillStyle=wall;pen.fill()
    pen.strokeStyle=c;pen.lineWidth=1.28;pen.stroke()
    pen.clip()
    const ys=points.map(v=>v[1]),xs=points.map(v=>v[0])
    let left=Math.min(...xs),right=Math.max(...xs)
    for(let j=Math.min(...ys);j<Math.max(...ys);j+=spacing){
      const warp=2*Math.sin(j/8)
      path([[left,j],[left+(right-left)*.37,j+warp],[right,j-1]],c,.5+r()*.88,r()*.3+alpha-.3)
    }
    pen.restore()
  }
  function head(cap){
    hatch([[-10,10],[-12,0],[-8,-10],[0,-14],[10,-9],[11,-2],[15,2],[11,3],[11,9],[9,12],[6,12],[5,18],[-9,15]],light,1.72)
    if(cap) {
      hatch([[-12,3],[-14,-3],[-10,-12],[2,-16],[11,-13],[13,-7],[6,-4],[17,-3],[17,-2],[4,-2]],light)
      line(9,1,2,2,ground,1)
      line(9,1,11,2,ground,1.8)
      oval(5,2,3.8,2.4,light,.8)
      line(8,7,11,7,ground,.9)
      line(-10,-5,16,-3,light,1.9)
      oval(-3,4,2.1,3.3,mid,.77)
    }else{
      hatch([[-11,7],[-13,-3],[-10,-12],[-4,-15],[6,-13],[11,-9],[9,-4],[3,-4],[1,1],[-5,0],[-7,6]],mid,1.62)
    }
  }
  at(246,57,1,()=>{
    halo(0,55,72,93,mid,.13)
    // David, half a pace behind
    hatch([[-19,76],[4,76],[6,98],[-17,138],[-13,142],[-14,146],[-30,145],[-31,140],[-18,101]])
    hatch([[-11,73],[14,70],[25,98],[21,135],[31,140],[31,143],[12,143],[10,101],[-3,96]],light,2.1,.75)
    head(false)
    hatch([[-14,9],[7,10],[15,26],[18,57],[21,85],[-23,88],[-21,45],[-24,29]],light,2.35)
    hatch([[-12,18],[-18,25],[-15,47],[0,62],[12,59],[13,50],[-3,40],[-2,24]],mid,2.4)
    line(3,57,12,51,light,1.3)
    line(11,14,19,83,light,1.56)
    path([[-15,12],[2,21],[14,15]],light,1.4)
    line(-4,65,6,57,mid,1.3)
    path([[-20,80],[0,83],[18,80]],light,1)
    line(-27,144,-14,145,light,1.6)
    line(13,143,30,143,light,1.6)
    oval(8,0,1.8,.8,ground,1)
  })
  at(321,77,1,()=>{
    halo(0,48,80,81,mid,.14)
    // Karel's rollator
    for(const [x,y] of [[18,124],[67,125],[7,119],[53,120]]){
      oval(x,y,6,6,light,1.8,1,ground)
      oval(x,y,3,3,mid,.85)
    }
    for(let x of [0,12]){
      path([[20+x,51],[30+x,51],[34+x,66],[53+x,119]],light,2)
      line(31+x,60,7+x,119,light,1.56)
      line(18+x,94,44+x,94,mid,2)
    }
    hatch([[31,76],[61,77],[59,98],[40,97]],mid)
    line(30,75,66,76,light,2)
    hatch([[-23,65],[-9,65],[-7,92],[-33,125],[-23,127],[-25,130],[-46,129],[-46,123],[-29,95]],mid)
    hatch([[-21,72],[0,69],[10,86],[1,124],[10,129],[9,132],[-13,132],[-14,126],[-8,89],[-23,86]],light,2.15,.82)
    head(true)
    hatch([[-12,10],[3,12],[8,24],[4,42],[4,80],[-37,82],[-30,35],[-23,19]],light,2)
    hatch([[-7,18],[-14,22],[-13,39],[-5,52],[29,56],[35,52],[26,47],[4,39],[3,25]],light,1.84)
    hatch([[-15,9],[-6,14],[7,15],[9,27],[2,31],[-6,19],[-20,15]],gold,1.47)
    path([[-15,13],[-29,19],[-39,14],[-48,18],[-33,18],[-26,23],[-16,16]],gold,.95,.9,gold)
    line(-11,21,5,23,lamp,1.3)
    line(-5,58,2,54,mid,1.7)
    line(-32,79,0,77,light,1.3)
    line(30,52,39,52,lamp,3.1)
    line(38,52,39,55,gold,2)
    halo(27,52,23,16,gold,.19)
    line(-13,131,7,132,light,1.5)
  })
  for(let i=0;i<110;i++){
    const x=170+r()*192,y=203+r()*11
    line(x,y,x+r()*38,y,mid,.47,.47)
  }
}
