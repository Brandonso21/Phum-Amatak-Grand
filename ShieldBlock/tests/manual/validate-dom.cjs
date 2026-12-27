// Optional independent selector/DOM validation (not a real browser).
// Requires npm packages css-tree and linkedom available to Node's require.
// npm install --prefix /tmp/shield-dom --no-audit --no-fund linkedom@0.18.12 css-tree@3.1.0
// NODE_PATH=/tmp/shield-dom/node_modules node tests/manual/validate-dom.cjs
const {parseHTML}=require('linkedom'),css=require('css-tree');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const base=path.join(__dirname,'../..'),data=JSON.parse(fs.readFileSync(path.join(base,'cosmetic-data.json'),'utf8'));
const all=[...new Set([...data.generic,...data.entries.map(e=>e.selector)])];
for(const s of all)css.parse(s,{context:'selectorList'});
console.log('PASS CSS syntax parse:',all.length,'distinct cosmetic selectors (css-tree; not Chrome).');
(async()=>{
 const {document,window}=parseHTML(`<!doctype html><html><body>
 <div class="ad-banner" id="banner">Ad</div>
 <div class="ad-banner" id="video"><video></video></div>
 <div class="ad-banner" id="frame"><iframe src="https://www.example.org/video"></iframe></div>
 <div class="ad-banner" id="advert-frame"><iframe src="https://googleads.g.doubleclick.net/creative"></iframe></div>
 <div class="ad-banner" id="paywall"><p>Subscribers only</p></div>
 <main id="real-content"><p>Article</p></main>
 <div class="feed"><div class="sponsor-card"><span class="ad-label">Sponsored</span></div></div>
 </body></html>`);
 const marker='data-shieldblock-cosmetic-hidden';
 // Linkedom has selector APIs but no rendering; supply deterministic
 // layout/style behavior for this test fixture only.
 window.Element.prototype.getClientRects=function(){return this.hasAttribute(marker)?[]:[{width:80,height:20}];};
 const getComputedStyle=el=>({display:el.hasAttribute(marker)&&document.documentElement.hasAttribute('data-shieldblock-cosmetic-active')?'none':'block',visibility:'visible',opacity:'1'});
 let scheduled,storeChange;
 const ctx={document,window,location:{hostname:'news.example.org',pathname:'/',href:'https://news.example.org/'},URL,Date,MutationObserver:window.MutationObserver,
 chrome:{runtime:{sendMessage:async()=>({ok:true,generic:['.ad-banner'],specific:['.feed .sponsor-card:has(.ad-label)']})},storage:{local:{get:async()=>({prefs:{}})},onChanged:{addListener:f=>storeChange=f}}},
 getComputedStyle,setTimeout:f=>{scheduled=f;return 1;},clearTimeout:()=>{scheduled=null;}};
 vm.runInNewContext(fs.readFileSync(path.join(base,'cosmetic.js'),'utf8'),ctx);
 await new Promise(r=>setImmediate(r));const run=()=>{const f=scheduled;scheduled=null;f?.();};run();
 const actual=[...document.querySelectorAll('['+marker+']')].map(x=>x.id||x.className).sort();
 assert.deepEqual(actual,['advert-frame','banner','sponsor-card']);
 assert.equal(ctx.__shieldBlockCosmeticState.hidden,3);
 storeChange({prefs:{newValue:{enabled:false}}},'local');
 assert.equal(document.querySelectorAll('['+marker+']').length,0);
 console.log('PASS real DOM selector APIs (Linkedom, simulated layout): 3 intended nodes marked, video/normal iframe/paywall/content preserved; pause restored all.');
})().catch(e=>{console.error(e);process.exitCode=1;});
