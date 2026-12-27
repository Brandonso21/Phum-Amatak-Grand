import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {DEFAULTS} from '../playback-protection.js';
const source=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('popup and dashboard markup have unique IDs, linked scripts and no missing statically referenced controls',()=>{
  for(const page of ['popup','dashboard']){
    const html=source(page+'.html'),js=source(page+'.js');
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length);
    for(const [,id] of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),page+' missing '+id);
    assert.ok(html.includes('src="'+page+'.js"'));assert.ok(html.includes('href="'+page+'.css"'));
    assert.ok(!html.match(/<[^>]+\bon(?:click|change|submit)=/));
  }
});
class El{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.attrs={};this.dataset={};this.textContent='';this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.classList={toggle(){},add(){}};}
  append(...els){this.children.push(...els);}replaceChildren(...els){this.children=els;}setAttribute(k,v){this.attrs[k]=v;}removeAttribute(k){delete this.attrs[k];}
  querySelector(s){return s==='button'?this.children.find(x=>x.tagName==='BUTTON'):null;}
}
function makeUI(page,options={}){
  const html=source(page+'.html'),elements={};
  for(const m of html.matchAll(/<([a-z][a-z0-9-]*)\b[^>]*\bid="([^"]+)"/gi)){elements[m[2]]=new El(m[1]);elements[m[2]].id=m[2];}
  for(const id of ['allowForm','compatForm'])if(elements[id])elements[id].append(new El('button'));
  const nav=['overview','sites','rules','settings'].map(view=>{const e=new El('button');e.dataset.view=view;return e;});
  const views=nav.map(x=>elements[x.dataset.view]).filter(Boolean);
  const body=new El('body');
  const document={hidden:false,getElementById:id=>elements[id],querySelectorAll:s=>s==='.view'?views:s==='[data-view]'?nav:[],createElement:(tag)=>{
    const el=new El(tag);Object.defineProperty(el,'id',{set(v){elements[v]=el;},get(){return Object.keys(elements).find(k=>elements[k]===el);}});return el;
  },body};
  const model={ok:true,prefs:structuredClone(DEFAULTS),filterInfo:{total:13905,sourceFilters:111967,cosmeticTotal:23945,updated:'2026-12-18T19:14:00Z',source:'Bundled'},customRules:{text:'',total:0},stats:{available:true,total:17,lifetime:42,firstBlock:1,lastBlock:2,tab:3,communityReady:true,started:Date.now()}};
  Object.assign(model.prefs,options.prefs||{}); const calls=[];let dashboardOpened=false,closed=false;
  async function sendMessage(message){
    calls.push(message);
    const {type,...x}=message;
    if(type==='stats')return {ok:true,stats:structuredClone(model.stats)};
    if(type==='youtubePlaybackMode'){if(x.mode==='compat')model.prefs.compatSites.push('youtube.com');if(x.mode==='pause')model.prefs.allowSites.push('youtube.com');if(x.mode==='restore'){model.prefs.allowSites=[];model.prefs.compatSites=[];model.prefs.youtubeAutoRecovery=true;model.prefs.youtubeFilter=true;model.prefs.youtubeShortenAds=true;model.prefs.youtubePlayerFirst=false;}}
    if(type==='global')model.prefs.enabled=x.enabled;
    if(type==='refresh')model.filterInfo.source='EasyList + EasyPrivacy';
    if(type==='resetStats'){model.stats.total=0;model.stats.lifetime=0;}
    if(type==='manageSite'){
      if(x.operation==='add')model.prefs[x.list].push(x.host);else model.prefs[x.list]=model.prefs[x.list].filter(h=>h!==x.host);
    }
    if(type==='site')model.prefs.allowSites.push(x.host);
    if(type==='customRules'){
      if(x.text==='invalid')return {ok:false,error:'Invalid filter.'};
      model.customRules={text:x.text,total:x.text?1:0};
    }
    if(Object.hasOwn(model.prefs,type)&&typeof x.enabled==='boolean')model.prefs[type]=x.enabled;
    return structuredClone(model);
  }
  const chrome={runtime:{getManifest:()=>({version:'3.2.0'}),sendMessage,openOptionsPage:async()=>{dashboardOpened=true;}},storage:{onChanged:{addListener(){}}},tabs:{query:async()=>[{id:77,url:options.url||'https://example.org/'}],sendMessage:async()=>({initialized:true,version:'3.2.0',active:true,...options.pageStatus}),reload:async()=>{}},scripting:{}};
  const context={document,chrome,window:{addEventListener(){},close(){closed=true;}},location:{hash:''},URL,Date,setInterval:()=>1};
  vm.runInNewContext(source(page+'.js'),context);
  return {elements,nav,model,calls,dashboardOpened:()=>dashboardOpened,closed:()=>closed};
}
const flush=()=>new Promise(r=>setImmediate(r));
test('dashboard controls send real commands and render resulting state',async()=>{
  const {elements:e,nav,model,calls}=makeUI('dashboard');await flush();assert.equal(e.sessionTotal.textContent,'17');assert.equal(e.lifetimeTotal.textContent,'42');assert.equal(e.sourceRules.textContent,'111,967');assert.equal(e.totalRules.textContent,'13,905');
  await e.globalToggle.onclick();assert.equal(model.prefs.enabled,false);assert.equal(e.globalStatus.textContent,'Protection paused');
  await e.globalToggle.onclick();assert.equal(model.prefs.enabled,true);
  nav[1].onclick();assert.equal(e.sites.hidden,false);assert.equal(e.overview.hidden,true);
  e.allowInput.value='example.org';await e.allowForm.onsubmit({preventDefault(){}});assert.deepEqual(model.prefs.allowSites,['example.org']);
  await e.allowList.children[0].children[1].onclick();assert.deepEqual(model.prefs.allowSites,[]);
  e.compatInput.value='video.example.org';await e.compatForm.onsubmit({preventDefault(){}});assert.deepEqual(model.prefs.compatSites,['video.example.org']);
  nav[2].onclick();e.ruleEditor.value='||ads.example.org^';e.ruleEditor.oninput();assert.equal(e.saveRules.disabled,false);await e.saveRules.onclick();assert.equal(model.customRules.total,1);assert.equal(e.ruleCount.textContent,'1 installed');
  e.ruleEditor.value='invalid';e.ruleEditor.oninput();await e.saveRules.onclick();assert.equal(e.ruleError.hidden,false);assert.equal(model.customRules.text,'||ads.example.org^');e.revertRules.onclick();assert.equal(e.ruleEditor.value,'||ads.example.org^');
  nav[3].onclick();e.blockAdRedirects.checked=false;await e.blockAdRedirects.onchange();assert.equal(model.prefs.blockAdRedirects,false);
  e.primeVideoFilter.checked=true;await e.primeVideoFilter.onchange();assert.equal(model.prefs.primeVideoFilter,true);
  e.primeVideoMuteAds.checked=true;await e.primeVideoMuteAds.onchange();assert.equal(model.prefs.primeVideoMuteAds,true);
  nav[0].onclick();await e.refresh.onclick();assert.equal(model.filterInfo.source,'EasyList + EasyPrivacy');await e.resetStats.onclick();assert.equal(e.sessionTotal.textContent,'0');
  assert.ok(calls.some(c=>c.type==='customRules'));assert.ok(calls.some(c=>c.type==='manageSite'));
});
test('toolbar renders actual tab and session counts and opens the full dashboard',async()=>{
  const f=makeUI('popup');await flush();assert.equal(f.elements.tabCount.textContent,'3');assert.equal(f.elements.sessionCount.textContent,'17');assert.equal(f.elements.lifetimeCount.textContent,'42');
  f.elements.openDashboard.onclick();await flush();assert.equal(f.dashboardOpened(),true);
  await f.elements.siteToggle.onclick();assert.deepEqual(f.model.prefs.allowSites,['example.org']);
  f.elements.primeVideoFilter.checked=true;await f.elements.primeVideoFilter.onchange();assert.equal(f.model.prefs.primeVideoFilter,true);
  f.elements.primeVideoMuteAds.checked=true;await f.elements.primeVideoMuteAds.onchange();assert.equal(f.model.prefs.primeVideoMuteAds,true);
  f.elements.blockAdRedirects.checked=false;await f.elements.blockAdRedirects.onchange();assert.equal(f.model.prefs.blockAdRedirects,false);
});

