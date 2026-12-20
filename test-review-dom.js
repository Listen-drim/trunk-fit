const assert=require("node:assert/strict");
const fs=require("node:fs");
const {JSDOM}=require("jsdom");
const html=fs.readFileSync("index.html","utf8");
function open(url){
 const dom=new JSDOM(html,{url,runScripts:"dangerously",pretendToBeVisual:true});
 for(const p of ["data.js","app.js"]){const s=dom.window.document.createElement("script");s.textContent=fs.readFileSync(p,"utf8");dom.window.document.body.appendChild(s);}
 dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded",{bubbles:true}));return dom;
}
function btn(dom,sel){const el=dom.window.document.querySelector(sel);assert(el,sel);el.dispatchEvent(new dom.window.MouseEvent("click",{bubbles:true,cancelable:true}));}
function pose(dom,id){const el=dom.window.document.querySelector('.stroller[data-id="'+id+'"] .posechip.is-active[data-pose]');assert(el,id);return el.dataset.pose;}
const x="stokke-xploryx",v6="stokke-xplory-v6";
let a=open("https://example.com/?car=avante-ad");
btn(a,'[data-verdict="tight"]');
assert.equal(pose(a,x),"auto");assert.equal(pose(a,v6),"auto");
btn(a,'.stroller[data-id="'+v6+'"] [data-pose="upright"]');
assert.equal(pose(a,x),"auto");assert.equal(pose(a,v6),"upright");
assert(a.window.location.search.includes("cardposes="));
const url=a.window.location.href;a.window.close();
let b=open(url);
btn(b,'[data-verdict="tight"]');
assert.equal(pose(b,x),"auto");assert.equal(pose(b,v6),"upright");
b.window.close();
console.log("Card-scoped URL round-trip passed");

let c=open("https://example.com/?car=bmw-x6-g06&q="+encodeURIComponent("요요3"));
assert.match(c.window.document.querySelector(".openingnote").textContent,/입구 실측 미확인/);
assert.match(c.window.document.querySelector(".stroller").textContent,/여유 적재/);
c.window.close();
console.log("Unknown opening qualifier passed");

let d=open("https://example.com/?car=sportage-nq5");
const sel=d.window.document.getElementById("filter-sort");
sel.value="weight";sel.dispatchEvent(new d.window.Event("change",{bubbles:true}));
assert.match(d.window.location.search,/sort=weight/);
assert.match(d.window.document.querySelector(".stroller--hero").textContent,/가벼운 순/);
const sortedUrl=d.window.location.href;d.window.close();
let e=open(sortedUrl);assert.equal(e.window.document.getElementById("filter-sort").value,"weight");e.window.close();
console.log("Sort URL round-trip passed");
