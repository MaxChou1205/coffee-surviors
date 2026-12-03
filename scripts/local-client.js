// Single-player bridge, prepended to the page script by prepare-client.py.
// API calls go to the local server worker; sockets get a local stand-in.
const localServer=new Worker(new URL("../local-server.js",import.meta.url),{type:"module"});
const localWaiting=new Map();let localNext=0;
localServer.onmessage=({data})=>{const done=localWaiting.get(data.id);localWaiting.delete(data.id);done?.(data)};
localServer.onerror=event=>{console.error("local-server",event.message);for(const done of localWaiting.values())done({status:500,body:{error:"server"}});localWaiting.clear()};
function localFetch(method,path,body){
  return new Promise(done=>{const id=++localNext;localWaiting.set(id,done);localServer.postMessage({id,method,path,body,token:se?.token??""})})
    .then(reply=>new Response(JSON.stringify(reply.body),{status:reply.status,headers:{"content-type":"application/json"}}));
}
// ponytail: lobby/social sockets only need welcome/friends/channels; the tower (endless) is not supported offline.
class LocalSocket{
  constructor(url){this.url=String(url);this.readyState=0;const endless=new URL(this.url,location.href).searchParams.get("endless")==="1";
    setTimeout(()=>{if(this.readyState!==0)return;if(endless)return this.close(1008);this.readyState=1;this.onopen?.({type:"open"})})}
  send(raw){let data;try{data=JSON.parse(raw)}catch{return}
    const reply=message=>setTimeout(()=>this.readyState===1&&this.onmessage?.({data:JSON.stringify(message)}));
    if(data.t==="hello"){reply({t:"welcome",id:String(se?.id??0),players:[],channel:1});reply({t:"friends",list:[],asks:[]})}
    else if(data.t==="channels")reply({t:"channels",c:[{id:1,n:1}],me:1})}
  close(code=1000){if(this.readyState===3)return;this.readyState=3;setTimeout(()=>this.onclose?.({type:"close",code,reason:"",wasClean:code===1000}))}
  addEventListener(type,listener){this["on"+type]=listener}
  removeEventListener(){}
}
Object.assign(LocalSocket,{CONNECTING:0,OPEN:1,CLOSING:2,CLOSED:3});
globalThis.WebSocket=LocalSocket;
