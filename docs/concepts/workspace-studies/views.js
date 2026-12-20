"use strict";

const $ = selector => document.querySelector(selector);
const escapeText = text => String(text).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const symbols = {
  flow:"M2 12c4-12 6 12 10 0s6 12 10 0M2 7c4-12 6 12 10 0s6 12 10 0M2 17c4-12 6 12 10 0s6 12 10 0",
  back:"M20 12H4m7-7-7 7 7 7",
  play:"M7 4v16l13-8z",pause:"M8 5v14m8-14v14",fast:"M4 5l8 7-8 7zm9 0 8 7-8 7z",
  flag:"M5 22V3h14l-3 5 3 5H5",
  hold:"M8 4h8m-7 0-1 7-3 3h14l-3-3-1-7m-3 10v7",
  map:"m2 5 7-3 7 3 6-3v17l-6 3-7-3-7 3zM9 2v17M16 5v17",
  minus:"M5 12h14",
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
const asset=file=>globalThis.athenaImages?.[file]??( /Wide|Detail/.test(file)?"assets/":"../universal-ui/assets/")+file+".webp";
const money = v => new Intl.NumberFormat("cs-CZ").format(v)+" Kč";
const pad = n => String(n).padStart(2,"0");

const b=button,esc=escapeText;
const flex=(a,b)=>`<div class="between">${a}${b}</div>`;
const tag=t=>`<span class="tag">${t}</span>`;
const kpi=(title,val)=>`<div class="kpi"><small>${title}</small><strong>${val}</strong></div>`;
const grid=(...rows)=>`<div class="stats">${rows.map(r=>kpi(...r)).join("")}</div>`;
const fact=(name,value)=>`<div class="fact"><small>${name}</small><span>${value}</span></div>`;
const row=(...items)=>`<div class="row">${items.join("")}</div>`;
const bar=(note,action)=>`<div class="bar">${row(icon("star"),`<span>${note}</span>`)}${action}</div>`;
const act=(action,title,ico="arrow")=>primary(action,title,ico);
const chip=(action,title,on=false)=>b(action,title,"chip",pressed(on));
const tabs=(...buttons)=>`<div class="tabs">${buttons.join("")}</div>`;
const layer=(left,right,cls="")=>`<div class="layer ${cls}"><div class="visual">${left}</div><section class="sheet">${right}</section></div>`;
const note=(title,body)=>`<article><h3>${title}</h3><p>${body}</p></article>`;
const panel=(title,sub,body,end="")=>`<div class="panelHead"><h2>${title}</h2><p>${sub}</p></div><div class="panelBody">${body}</div><div class="buttons">${end}</div>`;
const line=(key,label,value,active=false)=>b(key,`<span>${label}</span><b>${value}</b>${icon("right")}`,"linkrow",pressed(active));
const wave=(step,html)=>`<div class="reveal" data-step="${step}">${html}</div>`;
const pct=(n,total)=>Math.round(n/total*100)+"%";
const relayCount=i=>s.done[i].filter(Boolean).length;
const complete=i=>relayCount(i)===6;
function dependencies(i){
  const chain=[];
  for(const d of tracks[i].deps)if(!complete(d)||dependencies(d).length)chain.push(...dependencies(d),d);
  return [...new Set(chain)];
}
function dependencyLabel(i){
  const names=dependencies(i).map(d=>tracks[d].name);
  if(names.length<=2)return names.join(" · ");
  return `<span title="${names.join(", ")}">${names[0]} + ${names.length-1} more</span>`;
}
const gated=i=>dependencies(i).length>0;
const remaining=()=>48-s.done.flat().filter(Boolean).length;
function road(){
  const blocked=tracks.filter((t,i)=>gated(i)).length;
  const phases=[["Foundation",0,2],["Core services",2,4],["Clients",4,6],["Launch",6,8]];
  return `<div class="road">
    <div class="roadData"><span class="largeStat">${pct(48-remaining(),48)}</span>
      <span><b>${48-remaining()} of 48</b><small>Checks complete</small></span>
      <span><b>${blocked} streams</b><small>Waiting on upstream work</small></span>
      <span class="legend"><i></i>Complete<i></i>Open<i></i>Waiting</span></div>
    ${!flow()&&!s.level?`<div class="phases">${phases.map(([label,from,to])=>{
       const n=s.done.slice(from,to).flat().filter(Boolean).length;
       const next=from+Number(complete(from)&&!complete(from+1));
       return b("track:"+next,`<div><b>${label}</b><small>${n} / 12</small></div><div class="dots">${s.done.slice(from,to).flat().map(x=>`<i class="${x?"filled":""}"></i>`).join("")}</div>`,"phase");
     }).join("")}</div>`:""}
    <div class="gantt"><div class="rail axis"><span>Workstream</span><div class="weeks">${weeks.map((date,i)=>`<small>${i===0||i===5||i===9?date:date.slice(0,2)}</small>`).join("")}</div><span>Checks</span></div>
      ${tracks.map((t,i)=>{
        const n=relayCount(i),status=gated(i)?"wait":n===6?"done":"work";
        return wave(1+Math.floor(i/2),b("track:"+i,`<span class="stream"><i class="state ${status}"></i><b>${t.name}</b><small>${t.owner}</small></span>
          <div class="weeks"><div class="schedule ${status}" style="grid-column:${t.start}/${t.end+1}"><div style="width:${n/6*100}%"></div>
            <span>${status==="wait"?icon("clock"):n===6?icon("check"):""}</span></div></div>
          <span class="count">${n} / 6 ${icon("right")}</span>`,"rail",pressed(s.track===i)));
      }).join("")}
    </div>
    <div class="axisFoot">${icon("flag")}<span>12 weeks · 8 owners · Target 18 Mar</span>${b("block","Trace blockers "+icon("arrow"),"text")}</div>
  </div>`;
}
function tickets(i){
  const t=tracks[i];
  const links=[...t.deps.map(d=>chip("track:"+d,"← "+tracks[d].name)),...tracks.flatMap((v,k)=>v.deps.includes(i)?[chip("track:"+k,v.name+" →")]:[])];
  return `<div class="tickets">${flex(`<h2>${t.name}</h2>`,tag(`${relayCount(i)} / 6 verified`))}
    <p>${t.owner} · ${weeks[t.start-1]} – ${weeks[t.end-1]}</p>
    <div class="chain">${links.join("")}</div>
    <div class="jobs">${t.issues.map((v,k)=>b("ticket:"+k,`<i class="box ${s.done[i][k]?"ok":""}">${s.done[i][k]?icon("check"):""}</i><span class="mono">${v.code}</span><b>${v.title}</b><small>${v.hours} h</small>${icon("right")}`,"job",pressed(s.issue===k))).join("")}</div></div>`;
}
function relayPanel(kind){
  const i=s.track,t=tracks[i],n=relayCount(i),k=s.issue,v=t.issues[k],done=s.done[i][k];
  const deps=dependencies(i),down=tracks.filter((_,idx)=>dependencies(idx).includes(i));
  const hours=t.issues.reduce((total,j,index)=>total+(!s.done[i][index]?j.hours:0),0);
  if(kind==="block")return panel("Blocking paths","Each row lists the work still holding it up.",tracks.map((a,j)=>[a,j]).filter(([a,j])=>gated(j)).map(([a,j])=>line("track:"+j,a.name,dependencyLabel(j))).join("")||note("No pending dependencies","Review the outstanding checks before an owner signs off."),act("plan","Plan handoff"));
  if(kind==="plan")return panel("Handoff plan",`${remaining()} checks remain across the release.`,
    tracks.map((t,i)=>[t,i]).filter(([t,i])=>!complete(i)&&!gated(i)).map(([t,i])=>line("track:"+i,t.name,`${t.owner} · ${6-relayCount(i)} left`)).join("")||note("Ready for review","All checks are complete. No software is deployed."),act("savePlan",s.planned?"Plan saved":"Save plan","check"));
  if(kind==="ticket")return panel(v.code+" · "+v.title,t.name+" / "+t.owner,
    fact("Estimate",v.hours+" hours")+fact("Due by",weeks[v.due-1])+fact("Build",v.build)+
    note(done?"Verified in this scenario":t.gate,done?"This check contributes to the roadmap total. Reopen to repeat the verification.":t.evidence)+
    (deps.length?line("track:"+deps[0],"Depends on",tracks[deps[0]].name):""),
    (flow()?b("tasks","All checks","btn"):"")+act("resolve",done?"Reopen":deps.length?"Open dependency":"Mark verified",done?"restore":deps.length?"arrow":"check"));
  if(kind==="tasks")return panel(t.name,`${n} of 6 checked · ${t.owner}`,
    t.issues.map((v,j)=>line("ticket:"+j,v.title,s.done[i][j]?icon("check"):v.code)).join(""));
  return panel(t.name,`${t.owner} · ${weeks[t.start-1]} – ${weeks[t.end-1]}`,
    grid(["Open checks",6-n],["Estimate",hours+" h"],["Downstream",down.length])+
    note(n===6?"Checks complete":t.gate,n===6?"All six checks have been verified in this fixture.":t.evidence)+
    (deps.length?line("track:"+deps[0],"First dependency",tracks[deps[0]].name):
    down.length?line("track:"+tracks.indexOf(down[0]),"Holding up",down[0].name):fact("Unresolved dependencies","None")),
    flow()?act("tasks","Open checklist"):act("plan","Plan handoff"));
}
function relayView(level){
  if(!level)return `<div class="over">${road()}${bar(remaining()?`${remaining()} open checks. Inspect a lane to see what’s holding it up.`:"All checks complete. Owner sign-off still required.",act("plan","Plan handoff"))}</div>`;
  if(s.topic==="block"||s.topic==="plan")return layer(road(),relayPanel(s.topic),"watch");
  return layer(tickets(s.track),relayPanel(s.topic==="ticket"?"ticket":"track"));
}

const artFile=(i,j)=>styles[i][1]+shots[j][1];
function artWall(){
  return `<div class="artWall">${styles.map(([name,file,material],i)=>wave(i+1,b("style:"+i,`<img src="${asset(file)}" alt="">
    <span class="index">0${i+1}</span><span class="openMark">${icon("expand")}</span>
    <div class="artLabel"><small>${material}</small><h2>${name}</h2>
      <div class="minis">${shots.map((shot,k)=>`<img alt="${shot[0]}" src="${asset(artFile(i,k))}">`).join("")}<span>3 frames</span></div>
    </div>`,"style",pressed(s.style===i)))).join("")}</div>`;
}
function negative(i=s.style){
  return `<div class="contact"><div class="contactLead">${styles.map(([name],j)=>chip("style:"+j,name,i===j)).join("")}</div>
    <div class="images">${shots.map(([shot],j)=>b("shot:"+j,`<img src="${asset(artFile(i,j))}" alt="${styles[i][0]} – ${shot}"><span>${shot} ${icon("expand")}</span>`,"image",pressed(s.shot===j))).join("")}</div></div>`;
}
function strip(){
  return `<div class="strips">${styles.map(([name],i)=>b("frame:"+i,`<img src="${asset(artFile(i,s.shot))}" alt=""><span>${name}</span>`,"strip",pressed(s.style===i))).join("")}</div>`;
}
function focusShot(){
  const file=artFile(s.style,s.shot);
  return `<div class="focusArt"><img src="${asset(file)}" alt="${styles[s.style][0]} ${shots[s.shot][0]}">
    ${tabs(...shots.map(([n],k)=>chip("shot:"+k,n,s.shot===k)))}</div>`;
}
function artPanel(view){
  const i=s.style,j=s.shot,v=styles[i],shot=shots[j],id=i*3+j,keep=s.keep===id;
  return panel(v[0],`${shot[0]} · ${v[2]}`,
    `<div class="colors">${v[6].split(" ").map(c=>`<i style="background:${c}" title="${c}"></i>`).join("")}</div>`+
    fact("Use",shot[3])+fact("Format",shot[2]+" · "+(j?"1672 × 941":"1122 × 1402"))+
    (view==="notes"?`<label class="formLabel">Feedback on this frame<textarea data-write="note" maxlength="400" rows="3" placeholder="Direction for the next pass">${esc(s.notes[id])}</textarea></label>`:
    note(v[4],view==="continuity"?v[5]:shot[4])+
    (flow()?"":fact("Direction",v[3]))+
    (flow()?tabs(...shots.map(([n],k)=>chip("shot:"+k,n,j===k))):"")),
    b(view==="notes"?"shot:"+j:"notes",view==="notes"?"Done":"Add note","btn")+act("keep",keep?"Undo pick":"Keep frame",keep?"restore":"check"));
}
function artView(level){
  if(!level)return `<div class="over">${artWall()}${bar(s.keep<0?"Three treatments. Open a collection to compare its shots.":`Kept ${styles[Math.floor(s.keep/3)][0]} · ${shots[s.keep%3][0]}`,act("vistas","Compare vistas"))}</div>`;
  return layer(s.topic==="compare"?strip():level===1?negative():focusShot(),artPanel(s.topic),"cinema");
}


function score(j){
  return scans.reduce((a,x)=>a+x.runs[j].hits,0);
}
function avg(j){return Math.round(scans.reduce((a,x)=>a+x.runs[j].ms,0)/scans.length)}
const ocrCell=(doc,i,j)=>{
  const v=doc.runs[j];
  return wave(2+j,b("run:"+i+"-"+j,`<b>${v.hits}<small>/8</small></b><span class="meter" style="--pct:${pct(v.hits,8)}"></span><small>${v.ms} ms</small>`,"cell "+(v.hits===8?"pass":"miss"),pressed(i===s.doc&&j===s.engine)));
};
function bench(){
  return `<div class="bench">
    <div class="result header"><div>Source scan<small>8 fields each</small></div>${engines.map((engine,j)=>b("engine:"+j,`${engine}<small>${["Local OCR","Image model","OCR + rules"][j]}</small>`,"",pressed(j===s.engine))).join("")}</div>
    ${scans.map((d,i)=>`<div class="result">${wave(1,b("doc:"+i,`<span class="sheetIcon">${pad(i+1)}</span><span>${d.name}<small>${d.locale} · ${d.defect}</small></span>`,"docName",pressed(i===s.doc)))}${engines.map((_,j)=>ocrCell(d,i,j)).join("")}</div>`).join("")}
    <div class="result total"><span>Exact reads</span>${engines.map((_,j)=>wave(5,`<b>${score(j)}/48</b><small>${avg(j)} ms avg</small>`)).join("")}</div>
  </div>`;
}
function scanImage(){
  const i=s.doc,d=scans[i],n=s.field;
  const mark=["POINT OF SALE","RECHNUNG","JÍZDENKA","REFUND","COURSE","DOSTAWA"][i];
  return `<div class="scanView">
    <div class="paper paper${i}">
      <div class="docTag"><span>${mark}</span><b>${d.truth[0]}</b></div>
      ${fields.map((f,k)=>b("field:"+k,`<small>${f}</small><strong>${d.truth[k]}</strong>`,"paperLine",pressed(k===n))).join("")}
      <div class="barcode"></div>
    </div>
    ${fieldPicker()}
  </div>`;
}
const fieldPicker=()=>`<select aria-label="Source document" data-change="doc">${scans.map((d,k)=>`<option value="${k}" ${s.doc===k?"selected":""}>${pad(k+1)} · ${d.name} · ${d.defect}</option>`).join("")}</select>`;
function extractTable(){
  const d=scans[s.doc];
  return `<div class="transcript">
    <div class="extract"><span>Field</span>${engines.map((e,j)=>b("engine:"+j,e,"",pressed(s.engine===j))).join("")}</div>
    ${fields.map((f,k)=>b("field:"+k,`<span>${f}</span>${d.runs.map((r,j)=>`<span class="${r.values[k]!==d.truth[k]?"diff":""} ${s.engine===j?"col":""}">${r.values[k]}</span>`).join("")}`,"extract",pressed(s.field===k))).join("")}
    <div class="reading">Label · ${fields[s.field]} <b>${d.truth[s.field]}</b></div>
  </div>`;
}
function ocrPanel(topic){
  const j=s.engine,i=s.doc,d=scans[i],r=d.runs[j],n=s.field,chosen=s.prefer===j;
  if(topic==="doc")return panel(d.name,d.defect+" · "+d.locale,
    fact("Labeled "+fields[n],d.truth[n])+engines.map((name,k)=>line("engine:"+k,name,d.runs[k].values[n],k===j)).join("")+
    fact("Correct fields",r.hits+" / 8"),act("transcript","Show all fields"));
  if(topic==="transcript")return panel(d.name,d.defect+" · "+d.locale,
    fieldPicker()+fact("Labeled "+fields[n],d.truth[n])+fact(engines[j],r.values[n])+
    note(r.values[n]===d.truth[n]?"Exact match":"Mismatch","Selected read · "+r.hits+"/8 fields in "+r.ms+" ms"),
    b("source","Source image")+act("prefer",chosen?"Undo verdict":"Use "+engines[j]));
  if(topic==="issues")return panel("Extraction errors",engines[j]+" · "+(48-score(j))+" errors across 48 fields",
    scans.map((v,k)=>v.runs[j].hits<8?line("run:"+k+"-"+j,v.name,8-v.runs[j].hits+" wrong"):"").join(""),act("doc:"+i,"Inspect source"));
  return panel(engines[j],["Offline pass","Cloud image model","Local pass with validation"][j],
    grid(["Correct",score(j)+"/48"],["Mean time",avg(j)+" ms"])+
    note("Trade-off",["Fastest on this batch. The credit note lost three negative signs.","Most exact fields, but a total was misread on the thermal slip.","Faster than Vision. One missing minus sign turns a credit into a charge."][j])+
    line("errors","See mismatches",48-score(j)+" fields"),act("prefer",chosen?"Undo verdict":"Use "+engines[j],chosen?"restore":"check"));
}
function ocrView(level){
  if(!level)return `<div class="over">${bench()}${bar("Choose any result to inspect its source and all eight reads.",act("speed","Compare methods"))}</div>`;
  if(s.topic!=="doc"&&s.topic!=="transcript")return layer(bench(),ocrPanel(s.topic),"watch");
  const j=s.engine;
  return `<div class="over">${layer(scanImage(),extractTable(),"extracts")}${bar(engines[j]+" · "+scans[s.doc].runs[j].hits+"/8 fields match this scan",act("prefer",s.prefer===j?"Undo verdict":"Use "+engines[j],"check"))}</div>`;
}

const first=i=>people[i].name.split(" ")[0];
function avatar(i){return `<span class="avatar av${i}">${people[i].name.split(" ").map(w=>w[0]).join("")}</span>`}
function matrix(){
  return `<div class="matrix">
    <div class="matrixRow matrixHead"><strong>Applicant</strong>${competencies.slice(0,5).map(f=>`<span>${f}</span>`).join("")}</div>
    ${people.map((p,i)=>wave(i+1,b("person:"+i,`<strong>${avatar(i)}<span>${p.name}<small>${p.stack}</small></span></strong>
      ${p.facts.slice(0,5).map((f,k)=>`<span data-label="${competencies[k]}" class="${f==="Not described"?"missing":""}">${f}</span>`).join("")}`,"matrixRow",pressed(s.pair.includes(i))))).join("")}
  </div>`;
}
const pairControls=()=>s.pair.map((id,k)=>`<select data-change="pair:${k}" aria-label="Applicant ${k+1}">${people.map((p,j)=>`<option value="${j}" ${j===id?"selected":""}>${p.name}</option>`).join("")}</select>`);
function pairTable(){
  return `<div class="pair"><div class="pairRow"><small>Compare</small>${pairControls().join("")}</div>
  ${competencies.map((c,k)=>b("criterion:"+k,`<small>${c}</small>${s.pair.map(i=>`<span>${people[i].facts[k]}</span>`).join("")}`,"pairRow",pressed(s.criterion===k))).join("")}</div>`;
}
const emailBody=i=>s.drafts[i]??`Hi ${first(i)},\n\nThanks for applying for the backend role at Forma. Could you describe a decision you made about ${people[i].facts[5]}, what you traded off and how you measured the result?\n\nA short example is fine. Please leave out confidential details.\n\nBest,\nForma Engineering`;
function hiringPanel(topic){
  const i=s.to,p=people[i];
  const choose=tabs(...s.pair.map(k=>chip("to:"+k,first(k),k===i)));
  if(topic==="email")return panel("Reply to "+first(i),"Fictional recipient · Local draft only",
    choose+`<textarea rows="7" maxlength="1600" data-write="draft" aria-label="Email draft">${esc(emailBody(i))}</textarea>`,act("saveDraft","Save locally","check"));
  if(topic==="criterion")return panel(competencies[s.criterion],"Compare submitted evidence",
    s.pair.map(k=>note(people[k].name,people[k].facts[s.criterion]+" · "+people[k].source)).join("")+choose,
    act("draft","Draft to "+first(i),"mail"));
  return panel(p.name,p.role+" · "+p.stack,choose+note(p.sample,p.story)+
    fact("Evidence",p.source)+`<p>${p.question}</p>`,act("draft","Draft to "+first(i),"mail"));
}
function hiringView(level){
  if(!level)return `<div class="over">${matrix()}${bar("Open an application to compare its evidence. Missing examples are unknown.",act("compare","Compare pair"))}</div>`;
  return layer(pairTable(),hiringPanel(s.topic),"interview");
}


function candidates(radius=s.radius){
  return listings.filter(d=>d.distance<=radius&&(!s.reno||d.condition==="Renovated")&&!s.exclude.includes(d.i)).sort((a,b)=>a.rate-b.rate);
}
function valuation(radius=s.radius){
  const set=candidates(radius),n=set.length;
  const rate=n?(set[Math.floor((n-1)/2)].rate+set[Math.floor(n/2)].rate)/2:null;
  return {n,rate,price:rate&&rate*home.area};
}
function photos(){
  return `<figure class="photos">
    <img alt="${s.clean?"Edited":"Original"} room fixture" src="${asset((s.room?"dining":"living")+(s.clean?"":"Raw"))}">
    ${tabs(chip("original","Original",!s.clean),chip("clean","Cleaned",s.clean))}
    <figcaption>${tabs(chip("living","Living room",!s.room),chip("kitchen","Kitchen",s.room))}</figcaption>
  </figure>`;
}
const estimate=()=>valuation().price?money(valuation().price):"No matches";
const propertyFacts=()=>grid(["Interior","68 m²"],["Layout","3+kk"],["Balcony","5 m²"])+
    fact("Third floor · lift","Renovated 2022")+fact("Monthly fees",money(home.fee));
function mapView(){
  const set=candidates(),active=listings[s.listing];
  const names=[["Vinohradská",60,-220,-3],["Slezská",203,-100,-2],["Korunní",-325,-10,-1],["Slovenská",85,297,0],["Nitranská",325,65,84],["Francouzská",-455,153,34],["Polská",-385,-362,-7],["Laubova",248,-466,55],["Vinohrady",-238,52,0]];
  return `<div class="geo">
    <div class="geoPlane" style="--z:${s.zoom};--cx:${s.zoom===1?0:active.x/15.2}%;--cy:${s.zoom===1?0:active.y/10.4}%">
      <svg viewBox="-760 -520 1520 1040" aria-label="Vinohrady, Prague. North up. Fictional offers on OpenStreetMap geometry.">
        ${Object.entries(geography).map(([k,path])=>`<path d="${path}" class="${k}"/>`).join("")}
        <circle cx="0" cy="0" r="${s.radius}" class="circle"/>
        ${names.map(([n,x,y,r])=>`<text transform="translate(${x} ${y}) rotate(${r})" text-anchor="middle">${n}</text>`).join("")}
      </svg>
      ${listings.map(d=>b("pin:"+d.i,`<span>${pad(d.i+1)}</span>`,"mapPin "+(set.includes(d)?"in":"out"),
        `style="left:${50+d.x/15.2}%;top:${50+d.y/10.4}%" aria-label="${d.name}, ${d.distance} m" title="${d.name} · ${money(d.rate)}/m²" ${pressed(s.listing===d.i)}`)).join("")}
      <span class="subject" title="Subject home">${icon("home")}</span>
    </div>
    <div class="mapControls">${ib("zoom+","plus","Zoom in")}${ib("zoom-","minus","Zoom out")}</div>
    <span class="mapLegend">N ↑ · ${s.radius} m radius</span>
    <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors · ODbL</a>
  </div>`;
}
function pricing(){
  const {rate,n}=valuation();
  return `<div class="pricing">${flex(`<h2>${estimate()}</h2>`,tag(`${n} / 12 homes`))}
    <p>${rate?money(rate)+"/m² median × 68 m² · Listed rates in Kč/m²":"Change the filters to get an estimate."}</p>
    <div class="sorted">${listings.slice().sort((a,b)=>a.distance-b.distance).map((d,i)=>b("pin:"+d.i,`<span class="mono">${pad(d.i+1)}</span><b>${d.name}</b><span>${d.area} m²</span><span>${d.distance} m</span><strong>${d.rate/1000}k</strong>`,"offer "+(candidates().includes(d)?"":"out"),pressed(s.listing===d.i))).join("")}</div></div>`;
}
function homePanel(topic){
  const d=listings[s.listing],v=valuation(),excluded=s.exclude.includes(d.i);
  const filters=`<div class="filters">${tabs(...[300,500,700].map(n=>chip("radius:"+n,n+" m",n===s.radius)))}${chip("reno","Renovated",s.reno)}</div>`;
  if(topic==="edit")return panel("Listing draft",estimate()+" · No live publication",
    `<textarea data-write="copy" aria-label="Description" maxlength="600" rows="4">${esc(s.copy)}</textarea>
    <div class="sites">${sites.map((site,i)=>`<label><input type="checkbox" data-site="${i}" ${s.sites[i]?"checked":""}>${site}</label>`).join("")}</div>`,
    act("saveListing","Save draft","check"));
  if(topic==="map"||topic==="prices")return panel(`${pad(d.i+1)} · ${d.name}`,`${d.distance} m away · ${d.condition} · ${d.age} days listed`,
    grid(["Interior",d.area+" m²"],["Floor",d.floor],["Balcony",d.balcony+" m²"])+
    fact("Asking",money(d.price))+fact("Rate",money(d.rate)+"/m²")+
    fact("Area vs yours · rate vs median",(d.area>=68?"+":"")+(d.area-68)+" m² · "+(v.rate?((d.rate>=v.rate?"+":"")+((d.rate/v.rate-1)*100).toFixed(1)+"% per m²"):"No median"))+filters+
    `<div class="valuation"><b>${estimate()}</b><small>${v.n} matches · ${v.rate?money(v.rate)+"/m² median":"Adjust filters"}</small></div>`,
    b(topic==="map"?"prices":"map",topic==="map"?"All offers":"Map","btn")+act("exclude",excluded?"Reinstate":"Exclude",excluded?"plus":"minus"));
  return panel(estimate(),"Suggested price · Fictional comparables",propertyFacts()+
    line("map",v.n+" comparable homes","Map")+`<p class="excerpt">${esc(s.copy)}</p>`,
    act("edit","Edit listing","pen"));
}
function homeView(level){
  const view=level?s.topic:"overview";
  return layer(view==="map"?mapView():view==="prices"?pricing():photos(),homePanel(view),"realty");
}

// A second request uses its own five returns. Only the answer column is allocated.
const questions={
  relay:"What if sync slips 2 weeks?",
  art:"Check all silhouettes",
  ocr:"Prioritize correct totals",
  hiring:"Find gaps in evidence",
  home:"Test the price by radius"
};
function whatIf(){
  let title,sub,items,end;
  switch(id){
    case "relay":
      title="Two-week delay";
      sub="Scenario · Sync finishes 14 days late. Each dependent test window keeps its duration. No buffer assumed.";
      items=[[2,"11 Mar"],[4,"18 Mar"],[5,"25 Mar"],[7,"01 Apr"]].map(([i,date])=>line("track:"+i,tracks[i].name,weeks[tracks[i].end-1]+" → "+date));
      end=act("sync","1 Apr launch · Review sync");
      break;
    case "art":
      title="Silhouette review";
      sub="Three portraits at icon scale. Open a frame to compare its materials up close.";
      items=styles.map(([name,file],i)=>b("style:"+i,`<img src="${asset(file)}" alt=""><span><b>${name}</b><small>${["Crown merges with trees","Ring stays distinct","Crest fades into sky"][i]}</small></span>${icon("right")}`,"preview"));
      end=act("vistas","Test at landscape scale");
      break;
    case "ocr":
      title="Which totals changed?";
      sub="Exact totals only. Each incorrect amount needs a review, even when other fields match.";
      items=engines.map((engine,j)=>{
        const miss=scans.filter(d=>d.runs[j].values[6]!==d.truth[6]);
        const i=scans.indexOf(miss[0]);
        return line("run:"+i+"-"+j,engine+" · "+(6-miss.length)+"/6",miss[0].name);
      });
      end=act("run:3-2","Inspect the lost minus sign");
      break;
    case "hiring":
      title="Missing examples";
      sub="Checking the submitted material for each of the five criteria. A gap calls for a question.";
      items=people.map((p,i)=>{
        const k=p.facts.indexOf("Not described");
        return line("person:"+i,p.name,k<0?"5 described":competencies[k]+" missing");
      });
      end=act("gaps","Compare Jo and Drew");
      break;
    case "home":
      title="Does distance matter?";
      sub="Median asking rate × 68 m². Keeping your condition filter and exclusions fixed.";
      items=[300,500,700].map(radius=>{
        const {n,price}=valuation(radius);
        return line("range:"+radius,radius+" m · "+n+" homes",price?money(price):"No matches",s.radius===radius);
      });
      end=act("map","Inspect the streets");
  }
  return panel(title,sub,items.map((html,i)=>wave(1+Math.round(i*3/(items.length-1)),html)).join(""),wave(5,end));
}
