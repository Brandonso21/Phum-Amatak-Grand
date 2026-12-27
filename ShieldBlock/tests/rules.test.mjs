import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {assignCommunityIds,isBlockedMatch} from '../rule-ids.js';
import {compileLists,parseFilter,RESOURCE_TYPES,MAX_LIST_RULES} from '../filter-compiler.js';
import {normalizePreferences,canonicalHost,buildPreferenceRules,protectRule,DEFAULTS,siteMatches} from '../playback-protection.js';
import {desiredRegistration} from '../twitch-registration.js';
import {desiredYoutubeRegistration} from '../youtube-registration.js';
import {desiredNetflixRegistration} from '../netflix-registration.js';
const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url),'utf8'));
const base=read('base-rules.json'),stream=read('streaming-rules.json'),initial=read('initial-rules.json');
const community=read('community-rules.json');
const rules=[...base,...stream,...community];
const domainMatch=(hostname,d)=>hostname===d||hostname.endsWith('.'+d);
const esc=s=>s.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&');
function patternRegex(filter,caseSensitive){
  const domain=filter.startsWith('||'),start=!domain&&filter.startsWith('|'),end=filter.endsWith('|');
  let f=filter.slice(domain?2:start?1:0,end?-1:undefined);
  f=[...f].map(c=>c==='*'?'.*':c==='^'?'(?:[^a-zA-Z0-9_.%~-]|$)':esc(c)).join('');
  return new RegExp((domain?'^[a-z][a-z0-9+.-]*://(?:[^/?#]*\\.)?':start?'^':'')+f+(end?'$':''),caseSensitive?'':'i');
}
const hostOf=url=>new URL(url).hostname;
function matchRule(rule,req){
  const c=rule.condition,h=hostOf(req.url),i=req.initiator;
  if(c.resourceTypes&&!c.resourceTypes.includes(req.type))return false;
  if(c.requestDomains&&!c.requestDomains.some(d=>domainMatch(h,d)))return false;
  if(c.excludedRequestDomains?.some(d=>domainMatch(h,d)))return false;
  if(c.initiatorDomains&&!c.initiatorDomains.some(d=>domainMatch(i,d)))return false;
  if(c.excludedInitiatorDomains?.some(d=>domainMatch(i,d)))return false;
  if(c.domainType==='thirdParty'&&!req.thirdParty)return false;
  if(c.domainType==='firstParty'&&req.thirdParty)return false;
  if(c.urlFilter&&!patternRegex(c.urlFilter,c.isUrlFilterCaseSensitive).test(req.url))return false;
  if(c.regexFilter&&!new RegExp(c.regexFilter,'i').test(req.url))return false;
  return true;
}
// A local approximation of DNR matching, not Chromium's actual implementation.
// It does not model inherited allowAllRequests or public-suffix calculation.
const decide=(url,initiator,type,extra=[])=>{
  const req={url,initiator,type,thirdParty:!domainMatch(hostOf(url),initiator)};
  return [...rules,...extra].filter(r=>matchRule(r,req)).sort((a,b)=>b.priority-a.priority||Number(b.action.type.startsWith('allow'))-Number(a.action.type.startsWith('allow')))[0]?.action.type??'allow';
};
test('manifest references every bundled entry point; quotas and rule structures fit',()=>{
  const m=read('manifest.json');assert.equal(m.manifest_version,3);assert.equal(m.version,'3.2.0');
  const files=[m.background.service_worker,m.action.default_popup,m.options_ui.page,...Object.values(m.icons),...m.content_scripts.flatMap(s=>[...(s.js||[]),...(s.css||[])]),...m.declarative_net_request.rule_resources.map(s=>s.path)];
  for(const f of files)assert.ok(fs.existsSync(new URL('../'+f,import.meta.url)),f);
  assert.ok(community.length<=MAX_LIST_RULES&&community.length>10000&&initial.sourceFilters>100000);
  assert.equal(new Set(rules.map(r=>r.id)).size,rules.length);
  assert.equal(initial.total,community.length);assert.equal(initial.sourceFilters,111967);
  assert.equal(m.declarative_net_request.rule_resources.find(r=>r.id==='community').enabled,true);
  for(const r of community){if(r.condition.requestDomains){assert.ok(r.condition.requestDomains.length<=128);assert.equal(new Set(r.condition.requestDomains).size,r.condition.requestDomains.length);assert.ok(!r.condition.urlFilter);}}
  for(const r of rules){
    assert.ok(Number.isInteger(r.id)&&r.id>0);
    assert.ok(r.condition.resourceTypes.length);
    assert.ok(r.condition.resourceTypes.every(t=>RESOURCE_TYPES.includes(t)));
    if(r.action.type==='block')assert.ok(!r.condition.resourceTypes.includes('main_frame'));
    if(r.condition.regexFilter)assert.doesNotThrow(()=>new RegExp(r.condition.regexFilter));
    if(r.condition.urlFilter)assert.doesNotThrow(()=>patternRegex(r.condition.urlFilter));
  }
});
test('baseline ad networks blocked on unfamiliar and streaming sites',()=>{
  for(const host of ['example.org','twitch.tv','youtube.com','kick.com','netflix.com']){
    assert.equal(decide('https://ads.doubleclick.net/creative.js',host,'script'),'block');
    assert.equal(decide('https://pagead2.googlesyndication.com/pagead/banner.png',host,'image'),'block');
  }
});
test('common video delivery stays available',()=>{
  for(const [url,site,type] of [
    ['https://video.example.org/ads/archive/episode.m3u8?token=1','example.org','xmlhttprequest'],
    ['https://rr1.googlevideo.com/videoplayback?foo=1','youtube.com','media'],
    ['https://video-weaver.ttvnw.net/live/index.m3u8','twitch.tv','xmlhttprequest'],
    ['https://stream.live-video.net/hls/stream.m3u8','kick.com','xmlhttprequest'],
    ['https://video.nflxvideo.net/segment','netflix.com','xmlhttprequest'],
    ['https://cdn.bamgrid.com/path/manifest.mpd','disneyplus.com','xmlhttprequest']
  ])assert.equal(decide(url,site,type),'allow',url);
  assert.equal(decide('https://stats.live-video.net/telemetry','kick.com','xmlhttprequest'),'block');
  assert.equal(decide('https://ads.doubleclick.net/ad.mp4','example.org','media'),'block');
});
test('generic filters cannot block main-frame navigation or media resources',()=>{
  const r=parseFilter('/ads/banner.js$script');assert.equal(r.condition.urlFilter,'/ads/banner.js');assert.equal(r.priority,10);
  assert.equal(parseFilter('*/commercial/*$media'),null);
  assert.ok(!parseFilter('*/commercial/*').condition.resourceTypes.includes('media'));
  assert.equal(parseFilter('||ad.example.net^$document'),null);
  assert.equal(parseFilter('/some-regex/$script'),null);
  assert.equal(parseFilter('||ad.example.net^$redirect=noopjs'),null);
});
test('document and rule exceptions plus filters keep ordering',()=>{
  const block=parseFilter('||ad.example.net^$image');
  const allow=parseFilter('@@||ad.example.net/banner.png$image');
  assert.equal(block.priority,20);assert.equal(allow.priority,30);
  assert.equal(decide('https://ad.example.net/banner.png','example.org','image',[block,allow]),'allow');
});
test('site-specific compatibility allows player requests but still blocks image and ping ads',()=>{
  const c=buildPreferenceRules({...DEFAULTS,compatSites:['example.org']},RESOURCE_TYPES);
  assert.equal(decide('https://ads.doubleclick.net/required-player.js','example.org','script',c),'allow');
  assert.equal(decide('https://ads.doubleclick.net/banner.png','example.org','image',c),'block');
  assert.equal(decide('https://ads.doubleclick.net/log','example.org','ping',c),'block');
  assert.equal(decide('https://ads.doubleclick.net/required-player.js','news.example.org','script',c),'allow');
  assert.equal(decide('https://ads.doubleclick.net/banner.js','unrelated.org','script',c),'block');
});
test('global pause and site pause preserve unrelated site isolation',()=>{
  const global=buildPreferenceRules({...DEFAULTS,enabled:false},RESOURCE_TYPES);
  assert.equal(decide('https://ads.doubleclick.net/a','example.org','script',global),'allow');
  const paused=buildPreferenceRules({...DEFAULTS,allowSites:['example.org']},RESOURCE_TYPES);
  assert.equal(decide('https://ads.doubleclick.net/a','example.org','script',paused),'allow');
  assert.equal(decide('https://ads.doubleclick.net/a','elsewhere.org','script',paused),'block');
});
test('old invasive defaults migrate once; explicit later choices persist',()=>{
  const p=normalizePreferences({enabled:false,allowSites:['WWW.example.org','bad path','example.org'],twitchAdvanced:true,youtubeFilter:true});
  assert.equal(p.enabled,false);assert.equal(p.twitchAdvanced,false);assert.equal(p.youtubeFilter,true);
  assert.deepEqual(p.allowSites,['example.org']);assert.equal(p.settingsVersion,5);
  const newPrefs=normalizePreferences({...p,twitchAdvanced:true});assert.equal(newPrefs.twitchAdvanced,true);
  assert.equal(canonicalHost('evil..com'),null);assert.equal(siteMatches('notexample.org',['example.org']),false);
});
test('video engines respect disabled, compatible, paused and global-off settings',()=>{
  for(const [fn,key,domain] of [[desiredRegistration,'twitchAdvanced','twitch.tv'],[desiredYoutubeRegistration,'youtubeFilter','youtube.com'],[desiredNetflixRegistration,'netflixFilter','netflix.com']]){
    assert.equal(fn({...DEFAULTS,[key]:false}),null);
    const opt={...DEFAULTS,[key]:true};
    assert.equal(fn(opt).world,'MAIN');assert.equal(fn({...opt,compatSites:[domain]}),null);
    assert.equal(fn({...opt,allowSites:[domain]}),null);
    assert.equal(fn({...opt,enabled:false}),null);
    assert.deepEqual(fn({...opt,compatSites:['player.'+domain]}).excludeMatches,['https://*.player.'+domain+'/*']);
  }
});
test('list compiler deduplicates, prioritizes exceptions, and applies playback policy to refreshes',()=>{
  const list=compileLists('! comment\n||ads.a.test^\n||ads.a.test^\n@@||ads.a.test/banner$image\n*/generic/ad.js$script','||privacy.b.test^$third-party');
  assert.equal(list.length,4);assert.equal(list[0].action.type,'allow');
  assert.equal(list.find(r=>r.condition.urlFilter==='||ads.a.test^').priority,20);
  assert.equal(list.find(r=>r.condition.urlFilter==='*/generic/ad.js').priority,10);
});
test('targeted tracking and ad-redirect rules do not broadly block site navigation',()=>{
  const nav=read('navigation-rules.json');
  assert.equal(decide('https://www.google-analytics.com/g/collect?v=2','example.org','xmlhttprequest'),'block');
  assert.equal(decide('https://www.facebook.com/tr?id=1','example.org','image'),'block');
  assert.equal(decide('https://www.googleadservices.com/pagead/aclk?test=1','example.org','main_frame',nav),'block');
  assert.equal(decide('https://www.googleadservices.com/help','example.org','main_frame',nav),'allow');
  const paused=buildPreferenceRules({...DEFAULTS,enabled:false},RESOURCE_TYPES);
  assert.equal(decide('https://www.googleadservices.com/pagead/aclk?test=1','example.org','main_frame',[...nav,...paused]),'allow');
});
test('optional Prime Video rules block known ad XHRs only and respect playback/site/global exceptions',()=>{
  const prime=read('primevideo-rules.json'),manifest=read('manifest.json');
  assert.equal(manifest.declarative_net_request.rule_resources.find(r=>r.id==='primevideo').enabled,false);
  for(const r of prime){assert.ok(isBlockedMatch({rulesetId:'primevideo',ruleId:r.id}));assert.deepEqual(r.condition.resourceTypes,['xmlhttprequest']);}
  for(const domain of ['primevideo.com','amazon.com']){
    const url='https://www.'+domain+'/cdp/getVideoAds?x=1';
    assert.equal(decide(url,domain,'xmlhttprequest'),'allow');
    assert.equal(decide(url,domain,'xmlhttprequest',prime),'block');
    assert.equal(decide(url,'unrelated.example','xmlhttprequest',prime),'allow');
    assert.equal(decide(url,domain,'media',prime),'allow');
    for(const p of [{enabled:false},{allowSites:[domain]},{compatSites:[domain]}]){
      assert.equal(decide(url,domain,'xmlhttprequest',[...prime,...buildPreferenceRules({...DEFAULTS,...p},RESOURCE_TYPES)]),'allow');
    }
    assert.equal(decide('https://www.'+domain+'/cdp/getVideoAdsConfig',domain,'xmlhttprequest',prime),'allow');
  }
  for(const url of [
    'https://www.amazon.com/cdp/ GetPlaybackResources'.replace(' ',''),
    'https://www.primevideo.com/cdp/GetVodPlaybackResources',
    'https://www.primevideo.com/cdp/License',
    'https://cdn.aiv-cdn.net/video/stream.mpd',
    'https://cdn.aiv-delivery.net/video/segment.m4s',
    'https://www.amazon.com/gp/product/B0000'
  ])assert.equal(decide(url,'primevideo.com','xmlhttprequest',prime),'allow',url);
});

