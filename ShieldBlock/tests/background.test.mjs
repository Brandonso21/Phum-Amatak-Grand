import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const store={prefs:{enabled:true,twitchAdvanced:true,allowSites:[]}};
let rules=[],registrations=[],onMessage,alarm=false,badge=null,failDownloads=false,rejectInstall=false,ruleReads=0,enabledSets=['base','streaming','navigation','community'],debug;const session={};let currentTab={id:77,url:"https://www.youtube.com/watch?v=test",active:true};const reloads=[];
const event={addListener(){}};
const chrome={runtime:{id:'shield',getURL:s=>'chrome-extension://shield/'+s,onInstalled:event,onStartup:event,onMessage:{addListener:f=>onMessage=f}},storage:{local:{
  get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,structuredClone(store[k])])),
  set:async values=>Object.assign(store,structuredClone(values))
},session:{get:async k=>({[k]:structuredClone(session[k])}),set:async v=>Object.assign(session,structuredClone(v))}},management:{getSelf:async()=>({installType:'development'})},tabs:{onRemoved:event,get:async id=>{assert.equal(id,77);return structuredClone(currentTab);},reload:async id=>{reloads.push(id);}},declarativeNetRequest:{
  onRuleMatchedDebug:{addListener:f=>{debug=f;}},getEnabledRulesets:async()=>enabledSets.slice(),updateEnabledRulesets:async({enableRulesetIds=[],disableRulesetIds=[]})=>{enabledSets=[...new Set([...enabledSets.filter(x=>!disableRulesetIds.includes(x)),...enableRulesetIds])];},
  getDynamicRules:async()=>{ruleReads++;return structuredClone(rules);},
  updateDynamicRules:async({removeRuleIds=[],addRules=[]})=>{
    if(rejectInstall&&addRules.length>=1000)throw new Error("Simulated Chrome rule validation failure");
    const next=[...rules.filter(r=>!removeRuleIds.includes(r.id)),...structuredClone(addRules)];
    assert.equal(new Set(next.map(r=>r.id)).size,next.length);
    assert.ok(next.length<=30000);rules=next;
  }
},scripting:{
  getRegisteredContentScripts:async()=>structuredClone(registrations),
  registerContentScripts:async s=>{registrations.push(...structuredClone(s));},
  unregisterContentScripts:async({ids})=>{registrations=registrations.filter(s=>!ids.includes(s.id));},
  updateContentScripts:async ss=>{for(const s of ss)Object.assign(registrations.find(r=>r.id===s.id),s);}
},action:{setBadgeText:async({text})=>{badge=text;},setBadgeBackgroundColor:async()=>{}},alarms:{onAlarm:event,get:async()=>alarm,create:async()=>{alarm=true;}}};
globalThis.chrome=chrome;
globalThis.fetch=async url=>{
  if(url.startsWith('chrome-extension:'))return {json:async()=>JSON.parse(await fs.readFile(new URL('../'+url.split('/').pop(),import.meta.url),'utf8'))};
  if(failDownloads)throw new Error('Simulated offline network');
  const lines=Array.from({length:1800},(_,i)=>'||test'+i+'.example.net/ad-serving/banner-script.js$script,third-party').join('\n');
  return {ok:true,text:async()=>('[Adblock Plus 2.0]\n! Version: test\n'+lines+'\n!'+'.'.repeat(200000))};
};
await import('../background.js');
const call=(type,extra={})=>new Promise(resolve=>onMessage({type,...extra},{id:'shield',url:chrome.runtime.getURL('popup.html')},resolve));
test('background initialization and popup commands run end-to-end using Chrome API mocks',async()=>{
  let result=await call('status');assert.equal(result.ok,true);assert.equal(result.prefs.twitchAdvanced,false);assert.ok(result.filterInfo.total>10000);assert.ok(result.filterInfo.sourceFilters>100000);assert.equal(result.filterInfo.mode,'static');assert.ok(enabledSets.includes('community'));assert.equal(badge,'ON');assert.equal(alarm,true);
  assert.equal(result.prefs.cosmeticFiltering,true);assert.equal(result.prefs.primeVideoFilter,false);assert.equal(result.prefs.primeVideoMuteAds,false);assert.ok(!enabledSets.includes('primevideo'));
  const count=rules.length;const startupReads=ruleReads;
  assert.equal(result.stats.available,true);assert.equal(result.prefs.youtubeFilter,true);assert.equal(result.youtubeInfo.registered,true);
  result=await call('compat',{host:'example.org'});assert.deepEqual(result.prefs.compatSites,['example.org']);assert.ok(rules.some(r=>r.id===50003));assert.equal(rules.length,count+1);
  result=await call('compat',{host:'example.org'});assert.deepEqual(result.prefs.compatSites,[]);assert.ok(!rules.some(r=>r.id===50003));
  result=await call('twitchAdvanced',{enabled:true});assert.equal(result.twitchInfo.registered,true);assert.equal(registrations.filter(r=>r.id.includes('twitch')).length,1);assert.equal(registrations.filter(r=>r.id.includes('youtube')).length,1);
  result=await call('compat',{host:'twitch.tv'});assert.equal(result.twitchInfo.registered,false);assert.equal(registrations.filter(r=>r.id.includes('twitch')).length,0);assert.equal(registrations.filter(r=>r.id.includes('youtube')).length,1);
  result=await call('global',{enabled:false});assert.equal(badge,'OFF');assert.ok(rules.some(r=>r.id===50000));assert.ok(!rules.some(r=>r.id===50003));
  result=await call('global',{enabled:true});assert.equal(badge,'ON');assert.ok(!rules.some(r=>r.id===50000));assert.ok(rules.some(r=>r.id===50003));
  result=await call('site',{host:'example.org'});assert.ok(rules.some(r=>r.id===50001));assert.ok(rules.some(r=>r.id===50002));
  assert.equal(onMessage({type:'global',enabled:false},{id:'shield',tab:{id:1},url:'https://example.org'},()=>{}),false);
  assert.equal(ruleReads,startupReads,'settings changes should not reread community rules');
  result=await call('primeVideoFilter',{enabled:true});assert.equal(result.prefs.primeVideoFilter,true);assert.ok(enabledSets.includes('primevideo'));
  result=await call('primeVideoMuteAds',{enabled:true});assert.equal(result.prefs.primeVideoMuteAds,true);
  result=await call('primeVideoFilter',{enabled:false});assert.ok(!enabledSets.includes('primevideo'));
  result=await call('blockAdRedirects',{enabled:false});assert.ok(!enabledSets.includes('navigation'));
  result=await call('blockAdRedirects',{enabled:true});assert.ok(enabledSets.includes('navigation'));
  result=await call('manageSite',{list:'allowSites',operation:'add',host:'new.example.net'});assert.ok(result.prefs.allowSites.includes('new.example.net'));
  result=await call('manageSite',{list:'allowSites',operation:'remove',host:'new.example.net'});assert.ok(!result.prefs.allowSites.includes('new.example.net'));
  result=await call('customRules',{text:'||ads.example.org^$script\n@@||example.org/player.js$script'});assert.equal(result.customRules.total,2);assert.ok(rules.some(r=>r.id===60000));assert.ok(rules.some(r=>r.id===61000));
  const cosmetic=await new Promise(resolve=>onMessage({type:'cosmeticRules'},{id:'shield',url:'https://example.org/',frameId:0},resolve));assert.ok(cosmetic.ok);assert.ok(cosmetic.generic.length>10000);
  assert.equal(onMessage({type:'cosmeticRules'},{id:'shield',url:'https://example.org/',frameId:2},()=>{}),false);
  const savedCustom=structuredClone(rules);result=await call('customRules',{text:'||bad.example.org^$redirect=noopjs'});assert.equal(result.ok,false);assert.deepEqual(rules,savedCustom);
  result=await call('global',{enabled:false});assert.ok(rules.some(r=>r.id===60000));result=await call('global',{enabled:true});
  debug({rule:{rulesetId:'base',ruleId:1},request:{tabId:77}});debug({rule:{rulesetId:'base',ruleId:90},request:{tabId:77}});
  result=await call('stats',{tabId:77});assert.equal(result.stats.total,1);assert.equal(result.stats.tab,1);
  result=await new Promise(resolve=>onMessage({type:'status'},{id:'shield',tab:{id:2},url:chrome.runtime.getURL('dashboard.html')+'#sites'},resolve));assert.equal(result.ok,true);
  const oldRules=structuredClone(rules);failDownloads=true;result=await call('refresh');assert.match(result.filterInfo.error,/Previous rules/);assert.deepEqual(rules,oldRules);
  failDownloads=false;rejectInstall=true;result=await call('refresh');assert.match(result.filterInfo.error,/Previous rules/);assert.ok(enabledSets.includes('community'));assert.deepEqual(rules,oldRules);rejectInstall=false;
  result=await call('refresh');assert.equal(result.filterInfo.total,1800);assert.equal(result.filterInfo.mode,'dynamic');assert.ok(!enabledSets.includes('community'));assert.equal(result.filterInfo.error,null);assert.ok(rules.some(r=>r.id===50003));assert.ok(rules.some(r=>r.id===60000));assert.ok(rules.some(r=>r.id===61000));
  result=await call('resetStats');assert.equal(result.stats.total,0);
});

