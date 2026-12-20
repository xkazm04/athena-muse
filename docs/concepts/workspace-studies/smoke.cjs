// Optional local regression check. Set PLAYWRIGHT_MODULE or install Playwright separately.
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const { pathToFileURL }=require("node:url");
const assert=require("node:assert/strict");
const path=require("node:path");

async function test(browser,file,depthEntry=false){
  const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:"reduce"});
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on("pageerror",err=>errors.push(err.message));
  page.on("console",msg=>{if(msg.type()==="error")errors.push(msg.text())});
  page.on("request",r=>{if(!/^(file|data|blob):/.test(r.url()))errors.push(r.url())});
  await page.goto(pathToFileURL(path.resolve(__dirname,file)).href);
  const el=sel=>page.locator(sel);
  const click=name=>el(`[data-action="${name}"]`).first().click();
  const go=name=>el(`[data-go="${name}"]`).first().click();
  const text=sel=>el(sel).first().innerText();
  const ask=async q=>{await el("#prompt").fill(q);await el("#prompt").press("Enter")};
  const move=async key=>{await go("jump");await click("switch:"+key)};
  const finish=async()=>{if(await el("[data-action=finish]").count())await click("finish")};
  const loaded=async()=>{
    await page.waitForFunction(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0));
  };
  if(depthEntry){
    assert.equal(await el(".style").count(),3);
    await loaded();
    await click("style:2");await click("shot:2");await loaded();
    await go("flow");await move("relay");
  }
  await click("pause");
  assert.ok(await el(".pending").count()>0);
  await click("prompt:0");
  assert.match(await text(".panelHead"),/Blocking paths/);
  await click("finish");
  assert.equal(await el(".pending").count(),0);
  assert.match(await text(".panelHead"),/Blocking paths/);
  await click("root");
  const overview=await el(".road").elementHandle();
  await click("probe");await click("pause");
  assert.ok(await el(".sheet .pending").count()>0);
  await finish();
  assert.match(await text(".sheet"),/01 Apr/);
  assert.ok(await overview.evaluate(e=>e.isConnected));
  await click("pinView");await click("sync");await click("ticket:4");await click("resolve");
  assert.match(await text(".roadData"),/37 of 48/);
  await click("recallPin");assert.match(await text(".sheet"),/delay/);
  await click("unpin");await click("prompt:1");await click("ticket:5");await click("resolve");
  assert.match(await text(".roadData"),/38 of 48/);
  assert.match(await text(".roadData"),/2 streams/);
  await click("replay");await click("probe");await finish();await finish();
  assert.match(await text(".sheet"),/01 Apr/);
  await click("root");await go("depth");
  assert.equal(await el(".phase").count(),4);
  await el(".gantt [data-action='track:7']").click();
  await click("ticket:2");await click("resolve");
  assert.doesNotMatch(await text(".tickets h2"),/Rollout/);
  await click("root");await move("art");
  if(depthEntry){assert.equal(await el(".focusArt").count(),1);await click("root")}
  assert.equal(await el(".style").count(),3);
  for(let i=0;i<3;i++){
    await click("style:"+i);
    assert.equal(await el(".images img").count(),3);await loaded();
    await click("shot:1");await loaded();await click("notes");
    await el("[data-write=note]").fill("Check rim <test>");
    await click("keep");await page.keyboard.press("Escape");await click("root");
  }
  await go("flow");await finish();await click("probe");await finish();
  assert.equal(await el(".preview").count(),3);
  await click("vistas");await click("frame:1");await click("notes");
  assert.equal(await el("[data-write=note]").inputValue(),"Check rim <test>");
  await ask("Papertrail");await finish();
  assert.equal(await el(".cell").count(),18);
  await click("probe");await finish();await click("run:3-2");
  assert.match(await text(".sheet"),/108.00/);
  await click("transcript");assert.equal(await el(".diff").count(),4);
  await click("field:4");await click("source");
  assert.match(await text(".paperLine[aria-pressed=true]"),/90.00/);
  await click("root");await go("depth");await click("run:3-0");
  assert.equal(await el(".paperLine").count(),8);
  await el("[data-change=doc]").selectOption("1");await click("engine:1");await click("prefer");
  assert.match(await text(".bar"),/Undo verdict/);
  await move("hiring");await click("person:2");await el("[data-change='pair:1']").selectOption("3");
  await click("criterion:2");await click("draft");await el("[data-write=draft]").fill("<test> unsent");
  await click("saveDraft");await go("flow");await click("probe");await finish();await click("gaps");
  assert.match(await text(".sheet"),/Jo Ellis/);
  await ask("Compare Sam and Jo");await click("draft");await click("to:2");
  assert.match(await el("[data-write=draft]").inputValue(),/versioning/);
  await move("home");await finish();await loaded();await click("original");await click("kitchen");await loaded();
  await click("probe");await finish();await click("range:300");
  assert.equal(await el(".mapPin").count(),12);
  assert.equal(await el(".mapPin.in").count(),3);
  const before=await text(".valuation");
  await click("pin:0");await click("exclude");assert.notEqual(before,await text(".valuation"));
  await click("pin:1");await click("exclude");await click("pin:4");await click("exclude");
  assert.match(await text(".valuation"),/No matches/);
  await click("radius:700");await click("reno");await click("zoom+");await click("zoom-");
  await go("depth");await click("prices");assert.equal(await el(".offer").count(),12);
  await el(".offer").nth(4).click();await click("map");await click("prompt:2");
  await el("[data-write=copy]").fill("Apartment <test>");
  await el("[data-site='2']").check();await click("saveListing");
  await page.reload();await click("edit");
  assert.equal(await el("[data-write=copy]").inputValue(),"Apartment <test>");
  assert.ok(await el("[data-site='2']").isChecked());
  await move("relay");assert.match(await text(".roadData"),/38 of 48/);
  assert.deepEqual(errors,[]);
  console.log(path.basename(file)+" passed interactive checks");
  await page.close();
}

