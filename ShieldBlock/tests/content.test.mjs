import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code=fs.readFileSync(new URL('../content.js',import.meta.url),'utf8');
function fixture(label='Skip Ad',prefs={},options={}){
  const flags=new Map(),listeners={},intervals=new Map();let id=0,clicks=0,now=2000;
  const root={toggleAttribute:(k,v)=>v?flags.set(k,''):flags.delete(k),setAttribute:(k,v)=>flags.set(k,v),getAttribute:k=>flags.get(k)};
  const rect={width:320,height:180,left:0,top:0,right:320,bottom:180};
  const body={};
  const button={disabled:options.disabled||false,tagName:'BUTTON',textContent:label,
    classList:{contains:()=>false},
    getAttribute:k=>k==='aria-label'?label:k==='aria-disabled'&&options.disabled?'true':null,
    getClientRects:()=>options.hidden?[]:[rect],getBoundingClientRect:()=>options.outside?{...rect,left:500,right:600}:rect,
    closest:()=>options.inDialog?{}:null,contains:el=>el===button,click:()=>clicks++};
  const wrapper={parentElement:body,querySelectorAll:()=>[button]};
  const video={parentElement:wrapper,ended:false,getAttribute:()=>null,getClientRects:()=>[rect],getBoundingClientRect:()=>rect,closest:()=>null};
  const doc={documentElement:root,body,elementFromPoint:()=>options.covered?body:button,querySelectorAll:s=>s==='video'?[video]:[],querySelector:s=>s==='video'?video:null,addEventListener(){}};
  const chrome={storage:{local:{get:async()=>({prefs})},onChanged:{addListener:f=>listeners.storage=f}},runtime:{id:'shield',getManifest:()=>({version:'3.2.0'}),onMessage:{addListener:f=>listeners.message=f}}};
  const context={window:{innerWidth:1280,innerHeight:720},location:{hostname:'video.example.org'},document:doc,chrome,Date:{now:()=>now},getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto'}),setInterval:f=>{intervals.set(++id,f);return id;},clearInterval:i=>intervals.delete(i),requestAnimationFrame:f=>f(),MutationObserver:class{observe(){}disconnect(){}}};
  vm.runInNewContext(code,context);
  return {flags,clicks:()=>clicks,run:()=>{now+=1200;for(const f of intervals.values())f();},change:p=>listeners.storage({prefs:{newValue:p}},'local'),status:()=>{let value;listeners.message({type:'shieldblock-page-status'},{id:'shield'},v=>value=v);return value;}};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('native Skip Ad works on an unfamiliar website without modifying video',async()=>{
  const f=fixture();await flush();assert.equal(f.clicks(),1);assert.ok(f.flags.has('data-shieldblock-on'));assert.equal(f.status().streaming,true);
});
for(const [label,options] of [['Skip Intro',{}],['Skip Recap',{}],['Skip',{}],['Skip Ad',{disabled:true}],['Skip Ad',{hidden:true}],['Skip Ad',{outside:true}],['Skip Ad',{covered:true}],['Skip Ad',{inDialog:true}]])
  test('ignores unsafe or unrelated controls: '+label+' '+JSON.stringify(options),async()=>{const f=fixture(label,{},options);await flush();f.run();assert.equal(f.clicks(),0);});
test('compatibility mode immediately removes cosmetic and auto-skip behavior',async()=>{
  const f=fixture();await flush();const before=f.clicks();f.change({enabled:true,compatSites:['example.org']});f.run();
  assert.equal(f.clicks(),before);assert.ok(!f.flags.has('data-shieldblock-on'));assert.ok(f.flags.has('data-shieldblock-compat'));assert.equal(f.status().compat,true);
});
test('global/site pause and auto-skip off prevent automatic clicks',async()=>{
  for(const prefs of [{enabled:false},{allowSites:['example.org']},{autoSkip:false}]){
    const f=fixture('Skip Ad',prefs);await flush();f.run();assert.equal(f.clicks(),0);
  }
});
test('ordinary pages without videos do not start a repeating skip timer',async()=>{
  let timerCalls=0,observerCallback,video=null;
  const root={toggleAttribute(){},setAttribute(){},getAttribute(){return null;}};
  const document={documentElement:root,body:{},querySelector:()=>video,querySelectorAll:()=>[],addEventListener(){}};
  const chrome={storage:{local:{get:async()=>({prefs:{}})},onChanged:{addListener(){}}},runtime:{id:'shield',getManifest:()=>({version:'3.2.0'}),onMessage:{addListener(){}}}};
  vm.runInNewContext(code,{window:{innerWidth:1280,innerHeight:720},location:{hostname:'example.org'},document,chrome,Date:{now:()=>2000},setInterval:()=>{timerCalls++;return 1},clearInterval(){},requestAnimationFrame:f=>f(),MutationObserver:class{constructor(f){observerCallback=f;}observe(){}disconnect(){}}});
  await flush();assert.equal(timerCalls,0);
  observerCallback([{addedNodes:[{nodeType:1,matches:()=>false,querySelector:()=>null}],removedNodes:[]}]);assert.equal(timerCalls,0);
  video={};observerCallback([{addedNodes:[{nodeType:1,matches:()=>true,querySelector:()=>null}],removedNodes:[]}]);assert.equal(timerCalls,1);
});
