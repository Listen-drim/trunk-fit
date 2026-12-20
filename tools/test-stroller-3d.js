/* v3.70 production atlas contract — run from repo root: node tools/test-stroller-3d.js
   Tests exact physical axes, all six cameras, all 402 placements / 804 view renders,
   atlas metadata and unchanged fit semantics (legacy fallback comparison). */
const assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const DATA=require("../data.js"),M=require("../stroller-3d.js"),STF=require("../app.js");
const ROOT=path.resolve(__dirname,"..");
const dimsPerm=[[0,1,2],[1,0,2],[0,2,1],[2,0,1],[1,2,0],[2,1,0]];
const close=(x,y)=>Math.abs(x-y)<1e-6;
const opp=a=>a.startsWith("-")?a.slice(1):"-"+a;
const world=(o,a)=>a.startsWith("-")?opp(o.axes[a.slice(1)]):o.axes[a];
const audit=JSON.parse(fs.readFileSync(path.join(ROOT,"tools/stroller-3d-audit.json")));
const N=Object.keys(M.models).length;assert.equal(audit.faces.length,N*6);assert.equal(N,67);
for(const [type,a] of Object.entries(M.atlases)){
 const file=path.join(ROOT,a.src.split("?")[0]);assert(fs.existsSync(file));
 assert.equal(crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex"),a.sha256);
 assert(a.w<=4096&&a.h<=4096);
}
assert(audit.summary.maxError<=1.15);
let renders=0,placements=0,opposite=0,rotation=0;const used=new Map();
const trunk={w:160,d:200,h:150,segment:"대형 SUV",openingW:160,openingH:150};
for(const st of DATA.strollers.filter(s=>M.models[s.id])){
 const model=M.models[st.id];assert(model,st.id);assert.equal(Object.keys(model.faces).length,6);
 assert.deepEqual(model.axes.slice().sort((a,b)=>a-b),[st.w,st.d,st.h].sort((a,b)=>a-b),st.id);
 assert.equal(STF.stroller3dModel(st),model);
 const row=audit.models.find(a=>a.id===st.id);assert(row,st.id);assert(row.extents.every((x,i)=>Math.abs(x-model.axes[i])<.03),st.id);
 for(const face of Object.keys(model.faces)){
  const f=model.faces[face],a=M.atlases[model.type];const [x,y,w,h]=f.p;
  assert(x>=0&&y>=0&&x+w<=a.w&&y+h<=a.h&&w>0&&h>0);
  assert(Math.max(w/h/(f.w/f.h),(f.w/f.h)/(w/h))<=1.15,st.id+face);
  const oppositeFace=model.faces[opp(face)];
  assert(oppositeFace&&JSON.stringify(oppositeFace.p)!==JSON.stringify(f.p),st.id+face);
  opposite++;
 }
 const dims=[st.w,st.d,st.h];
 for(const permInd of dimsPerm){
  const perm={w:dims[permInd[0]],d:dims[permInd[1]],h:dims[permInd[2]]};
  const stance=STF.stanceOf(st,perm);
  const fit={status:"fit",rating:"roomy",perm,margin:5,clear:{w:trunk.w-perm.w,d:trunk.d-perm.d,h:trunk.h-perm.h},rotated:false};
  const top=STF.stroller3dProjection(st,perm,stance,false,"top");
  const rear=STF.stroller3dProjection(st,perm,stance,false,"rear");
  assert(top&&rear,[st.id,JSON.stringify(perm),stance].join(" "));
  assert.deepEqual(top.orientation.axes,rear.orientation.axes);
  assert.equal(world(top.orientation,top.face),"z");
  assert.equal(world(rear.orientation,rear.face),"y");
  assert(close(top.screenW,perm.w)&&close(top.screenH,perm.d));
  assert(close(rear.screenW,perm.w)&&close(rear.screenH,perm.h));
  assert.notEqual(top.face,rear.face);
  for(const [p,v] of [[top,"top"],[rear,"rear"]]){
   const [a,b,c,d]=p.matrix;
   assert.equal(Math.abs(a*d-b*c),1); assert.equal(a*a+b*b,1);assert.equal(c*c+d*d,1);assert(a*c+b*d===0);
   const expectedRight=a===1?"x":a===-1?"-x":b===1?(v==="top"?"y":"-z"):(v==="top"?"-y":"z");
   const expectedDown=c===1?"x":c===-1?"-x":d===1?(v==="top"?"y":"-z"):(v==="top"?"-y":"z");
   assert.equal(world(p.orientation,p.source.r),expectedRight);
   assert.equal(world(p.orientation,p.source.d),expectedDown);
   const svg=v==="top"?STF.renderPlanSVG(trunk,st,fit,{}):STF.renderRearSVG(trunk,st,fit,{});
   assert(svg.includes('data-3d-model="'+st.id+'"')&&svg.includes('data-face="'+p.face+'"'),st.id+v);
   assert(svg.includes('data-3d-tile="'+p.source.p.join(",")+'"'));
   assert(svg.includes('href="'+p.atlas.src+'"'));
   assert(svg.includes('data-fit-sx="1" data-fit-sy="1"'));renders++;
   const m=used.get(st.id)||new Set();m.add(p.face);used.set(st.id,m);
  }
  // Same physical object after 90° floor rotation — exact axes and projected sizes.
  const rot={w:perm.d,d:perm.w,h:perm.h};
  for(const v of ["top","rear"]){
   const q=STF.stroller3dProjection(st,rot,stance,true,v);
   assert(q,st.id+" rotate "+v);assert(close(q.screenW,rot.w)&&close(q.screenH,v==="top"?rot.d:rot.h));rotation++;
  }
  placements++;
 }
 // A modified direct input must not masquerade as the catalog 3D geometry.
 assert.equal(STF.stroller3dModel({...st,w:st.w+1}),null);
}
assert.equal(placements,N*6);assert.equal(renders,N*12);assert.equal(opposite,N*6);
console.log(JSON.stringify({models:N,sourceFaces:opposite,placements,views:renders,rotatedViews:rotation,maxSourceError:audit.summary.maxError,atlasBytes:Object.values(M.atlases).reduce((a,b)=>a+b.bytes,0)},null,2));
