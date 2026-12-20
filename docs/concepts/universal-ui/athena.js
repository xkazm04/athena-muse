"use strict";

const $ = selector => document.querySelector(selector);
const escapeText = text => String(text).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const symbols = {
  left:"M15 5l-7 7 7 7",right:"M9 5l7 7-7 7",down:"M5 9l7 7 7-7",
  up:"M12 20V4m-7 7 7-7 7 7",arrow:"M4 12h16m-7-7 7 7-7 7",
  check:"M4 12l5 5L20 6",x:"M5 5l14 14M5 19 19 5",plus:"M12 5v14M5 12h14",
  expand:"M14 4h6v6m0-6-7 7m-3 9H4v-6m0 6 7-7",download:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  art:"M3 5h18v14H3zM3 16l6-6 7 7m-2-2 3-3 4 4M16 8h.1",
  code:"M7 6l-5 6 5 6m10-12 5 6-5 6M14 4l-4 16",
  scan:"M3 8V4h5m8 0h5v4m0 8v4h-5m-8 0H3v-4m-2-4h22M8 8h8M8 16h6",
  team:"M4 20v-1a6 6 0 0 1 12 0v1M6.5 7a3.5 3.5 0 1 1 7 0 3.5 3.5 0 1 1-7 0M17 5a3 3 0 0 1 0 6m1 3q4 1 3 6",
  home:"M2 11l10-9 10 9m-17-2v12h5v-6h4v6h5V9",
  cloud:"M7 18H6a5 5 0 1 1-.2-10A7 7 0 0 1 19 10a4 4 0 0 1 1 7m-10 0 3 3 5-6",
  tune:"M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0m7 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0",
  focus:"M4 5h16v14H4z",gallery:"M3 5h4v14H3zm7 0h4v14h-4zm7 0h4v14h-4z",
  star:"M12 2C11 9 9 11 2 12c7 1 9 3 10 10 1-7 3-9 10-10-7-1-9-3-10-10Z",
  clock:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  layers:"M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  mail:"M3 5h18v14H3zM3 6l9 7 9-7",
  pen:"M14 5l5 5M3 21l5-1L21 7l-4-4L4 16z",
  pin:"M12 22S4.5 14 4.5 9a7.5 7.5 0 1 1 15 0c0 5-7.5 13-7.5 13zm0-10a3 3 0 1 0 0-6 3 3 0 1 0 0 6",
  restore:"M4 11a8 8 0 1 1 2 7M4 5v6h6",
  chart:"M4 19V9m6 10V4m6 15V8m5 11H2",
  search:"M16 16l6 6m-4-12a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  tag:"M4 4h8l9 9-8 8-9-9zm4 4h.3"
};
const icon = name => `<svg class="svg" aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[name]}"/></svg>`;
const jewel = `<svg aria-hidden="true" viewBox="-20 -20 40 40" class="jewel">${
  Array.from({length:24},(_,i)=>`<ellipse rx="6.4" ry="15.8" fill="none" stroke="currentColor" stroke-width=".93" transform="rotate(${i*15}) translate(0 -3)"/>`).join("")}</svg>`;