test('YouTube warning recovery validates sender, changes only YouTube and reloads at most once',async()=>{
  const sender={id:'shield',url:currentTab.url,tab:{id:77},frameId:0,documentLifecycle:'active'};
  const report=(s=sender)=>new Promise(resolve=>onMessage({type:'youtubePlaybackBlocked'},s,resolve));
  for(const bad of [{...sender,id:'other'},{...sender,frameId:2},{...sender,url:'https://youtube.com.example.org/watch?v=test'},{...sender,documentLifecycle:'prerender'},{...sender,url:'https://www.youtube.com/'}])assert.equal(onMessage({type:'youtubePlaybackBlocked'},bad,()=>{}),false);
  currentTab.active=false;assert.equal((await report()).reloaded,false);currentTab.active=true;
  assert.equal((await report({...sender,url:'https://www.youtube.com/watch?v=old'})).reloaded,false);
  await call('youtubeFilter',{enabled:true});
  assert.ok(registrations.some(r=>r.id.toLowerCase().includes('youtube')));
  const before=await call('status');
  assert.equal(before.prefs.youtubeAutoRecovery,true);
  assert.deepEqual(await report(),{ok:true,reloaded:true,reason:'player-first'});
  const after=await call('status');assert.equal(after.prefs.enabled,true);assert.deepEqual(after.prefs.allowSites,before.prefs.allowSites);
  assert.deepEqual(after.prefs.compatSites,before.prefs.compatSites);
  assert.equal(after.prefs.youtubePlayerFirst,true);assert.equal(after.prefs.youtubeFilter,true);assert.equal(after.prefs.youtubeShortenAds,true);
  assert.equal(rules.filter(r=>r.id>=50004&&r.id<=50006).length,3);
  assert.ok(registrations.some(r=>r.id==='shieldblock-youtube-early-v3'));
  assert.equal((await report()).reloaded,false);assert.deepEqual(reloads,[77]);
  debug({rule:{rulesetId:'_dynamic',ruleId:50004},request:{tabId:77}});
  assert.equal((await call('stats',{tabId:77})).stats.total,0);
  const paused=await call('youtubePlaybackMode',{tabId:77,mode:'pause'});assert.equal(paused.ok,true);assert.ok(paused.prefs.allowSites.includes('youtube.com'));assert.equal(reloads.length,2);
  const restored=await call('youtubePlaybackMode',{tabId:77,mode:'restore'});assert.equal(restored.ok,true);assert.equal(restored.prefs.youtubeAutoRecovery,true);assert.equal(restored.prefs.youtubeFilter,true);assert.equal(restored.prefs.youtubePlayerFirst,false);
  assert.deepEqual(restored.prefs.allowSites,before.prefs.allowSites);assert.deepEqual(restored.prefs.compatSites,before.prefs.compatSites);assert.equal(reloads.length,3);
  await call('youtubeAutoRecovery',{enabled:false});assert.equal((await report()).reloaded,false);assert.equal(reloads.length,3);
  assert.ok(!rules.some(r=>r.id>=50004&&r.id<=50006));
  currentTab.url='https://example.org/';assert.equal((await call('youtubePlaybackMode',{tabId:77,mode:'pause'})).ok,false);assert.equal(reloads.length,3);
});
