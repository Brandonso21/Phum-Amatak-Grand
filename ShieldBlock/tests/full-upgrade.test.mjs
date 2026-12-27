import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {compileNetworkLists,parseFilter} from '../filter-compiler.js';
import {compileCosmetics,resolveCosmetics} from '../cosmetic-compiler.js';
import {createStatistics} from '../statistics.js';
import {isBlockedMatch} from '../rule-ids.js';

test('domain compression retains distinct conditions and represents every source filter',()=>{
 const text=['||ads.one.test^$third-party,script','||ads.two.test^$script,third-party','||ads.three.test^$image','||ads.four.test^$script,domain=example.org','||ads.one.test/path^$script','@@||ads.one.test/player.js$script','||ads.one.test^$third-party,script'].join('\n');
 const result=compileNetworkLists(text,'');assert.equal(result.sourceFilters,6);assert.equal(result.supportedFilters,6);assert.equal(result.rules.length,5);
 const grouped=result.rules.find(r=>r.condition.requestDomains);
 assert.deepEqual(grouped.condition.requestDomains,['ads.one.test','ads.two.test']);
 assert.deepEqual(grouped.condition.resourceTypes,['script']);assert.equal(grouped.condition.domainType,'thirdParty');
 assert.equal(grouped.priority,parseFilter('||ads.one.test^$third-party,script').priority);
 assert.ok(result.rules.some(r=>r.condition.urlFilter==='||ads.one.test/path^'));
 assert.ok(result.rules.some(r=>r.action.type==='allow'));
});
test('large host list groups into bounded request-domain chunks rather than losing coverage',()=>{
 const text=Array.from({length:1250},(_,i)=>'||host'+i+'.example.test^$third-party').join('\n');
 const result=compileNetworkLists(text,'');
 assert.equal(result.sourceFilters,1250);assert.equal(result.rules.length,10);
 assert.ok(result.rules.every(r=>r.condition.requestDomains.length<=128));
 assert.equal(new Set(result.rules.flatMap(r=>r.condition.requestDomains)).size,1250);
});
test('EasyList cosmetics use exact site exceptions, exclusions and simple disable switches',()=>{
 const data=compileCosmetics('##.ad-banner\n##.promo\nexample.org,~safe.example.org##.local-ad\n~site.test##.elsewhere\nexample.org#@#.promo\n@@||site.test^$generichide\nsite.test##.specific\n@@||all.test^$elemhide\nall.test##.specific\n##+js(fake)\n##div:has-text(abc)\n##a{display:none}\n');
 const site=resolveCosmetics(data,'sub.example.org');assert.ok(site.generic.includes('.ad-banner'));assert.ok(!site.generic.includes('.promo'));assert.ok(site.specific.includes('.local-ad'));assert.ok(site.generic.includes('.elsewhere'));
 assert.ok(!resolveCosmetics(data,'safe.example.org').specific.includes('.local-ad'));assert.ok(!resolveCosmetics(data,'example.org.evil.test').specific.includes('.local-ad'));
 const disabled=resolveCosmetics(data,'site.test');assert.equal(disabled.generic.length,0);assert.deepEqual(disabled.specific,['.specific']);
 assert.deepEqual(resolveCosmetics(data,'sub.all.test').generic,[]);assert.deepEqual(resolveCosmetics(data,'sub.all.test').specific,[]);
 assert.ok(!data.generic.some(s=>s.includes('+js')||s.includes('has-text')||s.includes('{')));
});
test('persistent counters track static/dynamic block matches, never allowances, across browser sessions',async()=>{
 const local={};let session={};
 function setup(){
   let callback;
   const api={storage:{local:{get:async k=>({[k]:structuredClone(local[k])}),set:async v=>Object.assign(local,structuredClone(v))},session:{get:async k=>({[k]:structuredClone(session[k])}),set:async v=>Object.assign(session,structuredClone(v))}},management:{getSelf:async()=>({installType:'development'})},declarativeNetRequest:{onRuleMatchedDebug:{addListener:f=>callback=f}},tabs:{onRemoved:{addListener(){}}}};
   const stats=createStatistics(api,{delay:100000});stats.setCommunityReady(true);
   return {stats,match:(rs,id)=>callback({rule:{rulesetId:rs,ruleId:id},request:{tabId:7,url:'https://secret.example/path'}})};
 }
 const a=setup();await a.stats.snapshot(7);
 for(const [rs,id] of [['community',1000],['community',100000],['base',1],['_dynamic',1000],['_dynamic',50001]])a.match(rs,id);
 let result=await a.stats.snapshot(7);assert.equal(result.total,3);assert.equal(result.lifetime,3);assert.ok(result.firstBlock&&result.lastBlock);
 await a.stats.flush();assert.ok(!JSON.stringify(local).includes('secret.example'));assert.ok(!JSON.stringify(session).includes('secret.example'));
 const b=setup();assert.equal((await b.stats.snapshot(7)).lifetime,3);assert.equal((await b.stats.snapshot(7)).total,3);
 session={};const c=setup();result=await c.stats.snapshot(7);assert.equal(result.total,0);assert.equal(result.lifetime,3);c.match('community',1001);
 assert.equal((await c.stats.snapshot(7)).lifetime,4);await c.stats.reset();
 assert.equal((await c.stats.snapshot(7)).lifetime,0);assert.equal((await c.stats.snapshot(7)).firstBlock,null);
 assert.equal(isBlockedMatch({rulesetId:'community',ruleId:100000}),false);
});
const cosmeticScript=fs.readFileSync(new URL('../cosmetic.js',import.meta.url),'utf8');
const flush=()=>new Promise(r=>setImmediate(r));
async function fixture({prefs={},host='news.example.org',generic=['.ad-banner','#ad-slot'],specific=['.site-ad']}={}){
 const attr='data-shieldblock-cosmetic-hidden',active='data-shieldblock-cosmetic-active';
 const root={attributes:new Set(),setAttribute(k){this.attributes.add(k);},removeAttribute(k){this.attributes.delete(k);}};
 let changes,observe,scheduled=null;
 const nodes=[];
 function add(cls,id='',opts={}){
   const node={id,classList:cls?cls.split(' '):[],isConnected:true,attributes:new Set(),opts,parentElement:null,
     matches(s){return s.split(',').some(x=>x.trim()==='#'+this.id&&!!this.id||this.classList.some(c=>x.trim()==='.'+c)||x.trim()==='iframe'&&this.opts.iframe||x.trim()==='article'&&this.opts.article);},
     closest(s){return s.includes('paywall')&&this.opts.paywall||s.includes('video')&&this.opts.player||s.includes('[hidden]')&&this.opts.hidden?this:null;},
     querySelector(s){return (this.opts.containsVideo&&s.includes('video')||this.opts.containsForm&&s.includes('form'))?{}:null;},
     querySelectorAll(s){return this.opts.unknownIframe&&s==='iframe'?[{id:'frame',getAttribute:()=>''}]:[];},
     getAttribute(k){return this.attributes.has(k)?'':null;},
     setAttribute(k){this.attributes.add(k);},removeAttribute(k){this.attributes.delete(k);},
     getClientRects(){return this.opts.hidden||this.attributes.has(attr)?[]:[{}];}};
   nodes.push(node);return node;
 }
 const document={documentElement:root,querySelector:()=>null,querySelectorAll:s=>s==='[id],[class]'?nodes.filter(n=>n.isConnected):nodes.filter(n=>n.isConnected&&n.matches(s))};
 const chrome={runtime:{sendMessage:async()=>({ok:true,generic,specific})},storage:{local:{get:async()=>({prefs})},onChanged:{addListener:f=>changes=f}}};
 const ctx={document,chrome,location:{hostname:host,pathname:'/',href:'https://'+host+'/'},URL,Date,Set,Map,
   MutationObserver:class{constructor(f){observe=f;}observe(){}disconnect(){observe=null;}},
   setTimeout:f=>{scheduled=f;return 1;},clearTimeout:()=>{scheduled=null;},
   getComputedStyle:el=>({display:el.attributes.has(attr)&&root.attributes.has(active)?'none':'block',visibility:'visible',opacity:'1'})};
 vm.runInNewContext(cosmeticScript,ctx);await flush();await flush();
 return {add,nodes,root,state:ctx.__shieldBlockCosmeticState,tick:()=>{const f=scheduled;scheduled=null;f?.();},mutate:()=>observe?.(),prefs:p=>changes({prefs:{newValue:p}},'local'),hidden:e=>e.attributes.has(attr)};
}
test('cosmetic engine hides only visible matching ad elements and counts actual display changes',async()=>{
 const f=await fixture(),banner=f.add('ad-banner'),normal=f.add('article-text'),alreadyHidden=f.add('ad-banner','',{hidden:true}),site=f.add('site-ad');
 f.tick();assert.equal(f.hidden(banner),true);assert.equal(f.hidden(site),true);assert.equal(f.hidden(normal),false);assert.equal(f.hidden(alreadyHidden),false);assert.equal(f.state.hidden,2);
 const late=f.add('','ad-slot');f.mutate();f.tick();assert.equal(f.hidden(late),true);assert.equal(f.state.hidden,3);
 f.mutate();f.tick();assert.equal(f.state.hidden,3);
});
test('cosmetic engine protects playback, sensitive containers, forms and non-ad iframes',async()=>{
 const f=await fixture();const elements=[f.add('ad-banner','',{containsVideo:true}),f.add('ad-banner','',{paywall:true}),f.add('ad-banner','',{containsForm:true}),f.add('ad-banner','',{player:true}),f.add('ad-banner','',{unknownIframe:true}),f.add('ad-banner','',{article:true})];
 f.tick();assert.ok(elements.every(e=>!f.hidden(e)));assert.equal(f.state.hidden,0);
});
test('cosmetic hiding reverses on pause, compatibility, selector change and removed content',async()=>{
 const f=await fixture(),one=f.add('ad-banner'),two=f.add('site-ad');
 f.tick();assert.equal(f.state.hidden,2);
 one.classList=['ordinary'];two.isConnected=false;f.mutate();f.tick();assert.equal(f.state.hidden,0);assert.ok(!f.hidden(one));
 const three=f.add('ad-banner');f.mutate();f.tick();assert.equal(f.state.hidden,1);f.prefs({compatSites:['example.org']});assert.equal(f.hidden(three),false);assert.equal(f.state.hidden,0);
 f.prefs({enabled:true});f.tick();assert.equal(f.hidden(three),true);f.prefs({cosmeticFiltering:false});assert.equal(f.hidden(three),false);
});
test('dedicated video domains and paused sites suppress new cosmetic filtering',async()=>{
 for(const opts of [{host:'www.youtube.com'},{host:'www.primevideo.com'},{prefs:{enabled:false}},{prefs:{allowSites:['example.org']}}]){
  const f=await fixture(opts),ad=f.add('ad-banner');f.tick();assert.equal(f.hidden(ad),false);
 }
});

test('every packaged static rule has correct verified-stat classification, and static quota is respected',()=>{
 let total=0;
 for(const name of ['base','streaming','navigation','primevideo','community']){
  const rs=JSON.parse(fs.readFileSync(new URL('../'+name+'-rules.json',import.meta.url),'utf8'));
  total+=rs.length;
  for(const r of rs)assert.equal(isBlockedMatch({rulesetId:name,ruleId:r.id}),r.action.type==='block',name+':'+r.id);
 }
 assert.ok(total<30000);
});
