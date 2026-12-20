// Optional browser regression check. Takes a Playwright module through NODE_PATH or PLAYWRIGHT_MODULE.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const path = require("node:path");
async function exercise(browser, filename) {
  const page = await browser.newPage({ viewport: {width:1280,height:720}, reducedMotion:"reduce" });
  page.setDefaultTimeout(4500);
  const failures = [];
  page.on("pageerror",err=>failures.push(err.message));
  page.on("console",msg=>{if(msg.type()==="error")failures.push(msg.text())});
  page.on("request",r=>{if(!/^(file|data|blob):/.test(r.url()))failures.push("Unexpected request")});
  const url=pathToFileURL(filename).href;
  await page.goto(url);
  const el=sel=>page.locator(sel);
  const action=name=>el('[data-action="'+name+'"]').click();
  const ask=async q=>{await el("#request").fill(q);await el("#request").press("Enter")};
  const text=sel=>el(sel).innerText();
  await action("pick:0");await action("refine");
  await el("#feedback").fill("Keep the moss");
  await action("keep");await action("gallery");
  assert.match(await text(".decision"),/Grovekeeper kept/);
  await action("full:2");await action("choose:2");await action("pick:0");
  await action("model");await action("bench");await action("modelChoice:3");
  await action("effort:0");await action("saveModel");
  assert.match(await text("#engine"),/New model/);
  await page.keyboard.press("ArrowRight");
  assert.match(await text("h1"),/Production readiness/);
  assert.match(await text("#engine"),/Claude/);
  await el("[data-index='8']").check();
  assert.match(await text(".numeric"),/75/);
  await action("sprint");await action("savePlan");await action("savedPlan");
  assert.match(await text("#modal"),/rollback/);
  await page.keyboard.press("Escape");
  await ask("Compare three OCR models on this receipt");
  assert.equal(await el(".wrong").count(),3);
  await action("errors");assert.equal(await el(".ocrRow").count(),5);
  await action("method:0");await action("prefer");
  assert.match(await text(".opinion"),/Tesseract saved/);
  await ask("Compare Sam and Jo for this software engineering role");
  assert.match(await text(".compareHead"),/Jo Ellis/);
  await action("slot:1");await action("replace:1-3");await action("recipient:3");await action("draft");
  assert.match(await el("#draft").inputValue(),/failover design/);
  await el("#draft").fill("Local <test> message");await action("saveDraft");
  await ask("Show me the Prague apartment");
  await action("before");assert.match(await el(".photos img").getAttribute("src"),/^(assets\/livingRaw|data:)/);
  await el(".photos figcaption button").last().click();await action("after");
  assert.match(await text("figcaption"),/Kitchen/);
  await action("comps");assert.equal(await el(".comparables b").count(),3);
  await page.keyboard.press("Escape");await action("editListing");
  await el("#copy").fill("Bright apartment <test> · living room");await action("saveCopy");
  await el(".actions [data-action=portals]").click();await el(".site").last().check();await action("saveSites");
  assert.match(await text(".placements"),/3 selected/);
  await page.reload();await action("devices");await action("sync");
  const [download]=await Promise.all([page.waitForEvent("download"),action("download")]);
  const data=await require("node:fs/promises").readFile(await download.path());
  const snapshot=JSON.parse(data);
  assert.deepEqual([snapshot.winner,snapshot.models[0],snapshot.feedback[0],snapshot.preferred,snapshot.checks[8],snapshot.package],[0,3,"Keep the moss",0,true,true]);
  const other=await browser.newPage({reducedMotion:"reduce"});
  other.setDefaultTimeout(4500);
  await other.goto(url);await other.click("#devices");
  await other.setInputFiles("#import",{name:"demo.json",mimeType:"application/json",buffer:data});
  await other.click('[data-action="restore"]');
  assert.match(await other.locator(".propertyInfo p").innerText(),/Bright apartment <test>/);
  await other.keyboard.press("ArrowLeft");
  await other.click('[data-action="draft"]');
  assert.equal(await other.locator("#draft").inputValue(),"Local <test> message");
  await other.close();
  await action("reset");await action("clear");
  for(const [width,height] of [[320,665],[375,667],[390,844],[430,932],[768,1024],[1024,700],[1280,720],[1366,768],[1440,900],[1920,1080]]){
    await page.setViewportSize({width,height});
    for(let i=0;i<5;i++){
      const issue=await page.evaluate(async ()=>{
        await document.fonts.ready;
        await Promise.all([...document.images].map(image=>image.decode()));
        const doc=document.scrollingElement,box=sel=>document.querySelector(sel).getBoundingClientRect();
        if(doc.scrollWidth>innerWidth||doc.scrollHeight>innerHeight)return "viewport overflow";
        if(box(".work").bottom>box(".decision").top||box(".decision").bottom>box("#composer").top)return "overlap";
        return null;
      });
      assert.equal(issue,null,[width,height,i,issue].join(" "));
      await page.keyboard.press("ArrowRight");
    }
  }
  assert.deepEqual(failures,[]);
  await page.close();
  console.log(path.basename(filename)+": five workflows, snapshot round-trip and 50 viewport checks passed");
}
(async()=>{
  const browser=await chromium.launch();
  try{
    await exercise(browser,path.join(__dirname,"index.html"));
    if(process.argv.includes("--packed"))await exercise(browser,path.resolve(__dirname,"../../../runs/Athena.html"));
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
