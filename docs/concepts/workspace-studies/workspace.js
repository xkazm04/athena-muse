"use strict";

const glyphs={relay:"code",art:"art",ocr:"scan",hiring:"team",home:"home"};
const state=Object.fromEntries(ids.map(key=>[key,{
  topic:"overview",question:false,level:0,seen:false,trail:[],pinned:null,model:0,effort:"Balanced",prompt:"",
  track:2,issue:4,done:tracks.map(t=>t.issues.map((_,j)=>j<t.n)),planned:false,
  style:1,shot:0,keep:-1,notes:Array(9).fill(""),
  doc:0,engine:1,field:6,prefer:-1,
  pair:[0,1],to:0,drafts:Array(5).fill(null),criterion:1,
  listing:0,radius:700,reno:false,zoom:1,exclude:[],clean:true,room:0,sites:[true,true,false],copy:copyHome
}]));
let id,mode,s,beat=5,paused=false,timer,toastTimer;
const flow=()=>mode==="flow";
const project=()=>projects[id];
const modal=$("#dialog");
const notify=msg=>{
  clearTimeout(toastTimer);
  $("#toast").hidden=false;
  $("#toast").textContent=msg;
  toastTimer=setTimeout(()=>$("#toast").hidden=true,3300);
};
// Restore only plain data produced by the prototype. Never restore commands or markup.
const persist=()=>{
  try{
    const {notes,keep,drafts,sites,copy,prefer,model,effort,done,planned,exclude}=s;
    localStorage.setItem("athena:studies:1:"+id,JSON.stringify({notes,keep,drafts,sites,copy,prefer,model,effort,done,planned,exclude}));
    return true;
  }catch{return false}
};
for(const key of ids){
  try{
    const saved=JSON.parse(localStorage.getItem("athena:studies:1:"+key));
    if(!saved)continue;
    const dest=state[key];
    const valid=(a,n,test)=>Array.isArray(a)&&a.length===n&&a.every(test);
    const bool=v=>typeof v==="boolean",str=v=>typeof v==="string";
    if(valid(saved.done,8,a=>valid(a,6,bool)))dest.done=saved.done;
    if(valid(saved.notes,9,str))dest.notes=saved.notes;
    if(valid(saved.drafts,5,v=>str(v)||v===null))dest.drafts=saved.drafts;
    if(valid(saved.sites,3,bool))dest.sites=saved.sites;
    if(str(saved.copy))dest.copy=saved.copy;
    if(Array.isArray(saved.exclude))dest.exclude=saved.exclude.filter(i=>Number.isInteger(i)&&listings[i]);
    if(["Balanced","Fast","Thorough"].includes(saved.effort))dest.effort=saved.effort;
    for(const [k,n] of [["keep",9],["prefer",3],["model",4]])if(Number.isInteger(saved[k])&&saved[k]>=-(k!=="model")&&saved[k]<n)dest[k]=saved[k];
    if(bool(saved.planned))dest.planned=saved.planned;
  }catch{}
}