function button(action,label,cls="btn",attrs=""){
  return `<button type="button" class="${cls}" data-action="${action}" ${attrs}>${label}</button>`;
}
const ib = (action,glyph,label,cls="icon")=>button(action,icon(glyph),cls,`title="${label}" aria-label="${label}"`);
const pressed = active => `aria-pressed="${active}"`;
const primary = (action,label,glyph="arrow",attrs="")=>button(action,label+icon(glyph),"btn primary",attrs);
const asset=file=>globalThis.athenaImages?.[file]??`assets/${file}.webp`;
const money = v => new Intl.NumberFormat("cs-CZ").format(v)+" Kč";
const pad = n => String(n).padStart(2,"0");
const projects=[
  {id:"art",name:"Eldervale",twin:"Art director",glyph:"art",title:"The Last Guardian",
    ask:"Show three guardian concepts for my game",verbs:/guardian|eldervale|video ?game|\bart\b|game|artwork|character|asset|concept|boss|sunforged|tideborn|grovekeeper/,
    tools:"Image generator → asset store",tree:"Art → Compare → Portraits + verdict",task:"Art briefs",example:"Focus on the ice guardian"},
  {id:"release",name:"Relay",twin:"Release lead",glyph:"code",title:"Production readiness",
    ask:"Show the software release timeline",verbs:/relay|release|milestone|deploy|sprint|production|checklist|software project|timeline|blocker|readiness|roadmap/,
    tools:"Repository MCP → test reports",tree:"Release → Progress curve + checklist",task:"Release reviews",example:"Show release blockers"},
  {id:"ocr",name:"Papertrail",twin:"Lab partner",glyph:"scan",title:"Receipt recognition",
    ask:"Test three OCR methods on this receipt",verbs:/ocr|receipt|papertrail|scan|tesseract|paddle|extract|recognition/,
    tools:"OCR workers → labeled receipt",tree:"Benchmark → Source + field comparison",task:"Field extractions",example:"Show OCR errors"},
  {id:"hiring",name:"Forma",twin:"Hiring partner",glyph:"team",title:"Engineering applicants",
    ask:"Compare five software engineering applicants",verbs:/forma\b|hiring|job|recruit|applicant|application|candidate|interview|résumé|resume|email|draft a reply|engineer/,
    tools:"Application exports → draft mailbox",tree:"People → Pair comparison + draft",task:"Evidence summaries",example:"Draft an interview email"},
  {id:"home",name:"Vinohrady",twin:"Listing editor",glyph:"home",title:"Apartment listing",
    ask:"Prepare my apartment listing in Prague",verbs:/apartment|property|vinohrady|listing|sell|real estate|prague|kitchen|living room|comparable|flat|valuation|photo/,
    tools:"Photo editor → local listing fixtures",tree:"Property → Gallery + pricing sheet",task:"Listing descriptions",example:"Compare apartment prices"}
];
const models=["OpenAI","Claude","Local","New model"];
const efforts=["Fast","Balanced","Deep"];
const copyDefault="Tall windows light up this two-bedroom home with oak parquet, a balcony and a renovated kitchen in Vinohrady.";
const stages=[
  {title:"Foundation",date:"03 Nov",items:["Build on a clean machine","Validate account access","Check migrations"]},
  {title:"Core flows",date:"17 Nov",items:["Test the sign-up flow","Verify offline edits","Exercise sync recovery"]},
  {title:"Hardening",date:"04 Dec",items:["Audit dependencies","Load-test concurrent edits","Rehearse backup recovery"]},
  {title:"Launch",date:"11 Dec",items:["Verify alerts on staging","Test rollback procedure","Review release sign-off"]}
];
const STORAGE="athena.universal.v1";
function initial(){
  return {
    version:1,project:0,models:[0,1,2,1,0],efforts:[2,2,0,1,1],
    art:1,winner:-1,feedback:["","",""],stage:2,checks:Array.from({length:12},(_,i)=>i<8),
    plan:"",method:2,preferred:-1,pair:[0,1],recipient:0,drafts:Array(5).fill(""),
    photo:0,clean:true,description:copyDefault,sites:[true,true,false],package:false
  };
}
// Import only bounded fixture decisions. No capability, credential, tool URL or code is portable.
function parseSnapshot(json){
  const v=JSON.parse(json),sample=initial();
  if(!v||v.version!==1)throw Error();
  const valid=(x,base,limit)=>Array.isArray(base)?
    Array.isArray(x)&&base.length===x.length&&base.every((b,i)=>valid(x[i],b,limit)):
    typeof base==="string"?typeof x==="string"&&x.length<=limit:
    typeof base==="boolean"?typeof x==="boolean":
    Number.isInteger(x)&&x>=(base===-1?-1:0)&&x<=limit;
  const limits={project:4,models:3,efforts:2,art:2,winner:2,feedback:400,stage:3,plan:800,
    method:2,preferred:2,pair:4,recipient:4,drafts:1600,photo:1,description:500};
  for(const key of Object.keys(sample)){
    if(!valid(v[key],sample[key],limits[key]??1))throw Error();
    sample[key]=v[key];
  }
  if(sample.pair[0]===sample.pair[1]||!sample.pair.includes(sample.recipient))throw Error();
  return sample;
}
let state=initial(),saved=true;
try{const raw=localStorage.getItem(STORAGE);if(raw)state=parseSnapshot(raw)}catch{saved=false}
let focus=false,errorsOnly=false,bench=false,sync=false,toastTimer,dialogFocus,renderKey=0;
const modal=$("#modal"),main=$("#canvas"),getProject=()=>projects[state.project];
const save=()=>{try{localStorage.setItem(STORAGE,JSON.stringify(state));saved=true}catch{saved=false}};
function notice(message){
  const t=$("#toast");t.textContent=message;t.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},3800);
}
function show(title,html,wide=false){
  if(!modal.open)dialogFocus=document.activeElement;
  modal.className=wide?"wide":"";
  modal.innerHTML=`<div class="split dialogTitle"><h2 id="modalHeading">${title}</h2>${ib("close","x","Close")}</div>${html}`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
  (modal.querySelector("[autofocus]")||modal.querySelector("button")).focus({preventScroll:true});
}
function close(){if(modal.open)modal.close()}
modal.addEventListener("close",()=>{if(!modal.open&&dialogFocus?.isConnected)dialogFocus.focus({preventScroll:true})});
modal.addEventListener("click",e=>{if(e.target===modal&&e.clientX!==0){
  const b=modal.getBoundingClientRect();
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();
}});
function head(title,subtitle,more=""){
  return `<div class="lead split"><div><h1 id="heading">${title}</h1><p>${subtitle}</p></div>${more}</div>`
}
function decision(note,buttons){
  return `<div class="decision split"><div class="opinion">${icon("star")}<div>${note}</div></div><div class="line actions">${buttons}</div></div>`;
}
function render(changed=false){
  const active=document.activeElement?.dataset.action;
  const p=getProject(),i=state.project;
  document.title=`${p.title} · Athena`;
  document.body.dataset.case=p.id;
  $("#space").innerHTML=`${p.name}<span class="twin">${p.twin}</span>${icon("down")}`;
  $("#position").innerHTML=`${pad(i+1)}<span>/ 05</span>`;
  $("#engine").innerHTML=`<span>${models[state.models[i]]}</span><small>${efforts[state.efforts[i]]}</small>${icon("down")}`;
  $("#devices").classList.toggle("linked",sync);
  main.innerHTML=[artView,releaseView,ocrView,hiringView,homeView][i]();
  if(changed){
    document.body.dataset.enter=String(++renderKey%2);
    window.scrollTo(0,0);
  }else if(active){
    Array.from(main.querySelectorAll("button")).find(el=>el.dataset.action===active)?.focus({preventScroll:true});
  }
  save();
}
function navigate(index){
  close();$("#toast").hidden=true;
  state.project=(index+projects.length)%projects.length;
  const id=getProject().id;
  if(location.hash!=="#"+id)location.hash=id;
  render(true);
}
function fromHash(){
  const target=projects.findIndex(p=>"#"+p.id===location.hash);
  if(target>=0&&state.project!==target){close();state.project=target;render(true)}
}
function projectList(){
  show("Switch context",`<div class="options">${projects.map((p,i)=>
    button("nav:"+i,`${icon(p.glyph)}<span><b>${p.title}</b><small>${p.name} · ${p.twin}</small></span>${i===state.project?icon("check"):pad(i+1)}`,"choice",pressed(i===state.project))
  ).join("")}</div><p class="hint">Use ← and → or type a request. Each project keeps its own decisions and model.</p>`);
}


