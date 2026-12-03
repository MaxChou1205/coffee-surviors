// Single-player server, running as a Web Worker inside the game page.
// Replaces the former Python/PostgreSQL server: rules come from the original build
// (build/native-engine.mjs), and the whole state is one JSON file kept by play.py.
// ponytail: anti-cheat checks (validate_projection, run clock/kill caps, starter
// grant validation) are dropped on purpose — single player edits their own file anyway.

// Same minimal host the old Node ledger used for the rules engine.
globalThis.window=globalThis;
globalThis.setInterval=()=>0;
globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
globalThis.localStorage={getItem(){return null},setItem(){},removeItem(){}};
globalThis.sessionStorage=globalThis.localStorage;
globalThis.document={
  createElement:()=>({relList:{supports:()=>true},style:{},getContext:()=>null,addEventListener(){}}),
  documentElement:{style:{}},querySelectorAll:()=>[],addEventListener(){},hasFocus:()=>true,
  body:{classList:{contains:()=>false},addEventListener(){},append(){}},
  getElementById:()=>null,querySelector:()=>null,
};

const BUILD='9742f92f6',LOCAL_VERSION='second-jobs-1',KEEP_WRITES=300,KEEP_RUNS=200;
let engine,RULES,state;
const ready=(async()=>{
  await import('/game-config.js');
  engine=await import('./build/native-engine.mjs');
  RULES=engine.preservedRules;
  const response=await fetch('/local/state',{cache:'no-store'});
  if(!response.ok)throw new Error('state '+response.status);
  state=await response.json();
  state={serial:0,nextId:1,accounts:{},sessions:{},runs:{},writes:{},services:{},names:{},...state};
})();
ready.catch(error=>console.error('local-server init',error));