function subject(){
  if(s.question)return questions[id];
  switch(id){
    case "relay":return ({block:"Blocking paths",plan:"Handoff plan",ticket:tracks[s.track].issues[s.issue].code})[s.topic]||tracks[s.track].name;
    case "art":return s.topic==="compare"?"Three vistas":styles[s.style][0]+" · "+shots[s.shot][0];
    case "ocr":return ["doc","transcript"].includes(s.topic)?scans[s.doc].name+" · "+fields[s.field]:engines[s.engine]+(s.topic==="issues"?" errors":"");
    case "hiring":return s.topic==="email"?"Reply to "+first(s.to):s.pair.map(first).join(" / ");
    case "home":return ({edit:"Listing draft",map:listings[s.listing].name,prices:"Nearby offers"})[s.topic]||"Owner brief";
  }
}
function snapshot(){
  const {topic,question,level,track,issue,style,shot,doc,engine,field,pair,to,criterion,listing,radius,reno,room,clean,zoom}=s;
  const details={
    relay:()=>s.topic==="ticket"?tracks[track].issues[issue].hours+" h · "+(s.done[track][issue]?"Verified":"Open"):s.topic==="plan"||s.topic==="block"?`${48-remaining()}/48 checks · ${tracks.filter((t,i)=>gated(i)).length} waiting`:`${relayCount(track)}/6 · ${tracks[track].owner}`,
    art:()=>s.keep<0?styles[style][2]:"Kept "+styles[Math.floor(s.keep/3)][0]+" "+shots[s.keep%3][0],
    ocr:()=>s.topic==="doc"||s.topic==="transcript"?engines[engine]+" · "+scans[doc].runs[engine].values[field]:`${score(engine)}/48 · ${avg(engine)} ms`,
    hiring:()=>s.topic==="email"?"Local draft":s.topic==="criterion"?competencies[criterion]:people[to].sample,
    home:()=>estimate()+" · "+valuation().n+" matches"
  };
  return {name:subject(),detail:s.question?["1 Apr","3 styles","6 totals","2 gaps","3 radii"][ids.indexOf(id)]:details[id](),cursor:{topic,question,level,track,issue,style,shot,doc,engine,field,pair:[...pair],to,criterion,listing,radius,reno,room,clean,zoom}};
}
function remember(){
  const last=s.trail.at(-1),v=snapshot();
  if(!last||JSON.stringify(last)!==JSON.stringify(v))s.trail.push(v);
}
function memory(){
  const pin=s.pinned,prev=s.trail.at(-1);
  const entry=(snap,action,glyph)=>b(action,icon(glyph)+`<span><b>${esc(snap.name)}</b> · ${esc(snap.detail)}</span>`,"memoryItem",`title="Return to ${esc(snap.name)} with current data"`);
  return `<div class="memory">${pin?entry(pin,"recallPin","hold")+ib("unpin","x","Remove pin"):ib("pinView","hold","Pin current finding")}
    ${prev&&prev!==pin?entry(prev,"recent","restore"):""}
    ${s.trail.length?`<label class="past">${icon("clock")}${s.trail.length}${icon("down")}<select aria-label="Previous findings" data-change="history"><option value="">Revisit a finding</option>${s.trail.map((v,k)=>`<option value="${k}">${k+1} · ${esc(v.name)} · ${esc(v.detail)}</option>`).reverse().join("")}</select></label>`:""}
    ${!pin&&!prev?'<span class="hint">Pin a finding to keep it through follow-ups</span>':""}</div>`;
}

// Compress the overview into a selectable strip when evidence needs its space.
function contextStrip(){
  if(!s.level||id==="relay"||id==="ocr"&&!["doc","transcript"].includes(s.topic))return "";
  const choice=(action,body,active)=>b(action,body,"contextChoice",pressed(active));
  const thumb=(file,label)=>`<img src="${asset(file)}" alt=""><span>${label}</span>`;
  const items={
    art:()=>styles.map(([name,file],i)=>choice("collection:"+i,thumb(file,name),i===s.style)),
    ocr:()=>engines.map((engine,i)=>choice("engine:"+i,`<span>${engine}<small>${score(i)}/48 · ${avg(i)} ms</small></span>`,i===s.engine)),
    hiring:()=>people.map((p,i)=>choice("person:"+i,avatar(i)+`<span>${first(i)}</span>`,s.pair.includes(i))),
    home:()=>[choice("photo:0",thumb("living","Living"),!s.room&&s.topic==="edit"),choice("photo:1",thumb("dining","Kitchen"),s.room&&s.topic==="edit"),
      choice("map",icon("map")+"Map",s.topic==="map"),choice("prices",icon("chart")+valuation().n+" matches",s.topic==="prices")]
  };
  return items[id]().join("");
}
function patchOverview(){
  const target=$("#context");
  const source=contextStrip();
  if(target.source===source)return;
  target.source=source;
  target.innerHTML=source;
}
function patchAnswer(){
  const parent=$(".sheet"),html=detailMarkup();
  parent.classList.toggle("review",s.question&&id==="art");
  if(parent.source===html)return;
  const stage=document.createElement("template");
  stage.innerHTML=html;
  const parts=[...stage.content.children];
  if(parent.children.length!==3||!parent.querySelector(".buttons"))parent.replaceChildren(...parts);
  else parts.forEach((part,index)=>{
    const old=parent.children[index];
    if(old.outerHTML!==part.outerHTML)old.replaceWith(part);
  });
  parent.source=html;
}

