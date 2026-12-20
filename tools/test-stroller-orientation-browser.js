/* v3.68 — real Chromium UI acceptance. Run with Playwright + Chromium:
   CHROME_PATH=/usr/bin/chromium node tools/test-stroller-orientation-browser.js [output-directory] */
const { chromium } = require("playwright");
const assert = require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"), http=require("node:http");
const ROOT=path.resolve(__dirname,".."), OUT=process.argv[2]||null;
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css",".webp":"image/webp",".png":"image/png",".ico":"image/x-icon"};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,"http://127.0.0.1");
  const file=path.resolve(ROOT,"."+decodeURIComponent(url.pathname==="/" ? "/index.html":url.pathname));
  if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{"Content-Type":types[path.extname(file)]||"application/octet-stream"});fs.createReadStream(file).pipe(res);
});
const cases=["bugaboo-fox5","stokke-xplory-v6","ryan-solo","stokke-yoyo3","oyster-mini-plus","inglesina-twin-sketch","whyup-genie-twin3","doona-liki-s5","able-yumoca-air"];
(async()=>{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const base="http://127.0.0.1:"+server.address().port+"/";
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
    const errors=[], failed=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("response",r=>{if(r.url().startsWith(base)&&r.status()>=400)failed.push(r.url()+" "+r.status())});
    await page.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
    if(OUT)fs.mkdirSync(OUT,{recursive:true});
    let renders=0,inline=0;const report=[];
    async function view(hero,which){
      await hero.locator('.diag-tab[data-view="'+which+'"]').click();
      await page.waitForFunction(which=>{
        const el=document.querySelector(".stroller--hero .diag-slides");
        if(!el)return false;
        const target=which==="top"?el.scrollWidth-el.clientWidth:0;
        return Math.abs(el.scrollLeft-target)<2;
      },which);
    }
    async function capture(hero,id,state,which){
      if(!OUT||!["bugaboo-fox5","doona-liki-s5","whyup-genie-twin3","stokke-yoyo3","ryan-solo"].includes(id))return;
      await page.waitForFunction(()=>{const toast=document.getElementById("toast");return !toast||toast.hidden;});
      await hero.locator(".diag-panel").screenshot({path:path.join(OUT,id+"-"+state+"-"+which+".png")});
    }
    async function probe(){
      return page.locator(".stroller--hero").evaluate(async hero=>{
        const top=hero.querySelector('[data-el="plan-stroller"]'),rear=hero.querySelector('[data-el="stroller-photo"]');
        const a=top.querySelector("image").getAttribute("href"),b=rear.getAttribute("href");
        await Promise.all([a,b].map(async src=>{const img=new Image();img.src=src;await img.decode();}));
        return {id:hero.dataset.id,axesTop:top.dataset.bodyAxes,axesRear:rear.dataset.bodyAxes,handleTop:top.dataset.handleAxis,handleRear:rear.dataset.handleAxis,
          faceTop:top.dataset.face,faceRear:rear.dataset.face,cutTop:top.dataset.cutout,cutRear:rear.dataset.cutout,angleTop:top.dataset.angle,angleRear:rear.dataset.angle,hrefTop:a,hrefRear:b};
      });
    }
    for(const id of cases){
      await page.goto(base+"?car=carnival-ka4&stroller="+encodeURIComponent(id)+"&pose=flat",{waitUntil:"domcontentloaded"});
      const hero=page.locator(".stroller--hero");
      await hero.waitFor(); assert.equal(await hero.getAttribute("data-id"),id);
      for(const pose of ["flat","upright","auto"]){
        await hero.locator('[data-pose="'+pose+'"]').click();
        const first=await probe();
        assert.equal(first.axesTop,first.axesRear);assert.equal(first.handleTop,first.handleRear);
        for(const state of [0,1]){
          if(state)await hero.locator('[data-rot="1"]').click();
          const rear=await probe();
          assert.equal(rear.axesTop,rear.axesRear);assert.equal(rear.handleTop,rear.handleRear);
          assert.notEqual(rear.faceRear,rear.faceTop);assert.notEqual(rear.cutRear,rear.cutTop);
          if(rear.handleTop==="-y"){assert.equal(rear.faceRear,"-H");assert.equal(rear.cutRear,"wheelEnd");assert.match(rear.hrefRear,/wheel-end/);}
          if(state)assert.notEqual(rear.axesTop,first.axesTop);
          await view(hero,"top");
          assert.deepEqual(await probe(),rear);
          if(pose==="flat")await capture(hero,id,state,"top");
          await view(hero,"rear");
          assert.deepEqual(await probe(),rear);
          if(pose==="flat")await capture(hero,id,state,"rear");
          if(rear.cutRear==="wheelEnd"){
            const result=await hero.evaluate(async h=>{
              const svg=h.querySelector('.diag-slide[data-slide="rear"] svg').outerHTML;
              const v=await window.STF.svgWithInlineAssets(svg);
              return /href="data:/.test(v)&&!/href="assets\//.test(v);
            });
            assert.equal(result,true);inline++;
          }
          report.push(rear);renders++;
        }
        await hero.locator('[data-rot="1"]').click(); // reset rotation bit for next pose
      }
    }
    assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
    console.log(JSON.stringify({browser:"chromium",models:cases.length,uiRenders:renders,inlineWheelEnd:inline,pageErrors:errors,failedLocalAssets:failed},null,2));
    if(OUT)fs.writeFileSync(path.join(OUT,"report.json"),JSON.stringify(report,null,2));
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