const art=[
  {file:"grove",name:"Grovekeeper",tone:"Moss & ivory",note:"The antlers frame the clearing. I’d use this guardian for a slower reveal."},
  {file:"ember",name:"Sunforged",tone:"Bronze & ember",note:"The halo makes Sunforged easy to spot, even at a distance."},
  {file:"tide",name:"Tideborn",tone:"Glacial crystal",note:"The blue ice puts the traveler’s red cloak in sharp contrast."}
];
function artView(){
  const item=art[state.art],kept=state.winner===state.art;
  const switcher=`<div class="seg">${button("gallery",icon("gallery")+"Gallery","",pressed(!focus))}${button("focus",icon("focus")+"Focus","",pressed(focus))}</div>`;
  const gallery=art.map((v,i)=>`<figure class="painting ${i===state.art?"picked":""}">
    <button class="pick" data-action="pick:${i}" ${pressed(i===state.art)} aria-label="Select ${v.name}">
      <img src="${asset(v.file)}" alt="${v.tone} guardian towering over a traveler" draggable="false">
      <span class="letter">${"ABC"[i]}</span><span class="radio">${icon("check")}</span>
      <span class="artName">${v.name}<small>${v.tone}${state.winner===i?" · Kept":""}</small></span>
    </button>${ib("full:"+i,"expand","Inspect "+v.name,"icon magnify")}
  </figure>`).join("");
  return head("The Last Guardian","I made three concepts for the valley gate. Which one should we keep?",switcher)+
    (focus?`<div class="work focus"><div class="largeArt">
      <img src="${asset(item.file)}" alt="${item.name}">${ib("full:"+state.art,"expand","Full image","icon magnify")}</div>
      <div class="focusInfo"><h2>${item.name}</h2><p>${item.tone}</p>
      <div class="thumbs">${art.map((v,i)=>button("pick:"+i,`<img src="${asset(v.file)}" alt="${v.name}">`,"thumb",pressed(state.art===i))).join("")}</div>
      <label class="noteLabel" for="feedback">Direction for the next pass</label><textarea id="feedback" maxlength="400" placeholder="Keep the silhouette, soften the light…" rows="3">${escapeText(state.feedback[state.art])}</textarea>
      </div></div>`:`<div class="work gallery">${gallery}</div>`)+
    decision(kept?`<b>${item.name} kept.</b> Saved to this project’s art direction.`:item.note,
      kept?button("unkeep","Undo","btn plain")+`<a class="btn primary" download="${item.name}.webp" href="${asset(item.file)}">Download ${icon("download")}</a>`:
        button("refine",icon("pen")+"Give feedback","btn plain")+primary("keep","Keep "+item.name,"check"));
}
function artFull(index){
  const v=art[index];
  show(v.name,`<img src="${asset(v.file)}" alt="${v.tone}" class="full">
    <div class="dialogFoot">${ib("full:"+((index+2)%3),"left","Previous concept")}${ib("full:"+((index+1)%3),"right","Next concept")}
    ${primary("choose:"+index,"Select "+v.name,"check")}</div>`);
}

