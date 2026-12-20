"use strict";
// Simulated records shared by both composition strategies.
const projects = {
  relay: {name:"Relay", role:"Release lead", title:"Can we ship on 18 March?", depth:"Release roadmap", source:"Tracker · CI · runbooks", steps:["Scope","Workstreams","Builds","Dependencies","Readiness"], prompts:["Trace the blockers","Review sync tests","Plan the handoff"]},
  art: {name:"Eldervale", role:"Art director", title:"Find the valley’s guardian", depth:"The valley gate", source:"Brief · concept frames · review notes",steps:["Brief","Portraits","Vistas","Details","Review"],prompts:["Compare vistas","Inspect the eye","Review continuity"]},
  ocr: {name:"Papertrail", role:"Lab partner", title:"Which reader holds up?", depth:"Extraction benchmark",source:"Six scans · three readers · labeled fields",steps:["Labels","Tesseract","Vision","PaddleOCR","Scoring"],prompts:["Inspect failures","Compare latency","Check the invoice"]},
  hiring: {name:"Forma", role:"Hiring partner", title:"Compare backend experience",depth:"Engineering applications",source:"Applications · work samples · notes",steps:["Criteria","Applications","Samples","Evidence","Questions"],prompts:["Compare Alex and Sam","Show testing evidence","Draft a reply"]},
  home: {name:"Vinohrady",role:"Listing editor",title:"What should we ask?",depth:"Vinohrady, Prague",source:"Owner brief · photos · nearby listings",steps:["Property","Images","Comparables","Distances","Estimate"],prompts:["Map nearby homes","Compare prices","Edit the listing"]}
};
const ids=Object.keys(projects);
const styles=[
  ["Grovekeeper","grove","Moss & ivory","A slow reveal through branches","Ivory mask · cyan eye","Foliage blends into the crown at thumbnail size.","#385537 #939240 #ffe2a0 #1b9595"],
  ["Sunforged","ember","Bronze & ember","A strong silhouette against the sun","Bronze helm · solar ring","Keep the ring clear of the upper edge during the camera push.","#371920 #aa3b18 #e38134 #ffe19e"],
  ["Tideborn","tide","Glacial crystal","A small figure against a vast fjord","Ice crest · silver visor","Separate the pale crest from moonlit clouds.","#172141 #305188 #85bbf2 #ddf5ff"]
];
const shots=[
  ["Portrait","","4:5","Character select","Read the silhouette at 128 px."],
  ["Vista","Wide","16:9","First encounter","Keep the traveler visible against the approach."],
  ["Detail","Detail","16:9","Reveal cut-in","Check the eye and material against the portrait."]
];
// Planned start, finish, completion at capture, dependency indices, gate, evidence and six tickets.
const tracks=[
  ["Platform","I. Hart",1,4,6,[],"Reproducible builds","Signed artifacts match across two clean builds.",
   "Freeze runtime|Rebuild the toolchain|Pin native modules|Verify checksums|Sign the installer|Rebuild on clean host"],
  ["Identity","S. Ito",2,6,6,[0],"Session controls","Expired tokens rejected in all replay cases.",
   "Account scopes|Device trust|Token rotation|Session expiry|Tenant separation|Revoke devices"],
  ["Sync engine","M. Cole",3,9,4,[0,1],"Conflict recovery","Two of 120 offline merges lost the newer edit. Both followed a reconnect during replay.",
   "Delta protocol|Offline outbox|Replay log|Merge fixtures|Resolve duplicate writes|Replay interrupted merges"],
  ["Storage","L. Diaz",3,8,5,[0],"Restore drill","The 42 GB restore took 37 minutes. The launch objective is 30 minutes.",
   "Schema upgrades|Archive import|Snapshot tests|Data retention|Corrupt file recovery|Rehearse full restore"],
  ["Desktop","A. Rao",4,10,5,[2],"Offline edits","The client waits on conflict recovery before enabling automatic retries.",
   "Command palette|Window recovery|Keyboard access|Offline edits|Screen reader pass|Verify reconnect state"],
  ["Mobile","J. Park",5,11,3,[1,2],"Device handoff","Handoff tests need a clean outbox after the laptop returns online.",
   "Pairing|Biometric gate|Read-only timeline|Push approvals|Reconnect queue|Verify lost-device flow"],
  ["Observability","N. Bell",5,10,5,[3],"Paging rehearsal","A simulated regional outage reached the secondary responder after 11 minutes. Goal under 5.",
   "Trace correlation|Redaction policy|Cost metrics|Health probes|Incident reports|Verify failover alerts"],
  ["Rollout","E. Fox",8,12,2,[4,5,6],"Go-live review","Rollout needs desktop, mobile and alerting sign-off before the first canary.",
   "Pilot list|Support training|Rollback drill|Canary build|Review error budget|Approve rollout"]
].map(([name,owner,start,end,n,deps,gate,evidence,list],i)=>({
  name,owner,start,end,n,deps,gate,evidence,
  issues:list.split("|").map((title,j)=>({title,code:"R-"+(410+6*i+j),hours:[4,8,6,12,16,10][(j+2*i)%6],
    build:`rc.${18+i} · run ${870+6*i+j}`,
    due:Math.round(start+(end-start)*(j+1)/6)}))
}));
const weeks=["31 Dec","07 Jan","14 Jan","21 Jan","28 Jan","04 Feb","11 Feb","18 Feb","25 Feb","04 Mar","11 Mar","18 Mar"];
const fields=["Issuer","Date","Ref.","Currency","Net","Tax","Total","Location"];
const engines=["Tesseract","Vision","PaddleOCR"];
const scans=[
  ["Thermal slip","Faded ink","en-IE","Orbital","08 Nov 26","R-0836","EUR","42.00","8.40","50.40","Dublin"],
  ["Invoice","Thin grid","de-AT","Berg Büro","11 Nov 26","AT-3710","EUR","1,240.00","248.00","1,488.00","Wien"],
  ["Rail ticket","Motion blur","cs-CZ","Sever","13 Nov 26","CZ-1481","CZK","400.00","48.00","448.00","Praha"],
  ["Credit note","Negative sign","en-GB","Fern Ltd","17 Nov 26","CN-621","GBP","−90.00","−18.00","−108.00","Bristol"],
  ["Taxi receipt","Creased","fr-FR","Taxi Bleu","23 Nov 26","TX-7012","EUR","65.00","6.50","71.50","Lyon"],
  ["Packing bill","Skewed","pl-PL","Most","25 Nov 26","PL-0028","PLN","870.00","200.10","1,070.10","Kraków"]
].map(([name,defect,locale,...truth],i)=>{
  const changes=[
    [{0:"Orbita1",2:"R-O836"},{6:"50.48"},{}],
    [{0:"Berg Buro",4:"124.00",6:"1,468.00"},{},{5:"248.80"}],
    [{2:"CZ-I481",3:"C2K"},{2:"CZ-1461"},{2:"CZ-148I"}],
    [{4:"90.00",5:"18.00",6:"108.00"},{},{6:"108.00"}],
    [{1:"28 Nov 26",7:"Lvon"},{},{1:"28 Nov 26"}],
    [{7:"Krakow"},{7:"Krakow"},{}]
  ][i];
  return {name,defect,locale,truth,runs:changes.map((diff,j)=>{
    const values=truth.map((t,k)=>diff[k]??t);
    return {values,hits:values.filter((v,k)=>v===truth[k]).length,ms:[[180,270,205,340,190,220],[980,1420,860,1010,900,1080],[420,525,410,460,440,550]][j][i]}
  })};
});
const competencies=["API design","Delivery","Testing","Operations","Reliability","Ask about"];
const people=[
  ["Alex Chen","API ownership","Go · Postgres","Billing migration","Versioned billing API","Migrated 14 clients","Contract suite","Rotated as incident lead","Retry keys on payments","retry handling","Added idempotency keys while moving two payment routes. Reported duplicate charges fell from 12 to 1 per month.","Request traces and API tests","Confirm how they measured retries outside the service."],
  ["Sam Rivera","Data systems","Java · Kafka","Ledger repair","Schema registry","Moved 6 event streams","Replay fixtures","Owned weekend on-call","Partition recovery","message replay","Replayed a 40 million event backlog during a schema migration. The write-up explains backpressure and recovery.","Migration report and logs","Ask how duplicate events were detected."],
  ["Jo Ellis","Developer tools","Python · FastAPI","SDK redesign","Public SDK","Published 3 SDKs","Compatibility matrix","Not described","Timeout policies","API versioning","Maintained integrations for 31 teams. Built compatibility checks across Python versions and isolated failing extensions.","SDK changelog and CI report","Ask about a production incident and follow-up."],
  ["Nico Patel","Infrastructure","Rust · Redis","Job scheduler","Queue endpoints","Replaced a scheduler","Chaos tests","Wrote runbooks","Regional failover","failure isolation","Ran simulated regional outages on staging and demonstrated recovery in 8 minutes. Production scale is unclear.","Failover report and demo","Check how the exercise transferred to production."],
  ["Drew Kim","Product backend","Kotlin · SQL","Catalog search","Search endpoints","Rolled out indexing","Not described","Added query tracing","Index fallback","search latency","Implemented a fallback index for a catalog with 3 million records. Submitted a trace comparing two slow queries.","Query plan and performance trace","Ask for evidence of rollout regression tests."]
].map(([name,role,stack,sample,...a])=>({name,role,stack,sample,facts:a.slice(0,6),story:a[6],source:a[7],question:a[8]}));
const home={area:68,rooms:"3+kk",floor:3,balcony:5,year:2022,fee:4350};
const copyHome="A renovated two-bedroom apartment with tall windows, oak parquet and a 5 m² balcony. The kitchen has room for a dining table. On the third floor with a lift.";
// X east, Y south in meters from 50.0753 N, 14.446 E. Offers and pin locations are fictional.
const listings=[
  ["Slezská",-179,-105,66,156000,2,4,9,"Renovated"],
  ["Kladská",127,115,72,162000,4,7,12,"Renovated"],
  ["Moravská",-362,100,64,151000,1,0,23,"Good"],
  ["Nitranská",319,-57,69,166000,3,6,18,"Renovated"],
  ["Lužická",-85,197,67,160000,3,5,4,"Renovated"],
  ["Mánesova",-464,-310,74,170000,5,9,34,"Renovated"],
  ["Slovenská",313,307,70,153000,2,0,15,"Good"],
  ["Korunní",564,-14,65,161000,4,4,6,"Renovated"],
  ["Francouzská",-303,258,67,148000,2,2,41,"Good"],
  ["Laubova",278,-415,71,172000,5,6,7,"Renovated"],
  ["Římská",-600,-157,62,165000,3,3,19,"Renovated"],
  ["Polská",-32,-369,73,168000,4,6,27,"Renovated"]
].map(([name,x,y,area,rate,floor,balcony,age,condition],i)=>({name,x,y,area,rate,floor,balcony,age,condition,i,
  distance:Math.round(Math.hypot(x,y)),price:area*rate}));
const sites=["Sreality.cz","Bezrealitky.cz","Reality.iDNES.cz"];
const providers=["On device","Claude","OpenAI","Trial model"];