test('expanded snapshot blocks additional ad/analytics hosts while preserving ordinary website URLs',()=>{
 for(const [url,site] of [['https://ads.samsung.com/creative.js','news.example.org'],['https://ads.linkedin.com/banner.js','jobs.example.org'],['https://analytics.adobe.io/event.js','shop.example.org'],['https://analytics.algolia.com/event.js','news.example.org']]){
   assert.equal(decide(url,site,'script'),'block',url);
 }
 for(const [url,site] of [['https://www.linkedin.com/jobs/','linkedin.com'],['https://www.adobe.com/products/','adobe.com'],['https://www.samsung.com/us/','samsung.com']])assert.equal(decide(url,site,'main_frame'),'allow',url);
});

test('3.2 migration removes only exact YouTube root exceptions and enables its player engine once',()=>{
  const p=normalizePreferences({settingsVersion:4,enabled:true,allowSites:['youtube.com','example.org','studio.youtube.com'],compatSites:['www.youtube.com','twitch.tv'],youtubeFilter:false,youtubeAutoRecovery:false,youtubeShortenAds:false,twitchAdvanced:true,readerCleanup:false});
  assert.deepEqual(p.allowSites,['example.org','studio.youtube.com']);assert.deepEqual(p.compatSites,['twitch.tv']);
  assert.equal(p.youtubeFilter,true);assert.equal(p.youtubeShortenAds,true);assert.equal(p.youtubeAutoRecovery,true);assert.equal(p.youtubePlayerFirst,false);
  assert.equal(p.twitchAdvanced,true);assert.equal(p.readerCleanup,false);
  const opted=normalizePreferences({...p,youtubeFilter:false,youtubeShortenAds:false,youtubeAutoRecovery:false,allowSites:['youtube.com']});
  assert.equal(opted.youtubeFilter,false);assert.equal(opted.youtubeShortenAds,false);assert.equal(opted.youtubeAutoRecovery,false);assert.deepEqual(opted.allowSites,['youtube.com']);
});
test('player-first recovery allows just three scoped XHR paths and cannot count as a block',()=>{
  const prefs={...DEFAULTS,youtubePlayerFirst:true};
  const extra=buildPreferenceRules(prefs,RESOURCE_TYPES);
  assert.equal(extra.length,3);
  for(const path of ['/pagead/test','/api/stats/ads?x=1','/get_midroll_info?x=1']){
    const url='https://www.youtube.com'+path;
    assert.equal(decide(url,'youtube.com','xmlhttprequest'),'block');
    assert.equal(decide(url,'youtube.com','xmlhttprequest',extra),'allow');
    assert.equal(decide(url,'youtube.com','script',extra),'block');
    assert.equal(decide(url,'example.org','xmlhttprequest',extra),'block');
  }
  assert.equal(decide('https://ads.doubleclick.net/creative.js','youtube.com','script',extra),'block');
  assert.equal(decide('https://rr1.googlevideo.com/videoplayback?foo=1','youtube.com','media',extra),'allow');
  for(const r of extra)assert.equal(isBlockedMatch({rulesetId:'_dynamic',ruleId:r.id}),false);
  assert.equal(buildPreferenceRules({...prefs,youtubeFilter:false},RESOURCE_TYPES).length,0);
  assert.ok(!buildPreferenceRules({...prefs,enabled:false},RESOURCE_TYPES).some(r=>r.id>=50004&&r.id<=50006));
  assert.ok(desiredYoutubeRegistration(prefs),'player filtering stays registered during retry');
});
