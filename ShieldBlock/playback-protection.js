// ShieldBlock playback-first rule policy. Shared by initialization and updates.
export const COMPILER_VERSION=5;
export const PLAYBACK_TYPES=['main_frame','sub_frame','stylesheet','script','font','object','xmlhttprequest','media','websocket','webtransport','webbundle','other'];
export const MAX_SITES=300;
export const DEFAULTS={enabled:true,allowSites:[],compatSites:[],autoSkip:true,readerCleanup:true,cosmeticFiltering:true,blockAdRedirects:true,youtubeFilter:true,youtubeAutoRecovery:true,youtubePlayerFirst:false,twitchAdvanced:false,youtubeShortenAds:true,netflixFilter:false,netflixMuteAds:false,primeVideoFilter:false,primeVideoMuteAds:false,settingsVersion:5};
export const canonicalHost=value=>{
  if(typeof value!=='string')return null;
  const host=value.toLowerCase().trim().replace(/^www\./,'').replace(/\.$/,'');
  return host.length<=253&&host.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))?host:null;
};
export const siteMatches=(host,sites=[])=>sites.some(s=>host===s||host.endsWith('.'+s));
export function normalizePreferences(stored){
  const p={...DEFAULTS,...stored};
  for(const key of ['allowSites','compatSites']){
    p[key]=[...new Set((Array.isArray(p[key])?p[key]:[]).map(canonicalHost).filter(Boolean))].slice(0,MAX_SITES);
  }
  // Earlier versions enabled invasive engines by default. Migrate once to
  // playback-safe defaults; any later deliberate opt-ins are preserved.
  if(![3,4,5].includes(stored?.settingsVersion)){
    for(const key of ['youtubeFilter','twitchAdvanced','youtubeShortenAds','netflixFilter','netflixMuteAds'])p[key]=false;
  }
  for(const key of Object.keys(DEFAULTS)){
    if(typeof DEFAULTS[key]==='boolean')p[key]=typeof p[key]==='boolean'?p[key]:DEFAULTS[key];
  }
  // 1.9 introduces the expanded, native-control-only popup cleaner.
  // Enable it once on upgrade; keep explicit choices made after this release.
  if(![4,5].includes(stored?.settingsVersion))p.readerCleanup=true;
  // 3.2 explicitly upgrades YouTube protection once. 3.1 recovery could
  // silently create a domain-wide compatibility exception, turning off the
  // player filter. Clear the exact YouTube root from both lists to honor
  // this version's ad-blocking upgrade; retain every other exception.
  if(stored?.settingsVersion!==5){
    p.allowSites=p.allowSites.filter(d=>d!=='youtube.com');
    p.compatSites=p.compatSites.filter(d=>d!=='youtube.com');
    p.youtubeFilter=true;p.youtubeShortenAds=true;
    p.youtubeAutoRecovery=true;p.youtubePlayerFirst=false;
  }
  p.settingsVersion=5;
  return p;
}
export function buildPreferenceRules(prefs,resourceTypes){
  if(!prefs.enabled)return [{id:50000,priority:1000,action:{type:'allow'},condition:{resourceTypes}}];
  const rules=[];
  if(prefs.allowSites.length){
    rules.push(
      {id:50001,priority:1000,action:{type:'allow'},condition:{initiatorDomains:prefs.allowSites,resourceTypes}},
      {id:50002,priority:1000,action:{type:'allowAllRequests'},condition:{requestDomains:prefs.allowSites,resourceTypes:['main_frame','sub_frame']}}
    );
  }
  if(prefs.compatSites.length){
    rules.push({id:50003,priority:100,action:{type:'allow'},condition:{initiatorDomains:prefs.compatSites,resourceTypes:PLAYBACK_TYPES}});
  }
  // Player-first recovery: allow just the old explicit first-party ad API
  // XHR paths on YouTube, leaving third-party domains, media, images, scripts
  // and ordinary pages under the existing network rules. This is an opt-in/
  // warning-triggered compatibility experiment; some ad API tracking passes.
  if(prefs.youtubePlayerFirst&&prefs.youtubeFilter){
    for(const [i,urlFilter] of ['||youtube.com/pagead/','||youtube.com/api/stats/ads^','||youtube.com/get_midroll_info^'].entries()){
      rules.push({id:50004+i,priority:40,action:{type:'allow'},condition:{urlFilter,initiatorDomains:['youtube.com'],requestDomains:['youtube.com'],domainType:'firstParty',resourceTypes:['xmlhttprequest']}});
    }
  }
  return rules;
}
export function protectRule(rule){
  if(rule.action.type!=='block')return rule;
  const c={...rule.condition};
  // Host-specific rules are stronger than the generic media-file safeguard.
  // Unanchored substring patterns can accidentally match a real player URL.
  const specific=/^\|\|[a-z0-9.-]+(?:\^|\/|\?|\||$)/i.test(c.urlFilter||'')||!!c.requestDomains?.length;
  if(!specific)c.resourceTypes=(c.resourceTypes||[]).filter(t=>t!=='media');
  if(!c.resourceTypes?.length)return null;
  return {...rule,priority:specific?20:10,condition:c};
}
