import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {normalizePreferences,DEFAULTS} from '../playback-protection.js';
const code=fs.readFileSync(new URL('../reader-cleanup.js',import.meta.url),'utf8');
// Lightweight DOM model uses real selectors from the content script. Browser
// geometry, event dispatch and CSS are simulated, not an actual Chrome run.
class Element{
  constructor(tag='div',attrs={},text='',children=[]){
    this.tagName=tag.toUpperCase();this.attrs=attrs;this.ownText=text;this.children=children;
    this.isConnected=true;this.clicks=0;this.disabled=!!attrs.disabled;
    this.style={position:'static',display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto'};
    this.rect={left:20,right:160,top:20,bottom:80,width:140,height:60};
    for(const child of children)child.parent=this;
  }
  get innerText(){return [this.ownText,...this.children.map(c=>c.innerText)].join(' ');}
  get textContent(){return this.innerText;}
  getAttribute(k){return Object.hasOwn(this.attrs,k)?this.attrs[k]:null;}
  hasAttribute(k){return this.getAttribute(k)!==null;}
  matches(selectors){return selectors.split(',').some(raw=>{
    let s=raw.trim();
    const tag=s.match(/^[a-z][a-z0-9-]*/i);if(tag&&tag[0].toUpperCase()!==this.tagName)return false;
    if(s.startsWith('.')&&!String(this.attrs.class||'').split(/\s+/).includes(s.slice(1)))return false;
    for(const m of s.matchAll(/\[([\w-]+)(?:(\*=|=)"([^"]*)"( i)?)?\]/g)){
      const [,key,op,val,ignore]=m;const attr=this.getAttribute(key);if(attr===null)return false;
      if(op){let a=String(attr),v=val;if(ignore){a=a.toLowerCase();v=v.toLowerCase();}if(op==='='?a!==v:!a.includes(v))return false;}
    }
    return true;
  });}
  closest(s){for(let el=this;el;el=el.parent)if(el.matches(s))return el;return null;}
  contains(el){for(let item=el;item;item=item.parent)if(item===this)return true;return false;}
  querySelectorAll(s){const out=[];const walk=el=>{for(const c of el.children){if(c.matches(s))out.push(c);walk(c);}};walk(this);return out;}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
  getClientRects(){for(let el=this;el;el=el.parent)if(el.hasAttribute('hidden')||el.style.display==='none')return [];return [this.rect];}
  getBoundingClientRect(){return this.rect;}
  click(){this.clicks++;}
}
const button=(label='No thanks',attrs={})=>new Element('button',{type:'button',...attrs},label);
const modal=(text,children=[button()],attrs={})=>{const el=new Element('div',{role:'dialog',...attrs},text,children);el.style.position='fixed';return el;};
function fixture(modals,prefs={},options={}){
  let timerId=0,observer,storage;const timers=new Map();
  const main=new Element('main',{},'',[...modals,...(options.other||[])]);
  const root=new Element('html',{},'',[main]);
  const document={
    documentElement:root,
    querySelectorAll:s=>root.querySelectorAll(s),
    querySelector:s=>root.querySelector(s),
    fullscreenElement:options.fullscreen?root:null,pictureInPictureElement:options.pip?root:null,
    activeElement:options.focused||null,
    elementFromPoint:()=>options.covered?root:root.querySelectorAll('button,[role="button"],a[href="#"]').find(b=>b.getClientRects().length&&!b.disabled),
    addEventListener(){},removeEventListener(){}
  };
  const context={location:{hostname:'news.example.org'},window:{innerWidth:1280,innerHeight:720},document,
    getComputedStyle:el=>el.style,
    MutationObserver:class{constructor(cb){observer=cb;}observe(){}disconnect(){observer=null;}},
    setTimeout:f=>{timers.set(++timerId,f);return timerId;},clearTimeout:id=>timers.delete(id),
    chrome:{storage:{local:{get:async()=>({prefs})},onChanged:{addListener:f=>{storage=f;}}}}
  };
  vm.runInNewContext(code,context);
  return {
    state:()=>context.__shieldBlockPopupState,change:p=>storage({prefs:{newValue:p}},'local'),
    mutation:()=>observer?.(),
    tick:()=>{const batch=[...timers];timers.clear();for(const [,f] of batch)f();}
  };
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function expectClick(el,prefs={},options={},wanted=1){
  const f=fixture([el],prefs,options);await flush();f.tick();f.tick();
  assert.equal(f.state().attempts,wanted);
  const clicks=el.querySelectorAll('button,[role="button"],a[href="#"]').reduce((n,b)=>n+b.clicks,0);
  assert.equal(clicks,wanted);
  return f;
}
test('newsletter popup automatically dismissed without article text',async()=>{
  await expectClick(modal('Join our newsletter for weekly updates',[button('No thanks')],{class:'newsletter-popup'}));
});
test('dismissible subscription offer closes using native button',async()=>{
  await expectClick(modal('Subscribe today: special offer $2 for two years',[button('Maybe later')],{class:'subscription-modal'}));
});
test('full-screen ad popup closes without touching other content',async()=>{
  await expectClick(modal('Advertisement',[button('Close ad')],{class:'fullscreen-ad'}));
});
test('explicitly labelled advertisement dialog closes',async()=>{
  await expectClick(modal('Sponsored message',[button('Dismiss')],{'aria-label':'Advertisement'}));
});
test('newsletter form permits an explicit non-submit dismiss button',async()=>{
  const form=new Element('form',{},'',[new Element('input',{type:'email'}),button('No thanks')]);
  await expectClick(modal('Sign up for our newsletter',[form],{class:'newsletter-modal'}));
});
test('genuine subscriber-only gate matching reported screenshot stays intact',async()=>{
  await expectClick(modal('This article is available only to subscribers. Log in. FLASH SALE $2 for 2 years Continue to Checkout',[button('Close')],{class:'subscription-modal'}),{},{},0);
});
test('paywall with a close-like control is not clicked',async()=>{
  await expectClick(modal('Special offer',[button('No thanks')],{class:'paywall-modal'}),{},{},0);
});
test('structured paid-content metadata suppresses popup cleanup',async()=>{
  const metadata=new Element('script',{type:'application/ld+json'},JSON.stringify({'@type':'NewsArticle',isAccessibleForFree:false}));
  await expectClick(modal('Newsletter',[button()],{class:'newsletter-popup'}),{},{other:[metadata]},0);
});
test('explicit read-access gate without paid metadata stays intact',async()=>{
  await expectClick(modal('Subscribe to continue reading this exclusive article',[button()],{class:'subscription-modal'}),{},{},0);
});
test('native close is not fabricated for a non-dismissible offer',async()=>{
  await expectClick(modal('Special offer',[button('Subscribe now')],{class:'subscription-modal'}),{},{},0);
});
for(const [name,el] of [
  ['ordinary dialog',modal('Settings',[button('Close')])],
  ['cookie permission',modal('Accept cookies to get our newsletter',[button()],{class:'newsletter-modal'})],
  ['login',modal('Log in to get a special offer',[button('Close')],{class:'promo-popup'})],
  ['checkout',modal('Checkout and billing address. Special offer',[button('Close')],{class:'offer-modal'})],
  ['age verification',modal('Age verification required. Special offer',[button('Close')],{class:'offer-modal'})],
  ['password form',modal('Sign up for offers',[new Element('input',{type:'password'}),button()],{class:'promo-popup'})],
  ['disabled control',modal('Newsletter',[button('No thanks',{disabled:''})],{class:'newsletter-popup'})],
  ['hidden control',modal('Newsletter',[button('No thanks',{hidden:''})],{class:'newsletter-popup'})],
  ['submit control',modal('Newsletter',[button('No thanks',{type:'submit'})],{class:'newsletter-popup'})],
  ['external link',modal('Newsletter',[new Element('a',{href:'https://example.org',role:'button'},'Close')],{class:'newsletter-popup'})],
  ['media inside overlay',modal('Advertisement',[new Element('video'),button('Close ad')],{class:'ad-overlay'})],
  ['iframe inside overlay',modal('Advertisement',[new Element('iframe'),button('Close ad')],{class:'ad-overlay'})]
]){
  test('protects '+name,async()=>{await expectClick(el,{},{},0);});
}
test('visible active playback, fullscreen, and PiP suppress popup actions',async()=>{
  const video=new Element('video');video.paused=false;video.ended=false;video.readyState=3;
  for(const options of [{other:[video]},{fullscreen:true},{pip:true}]){
    await expectClick(modal('Join our newsletter',[button()],{class:'newsletter-popup'}),{},options,0);
  }
});
test('covered control is not auto-clicked',async()=>{
  await expectClick(modal('Newsletter',[button()],{class:'newsletter-popup'}),{},{covered:true},0);
});
test('per-site pause, compatibility, global pause, and explicit cleanup disable are honored',async()=>{
  for(const prefs of [{enabled:false},{readerCleanup:false},{allowSites:['example.org']},{compatSites:['example.org']}]){
    await expectClick(modal('Newsletter',[button()],{class:'newsletter-popup'}),prefs,{},0);
  }
});
test('mutation observer catches a late popup without repeated clicking',async()=>{
  const el=modal('Newsletter',[button()],{class:'newsletter-popup'});el.style.display='none';
  const f=fixture([el]);await flush();f.tick();assert.equal(f.state().attempts,0);
  el.style.display='block';f.mutation();f.tick();assert.equal(f.state().attempts,1);
  f.mutation();f.tick();f.tick();assert.equal(f.state().attempts,1);
  el.style.display='none';f.mutation();f.tick();
  el.style.display='block';f.mutation();f.tick();assert.equal(f.state().attempts,2);
});
test('changing cleanup toggle cancels pending dismissal and re-enables scanning',async()=>{
  const el=modal('Newsletter',[button()],{class:'newsletter-popup'});const f=fixture([el]);await flush();
  f.change({readerCleanup:false});f.tick();assert.equal(f.state().active,false);assert.equal(f.state().attempts,0);
  f.change({readerCleanup:true});f.tick();assert.equal(f.state().active,true);assert.equal(f.state().attempts,1);
});
test('1.9 enables cleanup once while preserving previous experimental choices',()=>{
  assert.equal(DEFAULTS.readerCleanup,true);
  const upgraded=normalizePreferences({settingsVersion:3,readerCleanup:false,twitchAdvanced:true});
  assert.equal(upgraded.readerCleanup,true);assert.equal(upgraded.twitchAdvanced,true);assert.equal(upgraded.settingsVersion,5);
  assert.equal(normalizePreferences({...upgraded,readerCleanup:false}).readerCleanup,false);
});
