// ShieldBlock's packaged YouTube player-response filter.
// Runs only in the YouTube page's MAIN world; no privileged extension APIs,
// extra network requests, account data collection or access-control changes.
(()=>{
  const host=location.hostname.toLowerCase();
  if(host!=='youtube.com'&&!host.endsWith('.youtube.com'))return;
  const guard=Symbol.for('shieldblock.youtube-filter.v3');
  if(globalThis[guard])return;
  Object.defineProperty(globalThis,guard,{value:true,configurable:false});

  const originalParse=JSON.parse;
  const originalStringify=JSON.stringify;
  const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
  const AD_KEYS=['adPlacements','playerAds','adSlots'];
  let removedFields=0;
  // This script is registered only while protection is enabled, so it can
  // filter the initial response BEFORE asynchronous preferences reach the DOM.
  // The isolated content script explicitly disables it on a pause/toggle.
  const enabled=()=>document.documentElement?.hasAttribute('data-shieldblock-youtube-filter-disabled')!==true;
  function publish(){
    const root=document.documentElement;if(!root)return;
    root.setAttribute('data-shieldblock-youtube-engine','ready');
    root.setAttribute('data-shieldblock-youtube-filter-count',String(removedFields));
  }
  function playerShape(obj){
    return obj&&typeof obj==='object'&&!Array.isArray(obj)&&
      (own(obj,'playabilityStatus')||own(obj,'streamingData')||own(obj,'videoDetails'));
  }
  function strip(obj){
    if(!playerShape(obj))return 0;
    let n=0;
    for(const key of AD_KEYS){
      if(!own(obj,key))continue;
      try{if(Reflect.deleteProperty(obj,key))n++;}catch{}
    }
    return n;
  }
  // Known player envelopes from watch, playlist, player and resolve_url.
  // Follow a bounded whitelist of paths; do not recursively delete ad-like
  // names from account, chat, permission, or ordinary video metadata.
  const PLAYER_PATHS=[
    ['playerResponse'],['player_response'],['response'],['response','playerResponse'],['response','player_response'],
    ['response','endpoint','watchEndpoint','unserializedPrefetchData','playerResponse'],
    ['endpoint','watchEndpoint','unserializedPrefetchData','playerResponse'],
    ['watchEndpoint','unserializedPrefetchData','playerResponse'],
    ['unserializedPrefetchData','playerResponse'],
    ['data','playerResponse'],['player','playerResponse']
  ];
  function filterObject(obj){
    if(!enabled()||!obj||typeof obj!=='object')return 0;
    let count=0;const visited=new WeakSet();
    function prune(value){
      if(!value||typeof value!=='object'||visited.has(value))return;
      visited.add(value);count+=strip(value);
    }
    function atPath(envelope,path){
      let parent=envelope;
      for(const key of path.slice(0,-1)){
        if(!parent||typeof parent!=='object'||!own(parent,key))return;
        parent=parent[key];
      }
      const key=path[path.length-1];
      if(!parent||typeof parent!=='object'||!own(parent,key))return;
      const value=parent[key];
      if(typeof value==='string'&&value.length<=18000000&&hasAdKeys(value)){
        try{
          const parsed=Reflect.apply(originalParse,JSON,[value]),n=strip(parsed);
          if(n&&Reflect.set(parent,key,Reflect.apply(originalStringify,JSON,[parsed])))count+=n;
        }catch{}
      }else prune(value);
    }
    try{
      const envelopes=Array.isArray(obj)?obj.slice(0,64):[obj];
      for(const envelope of envelopes){
        if(!envelope||typeof envelope!=='object')continue;
        prune(envelope);
        for(const path of PLAYER_PATHS)atPath(envelope,path);
      }
    }catch{}
    if(count){removedFields+=count;publish();}
    return count;
  }
  const hasAdKeys=raw=>raw.includes('adPlacements')||raw.includes('playerAds')||raw.includes('adSlots');
  function filterText(raw){
    if(!enabled()||typeof raw!=='string'||raw.length>18000000||!hasAdKeys(raw))return raw;
    try{
      // Preserve the anti-XSSI prefix when it appears on a JSON response.
      const prefix=raw.match(/^\)\]\}'(?:\r?\n)?/)?.[0]||'';
      const value=Reflect.apply(originalParse,JSON,[raw.slice(prefix.length)]);
      if(filterObject(value))return prefix+Reflect.apply(originalStringify,JSON,[value]);
    }catch{}
    return raw;
  }
  function playerEndpoint(input){
    try{
      const raw=typeof input==='string'?input:(typeof input?.url==='string'?input.url:input?.href);
      if(!raw)return false;
      const url=new URL(raw,location.href);
      if(url.origin!==location.origin)return false;
      if(/^\/youtubei\/v1\/(?:player|get_watch|resolve_url)\/?$/.test(url.pathname))return true;
      return (url.pathname==='/watch'&&(url.searchParams.has('v')||url.searchParams.has('t')))||
        (url.pathname==='/playlist'&&url.searchParams.has('list'));
    }catch{return false;}
  }

  // Some players receive the initial response as a direct property assignment.
  // Preserve any existing value and leave non-configurable/accessor properties alone.
  const initialNames=['ytInitialPlayerResponse','ytInitialData'];
  for(const name of initialNames){
    try{
      const desc=Object.getOwnPropertyDescriptor(globalThis,name);
      if(!desc||(desc.configurable&&own(desc,'value')&&desc.writable)){
        let saved=desc?.value;
        Object.defineProperty(globalThis,name,{
          configurable:true,enumerable:desc?.enumerable??true,
          get(){filterObject(saved);return saved;},
          set(value){saved=value;filterObject(saved);}
        });
      }
      filterObject(globalThis[name]);
    }catch{}
  }

  // JSON.parse is wrapped only in YouTube, and only recognizable player-shaped
  // objects with known ad-list keys are changed. All other values pass through.
  try{
    JSON.parse=function(...args){
      const value=Reflect.apply(originalParse,this,args);
      if(typeof args[0]==='string'&&hasAdKeys(args[0]))filterObject(value);
      return value;
    };
  }catch{}

  // Preserve native Response objects / metadata. Only wrap their own parsing
  // methods when the request is to a same-origin player endpoint.
  // The prototype wrappers additionally cover callers invoking native
  // Response.prototype.json/text directly or reading a cloned response.
  // No request bodies, authentication, media manifests, or response status
  // values are changed. Non-player endpoints return the native promise.
  if(typeof Response==='function'){
    for(const key of ['json','text']){
      try{
        const desc=Object.getOwnPropertyDescriptor(Response.prototype,key);
        if(!desc?.configurable||typeof desc.value!=='function')continue;
        Object.defineProperty(Response.prototype,key,{...desc,value:function(...args){
          const result=Reflect.apply(desc.value,this,args);
          if(!enabled()||!this.ok||!playerEndpoint(this.url))return result;
          return result.then(value=>key==='text'?filterText(value):(filterObject(value),value));
        }});
      }catch{}
    }
  }
  const decorated=new WeakSet();
  function decorate(response){
    if(!response||!response.ok||decorated.has(response))return response;
    decorated.add(response);
    try{
      const json=response.json.bind(response),text=response.text.bind(response),clone=response.clone.bind(response);
      Object.defineProperties(response,{
        json:{configurable:true,writable:true,value:async function(){const value=await json();filterObject(value);return value;}},
        text:{configurable:true,writable:true,value:async function(){return filterText(await text());}},
        clone:{configurable:true,writable:true,value:function(){return decorate(clone());}}
      });
    }catch{}
    return response;
  }
  if(typeof globalThis.fetch==='function'){
    const nativeFetch=globalThis.fetch;
    try{
      globalThis.fetch=function(input,...rest){
        const result=Reflect.apply(nativeFetch,this,[input,...rest]);
        if(!playerEndpoint(input))return result;
        return result.then(response=>{
          if(response.url&&!playerEndpoint(response.url))return response;
          return decorate(response);
        });
      };
    }catch{}
  }

  // Handle native XHR responses on the same narrow set of endpoints. The
  // original getters still enforce native XHR errors and ready-state rules.
  if(typeof XMLHttpRequest==='function'){
    const proto=XMLHttpRequest.prototype;
    const textCache=new WeakMap();
    function filteredXHR(xhr,value){
      if(!enabled()||xhr.readyState!==4||!playerEndpoint(xhr.responseURL))return value;
      if(typeof value==='string'){
        const previous=textCache.get(xhr);
        if(previous?.raw===value)return previous.filtered;
        const filtered=filterText(value);textCache.set(xhr,{raw:value,filtered});return filtered;
      }
      filterObject(value);return value;
    }
    for(const key of ['responseText','response']){
      try{
        const desc=Object.getOwnPropertyDescriptor(proto,key);
        if(!desc?.configurable||typeof desc.get!=='function')continue;
        Object.defineProperty(proto,key,{...desc,get:function(){
          const value=Reflect.apply(desc.get,this,[]);
          return filteredXHR(this,value);
        }});
      }catch{}
    }
  }
  // The isolated script sets the explicit disabled flag after reading local preferences.
  // Revisit an initial response that arrived before those preferences resolved.
  function watchRoot(){
    const root=document.documentElement;if(!root)return false;
    publish();try{for(const name of initialNames)filterObject(globalThis[name]);}catch{}
    const observer=new MutationObserver(()=>{try{for(const name of initialNames)filterObject(globalThis[name]);}catch{}});
    observer.observe(root,{attributes:true,attributeFilter:['data-shieldblock-youtube-filter-disabled']});
    return true;
  }
  if(!watchRoot()){
    const waiter=new MutationObserver(()=>{if(watchRoot())waiter.disconnect();});
    waiter.observe(document,{childList:true});
  }
})();
