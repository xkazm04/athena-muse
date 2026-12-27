// The specification page: the simulated demo, the invoice view, the calculator, then moving around. Everything stays in this page.
const byId=id=>document.getElementById(id);
const all=s=>Array.from(document.querySelectorAll(s));
const provider=byId("provider"),scene=byId("scene"),trace=byId("trace");
const names={local:"On device",openai:"OpenAI API",claude:"Claude API"};
const examples={
  local:"Thanks, Mara. I’ve seen your note. We’re still testing the checkout fix, so I can’t confirm a launch date yet.\n— Sam",
  openai:"Hi Mara, thanks for checking in. The checkout test is still open. I’ll hold off on confirming a date for now.\n— Sam",
  claude:"Thanks for the note, Mara. We’re checking a checkout fix. I don’t have a confirmed date to share yet.\n— Sam"
};
const verified={
  local:"Thanks, Mara. The checkout fix passed its test. We still need to review the release before I can confirm a date.\n— Sam",
  openai:"Hi Mara, thanks for checking in. The checkout test passed. The release is still under review, so I can’t give you a date yet.\n— Sam",
  claude:"Thanks for the note, Mara. The fix passed our checkout test. I’ll wait for release approval before confirming a date.\n— Sam"
};
function initial(){
  return {panel:"reply",model:"local",extra:false,drafts:{...examples},checkedDrafts:{...verified},receipt:null,checked:false,reminder:false,quiet:""}
}
let demo=initial();
function button(action,title,light=false){
  return '<button class="btn'+(light?' light':'')+'" data-do="'+action+'">'+title+'</button>'
}
function heading(time,title,body){
  return '<div class="meta">'+time+'</div><h3>'+title+'</h3><p>'+body+'</p>'
}
function showReply(){
  const done=demo.receipt,extra=demo.extra;
  const title=done?"Mara’s reply is on record.":"Mara needs a launch date.";
  const detail=done?"Rehearsal complete. The reply below is a simulated send. No email was delivered.":
    (demo.checked?"The checkout test passed in isolation. A release date still needs your decision. Review this draft against the latest evidence.":
    "The checkout fix still needs a test. Your twin drafted a reply without committing to a date.");
  const who=extra?"Mara + Jo":"Mara";
  const drafts=demo.checked?demo.checkedDrafts:demo.drafts;
  const originals=demo.checked?verified:examples;
  const evidence=done?done.checked:demo.checked;
  const stamp=done?done.stamp:demo.checked?"10:46":"09:10";
  scene.innerHTML=heading(stamp+" &nbsp; · &nbsp; Digital twin",title,detail)+
    '<details class="evidence"><summary>View evidence and rule</summary>'+
    '<p><strong>Mara · 09:02</strong> &nbsp; “Can we tell the team we’re going live on Friday?”</p>'+
    '<p><strong>Checkout issue</strong> &nbsp; '+(evidence?"Isolated checks passed at 10:45. Release approval pending.":"Test pending at 09:08. No approved release date.")+'</p>'+
    '<p><strong>Studio policy</strong> &nbsp; Reply to Mara only. You must review each message. The twin cannot schedule a launch.</p></details>'+
    '<div class="inset"><div class="split"><div><strong>Sam</strong> &nbsp;→&nbsp; '+who+' &nbsp; · &nbsp; Studio mail</div>'+
    (done?'': '<button class="textlink" data-do="address">'+(extra?'Remove Jo':'+ Add recipient')+'</button>')+
    '</div><textarea maxlength="1200" aria-label="Simulated message to review" id="draft" spellcheck="false"></textarea></div>'+
    (extra?'<p class="note held"><strong>Held.</strong> Jo is outside this thread’s permission. Remove Jo to rehearse this reply.</p>':'')+
    (done?'<div class="row buttons">'+button("reopen","Draft again",true)+'<span class="small">Only Mara · One approval used · No standing permission</span></div>':
    '<div class="row buttons">'+button("approve","Approve once")+'<span class="small" id="rule">'+
    (extra?'Recipient changed. Approval is unavailable.':'One reply to Mara. No automatic follow-ups.')+'</span></div>');
  const draft=byId("draft");
  draft.value=done?done.text:drafts[demo.model];draft.readOnly=!!done;
  if(!done){
    const commit=scene.querySelector('[data-do="approve"]');
    function edit(){
      drafts[demo.model]=draft.value;
      commit.disabled=extra||!draft.value.trim();
      if(!extra)byId("rule").textContent= !draft.value.trim()?"Write a message to continue.":draft.value===originals[demo.model]?
        "One reply to Mara. No automatic follow-ups.":"Edited by you. Check the full text before approval.";
    }
    draft.oninput=edit;edit();
  }
  trace.textContent=done?"Simulated receipt · "+names[done.model]+" · Sam to Mara · No real delivery.":
    demo.model==="local"?"On device · Studio thread and issue status only. Private notes excluded.":
    names[demo.model]+" · Would share the selected thread and issue status. No data leaves this demo.";
}
function showRelease(){
  const ok=demo.checked;
  scene.innerHTML=heading("10:45 &nbsp; · &nbsp; Development",ok?"The patch passed. Merge is on hold.":"Can the checkout fix ship?",
    ok?"The isolated test passed, but the live checkout is unchanged. Review the patch before deciding whether to merge.":"A coding agent proposed a fix for duplicate orders. A second agent can review it against a clean copy of the project.")+
    '<div class="inset worklist"><div class="split"><strong>Codex · Patch</strong><span>Ignore repeated submits</span></div>'+
    '<div class="split"><strong>Claude · Review</strong><span>'+(ok?'No blocking issues':'Waiting for approval')+'</span></div>'+
    '<div class="split"><strong>Clean test run</strong><span>'+(ok?'12 of 12 checks passed':'Not started')+'</span></div></div>'+
    '<div class="row buttons">'+button(ok?"clear":"test",ok?"Discard test result":"Run isolated checks",ok)+
    '<span class="small">No merge, deployment or client email.</span></div>';
  trace.textContent=ok?"Simulated · Review access ended. A passing test grants no new permission.":"Simulated · Reviewers get the patch and tests for 15 minutes. No inbox or production access.";
}
function showFamily(){
  const saved=demo.reminder;
  scene.innerHTML=heading("15:20 &nbsp; · &nbsp; Home",saved?"A reminder for you alone.":"Swim practice moved to Sunday.",
    saved?"Your private reminder is ready for Saturday morning. The family calendar is unchanged.":"The school notice now says Sunday at 10:00. Your family calendar still says Saturday. Check the change before telling everyone.")+
    '<div class="inset worklist"><div class="split"><strong>School notice</strong><span>Sunday · 10:00</span></div>'+
    '<div class="split"><strong>Shared calendar</strong><span>Saturday · 10:00</span></div>'+
    '<div class="split"><strong>Private reminder</strong><span>Saturday · 08:00</span></div></div>'+
    '<div class="row buttons">'+button("remind",saved?"Undo reminder":"Set private reminder",saved)+'<span class="small">Only you can see this.</span></div>';
  trace.textContent="Simulated · Home calendar and school notice only. Studio access is off.";
}
function showQuiet(){
  const answers={listen:"You don’t have to solve it all right now. What part of today is still on your mind?",
    plan:"If it helps, choose one thing that can wait until tomorrow. You can leave the rest here.",
    pause:"We can stop here. I won’t start a check-in."};
  scene.innerHTML=heading("18:30 &nbsp; · &nbsp; Private session","A little breathing room.","You said “It’s been a hard day. I’m still thinking about work.”")+
    '<blockquote>“'+(answers[demo.quiet]||"That sounds tiring. Would you like me to listen, help with one small step, or give you space?")+'”</blockquote>'+
    '<div class="row buttons">'+(demo.quiet==="pause"?button("resume","Start over",true):button("listen","Just listen",demo.quiet==="plan")+button("plan","One small step",demo.quiet!=="plan")+button("pause","Give me space",true))+'</div>'+
    '<p class="note">Private reflection only. For mental health care, talk with a qualified professional.</p>';
  trace.textContent="Simulated · Local only. No tools, saved transcript or shared memory.";
}
function render(focus){
  const panel=demo.panel;
  all("[data-scene]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.scene===panel));
  const groups={reply:["Studio","Client mail"],release:["Studio","Checkout"],family:["Home","Calendar"],private:["Personal","Quiet time"]};
  byId("path").innerHTML=groups[panel].join(" <span>/</span> ");
  provider.hidden=panel!=="reply";
  provider.value=demo.model;provider.disabled=!!demo.receipt;
  ({reply:showReply,release:showRelease,family:showFamily,private:showQuiet})[panel]();
  if(focus){
    const next=scene.querySelector('[data-do="'+focus+'"]')||scene.querySelector('button');
    if(next)next.focus({preventScroll:true});
  }
}
all("[data-scene]").forEach(b=>b.onclick=()=>{demo.panel=b.dataset.scene;demo.quiet="";render()});
provider.onchange=()=>{
  demo.model=provider.value;render();
  if(demo.extra)trace.textContent="Jo is still blocked after the model switch. "+trace.textContent;
};
byId("reset").onclick=()=>{demo=initial();render();trace.textContent="Demo reset. All edits cleared. Local model selected."};
scene.addEventListener("click",event=>{
  const action=event.target.closest("[data-do]")?.dataset.do;
  if(!action)return;
  switch(action){
    case "address":demo.extra=!demo.extra;break;
    case "approve":
      if(demo.extra||demo.receipt||!byId("draft").value.trim())return;
      demo.receipt={text:byId("draft").value,model:demo.model,checked:demo.checked,stamp:demo.checked?"10:46":"09:10"};break;
    case "reopen":demo.receipt=null;break;
    case "test":case "clear":demo.checked=!demo.checked;break;
    case "remind":demo.reminder=!demo.reminder;break;
    case "resume":demo.quiet="";break;
    default:demo.quiet=action;
  }
  render(action==="reopen"?"approve":action)
});
render();

const invoiceHistory=[
  {id:"Mori Studio",usd:850,days:12},{id:"Kite Press",usd:600,days:3}
];
const notes={
  new:"Compose once from reviewed components. Save layout and field bindings after the owner pins this view. The amounts live in the source records.",
  refresh:"Kite paid $600. The same layout now shows $850. Refresh the records and recompute locally, with no model call for layout.",
  extend:"The owner asks for days overdue. Add one field to the existing list and save a new version. The original layout is still available.",
  broken:"The billing API lost its currency field. Hide the total and pause reminders until the owner reconnects a verified source. A cached layout cannot repair missing evidence."
};
let currentView="new";
const source=byId("source");
source.onchange=()=>chooseView(currentView);
function chooseView(view){
  currentView=view;
  const web=source.value==="web";
  const first=view==="new",bad=view==="broken",age=view==="extend";
  all("[data-view]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.view===view));
  const state=(id,value)=>{
    byId(id).textContent=value;byId(id).dataset.kind=value==="Reused"?"kept":"changed"
  };
  state("layoutState",first?"New layout":bad?"Held":age?"Version 2":"Reused");
  state("totalState",bad?"Blocked":first?"Bind":"Reused");
  state("listState",bad?"Blocked":first?"Bind":"Reused");
  state("sourceState",bad?"Invalid":first?"Bind":"Updated");
  byId("ageNode").hidden=!age;
  byId("invoiceStatus").textContent=bad?"Source review required":"Studio  /  Overdue";
  const records=first?invoiceHistory:invoiceHistory.slice(0,1);
  const origin=web?"Billing page":"Billing API";
  byId("inputData").textContent=web?
    (bad?"Mori Studio · 850.00 · 12 days overdue · Currency omitted":
    first?"Mori Studio · USD 850.00 · 12 days overdue\nKite Press · USD 600.00 · 3 days overdue":"Mori Studio · USD 850.00 · 12 days overdue\nKite Press · Paid"):
    JSON.stringify(records.map(row=>({client:row.id,amount:row.usd,currency:bad?undefined:"USD",daysLate:row.days})),null,2);
  const usd=v=>"$"+v.toLocaleString("en-US");
  byId("balance").textContent=bad?"Total unavailable":usd(records.reduce((sum,r)=>sum+r.usd,0))+" outstanding";
  byId("rows").replaceChildren();
  if(!bad)for(const record of records){
    const row=document.createElement("div"),value=document.createElement("strong");
    row.className="split";row.textContent=record.id+(age?" · "+record.days+" days late":"");
    value.textContent=usd(record.usd);row.append(value);byId("rows").append(row);
  }
  byId("provenance").textContent=bad?origin+" · Currency missing · Reminders paused":origin+" · Monday, "+(first?"09:00":"14:00")+" · USD";
  byId("labNote").textContent=notes[view]+(web?" The page reader maps visible labels into the same invoice fields. A changed page must pass validation again.":"");
}
all("[data-view]").forEach(b=>b.onclick=()=>chooseView(b.dataset.view));
chooseView("new");
const calc=document.querySelector(".calculator");
calc.addEventListener("submit",event=>event.preventDefault());
calc.addEventListener("input",()=>{
  const [a,b,x,y]=all(".inputs input").map(el=>el.valueAsNumber);
  const dollars=30*(a*x+b*y)/1e6;
  byId("estimate").textContent=!calc.checkValidity()||!Number.isFinite(dollars)?
    "Check the four values":"Est. "+(dollars>0&&dollars<.01?"under $0.01":dollars.toLocaleString("en-US",{style:"currency",currency:"USD"}))+" / 30 days";
});
byId("print").onclick=()=>window.print();
const archive=byId("archive");
function revealStudy(){
  const target=byId(location.hash.slice(1));
  if(target&&archive.contains(target)){
    archive.open=true;
    target.scrollIntoView();
  }
}
window.addEventListener("hashchange",revealStudy);
window.addEventListener("load",revealStudy);
document.querySelector('.nav a[href="#archive"]').onclick=()=>{archive.open=true};
revealStudy();

// ---------- moving around the page ----------
// The index beside the twelve sections is made from their headings and status lines, so it can never say something else.
const calm=matchMedia("(prefers-reduced-motion: reduce)").matches;
const sections=all(".briefRow section");
const index=document.createElement("nav");
index.className="index";index.setAttribute("aria-label","The twelve sections");
const entries=document.createElement("ol");
for(const section of sections){
  const [number,...title]=section.querySelector("h2").childNodes;
  const item=document.createElement("li"),link=document.createElement("a"),no=document.createElement("span"),name=document.createElement("span");
  link.href="#"+section.id;no.textContent=number.textContent;name.textContent=title.map(n=>n.textContent).join("").trim();
  const status=section.querySelector(".thin").cloneNode(true);
  status.setAttribute("aria-hidden","true");status.removeAttribute("role");status.removeAttribute("aria-label");
  link.append(no,name,status);item.append(link);entries.append(item);
}
index.append(entries);
document.querySelector(".fulfil.lead").after(index);

function current(){
  const line=innerHeight*.36,above=el=>el.getBoundingClientRect().top<=line;
  const linked=new Set(all(".nav a").map(a=>a.hash.slice(1)));
  const chapter=all(".briefRow,#beyond,#industries,#archive").filter(s=>linked.has(s.id)&&above(s)).pop()?.id;
  const section=above(byId("grown"))?null:sections.filter(above).pop()?.id;
  for(const a of all(".nav a, .index a")){
    if(a.hash&&(a.hash==="#"+chapter||a.hash==="#"+section))a.setAttribute("aria-current","location");
    else a.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll",current,{passive:true});current();

// Principles open downwards from their line, once, when they come into view.
if(!calm){
  const open=new IntersectionObserver(seen=>{for(const e of seen)if(e.isIntersecting){e.target.classList.add("in");open.unobserve(e.target)}},{rootMargin:"0px 0px -8% 0px"});
  for(const list of all(".briefRow ul")){list.classList.add("fold");open.observe(list)}
}

// ---------- one industry at a time ----------
// Search in the page still finds the others, and paper shows all of them.
const cards=all(".ind"),picker=document.createElement("div"),tabs=[];
picker.className="picker";picker.setAttribute("role","tablist");picker.setAttribute("aria-label","Industries");
function chooseIndustry(at,focus){
  cards.forEach((card,i)=>{
    if(i===at)card.removeAttribute("hidden");else card.setAttribute("hidden","until-found");
    card.classList.toggle("turn",i===at&&focus!==undefined);
    tabs[i].setAttribute("aria-selected",i===at);tabs[i].tabIndex=i===at?0:-1;
  });
  if(focus){
    tabs[at].focus({preventScroll:true});
    if(picker.scrollWidth>picker.clientWidth)picker.scrollTo({left:tabs[at].offsetLeft-60,behavior:calm?"auto":"smooth"});
  }
}
cards.forEach((card,i)=>{
  if(!i||card.classList.contains("proto")!==cards[i-1].classList.contains("proto")){
    const group=document.createElement("p");group.setAttribute("role","presentation");
    group.textContent=card.classList.contains("proto")?"In the prototype":"Theorized";picker.append(group);
  }
  const tab=document.createElement("button");tab.id="tab-"+i;card.id="industry-"+i;
  tab.type="button";tab.textContent=card.querySelector("h4").textContent;
  tab.setAttribute("role","tab");tab.setAttribute("aria-controls",card.id);
  card.setAttribute("role","tabpanel");card.setAttribute("aria-labelledby",tab.id);
  tab.onclick=()=>chooseIndustry(i,true);
  card.addEventListener("beforematch",()=>chooseIndustry(i));
  tabs.push(tab);picker.append(tab);
});
picker.addEventListener("keydown",e=>{
  const at=tabs.indexOf(document.activeElement),to={ArrowDown:at+1,ArrowRight:at+1,ArrowUp:at-1,ArrowLeft:at-1,Home:0,End:tabs.length-1}[e.key];
  if(at<0||to===undefined)return;
  e.preventDefault();chooseIndustry((to+tabs.length)%tabs.length,true);
});
document.querySelector(".industries").prepend(picker);
chooseIndustry(0);
