import {MAX_COMMUNITY,assignCommunityIds} from './rule-ids.js';
import {protectRule} from './playback-protection.js';
import {isStreamingRule} from './streaming-sites.js';
// Conservative subset of Adblock Plus network-filter syntax. No remote JS execution.
export const RESOURCE_TYPES = ['main_frame','sub_frame','stylesheet','script','image','font','object','xmlhttprequest','ping','csp_report','media','websocket','webtransport','webbundle','other'];
const TYPE_MAP = {document:'main_frame',subdocument:'sub_frame',stylesheet:'stylesheet',script:'script',image:'image',font:'font',object:'object',xmlhttprequest:'xmlhttprequest',ping:'ping',media:'media',websocket:'websocket',other:'other'};
export const MAX_LIST_RULES = MAX_COMMUNITY;
const validHost = d => /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(d);
function parseDomains(value) {
  const include=[], exclude=[];
  for (const raw of value.split('|')) {
    const neg=raw.startsWith('~'), host=(neg?raw.slice(1):raw).toLowerCase();
    if (!validHost(host)) return null;
    (neg?exclude:include).push(host);
  }
  return {include:[...new Set(include)],exclude:[...new Set(exclude)]};
}
export function parseFilter(raw) {
  if(typeof raw!=='string')return null;
  let line=raw.trim();
  if (!line || /^[!\[]/.test(line) || /#(?:#|@#|\?#|\$#|%#)/.test(line)) return null;
  const allow=line.startsWith('@@'); if (allow) line=line.slice(2);
  // A slash-prefixed URL path is valid; actual regular expressions are skipped.
  const dollar=line.indexOf('$');
  let pattern=dollar<0?line:line.slice(0,dollar);
  if (pattern.length<3 || pattern.length>512 || /[^\x21-\x7e]|[{}]/.test(pattern) || pattern.startsWith('/') && pattern.endsWith('/')) return null;
  if (pattern.startsWith('||')) {
    if (!/^[a-zA-Z0-9]/.test(pattern.slice(2))) return null;
  }
  if (pattern.slice(pattern.startsWith('||')?2:pattern.startsWith('|')?1:0).replace(/\|$/,'').includes('|')) return null;
  const flags=dollar<0?[]:line.slice(dollar+1).split(',');
  const condition={urlFilter:pattern};
  let domainSeen=false;
  const positive=new Set(),negative=new Set();
  for (const flag of flags) {
    const neg=flag.startsWith('~'), name=neg?flag.slice(1):flag;
    if (Object.hasOwn(TYPE_MAP,name)) { (neg?negative:positive).add(TYPE_MAP[name]); continue; }
    if (['third-party','3p','first-party','1p'].includes(name)) {
      const third=['third-party','3p'].includes(name)!==neg;
      const type=third?'thirdParty':'firstParty';
      if (condition.domainType && condition.domainType!==type) return null;
      condition.domainType=type;
      continue;
    }
    if (name==='match-case'&&!neg) {condition.isUrlFilterCaseSensitive=true;continue;}
    if (name.startsWith('domain=')&&!neg) {
      if(domainSeen)return null;domainSeen=true;
      const d=parseDomains(name.slice(7)); if(!d)return null;
      if(d.include.length)condition.initiatorDomains=d.include;
      if(d.exclude.length)condition.excludedInitiatorDomains=d.exclude;
      continue;
    }
    // Unsupported ABP modifiers (redirects, scriptlets, CSP, important, etc.) are not approximated.
    return null;
  }
  let types=positive.size?[...positive]:RESOURCE_TYPES.slice();
  types=types.filter(t=>!negative.has(t)&&(allow||t!=='main_frame'));
  if(!types.length)return null;
  condition.resourceTypes=types;
  // A supported document exception must hold for the document's descendants,
  // not just its main navigation request. Mixed document exceptions are skipped
  // rather than partially implementing their intended semantics.
  if(allow&&positive.has('main_frame')){
    if(types.some(t=>t!=='main_frame'&&t!=='sub_frame'))return null;
    return {priority:30,action:{type:'allowAllRequests'},condition};
  }
  return protectRule({priority:allow?30:10,action:{type:allow?'allow':'block'},condition});
}
// Combine equivalent pure host rules into requestDomains chunks. This keeps
// the original priority, action, initiator and resource-type constraints.
// Exact path filters and case-sensitive rules are never merged.
function groupHostRules(rules){
  const buckets=new Map(),other=[];
  for(const r of rules){
    const host=r.condition.urlFilter?.match(/^\|\|([a-z0-9.-]+)\^$/i)?.[1]?.toLowerCase();
    if(!host||!validHost(host)||r.condition.isUrlFilterCaseSensitive||r.condition.requestDomains){other.push({rule:r,count:1});continue;}
    const {urlFilter,...condition}=r.condition;
    const stable={...condition,resourceTypes:[...condition.resourceTypes].sort()};
    if(stable.initiatorDomains)stable.initiatorDomains=[...stable.initiatorDomains].sort();
    if(stable.excludedInitiatorDomains)stable.excludedInitiatorDomains=[...stable.excludedInitiatorDomains].sort();
    const key=JSON.stringify([r.priority,r.action,stable]);
    let bucket=buckets.get(key);
    if(!bucket){bucket={template:{priority:r.priority,action:r.action,condition:stable},items:[]};buckets.set(key,bucket);}
    bucket.items.push({host,rule:r});
  }
  for(const {template,items} of buckets.values()){
    for(let start=0;start<items.length;start+=128){
      const part=items.slice(start,start+128);
      other.push(part.length===1?{rule:part[0].rule,count:1}:{rule:{...template,condition:{...template.condition,requestDomains:part.map(x=>x.host)}},count:part.length});
    }
  }
  return other;
}
export function compileNetworkLists(adText,privacyText){
  const selected=[],seen=new Set(),groups=[];
  for(const src of [adText,privacyText]){
    const g={allows:[],streaming:[],hosts:[],other:[]};groups.push(g);
    for(const line of src.split(/\r?\n/)){
      const rule=parseFilter(line);if(!rule)continue;
      // Normalize order of set-like fields for stable deduplication.
      const c=rule.condition;
      for(const k of ['resourceTypes','initiatorDomains','excludedInitiatorDomains'])if(c[k])c[k]=[...c[k]].sort();
      const key=JSON.stringify(rule);if(seen.has(key))continue;seen.add(key);
      if(rule.action.type!=='block')g.allows.push(rule);
      else if(isStreamingRule(rule))g.streaming.push(rule);
      else if(/^\|\|[a-z0-9.-]+\^$/i.test(c.urlFilter))g.hosts.push(rule);
      else g.other.push(rule);
    }
  }
  for(const g of groups)selected.push(...groupHostRules(g.allows));
  for(const g of groups)selected.push(...groupHostRules(g.streaming));
  const pools=groups.map(g=>{
    const hosts=groupHostRules(g.hosts),other=groupHostRules(g.other),out=[];let h=0,o=0;
    while(h<hosts.length||o<other.length){
      for(let n=0;n<2&&h<hosts.length;n++)out.push(hosts[h++]);
      for(let n=0;n<2&&o<other.length;n++)out.push(other[o++]);
    }
    return out;
  });
  const remaining=MAX_LIST_RULES-selected.length;
  if(remaining>0){
    const a=Math.min(Math.floor(remaining*.72),pools[0].length);
    const p=Math.min(remaining-a,pools[1].length);
    selected.push(...pools[0].slice(0,a),...pools[1].slice(0,p));
    let left=MAX_LIST_RULES-selected.length;
    if(left>0){const more=pools[0].slice(a,a+left);selected.push(...more);left-=more.length;}
    if(left>0)selected.push(...pools[1].slice(p,p+left));
  }
  const active=selected.slice(0,MAX_LIST_RULES);
  return {rules:assignCommunityIds(active.map(x=>x.rule)),sourceFilters:active.reduce((n,x)=>n+x.count,0),supportedFilters:seen.size};
}
export function compileLists(adText,privacyText){return compileNetworkLists(adText,privacyText).rules;}
