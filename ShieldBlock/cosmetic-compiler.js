// Safe, data-only EasyList cosmetic subset. Selectors are used exclusively
// with DOM selector APIs; no raw styles or executable scriptlets are applied.
const validDomain=d=>/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(d);
const eligible=s=>s.length>=2&&s.length<=512&&!/[\x00-\x1f{}]/.test(s)&&!s.startsWith('+')&&!s.startsWith('^')&&!/:(?:-abp-|has-text|contains|matches-css|matches-attr|matches-prop|matches-path|xpath|style|remove|upward|watch-attr|min-text-length|if-not|if)\b/i.test(s)&&!s.includes('##')&&!s.includes('#@#');
export function compileCosmetics(...lists){
  const generic=new Set(),entries=[],disable=[],seen=new Set();
  for(const src of lists){
    for(const raw of src.split(/\r?\n/)){
      const line=raw.trim();if(!line||line.startsWith('!')||line.startsWith('['))continue;
      const exception=line.match(/^@@\|\|([a-z0-9.-]+)\^\$((?:generichide|specifichide|elemhide|document)(?:,(?:generichide|specifichide|elemhide|document))*)$/i);
      if(exception&&validDomain(exception[1])){
        const d=exception[1].toLowerCase(),mod=exception[2].toLowerCase().split(',');
        disable.push({domain:d,generic:mod.some(x=>['generichide','elemhide','document'].includes(x)),specific:mod.some(x=>['specifichide','elemhide','document'].includes(x))});continue;
      }
      const match=line.match(/^([^#]*?)(#@#|##)(.+)$/);if(!match)continue;
      const [,domainPart,delimiter,selector]=match;
      const s=selector.trim();if(!eligible(s))continue;
      const inc=[],exc=[];let valid=true;
      for(const d of domainPart?domainPart.toLowerCase().split(','):[]){
        const neg=d.startsWith('~'),host=neg?d.slice(1):d;if(!validDomain(host)){valid=false;break;}(neg?exc:inc).push(host);
      }
      if(!valid)continue;
      if(!inc.length&&!exc.length&&delimiter==='##'){generic.add(s);continue;}
      const entry={selector:s,include:inc,exclude:exc,exception:delimiter==='#@#'};
      const key=JSON.stringify(entry);if(!seen.has(key)){seen.add(key);entries.push(entry);}
    }
  }
  return {generic:[...generic],entries,disable,total:generic.size+entries.filter(x=>!x.exception).length,exceptionCount:entries.filter(x=>x.exception).length+disable.length};
}
const matches=(host,d)=>host===d||host.endsWith('.'+d);
export function resolveCosmetics(data,host){
  const exceptions=new Set(),specific=[],genericExcluded=[];
  let disableGeneric=false,disableSpecific=false;
  for(const d of data.disable||[])if(matches(host,d.domain)){disableGeneric||=d.generic;disableSpecific||=d.specific;}
  for(const e of data.entries||[]){
    if(e.include.length&&!e.include.some(d=>matches(host,d)))continue;
    if(e.exclude.some(d=>matches(host,d)))continue;
    if(e.exception)exceptions.add(e.selector);
    else if(e.include.length)specific.push(e.selector);else genericExcluded.push(e.selector);
  }
  const baseline=['ins.adsbygoogle','[id^="google_ads_iframe_"]','[id^="div-gpt-ad"]','[data-google-query-id]','[data-ad-slot]','[data-ad-unit]','[data-ad-client]','.ad-banner','.ads-banner','.ad-container','.advertisement','.advertisement-container','.ad-placeholder','.ad-slot','[id^="ad-banner-"]','[id^="advertisement-"]','.advertisement-banner','.sponsored-ad','[id^="taboola-"]','[data-widget-id][class*="outbrain"]','.OUTBRAIN','iframe[src^="https://doubleclick.net/"]','iframe[src^="https://ad.doubleclick.net/"]','iframe[src^="https://googleads.g.doubleclick.net/"]','iframe[src^="//doubleclick.net/"]','iframe[src^="https://googlesyndication.com/"]','iframe[src^="https://pagead2.googlesyndication.com/"]','iframe[src^="https://tpc.googlesyndication.com/"]','iframe[src^="//googlesyndication.com/"]'];
  return {generic:disableGeneric?[]:[...new Set([...data.generic,...genericExcluded,...baseline])].filter(s=>!exceptions.has(s)),specific:disableSpecific?[]:specific.filter(s=>!exceptions.has(s)),disableGeneric,disableSpecific};
}
