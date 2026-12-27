import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../youtube-ad-fast.js',import.meta.url),'utf8');
const flush=()=>new Promise(r=>setImmediate(r));
async function fixture({ad=true,overlay=true,duration=25,skip=false,prefs={}}={}){
  let now=0,tick,update;
  const attrs=new Map();
  const visible={getClientRects:()=>[{}],getBoundingClientRect:()=>({width:800,height:450})};
  const video={...visible,paused:false,ended:false,readyState:4,duration,currentTime:1,currentSrc:'blob:test-ad',playbackRate:1,muted:false,addEventListener(){},removeEventListener(){}};
  const skipButton={...visible,matches:()=>true,getAttribute:()=>null,textContent:'Skip Ad',disabled:false};
  const player={...visible,classList:{contains:()=>ad},querySelectorAll:s=>s.includes('.ytp-ad-skip-button-modern')?(skip?[skipButton]:[]):(overlay?[visible]:[]),querySelector:()=>video};
  const document={documentElement:{setAttribute:(k,v)=>attrs.set(k,v)},querySelectorAll:()=>[player]};
  const context={location:{hostname:'www.youtube.com'},document,window:{addEventListener(){}},Date:{now:()=>now},getComputedStyle:()=>({visibility:'visible',display:'block',pointerEvents:'auto',opacity:'1'}),setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{tick=null;},MutationObserver:class{observe(){}disconnect(){}},chrome:{storage:{local:{get:async()=>({prefs:{enabled:true,youtubeShortenAds:true,...prefs}})},onChanged:{addListener:fn=>update=fn}}}};
  vm.runInNewContext(source,context);await flush();
  return {video,player,attrs,advance:ms=>{now+=ms;tick?.();},change:p=>update({prefs:{newValue:p}},'local')};
}
test('confirmed video ad is accelerated, muted and restored when the actual stream replaces it',async()=>{
  const f=await fixture();assert.equal(f.video.playbackRate,1);f.advance(200);assert.equal(f.video.playbackRate,16);assert.equal(f.video.muted,true);
  f.video.currentSrc='blob:live-content';f.video.duration=Infinity;f.advance(200);assert.equal(f.video.playbackRate,1);assert.equal(f.video.muted,false);
  assert.equal(f.attrs.get('data-shieldblock-youtube-shorten-count'),'1');
});
for(const [desc,opts] of [['ordinary video',{ad:false}],['unrelated ad class without visible overlay',{overlay:false}],['infinite live stream',{duration:Infinity}],['long content',{duration:500}],['native skip button',{skip:true}],['paused site',{prefs:{allowSites:['youtube.com']}}],['compatibility',{prefs:{compatSites:['youtube.com']}}]]){
  test('shortener ignores '+desc,async()=>{const f=await fixture(opts);f.advance(500);assert.equal(f.video.playbackRate,1);assert.equal(f.video.muted,false);});
}
test('disabling the shortener restores original playback settings immediately',async()=>{
  const f=await fixture();f.advance(200);assert.equal(f.video.playbackRate,16);f.change({enabled:true,youtubeShortenAds:false});assert.equal(f.video.playbackRate,1);assert.equal(f.video.muted,false);
});
