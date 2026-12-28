  function cottage() {
    land(190)
    for(const [x,y,s] of [[74,188,60],[104,189,86],[543,192,60],[483,193,113],[162,193,150],[512,191,148]])tree(x,y,s,x===162||x===512?.78:.4,x===162?-.12:.12)
    halo(300,110,224,145,mid,.09)
    for(let i=0;i<6;i++)bird(69+i*21,73-i*8+23*r(),(i===2?.76:.23+r()*.35)*(r()>.5?1:-1),.3+.67*r())
    for(let i=0;i<3;i++)bird(474+i*24,27+i*8+r()*18,.32+r()*.5,.64)
    // Plinth and the two faces, meeting below the near gutter.
    const dx=16/120,dy=-23/177
    function windowFrame(x,y,u,v,lit,door=false){
      const c=lit?gold:mid,k=lit?lamp:light
      box(x-3,y-3,u+6,v+6,ink,.7,1,ground)
      box(x-1.6,y-1.6,u+3.2,v+3.2,light,.85,.85)
      box(x,y,u,v,c,1)
      if(lit) halo(x+u/2,y+v/2,u*1.6,v*1.1,gold,.34)
      for(let i=2;i<v;i+=2){
        line(x+1,y+i,x+u-1,y+i,c,lit?1:.75,.32+.43*r())
      }
      for(let i=2;i<u-2;i+=u*.5){
        line(x+i,y+2,x+i,y+v-1,k,.82)
      }
      for(let i=1;i<(door?2:3);i++){
        const Y=y+i*v/3
        line(x+1,Y,x+u-1,Y,ground,2)
        line(x+1,Y-.5,x+u-1,Y-.5,k,.8)
      }
      if(door){
        box(x+3,y+v*.39,u-6,v*.58,mid,.9,1,wall)
        for(let i=6;i<u-4;i+=3)line(x+i,y+v*.42,x+i,y+v-3,mid,.58)
        oval(x+u-5,y+v*.7,1,1,k,1)
      }
      line(x-4,y+v+2,x+u+4,y+v+2,k,1.5)
      line(x-4,y-4,x+u+4,y-4,light,1.25)
      line(x-3,y-6,x+u+3,y-6,mid,.8)
    }
    function facade(u,front){
      box(0,0,u,108,mid,1,1,wall)
      if(front)path([[0,1],[60,-72],[120,1]],mid,.7,1,wall)
      for(let i=front?-68:0;i<108;i+=2.35){
        const d=Math.max(0,-i/72*60)
        line(d,i,u-d,i,front?light:mid,.58+r()*.44,(front?.5:.2)+.32*r())
        if(i>10&&r()>.5)line(0,i,6+r()*14,i,light,.65,.82)
      }
      for(let edge of [2,u-5]){
        for(let i=1;i<100;i+=5)box(edge,i,i%2?5:3,4,mid,.48,.8,ground)
      }
      for(let i of [1,4,47,50,94,97,104])line(-1,i,u+1,i,i%2?light:ink,i===1?2:1,.85)
      if(front) {
        windowFrame(50,-34,20,22,false)
        for(let x of [19,79]) {
          windowFrame(x,13,22,26,false)
          windowFrame(x,61,22,27,true)
        }
      } else {
        for(let x of [16,54,102,140]){
          windowFrame(x,13,19,26,false)
          if(x===16||x===140)windowFrame(x,61,19,27,true)
        }
        windowFrame(76,55,24,44,false,true)
        for(let j=0;j<4;j++)box(68-j*3,98+j*3,40+j*6,3,light,.69,.95,ground)
        path([[65,54],[88,42],[111,54],[65,54]],light,1.4,1,ground)
        for(let i=2;i<12;i+=2)line(65+2*i,54-i,111-2*i,54-i,mid,.95)
        for(let x of [66,109]){
          line(x,55,x,98,ground,5)
          line(x,55,x,98,light,1.8)
        }
      }
      line(1,2,1,106,light,1.2)
      line(u-1,2,u-1,106,mid,1.6)
    }
    at(161,91,1,()=>facade(120,true),dx)
    at(281,107,1,()=>facade(177,false),dy)
    // The new tiles follow the pitch of the roof. Ridges catch more of the light.
    path([[221,27],[401,4],[473,83],[281,109],[221,27]],mid,1,1,ground)
    for(let i=0;i<27;i++){
      let k=i/27,x=221+k*60,y=27+k*82,span=180+k*12
      line(x,y,x+span,y-span*.13,i%3===0?light:mid,1.1,.38+r()*.5)
      for(let j=i%2?4:0;j<span-4;j+=8){
        line(x+j,y-j*.13,x+j+2,y-j*.13+2.6,mid,.72,.74)
        if(r()>.44)line(x+j,y-j*.13,x+j+5,y-j*.13-.65,light,1,.6*r()+.16)
      }
    }
    for(let y of [0,2,5]) {
      path([[150,93+y],[221,19+y],[287,106+y],[471,82+y]],y===2?ink:light,y===2?2:1.55)
      line(221,19+y,402,3+y,light,y===0?1.5:.82)
    }
    path([[369,15],[369,43],[388,41],[388,13],[383,9],[364,11],[369,15]],mid,1,1,ground)
    for(let j=0;j<=9;j++) line(369,14+3*j,388,12+3*j,light,.88,.74)
    line(365,12,390,10,light,2.4)
    for(let x of [15,102])at(281+x,79+dy*x,1,()=>{
      path([[-1,-6],[0,-25],[14,-41],[40,-44],[58,-14],[31,-9],[31,2],[0,2]],mid,.8,1,wall)
      for(let i=1;i<11;i++)line(14+i*1.65,-41+3*i,40+i*1.65,-44+3*i,mid,.95)
      path([[-4,-22],[14,-42],[34,-22],[60,-26]],light,1.5)
      windowFrame(8,-18,14,18,false)
    },dy)
    for(const [x,y] of [[47,198],[138,204],[458,204],[545,195]])grass(x,y,97,130,15)
    for(let j=0;j<29;j++){
      const x=369+(j-14)*1.9+r()*12,y=207+r()*22
      line(x,y,x+24*r(),y+.8,r()<.25?light:mid,.86,.75)
    }
    for(let side of [-1,1]){
      const x=side<0?294:447,y=side<0?215:201
      at(x,y,side,()=>{
        for(let i=0;i<12;i++){
          let height=17+r()*5
          line(i*15,0,i*15,-height,ground,6)
          line(i*15,0,i*15,-height,mid,1.35)
          line(i*15-2,0,i*15-2,-height,light,.7)
        }
        for(let i of [-4,-13])line(0,i,169,i,mid,1.2)
      },side*-.068)
    }
    grass(283,220,170,120,14)
    halo(234,177,108,31,gold,.09)
    halo(350,48,155,48,mid,.09)
  }
