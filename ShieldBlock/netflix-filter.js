// Netflix-only experimental ad metadata filtering.
// Based on the narrowly scoped result.adverts filter described in
// https://github.com/uBlockOrigin/uAssets/issues/24914 (December 2024).
// No new requests, DRM, media URLs, login or subscription changes.
(()=>{
  const host=location.hostname.toLowerCase();
  if(host!=='netflix.com'&&!host.endsWith('.netflix.com'))return;
  const guard=Symbol.for('shieldblock.netflix-filter.v1');
  if(globalThis[guard])return;
  Object.defineProperty(globalThis,guard,{value:true});
  const nativeParse=JSON.parse,nativeStringify=JSON.stringify;
  const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
  let count=0;
  const enabled=()=>!document.documentElement?.hasAttribute('data-shieldblock-netflix-filter-disabled');
  function publish(){
    const root=document.documentElement;
    if(!root)return;
    root.setAttribute('data-shieldblock-netflix-engine','ready');
    root.setAttribute('data-shieldblock-netflix-filter-count',String(count));
  }
  function prune(data){
    if(!enabled()||!data||typeof data!=='object'||!own(data,'result'))return false;
    try{
      const result=data.result;
      if(!result||typeof result!=='object'||Array.isArray(result)||!own(result,'adverts'))return false;
      // Only the known ad metadata key, never the surrounding manifest,
      // entitlement, media, key or license information.
      if(!result.adverts||typeof result.adverts!=='object')return false;
      if(!Reflect.deleteProperty(result,'adverts'))return false;
      count++;publish();return true;
    }catch{return false;}
  }
  function filterText(value){
    if(!enabled()||typeof value!=='string'||value.length>18000000||!/"adverts"\s*:/.test(value))return value;
    try{
      const data=Reflect.apply(nativeParse,JSON,[value]);
      return prune(data)?Reflect.apply(nativeStringify,JSON,[data]):value;
    }catch{return value;}
  }
  try{
    JSON.parse=function(...args){const value=Reflect.apply(nativeParse,this,args);prune(value);return value;};
  }catch{}
  // Native Response.json does not necessarily call the page's JSON.parse.
  // Only decorate Netflix-origin responses, and keep native response metadata.
  function netflixURL(input){
    try{const u=new URL(typeof input==='string'||input instanceof URL?input:input?.url,location.href);return u.protocol==='https:'&&(u.hostname==='netflix.com'||u.hostname.endsWith('.netflix.com'));}catch{return false;}
  }
  const decorated=new WeakSet();
  function decorate(response){
    if(!response||!response.ok||decorated.has(response))return response;
    decorated.add(response);
    try{
      const json=response.json.bind(response),text=response.text.bind(response),clone=response.clone.bind(response);
      Object.defineProperties(response,{
        json:{configurable:true,writable:true,value:async function(){const data=await json();prune(data);return data;}},
        text:{configurable:true,writable:true,value:async function(){return filterText(await text());}},
        clone:{configurable:true,writable:true,value:function(){return decorate(clone());}}
      });
    }catch{}
    return response;
  }
  if(typeof globalThis.fetch==='function'){
    const nativeFetch=globalThis.fetch;
    try{globalThis.fetch=function(input,...rest){
      const promise=Reflect.apply(nativeFetch,this,[input,...rest]);
      return netflixURL(input)?promise.then(r=>r.url&&!netflixURL(r.url)?r:decorate(r)):promise;
    };}catch{}
  }
  if(typeof XMLHttpRequest==='function'){
    const proto=XMLHttpRequest.prototype,cache=new WeakMap();
    for(const key of ['responseText','response']){
      try{
        const desc=Object.getOwnPropertyDescriptor(proto,key);
        if(!desc?.configurable||typeof desc.get!=='function')continue;
        Object.defineProperty(proto,key,{...desc,get:function(){
          const value=Reflect.apply(desc.get,this,[]);
          if(!enabled()||this.readyState!==4||!netflixURL(this.responseURL))return value;
          if(typeof value==='string'){
            const previous=cache.get(this);
            if(previous?.raw===value)return previous.filtered;
            const filtered=filterText(value);cache.set(this,{raw:value,filtered});return filtered;
          }
          if(this.responseType==='json')prune(value);
          return value;
        }});
      }catch{}
    }
  }
  if(document.documentElement)publish();
  else {
    const observer=new MutationObserver(()=>{if(document.documentElement){publish();observer.disconnect();}});
    observer.observe(document,{childList:true});
  }
})();