const currentLevel=()=>s.level;
function header(){
  const p=project(),level=currentLevel();
  document.body.dataset.mode=mode;
  document.body.dataset.project=id;
  $("#logo").innerHTML=jewel;
  $("#project").innerHTML=icon(glyphs[id])+p.name+icon("down");
  $("#model").innerHTML=icon("tune")+`<span>${providers[s.model]} · ${s.effort}</span>`;
  for(const name of ["flow","depth"]){
    const tab=$(`[data-go="${name}"]`);
    tab.innerHTML=icon(name==="flow"?"flow":"layers")+tab.dataset.go.replace(/^./,a=>a.toUpperCase());
    tab.setAttribute("aria-pressed",mode===name);
  }
  $("h1").textContent=flow()?p.title:level?subject():p.depth;
  $("#trail").innerHTML=level||s.question?
    b("root",icon("back")+(flow()?"Overview":p.depth),"text crumb")+
    (!flow()&&level>1?icon("right")+b("up",id==="relay"?tracks[s.track].name:id==="art"?styles[s.style][0]:s.pair.map(first).join(" / "),"text crumb"):"")+
    (flow()?icon("right")+`<span>${esc(subject())}</span>`:""):
    `<strong>${p.role}</strong><i></i><span>${p.source}</span>`;
  if(!flow())$("#control").innerHTML=`<div class="depthNav">${level?b("up",icon("left")+"Back","btn"):""}<span class="levels">${[0,1,2].slice(0,["home","ocr"].includes(id)?2:3).map(i=>`<i class="${i<=level?"lit":""}"></i>`).join("")}</span><b>Layer 0${level+1}</b></div>`;
  const more=flow()?b("probe",icon("flow")+questions[id],"suggest investigation"):"";
  $("#suggestions").innerHTML=more+p.prompts.map((t,i)=>b("prompt:"+i,icon("arrow")+t,"suggest")).join("");
  $("#ask [data-go]").innerHTML=icon("plus");
  $(".send").innerHTML=icon("up");
  document.title=`Athena · ${p.name} / ${flow()?"Flow":"Depth"}`;
}
function controls(){
  const steps=s.question?["Scope","Inputs","Evidence","Impact","Verdict"]:project().steps;
  if(!flow())return;
  $("#control").innerHTML=`<div class="playback">
    <span class="live">${beat<5?(paused?"Paused":steps[beat-1]):"Composed"} · ${beat}/5</span>
    <div class="ticks">${steps.map((t,i)=>`<i class="${i<beat?"lit":""}" title="${t}"></i>`).join("")}</div>
    ${beat===5?b("replay",icon("restore")+"Replay","btn"):ib("pause",paused?"play":"pause",paused?"Resume":"Pause")+ib("finish","fast","Show all")}</div>`;
}
function primaryMarkup(){
  switch(id){
    case "relay":return road();
    case "art":return s.topic==="compare"?strip():s.level===2?focusShot():s.level?negative():artWall();
    case "ocr":return s.topic==="doc"?scanImage():s.topic==="transcript"?extractTable():bench();
    case "hiring":return s.level?pairTable():matrix();
    case "home":return s.topic==="map"?mapView():s.topic==="prices"?pricing():photos();
  }
}
function detailMarkup(){
  if(s.question)return whatIf();
  return ({relay:relayPanel,art:artPanel,ocr:ocrPanel,hiring:hiringPanel,home:homePanel})[id](s.topic);
}
const arrivals={
  relay:["Twelve weekly checkpoints end on 18 March.","Platform and identity provide the upstream checks.","Sync and storage each gate a different part of the rollout.","Tracing which remaining checks can run in parallel."],
  art:["Comparing the silhouette against forest cover.","Checking the bronze outline in direct sun.","Aligning the three camera distances across treatments.","Matching materials and scale to the brief."],
  ocr:["Six labeled documents, eight fields per document.","The credit note loses three negative signs in Tesseract.","Vision misreads the total on the thermal slip.","PaddleOCR keeps two negative signs out of three."],
  hiring:["The role calls for backend delivery and operational experience.","Two applications describe payment or event replay.","Checking the work samples for test evidence.","Separating missing details from submitted examples."],
  home:["The owner’s brief lists 68 m² and a 5 m² balcony.","Two rooms each have an original and a cleaned view.","Twelve nearby asking prices are available.","Matching offers by distance, condition and exclusions."]
};
let tasks=[],queued=false;
function begin(){
  s.seen=false;
  beat=1;
  paused=false;
  tasks=[];
  $("#stage").innerHTML='<div class="layer flowLayer"><div class="canvas"><div id="context"></div><div class="visual"></div><div id="recall"></div></div><section class="sheet"></section></div>';
  $(".visual").innerHTML=primaryMarkup();
  if(id==="home"){
    const photo=$(".photos");
    // Reserve room for the image, its correction tools and the alternative room.
    [photo.querySelector("img"),photo.querySelector(".tabs"),photo.querySelector("figcaption")].forEach((el,k)=>el.dataset.step=k+2);
  }
  // Reserve the geometry once. Attach each group only as its result arrives.
  prepare(".visual");
  header();
  advance();
}
function prepare(region){
  for(const el of document.querySelectorAll(region+" [data-step]")){
    const content=document.createDocumentFragment();
    if(el.tagName==="IMG"){
      const holder=document.createElement("div");
      holder.className="photoSlot";
      el.replaceWith(holder);
      content.append(el);
      holder.classList.add("pending");
      tasks.push({el:holder,content,step:Number(el.dataset.step)});
      continue;
    }
    while(el.firstChild)content.append(el.firstChild);
    el.classList.add("pending");
    tasks.push({el,content,step:Number(el.dataset.step)});
  }
}
// The follow-up can be replaced without a late result overwriting a new decision.
function investigate(){
  if(!flow())return;
  if(beat<5&&!s.question){
    queued=true;
    $("#suggestions .investigation").textContent="Queued · "+questions[id];
    if(paused)action("pause");
    return;
  }
  clearTimeout(timer);
  if(!s.question)remember();
  s.question=true;
  paused=false;beat=1;tasks=[];
  header();
  $("#recall").innerHTML=memory();
  $(".sheet").source=null;
  $(".sheet").replaceChildren();
  patchAnswer();
  prepare(".sheet");
  advance();
}
function advance(){
  clearTimeout(timer);
  for(const job of tasks)if(job.step<=beat&&job.content.childNodes.length){
    job.el.append(job.content);
    job.el.classList.remove("pending");
    if(!job.el.matches(".tabs,figcaption"))job.el.classList.add("arrived");
  }
  controls();
  if(s.question){
    if(beat<5&&!paused)timer=setTimeout(()=>{beat++;advance()},580);
    return;
  }
  $("#stage").classList.toggle("running",beat<5);
  if(beat===5){
    s.seen=true;
    $(".visual").dates=JSON.stringify(s.done);
    $(".visual").source=primaryMarkup();
    $(".visual").querySelectorAll(".rail[data-action]").forEach((el,i)=>el.setAttribute("aria-pressed",s.track===i));
    tasks=[];
    $("#recall").innerHTML=memory();
    patchOverview();
    if(queued){queued=false;return investigate()}
    patchAnswer();
    return;
  }
  const findings=arrivals[id].slice(0,beat).map((text,k)=>`<div class="finding"><small>${pad(k+1)} / ${project().steps[k]}</small><p>${text}</p></div>`);
  const sheet=$(".sheet");
  if(sheet.classList.contains("override")){
    if(!paused)timer=setTimeout(()=>{beat++;advance()},850);
    return;
  }
  if(beat===1)sheet.innerHTML=`<div class="panelHead"><h2>${icon("flow")} Composing</h2></div><div class="panelBody streamBody"></div>`;
  $(".streamBody").insertAdjacentHTML("beforeend",findings.at(-1));
  if(!paused)timer=setTimeout(()=>{beat++;advance()},[0,800,850,900,950][beat]);
}
function finish(){
  if(beat===5)return;
  beat=5;
  advance();
}
function refresh(){
  header();
  const stage=$("#stage");
  if(!flow()){
    const render={relay:relayView,art:artView,ocr:ocrView,hiring:hiringView,home:homeView};
    stage.innerHTML=render[id](s.level);
    return;
  }
  controls();
  if(!$(".flowLayer"))stage.innerHTML='<div class="layer flowLayer"><div class="canvas"><div id="context"></div><div class="visual"></div><div id="recall"></div></div><section class="sheet"></section></div>';
  const main=$(".visual"),html=primaryMarkup();
  // Keep the overview mounted for adjacent questions, including the highlighted row.
  if(main.source!==html){
    if(id==="relay"&&main.querySelector(".road")&&main.dates===JSON.stringify(s.done)){
      main.querySelectorAll(".rail[data-action]").forEach((el,i)=>el.setAttribute("aria-pressed",s.track===i));
    }else {
      main.innerHTML=html;
      main.firstElementChild.classList.add("arrived");
    }
  }
  main.dates=JSON.stringify(s.done);
  main.source=html;
  $("#recall").innerHTML=memory();
  patchOverview();
  patchAnswer();
}
function openProject(key,style,replay=false){
  if(s)s.prompt=$("#prompt").value;
  clearTimeout(timer);
  tasks=[];beat=5;paused=false;queued=false;
  $("#stage").classList.remove("running");
  $("#stage").replaceChildren();
  id=key;mode=style;s=state[id];
  if(!flow()||replay)s.question=false;
  history.replaceState(null,"","#"+mode+"/"+id);
  $("#prompt").value=s.prompt;
  if(flow()&&(replay||!s.seen&&!s.level))begin();
  else refresh();
}
function route(){
  const [style,key]=(location.hash.slice(1)||document.body.dataset.entry||"").split("/");
  openProject(ids.includes(key)?key:"relay",style==="depth"?"depth":"flow");
}