function releaseGraph(percent){
  const y=220-percent*1.72;
  return `<svg class="graph" viewBox="0 0 600 260" role="img" aria-label="Simulated release checks over time, now ${percent} percent. Dotted line is the goal." preserveAspectRatio="none">
    <defs>
      <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".38"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient>
      <pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="currentColor" opacity=".27"/></pattern>
      <path id="curve" d="M6 218 C58 218 42 195 92 195 S143 174 180 170 S214 175 260 155 S314 117 360 119 S397 ${y} 424 ${y}"/>
    </defs>
    <rect x="0" y="12" width="600" height="235" fill="url(#grid)"/>
    ${[6,150,290,424,592].map(x=>`<path d="M${x} 12V249" stroke="currentColor" stroke-opacity=".15"/>`).join("")}
    <path d="M6 218 C58 218 42 195 92 195 S143 174 180 170 S214 175 260 155 S314 117 360 119 S397 ${y} 424 ${y}V249H6Z" fill="url(#wash)"/>
    <use href="#curve" fill="none" stroke="currentColor" stroke-width="3"/>
    <path d="M424 ${y}C492 ${y} 521 48 592 48" stroke-dasharray="6 6" fill="none" stroke="currentColor" stroke-width="2" opacity=".68"/>
    <circle cx="592" cy="48" r="5" stroke="currentColor" stroke-width="2" fill="var(--base)"/>
    <circle cx="424" cy="${y}" r="16" fill="currentColor" opacity=".2"/><circle cx="424" cy="${y}" r="7" stroke="var(--base)" fill="currentColor" stroke-width="3"/>
  </svg>`;
}
const openItems=()=>stages.flatMap(g=>g.items).filter((_,i)=>!state.checks[i]);
function releaseView(){
  const done=state.checks.filter(Boolean).length,pct=Math.round(done/12*100),j=state.stage;
  const stage=stages[j],rem=12-done;
  return head("Production readiness","Relay for desktop · Release 1.0",button("blockers",icon("layers")+"Review remaining","btn pale"))+
    `<div class="work development">
      <div class="chart">
        <div class="split"><div><div class="numeric">${pct}<span>%</span></div><p>${done} of 12 checks complete</p></div>
        <div class="due"><small>Launch target</small><b>11 Dec</b></div></div>
        ${releaseGraph(pct)}
        <div class="ticks"><span>03 Nov</span><span>10 Nov</span><span>17 Nov</span><span>Today</span><span>11 Dec</span></div>
      </div>
      <div class="milestones">${stages.map((s,i)=>{
        const count=state.checks.slice(i*3,i*3+3).filter(Boolean).length;
        return `<div class="milestone ${i===j?"open":""}">
          ${button("stage:"+i,`<span class="node ${count===3?"ready":""}">${count===3?icon("check"):pad(i+1)}</span><b>${s.title}</b><small>${s.date}</small><span class="count">${count}/3</span>${icon("down")}`,"track",`aria-expanded="${i===j}"`)}
          ${i===j?`<div class="tasks">${stage.items.map((item,k)=>`<label><input type="checkbox" data-index="${j*3+k}" ${state.checks[j*3+k]?"checked":""}><span>${item}</span></label>`).join("")}</div>`:""}
        </div>`;
      }).join("")}</div>
    </div>`+decision(rem?`<b>${rem} open.</b> Next, ${escapeText(openItems()[0].toLowerCase())}.`:"All checks complete. A release still needs owner sign-off.",
      (state.plan?button("savedPlan","Saved plan","btn plain"):"")+primary("sprint",rem?"Plan next sprint":"Review release"));
}
function sprint(review=false){
  const list=openItems();
  show(review?"Remaining checks":list.length?"Next sprint":"Release review",`<p>${list.length?
    "Work through these checks in order. Verify each result before checking it off.":"All 12 simulated checks passed. Ask the owner for release approval."}</p>
    <div class="options">${list.map((task,i)=>button("gotoTask:"+stages.flatMap(s=>s.items).indexOf(task),
      `${pad(i+1)}<b>${task}</b>${icon("right")}`,"choice")).join("")}</div>
    <div class="dialogFoot">${review?primary("sprint",list.length?"Plan next sprint":"Review release"):primary("savePlan","Save plan","check")}</div>
    <small>Local simulation · No tickets created or software deployed.</small>`);
}
const truth=["Orbital","08 Nov 26","R-0836","€42.00","€8.40","€50.40"];
const fields=["Merchant","Date","Receipt ID","Subtotal","Tax","Total"];
const methods=[
  {name:"Tesseract",type:"Local OCR",ms:180,values:["Orbita1","08 Nov 26","R-O836","€42.00","€8.40","€50.40"]},
  {name:"Vision",type:"Multimodal",ms:980,values:["Orbital","08 Nov 26","R-0836","€42.00","€8.40","€50.48"]},
  {name:"PaddleOCR",type:"+ validation",ms:420,values:truth}
];
const matches=m=>m.values.filter((value,i)=>value===truth[i]).length;
function receipt(){
  return `<div class="scanArea">
    <div class="receipt"><div class="shop">❖ Orbital</div><small>Coffee &amp; supplies</small>
    <div class="rule"></div><div class="split">08 Nov 26<span>R-0836</span></div>
    <div class="rule"></div><div class="split">2 × Coffee<span>€12.00</span></div><div class="split">House beans<span>€30.00</span></div>
    <div class="rule"></div><div class="split">Subtotal<span>€42.00</span></div>
    <div class="split">Tax<span>€8.40</span></div>
    <div class="rule"></div><div class="split sum">TOTAL<span>€50.40</span></div>
    <div class="barcode"></div></div>
    <i class="laser"></i></div>`;
}
function ocrView(){
  const m=methods[state.method],accepted=state.preferred===state.method;
  return head("Receipt recognition","One labeled receipt · Six fields · Simulated results",
    `<div class="seg">${button("allFields","All fields","",pressed(!errorsOnly))}${button("errors","Differences","",pressed(errorsOnly))}</div>`)+
    `<div class="work lab">${receipt()}<div class="results">
      <div class="ocrRow method"><span>Method</span>${methods.map((v,i)=>button("method:"+i,`<i class="radio">${icon("check")}</i><b>${v.name}</b><small>${v.type}</small>`,"",pressed(i===state.method))).join("")}</div>
      ${fields.map((field,k)=>errorsOnly&&methods.every(v=>v.values[k]===truth[k])?"":`<div class="ocrRow"><span>${field}</span>
        ${methods.map((v,i)=>`<span ${v.values[k]!==truth[k]?`aria-label="Mismatch, read ${v.values[k]} instead of ${truth[k]}" title="Expected ${truth[k]}"`:""} class="${v.values[k]!==truth[k]?"wrong":""} ${i===state.method?"chosen":""}">${v.values[k]}</span>`).join("")}</div>`).join("")}
      <div class="ocrRow score"><span>Exact matches</span>${methods.map(v=>`<b>${matches(v)} / 6<small>${v.ms} ms</small></b>`).join("")}</div>
    </div></div>`+decision(accepted?`<b>${m.name} saved.</b> Selected for this project’s receipts.`:
    [`<b>Fastest read.</b> Check the merchant and receipt ID.`,`<b>Total mismatch.</b> Vision read €50.48 instead of €50.40.`,`<b>All six fields match.</b> I’d test more receipts before using this for a batch.`][state.method],
    (accepted?button("unmethod","Clear choice","btn plain"):"")+primary(accepted?"bench":"prefer",accepted?"Benchmark models":"Use "+m.name,accepted?"chart":"check"));
}


