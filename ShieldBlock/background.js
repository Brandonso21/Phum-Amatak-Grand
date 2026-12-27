import {COMPILER_VERSION,MAX_SITES,canonicalHost,normalizePreferences,siteMatches,buildPreferenceRules} from './playback-protection.js';
import { compileNetworkLists, RESOURCE_TYPES } from './filter-compiler.js';
import {compileCosmetics,resolveCosmetics} from './cosmetic-compiler.js';
import {isCommunityId,PREFERENCE_IDS,CUSTOM_IDS} from './rule-ids.js';
import {compileCustomRules} from './custom-rules.js';
import {createStatistics} from './statistics.js';
import {syncTwitchRegistration,TWITCH_VERSION} from './twitch-registration.js';
import {syncYoutubeRegistration} from './youtube-registration.js';
import {syncNetflixRegistration} from './netflix-registration.js';

const dnr=chrome.declarativeNetRequest;
const stats=createStatistics();
const READY_KEY='shieldblockReadyV32';
const SOURCES=['https://easylist.to/easylist/easylist.txt','https://easylist.to/easylist/easyprivacy.txt'];
const ALARM='refresh-filters';
let queue=Promise.resolve();
function enqueue(fn) {const p=queue.then(fn);queue=p.catch(()=>{});return p;}

