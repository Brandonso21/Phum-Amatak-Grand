import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source=await fs.readFile(new URL('../youtube-recovery.js',import.meta.url),'utf8');
const warning='Ad blockers violate YouTube’s Terms of Service. It looks like you may be using an ad blocker. Video playback is blocked unless YouTube is allowlisted or the ad blocker is disabled.';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(opts={}){
  let now=0,tick,update,listener;
  const calls=[];
  const make=(s,shown=true)=>({innerText:s,getClientRects:()=>shown?[{}]:[],getBoundingClientRect:()=>({width:500,height:100}),closest:()=>null,getAttribute:()=>null});
  const control=make('Allow YouTube Ads',!opts.hiddenControl);
  const panel=make(opts.warning??warning,!opts.hiddenWarning);
  panel.querySelectorAll=()=>opts.noControl?[]:[control];
  const player=make('');player.querySelectorAll=()=>opts.playing?[Object.assign(make(''),{paused:false,ended:false,readyState:4,currentTime:10})]:[];
  const document={visibilityState:opts.hidden?'hidden':'visible',querySelectorAll:s=>s.includes('ytd-enforcement')?(opts.outside?[]:[panel]):[player],addEventListener:(name,fn)=>listener=fn};
  const location={hostname:opts.host??'www.youtube.com',protocol:opts.protocol??'https:',pathname:opts.path??'/watch',search:'?v=test'};
  const context=vm.createContext({document,location,Date:{now:()=>now},getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'}),setInterval:fn=>tick=fn,chrome:{storage:{local:{get:async()=>({prefs:{enabled:true,...opts.prefs}})},onChanged:{addListener:fn=>update=fn}},runtime:{sendMessage:async m=>{calls.push(m);if(opts.failure)throw Error('offline');return {ok:true,reloaded:true};}}}});
  vm.runInContext(source,context);await flush();
  return {calls,location,document,panel,control,state:()=>context.__shieldBlockYoutubeRecovery,advance:async(ms=1200)=>{now+=ms;tick?.();await flush();},update:async prefs=>{update?.({prefs:{newValue:prefs}},'local');await flush();},visible:async()=>{document.visibilityState='visible';listener?.();await flush();}};
}
test('confirmed visible YouTube hard-block warning requests recovery just once',async()=>{
  const f=await fixture();assert.equal(f.state().phase,'confirming');assert.equal(f.calls.length,0);
  await f.advance(649);assert.equal(f.calls.length,0);
  await f.advance(1);assert.equal(f.calls.length,1);assert.equal(f.calls[0].type,'youtubePlaybackBlocked');assert.equal(f.state().blocked,true);assert.equal(f.state().phase,'reloading');
  await f.advance();await f.advance();assert.equal(f.calls.length,1);assert.equal(f.panel.innerText,warning);
});
for(const [name,opts] of Object.entries({
  'hidden warning':{hiddenWarning:true},'hidden allow control':{hiddenControl:true},'no allow control':{noControl:true},
  'soft warning':{warning:'Ad blockers violate YouTube Terms of Service. Playback will be blocked.'},
  'unrelated player error':{warning:'Video playback is blocked. Check your ad blocker.'},
  'outside player':{outside:true},'actively playing':{playing:true},
  'homepage':{path:'/'},'lookalike host':{host:'youtube.com.example.org'},'insecure origin':{protocol:'http:'},'hidden tab':{hidden:true}
}))test('no recovery for '+name,async()=>{const f=await fixture(opts);await f.advance();await f.advance();assert.equal(f.calls.length,0);});
for(const [name,prefs,phase] of [
  ['global pause',{enabled:false},'paused'],['site allowlist',{allowSites:['youtube.com']},'paused'],
  ['compatibility',{compatSites:['youtube.com']},'compatibility'],['player-first retry already active',{youtubePlayerFirst:true},'player-first'],['filter explicitly disabled',{youtubeFilter:false},'blocked'],['auto recovery disabled',{youtubeAutoRecovery:false},'blocked']
])test('recovery respects '+name,async()=>{const f=await fixture({prefs});await f.advance();assert.equal(f.calls.length,0);assert.equal(f.state().phase,phase);assert.equal(f.state().blocked,true);});
test('SPA navigation resets evidence without repeatedly requesting on same route',async()=>{
  const f=await fixture();await f.advance();assert.equal(f.calls.length,1);
  f.location.search='?v=next';await f.advance();assert.equal(f.calls.length,1);await f.advance();assert.equal(f.calls.length,2);
});
test('failure does not cause a retry or reload loop',async()=>{
  const f=await fixture({failure:true});await f.advance();assert.equal(f.state().phase,'error');await f.advance();assert.equal(f.calls.length,1);
});
test('hidden tab begins confirmation only after visibility changes',async()=>{
  const f=await fixture({hidden:true});await f.advance();await f.visible();assert.equal(f.calls.length,0);await f.advance();assert.equal(f.calls.length,1);
});