const applicants=[
  ["Alex Chen","API ownership","Led a Go billing API","Added contract tests","Ran incident reviews","retry handling"],
  ["Sam Rivera","Data systems","Moved queues to Kafka","Built a replay suite","Owned on-call rotation","message replay"],
  ["Jo Ellis","Developer tools","Designed a Python SDK","Added CI smoke tests","No example submitted","SDK versioning"],
  ["Nico Patel","Infrastructure","Scaled a job scheduler","Simulated failovers","Wrote recovery guides","failover design"],
  ["Drew Kim","Product backend","Shipped a search API","No example submitted","Added tracing alerts","search latency"]
];
function avatar(i){
  return `<span class="avatar a${i}" aria-hidden="true">${applicants[i][0].split(" ").map(w=>w[0]).join("")}</span>`;
}
function hiringView(){
  const [a,b]=state.pair;
  const name=applicants[state.recipient][0].split(" ")[0];
  return head("Engineering applicants","Backend engineer · Five fictional applications",button("criteria",icon("tune")+"Role criteria","btn pale"))+
    `<div class="work hiring">
      <div class="pool">${applicants.map(([full,specialism],i)=>button("person:"+i,
      `${avatar(i)}<span><b>${full}</b><small>${specialism}</small></span><i>${i===a?"A":i===b?"B":icon("plus")}</i>`,"person",pressed(state.pair.includes(i)))).join("")}</div>
      <div class="matrix">
        <div class="evidence compareHead"><span>Evidence</span>${state.pair.map((p,i)=>button("slot:"+i,
          `<small>${i===0?"A":"B"}</small> ${applicants[p][0]}${icon("down")}`,"",`aria-label="Choose applicant ${"AB"[i]}, ${applicants[p][0]}"`)).join("")}</div>
        ${["Backend work","Testing","Operations","Ask about"].map((k,i)=>`<div class="evidence"><span>${k}</span><div>${applicants[a][i+2]}</div><div>${applicants[b][i+2]}</div></div>`).join("")}
        <div class="evidence selectReply"><span>Draft to</span>${state.pair.map(p=>button("recipient:"+p,`<i class="radio">${icon("check")}</i>${applicants[p][0].split(" ")[0]}`,"",pressed(p===state.recipient))).join("")}</div>
      </div>
    </div>`+
    decision(`I’d ask ${name} for a concrete example of ${applicants[state.recipient][5]}.`,primary("draft",state.drafts[state.recipient]?"Review draft":"Draft reply to "+name,"mail"));
}
function draft(){
  const i=state.recipient,[full,,,,,topic]=applicants[i];
  const body=state.drafts[i]||`Hi ${full.split(" ")[0]},\n\nThank you for applying for the backend engineer role at Forma. Could you share a short example of how you approached ${topic}, what trade-off you made, and how you checked the result?\n\nA few sentences are enough. Please leave out confidential details.\n\nBest,\nForma Engineering`;
  show("Suggested reply",`<div class="line mailTo">${avatar(i)}<div><b>${full}</b><small>${full.split(" ")[0].toLowerCase()}@example.test</small></div></div>
    <p>Backend engineer · A follow-up question</p>
    <textarea id="draft" rows="10" maxlength="1600" aria-label="Message to ${full}">${escapeText(body)}</textarea>
    <small>Fictional recipient · Local draft only. No email will be sent.</small>
    <div class="dialogFoot">${button("close","Cancel","btn plain")}${primary("saveDraft","Save draft","check")}</div>`);
}
const listings=[
  ["Korunní",66,155000],["Slezská",69,160000],["Mánesova",70,165000]
];
const sqm=68, medianRate=listings.map(l=>l[2]).sort((a,b)=>a-b)[1],price=sqm*medianRate;
const portals=["Sreality.cz","Bezrealitky.cz","Reality.iDNES.cz"];
const rooms=["Living room","Kitchen"];
function homeView(){
  const i=state.photo,room=i?"dining":"living";
  return head("Vinohrady, Prague","Apartment for sale · Simulated listing",button("editListing",icon("pen")+"Edit listing","btn pale"))+
  `<div class="work property">
    <figure class="photos">
      <img src="${asset(room+(state.clean?"":"Raw"))}" alt="${state.clean?"Decluttered":"Original"} ${rooms[i]} fixture">
      <div class="seg">${button("before","Original","",pressed(!state.clean))}${button("after","Cleaned","",pressed(state.clean))}</div>
      <figcaption class="split"><span>${rooms[i]} <small>0${i+1} / 02</small></span>
        <span class="line">${ib("room","left","Previous room")}${ib("room","right","Next room")}</span>
      </figcaption>
    </figure>
    <article class="propertyInfo">
      <div class="caps">Suggested asking price</div>
      <h2>${money(price)}</h2>
      ${button("comps",money(medianRate)+"/m² · 3 local comparisons "+icon("right"),"text")}
      <div class="specs"><span>${sqm} m²</span><span>3+kk</span><span>Floor 3</span><span>Balcony</span></div>
      <p>${escapeText(state.description)}</p>
      ${button("portals",icon("layers")+"Listing sites · "+state.sites.filter(Boolean).length+" selected"+icon("down"),"text placements")}
    </article>
  </div>`+decision(state.package?"Your listing draft is saved. Nothing has been posted.":"I used fictional nearby prices. Verify the photos and price before listing.",
    primary("portals",state.package?"Review package":"Prepare listing"));
}
function showComps(){
  show("Local comparisons",`<p>Fictional asking prices for renovated 3+kk apartments with a balcony in Prague’s Vinohrady district.</p>
    <div class="comparables">${listings.map(([street,area,rate])=>`<div><b>${street}</b><span>${area} m²</span><span>${money(area*rate)}</span><small>${money(rate)}/m²</small></div>`).join("")}</div>
    <p>Median rate ${money(medianRate)}/m² × ${sqm} m²</p><h3>${money(price)}</h3>
    <small>Illustrative arithmetic only. No live market data or appraisal. Condition, exact location and fees would need review.</small>
    <div class="dialogFoot">${primary("close","Done","check")}</div>`);
}
function showSites(){
  show("Prepare listing",`<p>Choose places to consider. This saves a local draft with the description, price and both cleaned photo examples.</p>
    <div class="siteList">${portals.map((name,i)=>`<label><input type="checkbox" class="site" ${state.sites[i]?"checked":""}>${name}</label>`).join("")}</div>
    <small>Simulated · No accounts connected. Verify the original photos against the edits, along with site terms and fees.</small>
    <div class="dialogFoot">${button("close","Cancel","btn plain")}${primary("saveSites","Save package","check")}</div>`);
}


