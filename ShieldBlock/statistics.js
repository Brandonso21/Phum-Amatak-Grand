// Actual DNR debug events only. No URLs, request IDs, domains or history are
// retained. Batches reduce storage writes; session storage survives worker sleep.
import {isBlockedMatch} from './rule-ids.js';
const KEY='shieldblockStatsV3',LIFETIME_KEY='shieldblockLifetimeV3';
const empty=()=>({total:0,tabs:{},started:Date.now(),lifetime:0,firstBlock:null,lastBlock:null});
export function createStatistics(api=chrome,{delay=1000}={}){
  let data=empty(),timer=null,write=Promise.resolve(),available=false,communityReady=null,dirty=false,failed=false,initialized=false;
  let pendingFirst=null,pendingLast=null;
  let pendingTotal=0,pendingTabs={},earlyCommunityTotal=0,earlyCommunityTabs={},earlyFirst=null,earlyLast=null;const closedTabs=new Set();
  const session=api.storage.session;
  const event=api.declarativeNetRequest.onRuleMatchedDebug;
  let registered=false;
  function increment(id,n=1,includeTotal=true,firstAt=Date.now(),lastAt=firstAt){
    if(n<=0)return;
    if(!initialized){
      if(includeTotal){pendingTotal+=n;pendingFirst=pendingFirst===null?firstAt:Math.min(pendingFirst,firstAt);pendingLast=Math.max(pendingLast||0,lastAt);}
      if(Number.isInteger(id)&&id>=0)pendingTabs[id]=(pendingTabs[id]||0)+n;
      return;
    }
    if(!available)return;
    if(includeTotal){data.total+=n;data.lifetime+=n;data.firstBlock=data.firstBlock===null?firstAt:Math.min(data.firstBlock,firstAt);data.lastBlock=Math.max(data.lastBlock||0,lastAt);}
    if(Number.isInteger(id)&&id>=0)data.tabs[id]=(data.tabs[id]||0)+n;
    dirty=true;schedule();
  }
  function record(info){
    const id=info?.request?.tabId;
    if(communityReady===null&&info?.rule?.rulesetId==='_dynamic'&&isBlockedMatch(info.rule,true)&&!isBlockedMatch(info.rule,false)){
      earlyCommunityTotal++;const now=Date.now();earlyFirst??=now;earlyLast=now;
      if(Number.isInteger(id)&&id>=0)earlyCommunityTabs[id]=(earlyCommunityTabs[id]||0)+1;
      return;
    }
    if(isBlockedMatch(info?.rule,communityReady===true))increment(id);
  }
  try{if(event?.addListener){event.addListener(record);registered=true;}}catch{}
  function schedule(){if(!timer)timer=setTimeout(()=>{timer=null;void flush();},delay);}
  function flush(){
    if(timer){clearTimeout(timer);timer=null;}
    if(!dirty||!session)return write;
    dirty=false;const snapshot=structuredClone(data);
    write=write.catch(()=>{}).then(()=>Promise.all([session.set({[KEY]:snapshot}),api.storage.local?.set?.({[LIFETIME_KEY]:{total:snapshot.lifetime,firstBlock:snapshot.firstBlock,lastBlock:snapshot.lastBlock}})])).catch(()=>{failed=true;dirty=true;});
    return write;
  }
  const ready=(async()=>{
    try{
      const self=await api.management?.getSelf?.();
      available=registered&&self?.installType==='development'&&!!session;
      if(available){
        const stored=(await session.get(KEY))[KEY];
        if(stored&&Number.isFinite(stored.total)&&stored.tabs&&Number.isFinite(stored.started))data={...empty(),...stored};
        const persisted=api.storage.local?.get? (await api.storage.local.get(LIFETIME_KEY))[LIFETIME_KEY]:null;
        if(Number.isSafeInteger(persisted?.total)&&persisted.total>=data.lifetime){data.lifetime=persisted.total;data.firstBlock=persisted.firstBlock||data.firstBlock;data.lastBlock=persisted.lastBlock||data.lastBlock;}
        data.total+=pendingTotal;data.lifetime+=pendingTotal;
        if(pendingTotal){data.firstBlock=data.firstBlock===null?pendingFirst:Math.min(data.firstBlock,pendingFirst);data.lastBlock=Math.max(data.lastBlock||0,pendingLast);}
        for(const [id,n] of Object.entries(pendingTabs))if(!closedTabs.has(Number(id)))data.tabs[id]=(data.tabs[id]||0)+n;
        for(const id of closedTabs)delete data.tabs[id];
        dirty=pendingTotal>0||closedTabs.size>0;
        if(dirty)schedule();
      }
    }catch{available=false;}
    finally{initialized=true;pendingTotal=0;pendingTabs={};closedTabs.clear();}
  })();
  api.tabs?.onRemoved?.addListener(id=>{
    delete earlyCommunityTabs[id];
    if(!initialized){closedTabs.add(id);return;}
    if(Object.hasOwn(data.tabs,id)){delete data.tabs[id];dirty=true;schedule();}
  });
  return {
    setCommunityReady:(v,includeEarly=false)=>{
      communityReady=!!v;
      if(v&&includeEarly){
        increment(undefined,earlyCommunityTotal,true,earlyFirst,earlyLast);
        for(const [id,n] of Object.entries(earlyCommunityTabs))if(!closedTabs.has(Number(id)))increment(Number(id),n,false);
      }
      earlyCommunityTotal=0;earlyCommunityTabs={};earlyFirst=earlyLast=null;
    },
    async snapshot(tabId){
      await ready;
      if(!available)return {available:false,reason:'Live network counts require an unpacked Chrome extension with feedback access.'};
      return {available:true,total:data.total,lifetime:data.lifetime,firstBlock:data.firstBlock,lastBlock:data.lastBlock,tab:Number.isInteger(tabId)&&tabId>=0?data.tabs[tabId]||0:null,started:data.started,communityReady,persistenceWarning:failed};
    },
    async reset(){
      await ready;if(!available)throw new Error('Live statistics are unavailable.');
      data=empty();dirty=true;failed=false;await flush();return {...data};
    },flush
  };
}