async function preferences() {
  const {prefs}=await chrome.storage.local.get('prefs'); return normalizePreferences(prefs);
}
async function setBadge(prefs) {
  await chrome.action.setBadgeText({text:prefs.enabled?'ON':'OFF'});
  await chrome.action.setBadgeBackgroundColor({color:prefs.enabled?'#087d66':'#6B7280'});
}
async function configureTwitch(prefs){
  let info;
  try{info=await syncTwitchRegistration(prefs);}catch(e){info={registered:false,version:TWITCH_VERSION,error:'Twitch engine could not register: '+String(e.message).slice(0,180)};}
  await chrome.storage.local.set({twitchInfo:info});
  return info;
}
async function configureYoutube(prefs){
  let info;
  try{info=await syncYoutubeRegistration(prefs);}catch(e){info={registered:false,error:'YouTube filter could not register: '+String(e.message).slice(0,180)};}
  await chrome.storage.local.set({youtubeInfo:info});return info;
}
async function configureNetflix(prefs){
  let info;
  try{info=await syncNetflixRegistration(prefs);}catch(e){info={registered:false,error:'Netflix filter could not register: '+String(e.message).slice(0,180)};}
  await chrome.storage.local.set({netflixInfo:info});return info;
}
async function applyPreferences(prefs) {
  const rules=buildPreferenceRules(prefs,RESOURCE_TYPES);
  // No full dynamic-list read for ordinary settings changes.
  const previous=new Set(await dnr.getEnabledRulesets());
  const desired={navigation:prefs.blockAdRedirects,primevideo:prefs.primeVideoFilter};
  const enableRulesetIds=[],disableRulesetIds=[];
  for(const [id,wanted] of Object.entries(desired)){
    if(wanted&&!previous.has(id))enableRulesetIds.push(id);
    if(!wanted&&previous.has(id))disableRulesetIds.push(id);
  }
  const changed=enableRulesetIds.length+disableRulesetIds.length>0;
  if(changed)await dnr.updateEnabledRulesets({enableRulesetIds,disableRulesetIds});
  try{await dnr.updateDynamicRules({removeRuleIds:PREFERENCE_IDS,addRules:rules});}
  catch(e){if(changed)await dnr.updateEnabledRulesets({enableRulesetIds:disableRulesetIds,disableRulesetIds:enableRulesetIds}).catch(console.error);throw e;}
  await chrome.storage.local.set({prefs});
  await Promise.all([configureTwitch(prefs),configureYoutube(prefs),configureNetflix(prefs),setBadge(prefs)]);
}
async function applyCustom(text) {
  const result=compileCustomRules(text);
  // Atomic validation/update: failed rules do not replace the previous list.
  const previous=(await chrome.storage.local.get('customRules')).customRules;
  await dnr.updateDynamicRules({removeRuleIds:CUSTOM_IDS,addRules:result.rules});
  try{await chrome.storage.local.set({customRules:{text:result.text,total:result.total}});}
  catch(e){await dnr.updateDynamicRules({removeRuleIds:CUSTOM_IDS,addRules:compileCustomRules(previous?.text||'').rules}).catch(console.error);throw e;}
}
// Static snapshot protects immediately, including on a cold service worker.
// A validated dynamic refresh takes over only once installed successfully.
async function enableCommunity(enabled){
  const current=(await dnr.getEnabledRulesets()).includes('community');
  if(current!==enabled)await dnr.updateEnabledRulesets(enabled?{enableRulesetIds:['community']}:{disableRulesetIds:['community']});
}
let cosmeticPromise=null;
async function cosmeticData(){
  if(!cosmeticPromise)cosmeticPromise=(async()=>{
    const saved=(await chrome.storage.local.get('cosmeticData')).cosmeticData;
    if(saved?.compilerVersion===COMPILER_VERSION&&saved.data?.generic)return saved.data;
    return (await fetch(chrome.runtime.getURL('cosmetic-data.json'))).json();
  })().catch(e=>{cosmeticPromise=null;throw e;});
  return cosmeticPromise;
}
async function installList(network,cosmetic,info){
  const rules=network.rules;
  const existing=(await dnr.getDynamicRules()).filter(r=>isCommunityId(r.id));
  const wasStatic=(await dnr.getEnabledRulesets()).includes('community'),previousCosmetics=cosmeticPromise;
  // DNR validates and applies this transaction atomically.
  await dnr.updateDynamicRules({removeRuleIds:existing.map(r=>r.id),addRules:rules});
  try{
    await enableCommunity(false);
    cosmeticPromise=Promise.resolve(cosmetic);
    await chrome.storage.local.set({
      filterInfo:{...info,compilerVersion:COMPILER_VERSION,total:rules.length,sourceFilters:network.sourceFilters,supportedFilters:network.supportedFilters,cosmeticTotal:cosmetic.total,cosmeticExceptions:cosmetic.exceptionCount,mode:'dynamic',fallback:false,error:null},
      cosmeticData:{compilerVersion:COMPILER_VERSION,data:cosmetic}
    });
  }catch(e){
    cosmeticPromise=previousCosmetics;
    // Restore the old dynamic list and static state if switching fails.
    await dnr.updateDynamicRules({removeRuleIds:rules.map(r=>r.id),addRules:existing}).catch(console.error);
    await enableCommunity(wasStatic).catch(console.error);throw e;
  }
  stats.setCommunityReady(true);
}
async function initialize(){
  const stored=await chrome.storage.local.get(['prefs','filterInfo']);
  const marked=chrome.storage.session?(await chrome.storage.session.get(READY_KEY))[READY_KEY]:null;
  if(marked===COMPILER_VERSION){
    const valid=stored.filterInfo?.compilerVersion===COMPILER_VERSION;
    stats.setCommunityReady(valid,valid);return;
  }
  const prefs=normalizePreferences(stored.prefs);
  await applyPreferences(prefs);
  const current=await dnr.getDynamicRules();
  const existing=current.filter(r=>isCommunityId(r.id));
  if(existing.length&&stored.filterInfo?.compilerVersion===COMPILER_VERSION&&stored.filterInfo?.mode==='dynamic'){
    await enableCommunity(false);
    stats.setCommunityReady(true,true);
  }else{
    // Static is enabled in the manifest. Clear obsolete community rules
    // without touching custom filters or site preferences.
    await enableCommunity(true);
    if(existing.length)await dnr.updateDynamicRules({removeRuleIds:existing.map(r=>r.id)});
    const initial=await (await fetch(chrome.runtime.getURL('initial-rules.json'))).json();
    await chrome.storage.local.set({filterInfo:{...initial,compilerVersion:COMPILER_VERSION,source:'Bundled EasyList + EasyPrivacy',mode:'static',fallback:false,error:null}});
    stats.setCommunityReady(true);
  }
  if(!(await chrome.alarms.get(ALARM)))await chrome.alarms.create(ALARM,{delayInMinutes:10,periodInMinutes:1440});
  if(chrome.storage.session)await chrome.storage.session.set({[READY_KEY]:COMPILER_VERSION});
}
let refreshInFlight=null;
function refresh(){
  if(!refreshInFlight)refreshInFlight=downloadAndInstall().finally(()=>{refreshInFlight=null;});
  return refreshInFlight;
}
async function downloadAndInstall() {
  try {
    const lists=await Promise.all(SOURCES.map(async url=>{
      const r=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)});
      if(!r.ok)throw new Error('Filter server returned '+r.status);
      const txt=await r.text();
      if(!txt.startsWith('[Adblock Plus')||txt.length<200000||txt.length>25000000)throw new Error('Unexpected filter format');
      return txt;
    }));
    const network=compileNetworkLists(...lists);
    const cosmetic=compileCosmetics(...lists);
    if(network.sourceFilters<1000)throw new Error('Not enough supported rules');
    const versions=lists.map(a=>a.match(/^! Version:\s*(.+)$/m)?.[1]||'unknown');
    await enqueue(()=>installList(network,cosmetic,{updated:new Date().toISOString(),source:'EasyList + EasyPrivacy',versions}));
    return {ok:true};
  } catch(e) {
    const {filterInfo}=await chrome.storage.local.get('filterInfo');
    await chrome.storage.local.set({filterInfo:{...filterInfo,error:'Could not refresh filters. Previous rules are still active. '+String(e.message).slice(0,160)}});
    return {ok:false};
  }
}
const ready=enqueue(initialize);
chrome.runtime.onInstalled.addListener(()=>{ready.catch(e=>console.error('Initialization failed',e));});
chrome.runtime.onStartup.addListener(()=>{ready.catch(e=>console.error('Initialization failed',e));});
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===ALARM)void ready.then(refresh).catch(console.error);});
const toggleKeys=new Set(['autoSkip','readerCleanup','cosmeticFiltering','youtubeFilter','youtubeAutoRecovery','youtubePlayerFirst','twitchAdvanced','youtubeShortenAds','netflixFilter','netflixMuteAds','primeVideoFilter','primeVideoMuteAds','blockAdRedirects']);
const uiPages=new Set([chrome.runtime.getURL('popup.html'),chrome.runtime.getURL('dashboard.html')]);
async function getView(tabId) {
  const prefs=await preferences(),{filterInfo,twitchInfo,youtubeInfo,netflixInfo,customRules}=await chrome.storage.local.get(['filterInfo','twitchInfo','youtubeInfo','netflixInfo','customRules']);
  return {ok:true,prefs,filterInfo,twitchInfo,youtubeInfo,netflixInfo,customRules:customRules||{text:'',total:0},stats:await stats.snapshot(tabId)};
}
function changeSite(prefs,key,host,operation){
  if(operation==='remove'){
    prefs[key]=prefs[key].filter(s=>s!==host);return;
  }
  if(operation==='add'){
    if(!prefs[key].includes(host)){
      if(prefs[key].length>=MAX_SITES)throw new Error('Site exception limit reached.');
      prefs[key]=[...prefs[key],host];
    }
    return;
  }
  if(siteMatches(host,prefs[key])){
    if(!prefs[key].includes(host))throw new Error('A parent domain covers this website. Remove it in the dashboard.');
    prefs[key]=prefs[key].filter(s=>s!==host);
  }else{
    if(prefs[key].length>=MAX_SITES)throw new Error('Site exception limit reached.');
    prefs[key]=[...prefs[key],host];
  }
}
// Recovery can only be triggered by a top-level, active YouTube document.
function youtubeURL(raw,watchOnly=false){
  try{
    const url=new URL(raw),h=url.hostname.toLowerCase();
    if(url.protocol!=='https:'||!siteMatches(h,['youtube.com']))return null;
    if(watchOnly&&!/^\/(?:watch\/?$|live\/[^/]+|shorts\/[^/]+|embed\/[^/]+)/.test(url.pathname))return null;
    return url;
  }catch{return null;}
}
const samePage=(a,b)=>!!a&&!!b&&a.origin===b.origin&&a.pathname===b.pathname&&a.search===b.search;
async function recoverYoutube(sender){
  await ready;
  return enqueue(async()=>{
    const url=youtubeURL(sender.url,true),id=sender.tab?.id;
    if(!url||!Number.isInteger(id)||id<0)return {ok:false,error:'No matching YouTube video tab.'};
    const tab=await chrome.tabs.get(id);
    if(tab.active!==true||!samePage(youtubeURL(tab.url,true),url))return {ok:true,reloaded:false,reason:'blocked'};
    const prefs=await preferences(),host=url.hostname.toLowerCase();
    if(!prefs.enabled||siteMatches(host,prefs.allowSites))return {ok:true,reloaded:false,reason:'paused'};
    if(siteMatches(host,prefs.compatSites))return {ok:true,reloaded:false,reason:'compatibility'};
    if(!prefs.youtubeAutoRecovery||!prefs.youtubeFilter)return {ok:true,reloaded:false,reason:'blocked'};
    if(prefs.youtubePlayerFirst)return {ok:true,reloaded:false,reason:'player-first'};
    // Unlike 3.1, this keeps the ad metadata engine, native skip, shortener
    // and cosmetic filtering active. It only relaxes three first-party XHR
    // blocks while retaining all other protection.
    prefs.youtubePlayerFirst=true;
    await applyPreferences(prefs);
    // Do not reload if registration failed, or a different page is now open.
    const {youtubeInfo}=await chrome.storage.local.get('youtubeInfo');
    if(!youtubeInfo?.registered){
      prefs.youtubePlayerFirst=false;await applyPreferences(prefs);
      return {ok:false,error:'YouTube player filter could not register.'};
    }
    const current=await chrome.tabs.get(id);
    if(current.active!==true||!samePage(youtubeURL(current.url,true),url))return {ok:true,reloaded:false,reason:'player-first'};
    await chrome.tabs.reload(id);
    return {ok:true,reloaded:true,reason:'player-first'};
  });
}
async function youtubePlaybackMode(tabId,mode){
  if(!Number.isInteger(tabId)||!['compat','pause','restore'].includes(mode))throw new Error('Invalid YouTube playback action.');
  const tab=await chrome.tabs.get(tabId),url=youtubeURL(tab.url);
  if(!url)throw new Error('Open a YouTube tab first.');
  const host=url.hostname.toLowerCase(),canonical=canonicalHost(host),prefs=await preferences();
  if(!prefs.enabled)throw new Error('Enable global protection before changing YouTube playback mode.');
  if(mode==='compat'){
    if(siteMatches(host,prefs.allowSites))throw new Error('YouTube is already paused.');
    changeSite(prefs,'compatSites','youtube.com','add');
  }else if(mode==='pause'){
    // Only a user click may add a complete site allowlist exception.
    changeSite(prefs,'allowSites','youtube.com','add');
  }else{
    const targets=new Set(['youtube.com',canonical,host]);
    prefs.allowSites=prefs.allowSites.filter(d=>!targets.has(d));
    prefs.compatSites=prefs.compatSites.filter(d=>!targets.has(d));
    if(siteMatches(host,prefs.allowSites)||siteMatches(host,prefs.compatSites))throw new Error('A broader site exception covers YouTube. Remove it in the dashboard first.');
    // Explicit request to re-enable the ad-blocking engine, not to pause it.
    prefs.youtubeFilter=true;prefs.youtubeShortenAds=true;
    prefs.youtubePlayerFirst=false;prefs.youtubeAutoRecovery=true;
  }
  await applyPreferences(prefs);
  if(mode==='restore'){const {youtubeInfo}=await chrome.storage.local.get('youtubeInfo');if(!youtubeInfo?.registered)throw new Error(youtubeInfo?.error||'YouTube player filter failed to register.');}
  const current=await chrome.tabs.get(tabId);
  if(samePage(youtubeURL(current.url),url))await chrome.tabs.reload(tabId);
}
async function handle(message){
  await ready;
  const tabId=Number.isInteger(message.tabId)&&message.tabId>=0?message.tabId:undefined;
  if(message.type==='stats')return {ok:true,stats:await stats.snapshot(tabId)};
  if(message.type==='resetStats'){await stats.reset();return getView(tabId);}
  if(message.type==='refresh'){await refresh();return getView(tabId);}
  if(message.type==='status')return getView(tabId);
  await enqueue(async()=>{
    if(message.type==='youtubePlaybackMode')return youtubePlaybackMode(tabId,message.mode);
    if(message.type==='repairTwitch')return configureTwitch(await preferences());
    if(message.type==='repairYoutube')return configureYoutube(await preferences());
    if(message.type==='repairNetflix')return configureNetflix(await preferences());
    if(message.type==='customRules')return applyCustom(message.text);
    if(message.type==='global'||toggleKeys.has(message.type)||['site','compat','manageSite'].includes(message.type)){
      const prefs=await preferences();
      if(message.type==='global'||toggleKeys.has(message.type)){
        if(typeof message.enabled!=='boolean')throw new Error('Expected a boolean setting.');
        prefs[message.type==='global'?'enabled':message.type]=message.enabled;
        if(['youtubeFilter','youtubeAutoRecovery'].includes(message.type)&&!message.enabled)prefs.youtubePlayerFirst=false;
        if(message.type==='youtubePlayerFirst'&&!message.enabled)prefs.youtubeAutoRecovery=false;
        if(message.type==='youtubePlayerFirst'&&message.enabled&&!prefs.youtubeFilter)throw new Error('Enable YouTube player filtering first.');
      }else{
        const host=canonicalHost(message.host);if(!host)throw new Error('Enter a valid domain name (without a URL, path or port).');
        const key=message.type==='manageSite'?message.list:message.type==='site'?'allowSites':'compatSites';
        if(!['allowSites','compatSites'].includes(key))throw new Error('Unknown site list.');
        const operation=message.type==='manageSite'?message.operation:'toggle';
        if(!['add','remove','toggle'].includes(operation))throw new Error('Unknown site action.');
        changeSite(prefs,key,host,operation);
      }
      return applyPreferences(prefs);
    }
    throw new Error('Unknown command.');
  });
  return getView(tabId);
}
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  if(message?.type==='youtubePlaybackBlocked'){
    if(sender.id!==chrome.runtime.id||sender.frameId!==0||!youtubeURL(sender.url,true)||!Number.isInteger(sender.tab?.id)||(sender.documentLifecycle&&sender.documentLifecycle!=='active'))return false;
    recoverYoutube(sender).then(sendResponse,e=>sendResponse({ok:false,error:String(e.message||e)}));return true;
  }
  if(message?.type==='cosmeticRules'&&sender.id===chrome.runtime.id&&sender.frameId===0){
    let host;try{const url=new URL(sender.url);if(!['http:','https:'].includes(url.protocol))return false;host=url.hostname.toLowerCase();}catch{return false;}
    cosmeticData().then(data=>sendResponse({ok:true,...resolveCosmetics(data,host)}),()=>sendResponse({ok:false}));return true;
  }
  // Only this extension's own privileged UI pages can change settings, read
  // statistics or write custom rules. Content scripts cannot invoke them.
  let page;try{const url=new URL(sender.url);url.hash='';url.search='';page=url.href;}catch{return false;}
  if(sender.id!==chrome.runtime.id||!message||typeof message.type!=='string'||!uiPages.has(page))return false;
  handle(message).then(sendResponse,e=>sendResponse({ok:false,error:String(e.message||e)}));
  return true;
});