let selectedModel=0,effort=1;
function modelPanel(compare=false,init=false){
  const i=state.project,p=getProject();
  if(init){selectedModel=state.models[i];effort=state.efforts[i]}
  bench=compare;
  const score=k=>6+(k+i*2)%4+(effort===2?1:0);
  const fastest=models.findIndex((_,k)=>score(k)>=9);
  const testRow=(m,k)=>{
    // A repeatable set of UI fixtures, never a measured model ranking.
    const hits=score(k);
    const seconds=((k+3)*.51+effort*.83+i*.15).toFixed(1);
    return button("modelChoice:"+k,`<b>${m}</b><span>${hits}/10</span><span>${seconds} s</span><i class="radio">${icon("check")}</i>`,"testRow",pressed(selectedModel===k));
  };
  show(compare?"Replay benchmark":"Project model",`<p>${p.name} · ${p.task} · Planning model</p>
    <div class="field"><label for="modelSelect">Engine</label>
      <select id="modelSelect">${models.map((m,k)=>`<option value="${k}" ${k===selectedModel?"selected":""}>${m}${k===state.models[i]?" · Current":""}</option>`).join("")}</select></div>
    <div class="field"><span>Effort</span><div class="seg">${efforts.map((m,k)=>button("effort:"+k,m,"",pressed(effort===k))).join("")}</div></div>
    ${compare?`<div class="testRow cols"><span>Model</span><span>Passes</span><span>Avg. time</span><span></span></div>
      ${models.map(testRow).join("")}
      <small><b>${models[fastest]}</b> is the fastest to pass at least 9 of 10 checks. Simulated ${p.task.toLowerCase()} only. No live model was tested.</small>`:
      `<div class="newModel">${icon("chart")}<div><b>Try a new model</b><p>Replay 10 saved examples before switching.</p></div>${button("bench","Compare","btn pale")}</div>
      <small>Simulation only. This preference belongs to ${p.name}. It changes no permissions or specialist tools.</small>`}
    <details><summary>How this view was chosen</summary><p>${p.twin} · ${p.tools}</p><p>${p.tree}</p><small>Example route · Scope first, then tool access, input type and saved layout. Only the five sample projects are available.</small></details>
    <div class="dialogFoot">${button("close","Cancel","btn plain")}${primary("saveModel","Set for "+p.name,"check")}</div>`);
}
function devices(){
  show("Devices & sync",`<p>${saved?"Decisions and model preferences are saved in this browser.":"This browser only keeps the demo in memory."} Take a snapshot to move between copies of the prototype.</p>
    <div class="device split"><div><b>Google Drive</b><small>Simulated · No account connection</small></div>
    ${button("sync",sync?"Preview on":"Preview sync","btn pale",pressed(sync))}</div>
    ${sync?`<div class="demoSync"><b>Desktop → Drive → Laptop</b><p>Five project states ready. A conflict would ask which copy to keep. This preview does not transfer files.</p></div>`:""}
    <div class="dialogFoot">${button("import","Import file","btn pale")}${primary("download","Export snapshot","download")}</div>
    <small>Plain JSON contains demo decisions, edited text, feedback and model settings. Keep private information out of this simulation.</small>
    <div class="resetLine">${button("reset",icon("restore")+"Reset simulations","text")}</div>`);
}
function exportSnapshot(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="athena-decisions.json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
let pending;
$("#import").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";
  if(!file)return;
  try{
    if(file.size>100000)throw Error();
    pending=parseSnapshot(await file.text());
    show("Restore decisions?",`<p>This snapshot will replace all five local project simulations, including your edits.</p><div class="dialogFoot">${button("close","Cancel","btn plain")}${primary("restore","Replace demo data")}</div>`);
  }catch{show("Cannot import",`<p>Select a valid Athena demo snapshot under 100 KB. Your current decisions are unchanged.</p>`)}
};
function commands(unknown=false){
  const p=getProject();
  const suggestions=[p.example,...projects.filter(k=>k!==p).map(k=>k.ask),"Benchmark a new model","Preview device sync"];
  show(unknown?"Try a sample request":"Ask Athena",`<p>${unknown?"I couldn’t match that request. ":""}This offline prototype recognizes these workflows.</p>
    <div class="options">${suggestions.map(q=>button("say:"+q,q+icon("arrow"),"choice")).join("")}</div>
    <small>Ctrl K opens requests. Arrow keys move between projects.</small>`);
}
function route(text){
  const q=text.toLowerCase().trim();
  if(!q)return commands();
  const people=applicants.map(([name],index)=>({index,at:q.indexOf(name.split(" ")[0].toLowerCase())}))
    .filter(p=>p.at>=0).sort((a,b)=>a.at-b.at).map(p=>p.index);
  const matches=people.length&&/compare|draft|applicant|email|reply/.test(q)?[projects[3]]:projects.filter(p=>p.verbs.test(q));
  const target=matches.length===1?matches[0]:matches.find(p=>p===getProject())||matches[0];
  const known=target||/model|benchmark|sync|drive|device|cloud|switch|context|project|twin/.test(q);
  if(!known)return commands(true);
  close();
  if(target)navigate(projects.indexOf(target));
  if(/benchmark|compare model|new model/.test(q)&&!(target?.id==="ocr"&&/receipt|ocr/.test(q)))return modelPanel(true,true);
  if(/model|effort/.test(q)&&!target)return modelPanel(false,true);
  if(/device|drive|cloud|sync/.test(q)&&!target)return devices();
  if(!target)return projectList();
  switch(target.id){
    case "art":{
      const k=[/grove|forest|moss/,/fire|sunforged|bronze/,/ice|tideborn|glac/].findIndex(r=>r.test(q));
      if(k>=0)state.art=k;
      focus=/focus|expand|detail|closer/.test(q);
      break;
    }
    case "release":if(/block|remain/.test(q))return sprint(true);if(/sprint/.test(q))return sprint();break;
    case "ocr":errorsOnly=/error|differ|mismatch/.test(q);break;
    case "hiring":
      if(people.length){
        state.pair=[people[0],people[1]??state.pair.find(n=>n!==people[0])];
        state.recipient=people[0];render();
      }
      if(/draft|email|reply/.test(q))return draft();
      break;
    case "home":
      if(/compar|price|valuation/.test(q))return showComps();
      if(/kitchen|living room/.test(q))state.photo=Number(q.includes("kitchen"));
      if(/original|clean/.test(q))state.clean=q.includes("clean");
      if(/site|portal/.test(q))return showSites();
  }
  render();
}
$("#composer").onsubmit=e=>{e.preventDefault();const input=$("#request");const q=input.value;input.value="";input.blur();route(q)};
document.addEventListener("keydown",e=>{
  if(modal.open)return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();commands();return}
  if(e.target.matches("input,textarea,select")||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
    e.preventDefault();navigate(state.project+(e.key==="ArrowRight"?1:-1));
  }else if(e.key==="/"){e.preventDefault();$("#request").focus()}
});
document.addEventListener("change",e=>{
  const el=e.target;
  if(el.matches("[data-index]")){state.checks[+el.dataset.index]=el.checked;state.plan="";render();$(`[data-index="${el.dataset.index}"]`).focus({preventScroll:true})}
  if(el.id==="modelSelect"){selectedModel=+el.value;if(bench)modelPanel(true)}
});
document.addEventListener("input",e=>{
  if(e.target.id==="feedback"){state.feedback[state.art]=e.target.value;save()}
});
function update(message=""){
  close();render();if(message)notice(message);
}
function editPair(slot){
  show("Compare applicant "+("AB"[slot]),`<div class="options">${applicants.map(([full,skill],k)=>
    button("replace:"+slot+"-"+k,avatar(k)+`<span><b>${full}</b><small>${skill}</small></span>`+(state.pair[slot]===k?icon("check"):icon("right")),"choice")
  ).join("")}</div>`);
}
function replace(slot,index){
  if(state.pair[1-slot]===index)state.pair.reverse();
  else state.pair[slot]=index;
  state.recipient=index;update();
}
document.addEventListener("click",e=>{
  const el=e.target.closest("[data-action]");
  if(!el)return;
  const [action,value]=el.dataset.action.split(":"),k=+value;
  switch(action){
    case "switch":return projectList();
    case "next":return navigate(state.project+1);
    case "prev":return navigate(state.project-1);
    case "nav":return navigate(k);
    case "close":return close();
    case "commands":return commands();
    case "say":return route(value);
    case "devices":return devices();
    case "sync":sync=!sync;$("#devices").classList.toggle("linked",sync);return devices();
    case "download":return exportSnapshot();
    case "import":return $("#import").click();
    case "reset":return show("Reset all five demos?",`<p>This clears your local selections, model settings and edits.</p><div class="dialogFoot">${button("close","Cancel","btn plain")}${primary("clear","Reset","restore")}</div>`);
    case "restore":case "clear":
      state=action==="restore"?pending:initial();pending=null;sync=focus=errorsOnly=false;return navigate(state.project);
    case "model":return modelPanel(false,true);
    case "bench":return modelPanel(true,!modal.open);
    case "modelChoice":selectedModel=k;return modelPanel(bench);
    case "effort":effort=k;return modelPanel(bench);
    case "saveModel":
      state.models[state.project]=selectedModel;state.efforts[state.project]=effort;
      return update(models[selectedModel]+" · "+efforts[effort]+" saved for "+getProject().name);
    case "focus":case "gallery":case "refine":
      focus=action!=="gallery";render();if(action==="refine")$("#feedback").focus();return;
    case "pick":case "choose":state.art=k;return update();
    case "full":return artFull(k);
    case "keep":state.winner=state.art;return update();
    case "unkeep":state.winner=-1;return update();
    case "stage":state.stage=k;return update();
    case "gotoTask":state.stage=Math.floor(k/3);update();return $(`[data-index="${k}"]`).focus();
    case "blockers":return sprint(true);
    case "sprint":return sprint();
    case "savePlan":state.plan=openItems().join("\n")||"Request release approval.";return update("Plan saved to Relay");
    case "savedPlan":return show("Relay plan",`<p class="pre">${escapeText(state.plan)}</p>`);
    case "method":state.method=k;return update();
    case "errors":case "allFields":errorsOnly=action==="errors";return update();
    case "prefer":state.preferred=state.method;return update();
    case "unmethod":state.preferred=-1;return update();
    case "person":
      if(state.pair.includes(k)){state.recipient=k;return update()}
      return replace(1,k);
    case "slot":return editPair(k);
    case "replace":return replace(...value.split("-").map(Number));
    case "recipient":state.recipient=k;return update();
    case "criteria":return show("Role criteria",`<p>Compare submitted examples of backend delivery, automated tests and operating a service. Ask applicants to explain trade-offs using the same structured question.</p>
      <p>Click a name to compare it with A, or change either column from its heading. Select the recipient separately before drafting.</p>
      <small>Simulated evidence only. A missing example is unknown. A human reviewer decides who progresses.</small>`);
    case "draft":return draft();
    case "saveDraft":
      if(!$("#draft").value.trim())return $("#draft").focus();
      state.drafts[state.recipient]=$("#draft").value;return update("Saved locally · No email sent");
    case "room":state.photo=1-state.photo;return update();
    case "before":case "after":state.clean=action==="after";return update();
    case "comps":return showComps();
    case "editListing":return show("Listing description",`<textarea id="copy" aria-label="Listing description" maxlength="500" rows="7">${escapeText(state.description)}</textarea>
      <div class="dialogFoot">${button("close","Cancel","btn plain")}${primary("saveCopy","Save changes","check")}</div>`);
    case "saveCopy":
      if(!$("#copy").value.trim())return $("#copy").focus();
      state.description=$("#copy").value.trim();state.package=false;return update("Description updated");
    case "portals":return showSites();
    case "saveSites":{
      const sites=Array.from(document.querySelectorAll(".site"),box=>box.checked);
      if(!sites.some(Boolean)){modal.querySelector("small").textContent="Choose at least one potential listing site.";return}
      state.sites=sites;state.package=true;return update();
    }
  }
});
const compact=matchMedia("(max-width:480px)");
function promptHint(){$("#request").placeholder=compact.matches?"Ask Athena…":"Ask Athena or switch projects…"}
promptHint();compact.addEventListener("change",promptHint);
$("#athena").innerHTML=jewel+"Athena";
$("#suggest").innerHTML=icon("plus");
$("#go").innerHTML=icon("up");
$("#devices").innerHTML=icon("cloud");
$("[data-action=next]").innerHTML=icon("right");
$("[data-action=prev]").innerHTML=icon("left");
window.addEventListener("hashchange",fromHash);
fromHash();render();