async function layouts(browser){
  const page=await browser.newPage({reducedMotion:"reduce"});
  await page.goto(pathToFileURL(path.join(__dirname,"index.html")).href);
  for(const [width,height] of [[1920,1080],[1280,720],[1366,768],[1440,900],[1280,640],[1024,680],[390,844]]){
    await page.setViewportSize({width,height});
    const overflow=await page.evaluate(async()=>{
      await document.fonts.ready;
      const issues=[];
      const paths={relay:["block","sync","ticket:5","plan","track:7","ticket:5"],art:["style:1","shot:2","vistas","notes","continuity"],ocr:["speed","engine:0","errors","run:3-0","transcript"],hiring:["person:3","criterion:3","draft"],home:["map","prices","edit"]};
      for(const m of ["flow","depth"])for(const [key,verbs] of Object.entries(paths)){
        openProject(key,m);finish();
        for(const a of ["root",...verbs,...(m==="flow"?["probe"]:[])]){
          action(a);finish();
          for(const node of document.querySelectorAll("body,#studio,.panelBody,.sheet,.visual,.panelHead,.linkrow,.filters,.job,.tabs,.rail,.cell,.matrixRow,.gantt,.bench,.matrix,.scanView,.transcript,.memory,.artLabel,.result,.bar,.sorted,.offer,.buttons,.btn,.chip,.over,h1,.kpi,.road,.paper,.axisFoot,.pairRow,.suggest")){
            if(node.closest(".geo")||!node.offsetHeight)continue;
            if(node.scrollHeight>node.clientHeight+2||node.scrollWidth>node.clientWidth+2)
              issues.push([m,key,a,node.className||node.id||node.tagName]);
          }
          if(document.documentElement.scrollWidth>innerWidth||(innerWidth>800&&document.documentElement.scrollHeight>innerHeight))
            issues.push([m,key,a,"viewport"]);
        }
      }
      return issues;
    });
    assert.deepEqual(overflow,[],width+" × "+height+" overflow "+JSON.stringify(overflow.slice(0,4)));
  }
  console.log("Passed layout checks at seven window sizes");
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    await test(browser,"index.html");
    await layouts(browser);
    if(process.argv.includes("--packed")){
      await test(browser,"../../../runs/Athena-Flow.html");
      await test(browser,"../../../runs/Athena-Depth.html",true);
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