function show(topic,level=1){s.topic=topic;s.level=level}
function chooseTrack(i){
  s.track=i;
  s.issue=Math.max(0,s.done[i].indexOf(false));
  show("track");
}
function chooseScan(i,j=s.engine){
  s.doc=i;s.engine=j;
  const d=scans[i],n=d.runs[j].values.findIndex((v,k)=>v!==d.truth[k]);
  s.field=n===-1?6:n;
  show("doc");
}
function choosePair(i,j){
  if(j!==undefined)s.pair=[i,j];
  else if(!s.pair.includes(i))s.pair=[s.to,i];
  s.to=i;
  show("compare");
}
function stepUp(){
  if(s.level<2)return show("overview",0);
  show({art:"style",relay:"track",hiring:"compare"}[id]);
}
const commands={
  relay:["block","sync","plan"],
  art:["vistas","shot:2","continuity"],
  ocr:["errors","speed","doc:1"],
  hiring:["alexSam","criterion:2","draft"],
  home:["map","prices","edit"]
};
function action(raw){
  const [a,value]=raw.split(":"),i=Number(value);
  if(a==="probe")return investigate();
  if(a==="prompt")return action(commands[id][i]);
  if(a==="pause"){
    paused=!paused;
    clearTimeout(timer);
    controls();
    if(!paused)timer=setTimeout(()=>{beat++;advance()},650);
    return;
  }
  if(a==="finish")return finish();
  if(a==="replay"){show("overview",0);return openProject(id,mode,true)}
  if(a==="close")return modal.close();
  if(a==="switch"){modal.close();return openProject(value,mode)}
  if(a==="model"||a==="effort"){
    if(a==="model")s.model=i;
    else s.effort=value;
    persist();header();return dialog("model");
  }
  if(a==="help"||a==="jump")return dialog(a);
  queued=false;
  if(s.question)finish();
  const related=beat<5&&id==="relay";
  if(!related&&beat<5){
    // Cancel unrevealed jobs if the question needs another main visual.
    clearTimeout(timer);
    tasks=[];beat=5;paused=false;s.seen=true;
    $("#stage").classList.remove("running");
  }
  const prior=s.trail.at(-1),start=snapshot();
  const saved=message=>notify(persist()?message:"Kept in this tab only");
  if(!["pinView","unpin"].includes(a))s.question=false;
  switch(a){
    case "gaps":choosePair(2,4);break;
    case "range":s.radius=i;s.zoom=1;show("map");break;
    case "pinView":s.pinned=start;break;
    case "unpin":s.pinned=null;break;
    case "recallPin":Object.assign(s,structuredClone(s.pinned.cursor));break;
    case "recent":Object.assign(s,structuredClone(prior.cursor));break;
    case "history":Object.assign(s,structuredClone(s.trail[i].cursor));break;
    case "dismiss":break;
    case "root":show("overview",0);break;
    case "up":stepUp();break;
    case "track":chooseTrack(i);break;
    case "block":case "plan":case "tasks":show(a);break;
    case "ticket":s.issue=i;show("ticket",2);break;
    case "sync":chooseTrack(2);show("tasks");break;
    case "resolve":{
      const deps=dependencies(s.track),checks=s.done[s.track];
      if(!checks[s.issue]&&deps.length){chooseTrack(deps[0]);break}
      checks[s.issue]=!checks[s.issue];
      s.planned=false;
      saved((checks[s.issue]?"Verified":"Reopened")+" · "+remaining()+" checks left");
      break;
    }
    case "savePlan":s.planned=true;saved("Handoff saved · No deployment");break;
    case "collection":s.style=i;break;
    case "style":s.style=i;s.shot=0;show("style");break;
    case "frame":s.style=i;show("compare");break;
    case "vistas":s.shot=1;show("compare");break;
    case "shot":s.shot=i;show("shot",2);break;
    case "notes":case "continuity":show(a,2);break;
    case "keep":s.keep=s.keep===s.style*3+s.shot?-1:s.style*3+s.shot;
      saved(s.keep===-1?"Pick removed":"Kept "+styles[s.style][0]+" · "+shots[s.shot][0]);break;
    case "run":chooseScan(...value.split("-").map(Number));break;
    case "doc":chooseScan(i);break;
    case "source":show("doc");break;
    case "field":s.field=i;break;
    case "engine":s.engine=i;if(!["issues","doc","transcript"].includes(s.topic))show("speed");break;
    case "speed":case "transcript":show(a);break;
    case "errors":show("issues");break;
    case "prefer":s.prefer=s.prefer===s.engine?-1:s.engine;saved(s.prefer===-1?"Verdict cleared":"Selected "+engines[s.engine]+" for this batch");break;
    case "compare":show("compare");break;
    case "person":choosePair(i);break;
    case "alexSam":choosePair(0,1);break;
    case "criterion":s.criterion=i;show("criterion",2);break;
    case "to":s.to=i;if(s.topic!=="email"&&s.topic!=="criterion")show("compare");break;
    case "draft":show("email",2);break;
    case "saveDraft":s.drafts[s.to]=$("[data-write=draft]").value;saved("Draft saved locally · Nothing sent");break;
    case "photo":s.room=i;show("overview",0);break;
    case "map":s.zoom=1;show("map");break;
    case "pin":s.listing=i;break;
    case "prices":show("prices");break;
    case "radius":s.radius=i;break;
    case "reno":s.reno=!s.reno;break;
    case "exclude":s.exclude=s.exclude.includes(s.listing)?s.exclude.filter(j=>j!==s.listing):[...s.exclude,s.listing];persist();break;
    case "zoom+":s.zoom=Math.min(3,s.zoom+.5);break;
    case "zoom-":s.zoom=Math.max(1,s.zoom-.5);break;
    case "living":case "kitchen":s.room=Number(a==="kitchen");break;
    case "original":case "clean":s.clean=a==="clean";break;
    case "edit":show("edit");break;
    case "saveListing":saved("Draft saved with "+s.sites.filter(Boolean).length+" sites · Nothing published");break;
    default:return;
  }
  if(flow()&&!["pinView","unpin","zoom+","zoom-","keep","prefer","saveDraft","savePlan","saveListing"].includes(a)){
    if(!prior||JSON.stringify(start)!==JSON.stringify(prior))s.trail.push(start);
  }
  if(related&&a!=="resolve"){
    // New requests own the answer lane immediately. The overview keeps streaming.
    header();
    $(".visual").querySelectorAll(".rail[data-action]").forEach((el,i)=>el.setAttribute("aria-pressed",s.track===i));
    $("#recall").innerHTML=memory();
    patchAnswer();
    $(".sheet").classList.add("override");
    return;
  }
  finish();
  refresh();
}
function dialog(type){
  let body,title;
  if(type==="jump"){
    title="Switch project";
    body=ids.map((k,i)=>b("switch:"+k,icon(glyphs[k])+`<span><b>${projects[k].name}</b><small>${projects[k].title}</small></span><kbd>${i+1}</kbd>`,"option",pressed(k===id))).join("");
  }else if(type==="model"){
    title=project().name+" · Routing";
    body=`<p>Simulated preferences. No model calls, data transfers or charges.</p>`+
      providers.map((t,i)=>b("model:"+i,t+(i===s.model?icon("check"):""),"option",pressed(i===s.model))).join("")+
      tabs(...["Fast","Balanced","Thorough"].map(e=>chip("effort:"+e,e,s.effort===e)));
  }else{
    title="Two ways to work";
    body=note("Flow · follow the work","Replay the five results. Ask while the roadmap fills, pin a finding, then return to it from the strip beneath the work.")+
      note("Depth · inspect the evidence","Open a row, image or map. Use the breadcrumb or Esc to move back. Switching designs keeps your current selection.")+
      note("Simulated on this device","Use the suggested requests, type a project name or press 1–5. Text matching is scripted. Decisions and drafts use browser storage when available. No messages, uploads or purchases.")+act("jump","Explore projects");
  }
  modal.innerHTML=flex(`<h2 id="modalName">${title}</h2>`,ib("close","x","Close"))+body;
  if(!modal.open)modal.showModal();
}
document.addEventListener("click",event=>{
  const button=event.target.closest("button");
  if(!button)return;
  const {go,action:verb}=button.dataset;
  if(go==="flow"||go==="depth"){if(mode!==go)openProject(id,go)}
  else if(go)dialog(go);
  else if(verb)action(verb);
});
document.addEventListener("input",({target})=>{
  const key=target.dataset.write;
  if(key==="draft")s.drafts[s.to]=target.value;
  if(key==="note")s.notes[s.style*3+s.shot]=target.value;
  if(key==="copy")s.copy=target.value;
  if(key==="note")persist();
});
document.addEventListener("change",({target})=>{
  const {change,site}=target.dataset;
  if(site!==undefined){s.sites[site]=target.checked;return}
  if(!change||target.value==="")return;
  const i=Number(target.value);
  if(change.startsWith("pair:")){
    const k=Number(change.slice(-1));
    if(flow())remember();
    if(s.pair.includes(i))s.pair.reverse();else s.pair[k]=i;
    s.to=i;
    refresh();
  }else action(change+":"+i);
});
document.addEventListener("keydown",event=>{
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"){
    event.preventDefault();return dialog("jump");
  }
  if(modal.open)return;
  if(event.key==="Escape"){
    if(event.target.matches("input,textarea,select"))return event.target.blur();
    if(s.question)action("dismiss");
    else if(s.level)action("up");
  }
  if(event.target.matches("input,textarea,select")||event.ctrlKey||event.altKey||event.metaKey)return;
  if(/^[1-5]$/.test(event.key))openProject(ids[Number(event.key)-1],mode);
  if(event.key==="/"){event.preventDefault();$("#prompt").focus()}
});
$("#ask").addEventListener("submit",event=>{
  event.preventDefault();
  const input=$("#prompt"),q=input.value.trim().toLowerCase();
  if(!q)return dialog("jump");
  input.value="";
  const key=ids.find(k=>q.includes(projects[k].name.toLowerCase()));
  if(key&&key!==id)openProject(key,mode);
  if(key&&q===projects[key].name.toLowerCase())return;
  if(flow()&&(questions[id].toLowerCase()===q||/what if|slip|delay/.test(q)&&id==="relay"||/silhouette/.test(q)&&id==="art"||/totals/.test(q)&&id==="ocr"||/gaps|missing/.test(q)&&id==="hiring"||/radius|sensitivity/.test(q)&&id==="home"))return investigate();
  const exact=project().prompts.findIndex(t=>q===t.toLowerCase());
  if(exact>=0)return action("prompt:"+exact);
  if(/overview|start over|go back/.test(q))return action("root");
  if(flow()&&/pin this|hold this/.test(q)){finish();return action("pinView")}
  const routes={
    relay:[[/block|depend|critical/,"block"],[/handoff|plan/,"plan"],[/check|ticket|test/,"tasks"]],
    art:[[/eye|detail/,"shot:2"],[/vista|compare|wide/,"vistas"],[/portrait/,"shot:0"],[/continuity|material/,"continuity"],[/feedback|note/,"notes"]],
    ocr:[[/fail|error|wrong|miss/,"errors"],[/speed|latency|fast|time/,"speed"],[/field|extract|transcript/,"transcript"]],
    hiring:[[/draft|reply|email/,"draft"],[/test/,"criterion:2"],[/compare|pair/,"compare"]],
    home:[[/map|nearby|local/,"map"],[/offer|price|comp/,"prices"],[/draft|edit|listing/,"edit"]]
  };
  const names={relay:[tracks.map(t=>t.name.split(" ")[0]),"track"],art:[styles.map(t=>t[0]),"style"],ocr:[scans.map(t=>t.name.split(" ")[0]),"doc"],hiring:[people.map((_,k)=>first(k)),"person"]};
  if(names[id]){
    const [labels,verb]=names[id];
    const found=labels.map((t,i)=>q.includes(t.toLowerCase())?i:-1).filter(i=>i>=0);
    if(found.length>1&&id==="hiring"){if(flow())remember();finish();choosePair(...found);return refresh()}
    if(found.length)return action(verb+":"+found[0]);
  }
  const route=routes[id].find(([re])=>re.test(q));
  if(route)return action(route[1]);
  if(!key)notify("Scripted demo · Try a suggestion or a project name");
});
window.addEventListener("hashchange",route);
route();