test('YouTube toolbar recovery controls are connected to the correct worker commands',async()=>{
  const url='https://www.youtube.com/watch?v=test';
  const f=makeUI('popup',{url,pageStatus:{youtubeWarning:true,youtubeRecoveryPhase:'blocked',engineReady:true,filteredFields:3,skipClicks:1,youtubeShortenCount:2}});await flush();
  assert.equal(f.elements.youtubeRecoveryPanel.hidden,false);
  assert.match(f.elements.youtubeRecoveryNote.textContent,/Confirmed YouTube playback warning/);assert.match(f.elements.youtubeDiagnostics.textContent,/Engine: loaded · 3 ad fields removed · 1 skip clicks · 2 shortening attempts/);
  assert.equal(f.elements.youtubeAutoRecovery.checked,true);
  f.elements.youtubeAutoRecovery.checked=false;await f.elements.youtubeAutoRecovery.onchange();assert.equal(f.model.prefs.youtubeAutoRecovery,false);
  await f.elements.youtubeCompat.onclick();assert.equal(f.calls.at(-1).mode,'compat');assert.equal(f.closed(),true);
  const g=makeUI('popup',{url,prefs:{compatSites:['youtube.com']},pageStatus:{youtubeWarning:true}});await flush();
  assert.equal(g.elements.youtubeCompat.hidden,true);assert.equal(g.elements.youtubePause.hidden,false);assert.match(g.elements.youtubeRecoveryNote.textContent,/disabling player filtering/);
  await g.elements.youtubePause.onclick();assert.equal(g.calls.at(-1).mode,'pause');
  const h=makeUI('popup',{url,prefs:{allowSites:['youtube.com']}});await flush();
  assert.equal(h.elements.youtubeRestore.hidden,false);assert.equal(h.elements.youtubePause.hidden,true);await h.elements.youtubeRestore.onclick();assert.equal(h.calls.at(-1).mode,'restore');
  const other=makeUI('popup');await flush();assert.equal(other.elements.youtubeRecoveryPanel.hidden,true);
});
