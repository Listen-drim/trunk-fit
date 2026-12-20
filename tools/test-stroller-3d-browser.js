/* Real Chromium visual verification of all catalog permutations and production UI.
   CHROME_PATH=/usr/bin/chromium NODE_PATH=... node tools/test-stroller-3d-browser.js [out] */
const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const ROOT=path.resolve(__dirname,".."),OUT=process.argv[2]||null;
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css",".webp":"image/webp",".png":"image/png",".ico":"image/x-icon"};
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,"http://127.0.0.1");
 const f=path.resolve(ROOT,"."+decodeURIComponent(u.pathname==="/" ? "/index.html":u.pathname));
 if(!f.startsWith(ROOT+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"Content-Type":mime[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port+"/";
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  if(OUT)fs.mkdirSync(OUT,{recursive:true});
  const page=await browser.newPage({viewport:{width:1120,height:900},deviceScaleFactor:1});
  const errors=[],failed=[];page.on("pageerror",e=>errors.push(e.message));page.on("response",r=>{if(r.url().startsWith(base)&&r.status()>=400)failed.push(r.url()+" "+r.status())});
  await page.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base+"?car=carnival-ka4&stroller=doona-liki-s5",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.STF_STROLLER_3D&&window.STF&&window.STF_DATA);
  // Decode the ACTUAL compressed atlas files in browser and measure each sprite alpha silhouette.
  const sprite=await page.evaluate(async()=>{
   const m=STF_STROLLER_3D,loaded={},audit=[];
   for(const [kind,a] of Object.entries(m.atlases)){
    const img=new Image();img.src=a.src;await img.decode();if(img.naturalWidth!==a.w||img.naturalHeight!==a.h)throw Error(kind+" atlas size");
    loaded[kind]=img;
   }
   let max=1;
   const canvas=document.createElement("canvas");
   for(const [id,o] of Object.entries(m.models))for(const [face,v] of Object.entries(o.faces)){
    const [sx,sy,w,h]=v.p;canvas.width=w;canvas.height=h;const c=canvas.getContext("2d",{willReadFrequently:true});
    c.drawImage(loaded[o.type],sx,sy,w,h,0,0,w,h);const data=c.getImageData(0,0,w,h).data;
    let x0=w,x1=-1,y0=h,y1=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>=128){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
    if(x1<x0||y1<y0)throw Error(id+" empty sprite "+face);
    // Pixel bbox read from actual delivered WebP. No screenshot-only inference.
    const ratio=(x1-x0+1)/(y1-y0+1),target=v.w/v.h,err=Math.max(ratio/target,target/ratio);
    if(err>1.15)throw Error(id+" ratio "+face+" "+err);
    max=Math.max(max,err);audit.push({id,face,err});
   }
   return {faces:audit.length,maxError:max,atlases:Object.keys(loaded).length};
  });assert.equal(sprite.faces,402);
  // Real app's render entry points, all physical permutations. Each pair inserted into a
  // visible browser viewport, awaited through layout+paint, and validated against the same model.
  const ids=await page.evaluate(()=>STF_DATA.strollers.map(x=>x.id));let renders=0;
  await page.evaluate(()=>{
   document.body.innerHTML='<main id="verify-3d" style="width:1080px;margin:0 auto;background:#edf2f1"></main>';
   document.body.style.margin=0;document.body.style.overflow="auto";
  });
  const representative=new Set(["doona-liki-s5","able-yumoca-air","able-yumoca-plus","able-travel-camper","able-cozy-premium","able-cozy-shine","ryan-zen-trike","samchully-samtrike-compact","tavo-traveler-s4","aalborg-alvin-trike","bugaboo-fox5","ryan-nest-compact","oyster-mini-plus","whyup-genie-twin3"]);
  for(const id of ids){
   const res=await page.evaluate(async ({id})=>{
    const st=STF_DATA.strollers.find(v=>v.id===id),d=[st.w,st.d,st.h],perms=[[0,1,2],[1,0,2],[0,2,1],[2,0,1],[1,2,0],[2,1,0]];
    const box=document.getElementById("verify-3d");box.innerHTML="";
    const trunk={w:160,d:200,h:150,segment:"대형 SUV",openingW:160,openingH:150};
    for(const [i,p] of perms.entries()){
     const perm={w:d[p[0]],d:d[p[1]],h:d[p[2]]},fit={status:"fit",rating:"roomy",perm,margin:5,clear:{w:160-perm.w,d:200-perm.d,h:150-perm.h},rotated:false};
     const section=document.createElement("section");section.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:8px;border-bottom:1px solid #ccd8d5;min-height:150px;padding:4px";section.dataset.perm=i;
     section.innerHTML='<div style="position:relative"><b>'+st.model+' · '+perm.w+'×'+perm.d+'×'+perm.h+' · TOP</b>'+STF.renderPlanSVG(trunk,st,fit,{compact:true})+'</div><div><b>REAR</b>'+STF.renderRearSVG(trunk,st,fit,{compact:true})+'</div>';
     box.append(section);
     const t=section.querySelector('[data-el="plan-stroller"][data-3d-model]'),r=section.querySelector('[data-el="rear-stroller-3d"][data-3d-model]');
     if(!t||!r||t.dataset.bodyAxes!==r.dataset.bodyAxes||t.dataset.face===r.dataset.face)throw Error(id+" "+i+" projection contract");
     for(const el of [t,r]){
      if(el.dataset['3dModel']!==id||el.dataset.fitSx!=="1"||el.dataset.fitSy!=="1")throw Error(id+" model or scale");
      const tile=el.querySelector("svg[data-3d-tile]");const bb=tile.getBoundingClientRect();
      if(bb.width<1||bb.height<1||!tile.querySelector("image").getAttribute("href").includes("stroller-3d-"))throw Error(id+" invisible tile");
     }
    }
    // Scroll through each real rendered pair, forcing visible painting in Chromium.
    for(const el of box.children){el.scrollIntoView({block:"start"});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}
    window.scrollTo(0,0);
    return {count:box.children.length*2};
   },{id});
   assert.equal(res.count,12);renders+=res.count;
   if(OUT&&representative.has(id))await page.locator("#verify-3d").screenshot({path:path.join(OUT,id+"-all-poses.png")});
  }
  assert.equal(renders,804);
  // Real user path, not just forced placement integration: toggle 3 poses × 90° rotation.
  await page.setViewportSize({width:390,height:844});
  let ui=0,inline=0;
  for(const id of representative){
   await page.goto(base+"?car=carnival-ka4&stroller="+encodeURIComponent(id)+"&pose=flat",{waitUntil:"domcontentloaded"});
   const hero=page.locator(".stroller--hero");await hero.waitFor();assert.equal(await hero.getAttribute("data-id"),id);
   for(const pose of ["flat","upright","auto"]){
    await hero.locator('[data-pose="'+pose+'"]').click();
    for(const rot of [false,true]){
     if(rot)await hero.locator('[data-rot="1"]').click();
     const probe=await hero.evaluate(async h=>{
      const top=h.querySelector('[data-el="plan-stroller"][data-3d-model]'),rear=h.querySelector('[data-el="rear-stroller-3d"][data-3d-model]');
      if(!top||!rear)throw Error("legacy fallthrough");
      const href=top.querySelector("image").getAttribute("href");
      const img=new Image();img.src=href;await img.decode();
      return {id:top.getAttribute("data-3d-model"),axis:top.dataset.bodyAxes,rearAxis:rear.dataset.bodyAxes,topFace:top.dataset.face,rearFace:rear.dataset.face};
     });
     assert.equal(probe.id,id);assert.equal(probe.axis,probe.rearAxis);assert.notEqual(probe.topFace,probe.rearFace);
     for(const v of ["top","rear"]){
      await hero.locator('.diag-tab[data-view="'+v+'"]').click();
      await page.waitForFunction(v=>{const el=document.querySelector(".stroller--hero .diag-slides");return el&&Math.abs(el.scrollLeft-(v==="top"?el.scrollWidth-el.clientWidth:0))<2;},v);
      if(OUT&&pose==="flat"&&id==="doona-liki-s5")await hero.locator(".diag-panel").screenshot({path:path.join(OUT,id+"-actual-"+(rot?"turned":"base")+"-"+v+".png")});
     }
     if(pose==="flat"&&!rot){
      const ok=await hero.evaluate(async h=>{
       const svg=h.querySelector('.diag-slide[data-slide="rear"] svg').outerHTML;
       const inlined=await STF.svgWithInlineAssets(svg);
       if(!/href="data:/.test(inlined)||/href="assets\//.test(inlined))return false;
       // Browser raster decode after assets are inlined (used for sharing).
       const u=URL.createObjectURL(new Blob([STF.svgForRaster(inlined,500)],{type:"image/svg+xml"}));
       try{const im=new Image();im.src=u;await im.decode();return im.naturalWidth>0;}finally{URL.revokeObjectURL(u);}
      });assert(ok);inline++;
     }
     ui++;
    }
    await hero.locator('[data-rot="1"]').click();
   }
  }
  const report={sprite,renderedViews:renders,uiStates:ui,shareRasterDecodes:inline,pageErrors:errors,failedLocalAssets:failed};
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);if(OUT)fs.writeFileSync(path.join(OUT,"report.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
