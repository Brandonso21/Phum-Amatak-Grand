import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const script=fs.readFileSync(new URL('../primevideo-ad-mute.js',import.meta.url),'utf8');
const flush=()=>new Promise(r=>setImmediate(r));
async function setup({host='www.amazon.com',prefs={primeVideoMuteAds:true},label='Ad 1:35',muted=false,hasPlayer=true}={}){
  const markers=new Map(),listeners={},windowEvents={},intervals=new Map();
  let next=1,playerPresent=hasPlayer;
  const visible=(extra={})=>({shown:true,getClientRects(){return this.shown?[{}]:[];},getBoundingClientRect:()=>({width:100,height:50}),closest(){return null;},...extra});
  const video=visible({muted,ended:false,paused:false,readyState:4,currentSrc:'blob:movie',currentTime:10,playbackRate:1,events:{},
    addEventListener(name,fn){this.events[name]=fn;},removeEventListener(name){delete this.events[name];}});
  const timer=visible({textContent:label,getAttribute:()=>null});
  const player=visible({querySelectorAll:s=>s==='video'?[video]:[timer]});
  const document={documentElement:{setAttribute:(k,v)=>markers.set(k,v)},querySelector:s=>s.includes('dv-web-player')&&playerPresent?player:null};
  const chrome={storage:{local:{get:async()=>({prefs})},onChanged:{addListener:f=>listeners.storage=f}}};
  const context={document,location:{hostname:host},chrome,getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'}),window:{addEventListener:(n,f)=>windowEvents[n]=f},
    setInterval:f=>{const id=next++;intervals.set(id,f);return id;},clearInterval:id=>intervals.delete(id)};
  vm.runInNewContext(script,context);await flush();
  return {video,timer,player,intervals,state:()=>markers.get('data-shieldblock-prime-mute-state'),tick:()=>[...intervals.values()].forEach(f=>f()),prefs:p=>listeners.storage({prefs:{newValue:p}},'local'),event:n=>windowEvents[n](),removePlayer:()=>{playerPresent=false;}};
}
test('Prime countdown mute requires two observations and restores original audio when ad ends',async()=>{
  const f=await setup();assert.equal(f.video.muted,false);assert.equal(f.state(),'detected');
  f.tick();assert.equal(f.video.muted,true);assert.equal(f.state(),'muted');
  f.timer.shown=false;f.tick();assert.equal(f.video.muted,false);assert.equal(f.state(),'ready');
  assert.equal(f.video.currentTime,10);assert.equal(f.video.playbackRate,1);assert.equal(f.video.currentSrc,'blob:movie');
});
test('Prime mute ignores shopping pages, unrelated hosts, normal labels and hidden timers',async()=>{
  for(const opts of [{hasPlayer:false},{label:'Remaining 1:35'},{label:'Sponsored'},{host:'notamazon.com'}]){
    const f=await setup(opts);f.tick();assert.equal(f.video.muted,false);
  }
  const f=await setup();f.timer.shown=false;f.tick();assert.equal(f.video.muted,false);
});
test('Prime mute is opt-in, respects global pause and site compatibility, and stops polling',async()=>{
  for(const prefs of [{},{enabled:false,primeVideoMuteAds:true},{primeVideoMuteAds:true,allowSites:['amazon.com']},{primeVideoMuteAds:true,compatSites:['amazon.com']}]){
    const f=await setup({prefs});f.tick();assert.equal(f.video.muted,false);assert.equal(f.intervals.size,0);
  }
  for(const p of [{enabled:false,primeVideoMuteAds:true},{primeVideoMuteAds:false},{primeVideoMuteAds:true,allowSites:['amazon.com']},{primeVideoMuteAds:true,compatSites:['amazon.com']}]){
    const f=await setup();f.tick();assert.equal(f.video.muted,true);f.prefs(p);assert.equal(f.video.muted,false);assert.equal(f.intervals.size,0);
  }
});
test('Prime mute preserves originally muted audio and respects a manual unmute',async()=>{
  const f=await setup({muted:true});f.tick();f.timer.shown=false;f.tick();assert.equal(f.video.muted,true);
  const g=await setup();g.tick();g.video.muted=false;g.tick();g.tick();assert.equal(g.video.muted,false);g.timer.shown=false;g.tick();assert.equal(g.video.muted,false);
});
test('Prime mute restores when player disappears, source changes, playback ends or page hides',async()=>{
  for(const finish of [f=>{f.removePlayer();f.tick();},f=>{f.video.currentSrc='blob:next';f.tick();},f=>f.video.events.ended(),f=>f.event('pagehide')]){
    const f=await setup();f.tick();assert.equal(f.video.muted,true);finish(f);assert.equal(f.video.muted,false);
  }
  const f=await setup();f.tick();f.event('pagehide');assert.equal(f.intervals.size,0);f.event('pageshow');f.tick();assert.equal(f.video.muted,true);
});
