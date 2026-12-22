'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function fixture(t,session=async()=>({authenticated:true})){
 const {ChatClient}=await import('../src/client.js');
 const sockets=[],requests=[],states=[];
 class Socket {
  static OPEN=1;
  constructor(){this.readyState=0;sockets.push(this);}
  open(){this.readyState=1;this.onopen();}
  status(online){this.onmessage({data:JSON.stringify({type:'status',online})});}
  send(data){requests.push(JSON.parse(data));}
  reply(result){this.onmessage({data:JSON.stringify({type:'reply',id:requests.at(-1).id,result})});}
  close(){this.readyState=3;return this.onclose();}
 }
 const client=new ChatClient(state=>states.push(state),()=>{});
 const globals={location:{protocol:'https:',host:'local.test'},WebSocket:Socket,fetch:async()=>({json:session})};
 for(const [key,value] of Object.entries(globals)){
  const original=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key];});
 }
 t.after(()=>client.close());
 client.connect();sockets[0].open();
 return {client,sockets,requests,states};
}

test('mobile picker waits for the desktop and reads fresh upload capabilities once',async t=>{
 const {client,sockets:[socket],requests}=await fixture(t);
 socket.status(false);
 const ready=client.prepareUpload(new AbortController().signal);
 await tick();assert.equal(requests.length,0);
 socket.status(true);socket.status(true);await tick();
 assert.deepEqual(requests.map(r=>r.method),['bootstrap']);
 const caps={fileTransfer:{version:1},localFiles:{version:1}};
 socket.reply(caps);assert.deepEqual(await ready,caps);
 assert.equal(client.waiters.size,0);
});

test('cancel or lock during picker recovery discards the pending selection',async t=>{
 const {client,sockets:[socket],requests}=await fixture(t);
 socket.status(false);
 const controller=new AbortController();
 const one=client.prepareUpload(controller.signal);
 controller.abort();
 await assert.rejects(one,{name:'AbortError'});
 const two=client.prepareUpload(new AbortController().signal);
 client.close();
 await assert.rejects(two,{name:'AbortError'});
 socket.status(true);client.wake();await tick();
 assert.equal(requests.length,0);assert.equal(client.waiters.size,0);
});

test('browser resume replaces a lost socket once and never replays an interrupted write',async t=>{
 const {client,sockets,requests}=await fixture(t);
 const first=sockets[0];first.status(true);
 const write=client.call('transfer/write',{id:'original'});
 const ready=client.prepareUpload(new AbortController().signal);
 await tick();
 const rejected=assert.rejects(write,{code:'CONNECTION_LOST'});
 await first.close();await rejected;
 client.wake();client.wake();
 assert.equal(sockets.length,2);
 sockets[1].open();sockets[1].status(true);
 await tick();sockets[1].reply({fileTransfer:{version:1}});
 assert.equal((await ready).fileTransfer.version,1);
 assert.deepEqual(requests.map(r=>r.method),['transfer/write','bootstrap','bootstrap']);
});

test('expired browser session ends the wait and requires login',async t=>{
 const {client,sockets,states}=await fixture(t,async()=>({authenticated:false}));
 const ready=client.prepareUpload(new AbortController().signal);
 await sockets[0].close();
 await assert.rejects(ready,{name:'AbortError'});
 client.wake();assert.equal(sockets.length,1);
 assert(states.some(s=>s.authenticated===false));
});
