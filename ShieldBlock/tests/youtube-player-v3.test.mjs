import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {syncYoutubeRegistration} from '../youtube-registration.js';
const script=fs.readFileSync(new URL('../youtube-filter.js',import.meta.url),'utf8');
const origin='https://www.youtube.com';
const payload=()=>({playabilityStatus:{status:'OK'},videoDetails:{videoId:'abc',isLive:true},streamingData:{formats:[{url:'https://media.example/video'}]},adPlacements:[{id:'a'}],playerAds:[{id:'b'}],adSlots:[{id:'c'}]});
const adFree=o=>{assert.equal(o.adPlacements,undefined);assert.equal(o.playerAds,undefined);assert.equal(o.adSlots,undefined);assert.deepEqual(o.videoDetails,payload().videoDetails);assert.deepEqual(o.playabilityStatus,payload().playabilityStatus);assert.deepEqual(o.streamingData,payload().streamingData);};
function fixture(options={}){
  const attrs=new Map(),root={setAttribute:(k,v)=>attrs.set(k,v),hasAttribute:k=>attrs.has(k)};
  // Browser-shaped XHR mock invokes the native descriptor per instance.
  // Response instances below use Node's real Fetch Response implementation.
  class XHR{constructor(url,raw){this.responseURL=url;this.readyState=4;this.raw=raw;}get responseText(){if(typeof this.raw!=='string')throw new TypeError('Invalid response type');return this.raw;}get response(){return this.raw;}}
  const fetchCalls=[];
  const response=(url,body,status=200)=>{const r=new Response(body,{status,headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r;};
  const context=vm.createContext({
    URL,Response,XMLHttpRequest:XHR,
    location:{hostname:options.host||'www.youtube.com',origin,href:origin+'/watch?v=abc'},
    document:{documentElement:root},MutationObserver:class{observe(){}disconnect(){}},
    fetch:async input=>{const url=new URL(typeof input==='string'?input:input.url||input.href,origin).href;fetchCalls.push(url);return response(options.redirect||url,options.body||JSON.stringify(payload()),options.status||200);}
  });
  const descriptors=Object.fromEntries(['json','text'].map(k=>[k,Object.getOwnPropertyDescriptor(Response.prototype,k)]));
  vm.runInContext(script,context);
  return {context,attrs,fetchCalls,makeResponse:response,run:s=>vm.runInContext(s,context),cleanup(){for(const [k,v] of Object.entries(descriptors))Object.defineProperty(Response.prototype,k,v);}};
}
const withFixture=(opts,fn)=>async()=>{const f=fixture(opts);try{await fn(f);}finally{f.cleanup();}};
test('new resolve_url prefetch and nested envelopes prune metadata without touching live-media data',withFixture({},f=>{
  const p=payload(),env={endpoint:{watchEndpoint:{unserializedPrefetchData:{playerResponse:p}}}};
  const processed=f.run('JSON.parse('+JSON.stringify(JSON.stringify(env))+')');
  adFree(JSON.parse(JSON.stringify(processed.endpoint.watchEndpoint.unserializedPrefetchData.playerResponse)));
  assert.equal(f.attrs.get('data-shieldblock-youtube-filter-count'),'3');
  assert.deepEqual(JSON.parse(f.run('JSON.stringify(JSON.parse(\'{"ordinary":{"adSlots":[1]},"adSlots":[2]}\'))')),{ordinary:{adSlots:[1]},adSlots:[2]});
}));
test('initial data and serialized player response paths remove only recognized metadata',withFixture({},f=>{
  f.context.input=JSON.stringify(payload());
  const output=f.run('ytInitialPlayerResponse=JSON.parse(input); ytInitialData={response:{player_response:input}}; JSON.stringify([ytInitialPlayerResponse,JSON.parse(ytInitialData.response.player_response)])');
  JSON.parse(output).forEach(adFree);
  assert.equal(f.attrs.get('data-shieldblock-youtube-filter-count'),'6');
}));
for(const path of ['/youtubei/v1/player?key=test','/youtubei/v1/get_watch','/youtubei/v1/resolve_url','/watch?v=abc','/playlist?list=abc']){
  test('Fetch native response parsing covers '+path,withFixture({},async f=>{
    const r=await f.run('fetch('+JSON.stringify(path)+')');
    assert.ok(r instanceof Response);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/json');assert.equal(r.bodyUsed,false);
    const copy=r.clone();adFree(await r.json());assert.equal(r.bodyUsed,true);adFree(JSON.parse(await copy.text()));
    assert.deepEqual(f.fetchCalls,[new URL(path,origin).href]);
  }));
}
test('direct native Response prototype parsing on selected endpoint works',withFixture({},async f=>{
  const r=f.makeResponse(origin+'/youtubei/v1/player',JSON.stringify(payload()));
  adFree(await Response.prototype.json.call(r));
  assert.equal(f.attrs.get('data-shieldblock-youtube-filter-count'),'3');
}));
test('XHR text and object response paths handle real metadata and preserve XSSI prefix',withFixture({},f=>{
  f.context.body=JSON.stringify(payload());
  const out=f.run('(()=>{const x=new XMLHttpRequest("/youtubei/v1/resolve_url",body);return [x.responseText,x.responseText]} )()');
  for(const x of out)adFree(JSON.parse(x));
  assert.equal(f.attrs.get('data-shieldblock-youtube-filter-count'),'3','cache prevents recounting repeated XHR getters');
  f.context.prefixed=")]}'\n"+JSON.stringify(payload());
  const y=f.run('new XMLHttpRequest("https://www.youtube.com/youtubei/v1/player",prefixed).responseText');
  assert.ok(y.startsWith(")]}'\n"));adFree(JSON.parse(y.slice(5)));
  f.context.object=payload();
  const obj=f.run('new XMLHttpRequest("https://www.youtube.com/youtubei/v1/get_watch",object).response');adFree(obj);
}));
for(const [label,path,options] of [
  ['unrelated same-origin','/youtubei/v1/browse',{}],
  ['lookalike endpoint','/youtubei/v1/player-extra',{}],
  ['third party','https://other.example/youtubei/v1/player',{}],
  ['cross-origin redirect','/youtubei/v1/player',{redirect:'https://other.example/youtubei/v1/player'}],
  ['failed response','/youtubei/v1/player',{status:403}]
]){
  test('does not modify '+label,withFixture(options,async f=>{
    const r=await f.run('fetch('+JSON.stringify(path)+')');
    assert.deepEqual(await r.json(),payload());
    assert.equal(f.attrs.get('data-shieldblock-youtube-filter-count'),'0');
  }));
}
test('explicit pause passes native player response through',withFixture({},async f=>{
  f.attrs.set('data-shieldblock-youtube-filter-disabled','');
  const r=await f.run('fetch("/youtubei/v1/player")');assert.deepEqual(await r.json(),payload());
  assert.equal(f.attrs.get('data-shieldblock-youtube-filter-count'),'0');
}));
test('registration replaces obsolete early script and respects unrelated exclusion',async()=>{
  let registrations=[{id:'shieldblock-youtube-early-v2'},{id:'unrelated'}];
  const api={getRegisteredContentScripts:async()=>registrations,unregisterContentScripts:async({ids})=>registrations=registrations.filter(r=>!ids.includes(r.id)),registerContentScripts:async rs=>registrations.push(...rs)};
  const result=await syncYoutubeRegistration({enabled:true,youtubeFilter:true,youtubePlayerFirst:true,allowSites:[],compatSites:['studio.youtube.com']},api);
  assert.equal(result.registered,true);assert.equal(registrations.length,2);assert.ok(registrations.some(r=>r.id==='unrelated'));
  const engine=registrations.find(r=>r.id==='shieldblock-youtube-early-v3');
  assert.equal(engine.world,'MAIN');assert.equal(engine.runAt,'document_start');assert.deepEqual(engine.excludeMatches,['https://*.studio.youtube.com/*']);
});
