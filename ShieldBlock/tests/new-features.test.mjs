import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseFilter,compileLists} from '../filter-compiler.js';
import {compileCustomRules} from '../custom-rules.js';
import {assignCommunityIds,isCommunityId,isBlockedMatch,MAX_COMMUNITY,MAX_CUSTOM} from '../rule-ids.js';
import {createStatistics} from '../statistics.js';

test('custom blocks, exceptions, document exceptions and comments compile with distinct IDs',()=>{
  const c=compileCustomRules('! note\n||ads.example.org^$third-party,script\n@@||example.org/player.js$script\n@@||example.net^$document\n||ads.example.org^$third-party,script');
  assert.equal(c.total,3);assert.deepEqual(c.rules.map(r=>r.action.type),['block','allow','allowAllRequests']);
  assert.equal(c.rules[0].id,60000);assert.equal(c.rules[1].id,61000);assert.equal(c.rules[2].id,61001);
  assert.equal(c.rules[0].priority,50);assert.equal(c.rules[2].priority,60);
  assert.ok(c.rules.every(r=>!isCommunityId(r.id)));
});
test('custom rules reject malformed, dangerous, unsupported and over-limit filters',()=>{
  for(const text of ['||ads.example.org^$constructor','example.org##.sponsored','||ads.example.org^$redirect=noopjs','||ads.example.org^$document','/some-regex/$script','||ads.example.org^$domain=a.com,domain=b.com']){
    assert.throws(()=>compileCustomRules(text),/Line 1/);
  }
  const tooMany=Array.from({length:MAX_CUSTOM+1},(_,i)=>'||ads'+i+'.example.org^').join('\n');
  assert.throws(()=>compileCustomRules(tooMany),/Maximum/);
  assert.throws(()=>compileCustomRules('x'.repeat(100001)),/characters/);
});
test('custom generic rules retain playback safety while document exceptions apply to documents',()=>{
  const c=compileCustomRules('*/ads/banner.js\n@@||example.org^$document');
  assert.equal(c.rules[0].priority,12);assert.ok(!c.rules[0].condition.resourceTypes.includes('media'));
  assert.deepEqual(c.rules[1].condition.resourceTypes,['main_frame']);assert.equal(c.rules[1].action.type,'allowAllRequests');
  assert.equal(parseFilter('@@||example.org^$document,script'),null);
});
test('compiler puts supported exceptions first and handles unknown modifiers safely',()=>{
  const a=compileLists('||ad.example.org^\n@@||example.org^$document\n||tracker.example.net^$constructor','||analytics.example.org^$third-party');
  assert.equal(a.length,3);assert.equal(a[0].action.type,'allowAllRequests');
  assert.equal(a[0].id,100000);assert.ok(a.slice(1).every(r=>r.id>=1000&&r.id<1000+MAX_COMMUNITY));
});
test('stable action ID namespaces remain disjoint at the full list quota',()=>{
  const a=assignCommunityIds(Array.from({length:MAX_COMMUNITY},(_,i)=>({action:{type:i%2?'allow':'block'}})));
  assert.equal(new Set(a.map(r=>r.id)).size,MAX_COMMUNITY);
  for(const r of a){assert.equal(isBlockedMatch({ruleId:r.id,rulesetId:'_dynamic'}),r.action.type==='block');assert.ok(isCommunityId(r.id));}
  assert.equal(isBlockedMatch({ruleId:50000,rulesetId:'_dynamic'}),false);
  assert.equal(isBlockedMatch({ruleId:60000,rulesetId:'_dynamic'}),true);
  assert.equal(isBlockedMatch({ruleId:61000,rulesetId:'_dynamic'}),false);
});
function fakeStats(installType='development',stored={}){
  let listener,removed;const session=stored;
  const api={storage:{session:{get:async k=>({[k]:structuredClone(session[k])}),set:async v=>Object.assign(session,structuredClone(v))}},management:{getSelf:async()=>({installType})},declarativeNetRequest:{onRuleMatchedDebug:{addListener:f=>{listener=f;}}},tabs:{onRemoved:{addListener:f=>{removed=f;}}}};
  const stats=createStatistics(api,{delay:10000});
  const match=(rulesetId,ruleId,tabId=4)=>listener({rule:{rulesetId,ruleId},request:{tabId,url:'https://private.example.org/path?secret=abc'}});
  return {stats,session,match,remove:id=>removed(id)};
}
test('live counters count real block matches, not allowance matches, and store no URLs',async()=>{
  const f=fakeStats();f.stats.setCommunityReady(true);
  await f.stats.snapshot();
  f.match('base',1);f.match('base',90);f.match('streaming',200);f.match('streaming',302);
  f.match('navigation',400,9);f.match('_dynamic',1000);f.match('_dynamic',100000);
  f.match('_dynamic',50000);f.match('_dynamic',60000);f.match('_dynamic',61000);
  const s=await f.stats.snapshot(4);assert.equal(s.available,true);assert.equal(s.total,5);assert.equal(s.tab,4);
  assert.equal((await f.stats.snapshot(9)).tab,1);
  await f.stats.flush();assert.equal(JSON.stringify(f.session).includes('private.example'),false);
  const f2=fakeStats('development',f.session);f2.match('_dynamic',1001,9);f2.stats.setCommunityReady(true,true);
  const next=await f2.stats.snapshot(9);assert.equal(next.total,6);assert.equal(next.tab,2);
  f2.remove(9);assert.equal((await f2.stats.snapshot(9)).tab,0);assert.equal((await f2.stats.snapshot()).total,6);
  await f2.stats.reset();assert.equal((await f2.stats.snapshot(4)).total,0);await f2.stats.flush();
});
test('stats do not count ambiguous old community IDs during migration and report unavailable outside unpacked builds',async()=>{
  const f=fakeStats();f.match('_dynamic',1000);f.match('base',1);f.stats.setCommunityReady(true,false);
  assert.equal((await f.stats.snapshot()).total,1);await f.stats.flush();
  const packed=fakeStats('normal');packed.stats.setCommunityReady(true);packed.match('base',1);
  const result=await packed.stats.snapshot(4);assert.equal(result.available,false);assert.equal(result.total,undefined);
});
test('redirect rules target known ad-click destinations only, with third-party main-frame scope',()=>{
  const rules=JSON.parse(fs.readFileSync(new URL('../navigation-rules.json',import.meta.url)));
  assert.ok(rules.length>=4);
  for(const r of rules){
    assert.equal(r.action.type,'block');assert.equal(r.condition.domainType,'thirdParty');
    assert.deepEqual(r.condition.resourceTypes,['main_frame']);assert.match(r.condition.urlFilter,/\//);
    assert.ok(isBlockedMatch({rulesetId:'navigation',ruleId:r.id}));
  }
});
test('YouTube filter prunes only recognized ad fields from known player payloads',()=>{
  const attrs=new Map();const root={setAttribute:(k,v)=>attrs.set(k,v),hasAttribute:k=>attrs.has(k)};
  const ctx=vm.createContext({location:{hostname:'www.youtube.com',origin:'https://www.youtube.com',href:'https://www.youtube.com/watch?v=abc'},document:{documentElement:root},MutationObserver:class{observe(){}disconnect(){}}});
  vm.runInContext(fs.readFileSync(new URL('../youtube-filter.js',import.meta.url),'utf8'),ctx);
  const output=vm.runInContext(`(()=>{
    const v=JSON.parse('{"playabilityStatus":{"status":"OK"},"streamingData":{"formats":[1]},"videoDetails":{"title":"test"},"adPlacements":[1],"playerAds":[2],"adSlots":[3]}');
    const unrelated=JSON.parse('{"playerConfig":{},"adSlots":[3]}');
    const nested=JSON.parse('[{"response":{"playerResponse":{"videoDetails":{"title":"t"},"adSlots":[5]}}}]');
    return JSON.stringify({v,unrelated,nested});
  })()`,ctx);
  const o=JSON.parse(output);assert.deepEqual(o.v.streamingData,{formats:[1]});assert.deepEqual(o.v.playabilityStatus,{status:'OK'});assert.equal(o.v.adSlots,undefined);assert.deepEqual(o.unrelated.adSlots,[3]);assert.equal(o.nested[0].response.playerResponse.adSlots,undefined);
  attrs.set('data-shieldblock-youtube-filter-disabled','');
  const disabled=vm.runInContext('JSON.stringify(JSON.parse(\'{"videoDetails":{},"adSlots":[1]}\'))',ctx);
  assert.deepEqual(JSON.parse(disabled).adSlots,[1]);
});
