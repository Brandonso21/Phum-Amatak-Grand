import {parseFilter} from './filter-compiler.js';
import {MAX_CUSTOM,assignCustomIds} from './rule-ids.js';
export const MAX_CUSTOM_TEXT=100000;
export function compileCustomRules(text){
  if(typeof text!=='string'||text.length>MAX_CUSTOM_TEXT)throw new Error('Custom rules must be text, no more than 100,000 characters.');
  const rules=[],errors=[],seen=new Set();
  const lines=text.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();
    if(!line||line.startsWith('!')||/^\[Adblock Plus[^\]]*\]$/.test(line))continue;
    let r=parseFilter(line);
    if(!r){if(errors.length<20)errors.push('Line '+(i+1)+': unsupported or invalid network filter.');continue;}
    // The same safe compiler is used for community and user filters. Broad
    // patterns cannot override the media-file safeguard, and playback mode
    // still wins over every custom rule. Explicit custom exceptions win over
    // normal ad blocking but are below the user's global/site pause priority.
    r={...r,priority:r.action.type==='block'?(r.priority===10?12:50):60};
    const key=JSON.stringify(r);if(seen.has(key))continue;seen.add(key);rules.push(r);
    if(rules.length>MAX_CUSTOM)throw new Error('Maximum '+MAX_CUSTOM+' distinct custom network rules.');
  }
  if(errors.length)throw new Error(errors.join('\n'));
  return {text,rules:assignCustomIds(rules),total:rules.length};
}