class Reject extends Error{constructor(code,status=400,extra={}){super(code);this.status=status;this.body={error:code,...extra}}}
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const randomId=(bytes=24)=>[...crypto.getRandomValues(new Uint8Array(bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function digest(value){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(value))));
  return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const WID=/^[a-zA-Z0-9_-]{8,80}$/;
const chars=doc=>JSON.parse(doc['characters.v1']??'[]');

function native(doc,body,run=null){
  let reply;
  try{reply=engine.nativeTransaction(structuredClone(doc),structuredClone(body),run&&structuredClone(run))}
  catch(error){
    const code=['bad','missing','unsupported'].includes(error?.message)?error.message:'native';
    if(code==='native')console.error('native',body.op,error);
    const field={storyValidate:'story.settlement',secondJobsValidate:'character.rules'}[body.op];
    throw new Reject(code,code==='unsupported'?501:400,field?{field}:{});
  }
  reply=JSON.parse(JSON.stringify(reply));
  if(body.op==='storyValidate'&&reply?.storyGrantsVersion!==1)throw new Reject('nativeVersion',503);
  return reply;
}

function validDoc(doc){
  if(!doc||typeof doc!=='object'||Array.isArray(doc)||Object.keys(doc).length>300)throw new Reject('bad');
  for(const [k,v] of Object.entries(doc)){
    if(!/^[\w.-]{1,160}$/.test(k)||typeof v!=='string')throw new Reject('bad');
    let parsed;try{parsed=JSON.parse(v)}catch{throw new Reject('bad')}
    if(k==='characters.v1'){
      if(!Array.isArray(parsed)||parsed.length>15)throw new Reject('bad');
      const ids=parsed.map(c=>c?.id);if(new Set(ids).size!==ids.length)throw new Reject('bad');
    }
  }
  return doc;
}

const clientReply=value=>({...value,px:1,trade:{uids:[],bound:[],cards:{},ores:{},kafra:0}});
const saveReply=a=>({...clientReply({id:a.id,name:a.name,rev:a.rev,doc:a.doc,recovery:a.recovery}),pending:[]});
const service=(aid,key)=>state.services[aid+':'+key];
const setService=(aid,key,value)=>{state.services[aid+':'+key]=value};
const update=(a,doc)=>{a.doc=doc;a.rev++;return a};

function upgradeSecondJobs(a){
  if(!chars(a.doc).some(c=>c.promotion&&(c.jobLevel??0)>=50))return a;
  const result=native(a.doc,{op:'secondJobsMigrate'});
  return result.changed.length?update(a,result.doc):a;
}
function upgradeProjection(a){
  const version='projection-normalize-1';
  if(!chars(a.doc).length||service(a.id,version))return a;
  const result=native(a.doc,{op:'projectionNormalize'});
  if(result.projectionVersion!==1)throw new Reject('nativeVersion',503);
  if(!same(result.doc,a.doc))update(a,result.doc);
  setService(a.id,version,{version:1});
  return a;
}
function authenticate(token){
  const a=state.accounts[state.sessions[token]];
  if(!a)throw new Reject('session',401);
  return upgradeProjection(upgradeSecondJobs(a));
}

function runCap(stage,request){
  const definition=RULES.stages[stage];if(!definition)throw new Reject('stage');
  const mult=request.mult??1;
  if(typeof mult!=='number'||!Number.isFinite(mult)||mult<1||mult>20)throw new Reject('bad');
  return {mob:Math.max(4,Math.ceil(4*mult*(globalThis.COFFEE_CONFIG?.dropCap??1))),card:4,boss:Object.fromEntries((definition.bosses??[]).map(b=>[RULES.monsters[b.id].group??b.id,Math.max(1,RULES.monsters[b.id].lootRolls??1)]))};
}
function storyOffer(a,run,legacy=false){
  const key='story-offer:'+run.id,saved=service(a.id,key);
  if(saved)return saved;
  let value=native(a.doc,{op:'storyOffers',stage:run.stage,char:run.character_id,skip:run.request.skip===true});
  if(value.version!==1)throw new Reject('nativeVersion',503);
  if(legacy)value={...value,legacy:true};
  if(service(a.id,'story-claimed:'+run.character_id+':'+run.stage))value={...value,offers:[]};
  setService(a.id,key,value);
  return value;
}
function runReply(a,run){
  const result={run:run.id,cap:runCap(run.stage,run.request),inc:0};
  if(RULES.stages[run.stage].story){const offered=storyOffer(a,run);result.storyOffersVersion=offered.version;result.storyOffers=offered.offers}
  return result;
}
const findRun=(aid,key)=>Object.values(state.runs).find(r=>r.account===aid&&r.key===key);
function checkRun(body){
  const secs=body.secs,kills=body.kills;
  if(typeof secs!=='number'||!Number.isFinite(secs)||secs<0||!kills||typeof kills!=='object')throw new Reject('bad');
  if(Object.values(kills).some(n=>!Number.isInteger(n)||n<0))throw new Reject('kills');
}
async function remembered(aid,wid,body,make){
  if(typeof wid!=='string'||!WID.test(wid))throw new Reject('bad');
  const key=aid+':'+wid,hash=await digest(body),old=state.writes[key];
  if(old){if(old.digest!==hash)throw new Reject('intent',409);return old.reply}
  const reply=make();
  state.writes[key]={digest:hash,reply};
  return reply;
}

async function dispatch(method,action,b,token){
  if(action==='health')return {ok:true,build:BUILD,localVersion:LOCAL_VERSION,database:'file'};
  if(action==='register'||action==='login'){
    const name=b.name??'';
    if(typeof name!=='string'||!/^[\p{L}\p{N}_]{3,16}$/u.test(name))throw new Reject('bad');
    // ponytail: single player, so login is by name only; passwords are not stored or checked.
    let a=Object.values(state.accounts).find(x=>x.name.toLowerCase()===name.toLowerCase());
    if(action==='register'){
      if(a)throw new Reject('nameTaken',409);
      a={id:state.nextId++,name,rev:0,doc:validDoc(b.doc??{}),recovery:'declined'};
      state.accounts[a.id]=a;
    }else if(!a)throw new Reject('credentials',401);
    a=upgradeProjection(upgradeSecondJobs(a));
    const raw=randomId(32);state.sessions[raw]=a.id;
    return {...saveReply(a),token:raw};
  }
  if(action==='visit'||action==='crash')return {ok:true};
  const a=authenticate(token),aid=a.id;
  if(action==='logout'){delete state.sessions[token];return {ok:true}}
  if(action==='save'&&method==='GET')return saveReply(a);
  if(action==='save'&&method==='PUT')return clientReply(await remembered(aid,b.wid,b,()=>{
    if(b.rev!==a.rev)throw new Reject('conflict',409,{rev:a.rev,doc:a.doc});
    let doc;
    if('doc' in b)doc=validDoc(b.doc);
    else{
      if(!b.patch||typeof b.patch!=='object')throw new Reject('bad');
      doc={...a.doc};
      for(const [k,v] of Object.entries(b.patch))v===null?delete doc[k]:doc[k]=v;
      validDoc(doc);
    }
    let proof=null;
    if(b.run){
      if(typeof b.run!=='string')throw new Reject('bad');
      proof=state.runs[b.run]?.account===aid?state.runs[b.run]:null;
      if(!proof)throw new Reject('run',403);
    }else if(b.rk&&typeof b.rk==='object')proof=findRun(aid,b.rk.key)??null;
    let storyItems=[],unfinished=null;
    if(b.run&&RULES.stages[proof.stage].story){
      const offered=storyOffer(a,proof,true),claimKey='story-claimed:'+proof.character_id+':'+proof.stage;
      const validation=native(a.doc,{op:'storyValidate',next:doc,char:proof.character_id,stage:proof.stage,offer:offered,
        consumed:!!(proof.result||service(aid,claimKey)),skip:proof.request.skip===true,elapsed:Math.max(0,(Date.now()-proof.started)/1000)});
      doc=validation.doc;storyItems=validation.items;unfinished=validation.unfinishedStory??null;
      if(storyItems.length)setService(aid,claimKey,{run:proof.id,uids:storyItems.map(i=>i.uid)});
    }
    if(b.run)proof.result??={settled:true};
    update(a,doc);
    const reply={rev:a.rev};
    if(unfinished){reply.unfinishedStory=unfinished;if(b.unfinishedStoryReceipt!==1)reply.doc=doc}
    if(proof&&RULES.stages[proof.stage].story)reply.storyItems=storyItems;
    return reply;
  }));
  if(['enter','env','questions/decline'].includes(action))return {ok:true};
  if(action==='name'){
    const name=b.name,cid=b.char;
    if(typeof name!=='string'||name.length<1||name.length>24||typeof cid!=='string')throw new Reject('bad');
    const key=name.toLowerCase(),taken=state.names[key];
    if(taken&&!(taken.account===aid&&taken.character_id===cid))throw new Reject('nameTaken',409);
    for(const [k,v] of Object.entries(state.names))if(v.account===aid&&v.character_id===cid)delete state.names[k];
    state.names[key]={account:aid,character_id:cid};
    return {ok:true};
  }
  if(action==='run'){
    const stage=b.stage,cid=b.char,key=b.key||randomId(10);
    if(typeof stage!=='string'||!chars(a.doc).some(c=>c.id===cid))throw new Reject('bad');
    if(RULES.stages[stage]?.story&&b.storyProtocol!==1)throw new Reject('storyVersion',426);
    const old=findRun(aid,key);
    if(old){
      if(old.stage!==stage||old.character_id!==cid||!same(old.request,b))throw new Reject('intent',409);
      return runReply(a,old);
    }
    const run={id:randomId(18),account:aid,key,character_id:cid,stage,request:b,started:Date.now(),result:null};
    state.runs[run.id]=run;
    return {...runReply(a,run),inc:0};
  }
  if(action==='rare')return {rare:false};
  if(action==='op'){
    const op=b.op;
    if(['storyValidate','storyOffers','projectionNormalize'].includes(op))throw new Reject('unsupported',501);
    if(op==='tick')return {ok:true};
    if(op==='gacha'&&!('ball' in b))return {gacha:native(a.doc,b).gacha};
    if(op==='runstate')return {s:findRun(aid,b.key)?.result?'done':'open'};
    if(op==='loot'){
      const run=findRun(aid,b.key);if(!run)throw new Reject('run',403);
      const intent=await digest(b);
      if(run.result?.granted){
        if(run.result.intent!==intent)throw new Reject('intent',409);
        return {...saveReply(a),granted:run.result.granted,again:true};
      }
      checkRun(b);
      const result=native(a.doc,b,{...run,cap:runCap(run.stage,run.request)});
      update(a,result.doc);
      run.result={granted:result.granted,intent};
      return {...saveReply(a),granted:result.granted};
    }
    return clientReply(await remembered(aid,b.wid,b,()=>{
      const result=native(a.doc,b),doc=result.doc;delete result.doc;
      update(a,doc);
      return {...saveReply(a),...result};
    }));
  }
  if(action==='mail')return {mail:[],unread:0,pending:0};
  if(action.startsWith('mail/'))return {ok:true};
  if(action==='presets'||action.startsWith('presets/')){
    const cid=b.char;if(!chars(a.doc).some(c=>c.id===cid))throw new Reject('missing',404);
    const key='presets:'+cid,slots=structuredClone(service(aid,key)??Array(10).fill(null));
    if(action==='presets')return {presets:slots};
    if(action==='presets/forget')slots.fill(null);
    else{
      const slot=b.slot;if(!Number.isInteger(slot)||slot<0||slot>=10)throw new Reject('bad');
      if(action==='presets/save'){
        const value=b.data??null;
        if(value!==null&&(typeof value!=='object'||JSON.stringify(value).length>4096))throw new Reject('tooBig');
        slots[slot]=value!==null?{data:value,name:slots[slot]?.name??null,at:Date.now()}:null;
      }else if(action==='presets/rename'){
        const value=b.name??null;
        if(!slots[slot]||value!==null&&(typeof value!=='string'||value.length>40))throw new Reject('bad');
        slots[slot].name=value;
      }else throw new Reject('bad');
    }
    setService(aid,key,slots);
    return {ok:true,name:b.name};
  }
  if(action==='endless'){const info=native(a.doc,{op:'towerInfo',char:b.char});delete info.doc;return info}
  if(action.startsWith('endless/')){
    const operation={'endless/upgrade':'towerUpgrade','endless/skills':'towerSkills','endless/floors/reset':'towerReset'}[action];
    if(!operation)throw new Reject('bad');
    return remembered(aid,b.wid,{action,...b},()=>{
      const result=native(a.doc,{...b,op:operation}),doc=result.doc;delete result.doc;
      update(a,doc);
      return {...saveReply(a),...result};
    });
  }
  if(action==='ladder')return {rows:[],me:[],season:'local'};
  if(action==='lobbies')return {lobbies:[{id:1,n:1,max:2000,up:true,state:'ok'}]};
  throw new Reject('unsupported',501);
}

// Old receipts are only for replaying a lost reply; keep the newest ones.
function prune(){
  const writes=Object.keys(state.writes);
  for(const key of writes.slice(0,Math.max(0,writes.length-KEEP_WRITES)))delete state.writes[key];
  const runs=Object.values(state.runs).sort((x,y)=>x.started-y.started);
  for(const run of runs.slice(0,Math.max(0,runs.length-KEEP_RUNS))){
    delete state.runs[run.id];delete state.services[run.account+':story-offer:'+run.id];
  }
}

// One request at a time; a request counts only once its state is safely on disk.
async function handle({method,path,body,token}){
  try{await ready}catch{return {status:500,body:{error:'server'}}}
  const before=JSON.stringify(state);
  try{
    const [action,query]=path.split('?');
    const b=method==='GET'?Object.fromEntries(new URLSearchParams(query??'')):JSON.parse(body??'{}');
    if(!b||typeof b!=='object'||Array.isArray(b))throw new Reject('bad');
    const reply=await dispatch(method,action,b,token);
    prune();
    const after=JSON.stringify(state);
    if(after!==before){
      state.serial++;
      const saved=await fetch('/local/state',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(state)});
      // 409: another game tab saved first. Reload its state; the client will retry.
      if(saved.status===409){state=await (await fetch('/local/state',{cache:'no-store'})).json();return {status:503,body:{error:'otherTab'}}}
      if(!saved.ok)throw new Error('save '+saved.status);
    }
    return {status:200,body:reply};
  }catch(error){
    state=JSON.parse(before);
    if(error instanceof Reject)return {status:error.status,body:error.body};
    console.error('local-server',path,error);
    return {status:500,body:{error:'server'}};
  }
}
let queue=Promise.resolve();
self.onmessage=({data})=>{queue=queue.then(()=>handle(data)).then(reply=>self.postMessage({id:data.id,...reply}))};
