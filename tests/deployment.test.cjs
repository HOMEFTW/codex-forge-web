'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createConfig}=require('../scripts/create-config.cjs');
const {createRelay}=require('../relay/server.cjs');
function directory(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-deploy-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}

test('deployment generator separates credentials, persists the password and never overwrites pairing',async t=>{
 const root=directory(t),folder=path.join(root,'config');createConfig('https://chat.example.com/',folder);
 const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name),'utf8'));
 const relay=read('relay.local.json'),pairing=read('connection.local.json'),passwordFile=read('password.local.json');
 const access=fs.readFileSync(path.join(folder,'网页访问凭据.local.txt'),'utf8');
 const password=/访问口令：([^\r\n]+)/.exec(access)[1];
 assert.equal(relay.origin,'https://chat.example.com');assert.equal(relay.host,'127.0.0.1');assert.equal(relay.port,8787);
 assert.equal(relay.passwordFile,'/var/lib/forge-web/password.json');assert.equal(relay.deviceToken,pairing.token);
 assert.equal(pairing.url,relay.origin);assert.match(pairing.token,/^[a-f0-9]{64}$/);assert.notEqual(pairing.token,password);
 assert.equal(relay.passwordHash,undefined);assert.equal(passwordFile.deviceToken,undefined);
 assert.equal(crypto.scryptSync(password,passwordFile.passwordSalt,32).toString('hex'),passwordFile.passwordHash);
 const before=fs.readdirSync(folder).map(name=>[name,fs.readFileSync(path.join(folder,name),'utf8')]);
 assert.throws(()=>createConfig(relay.origin,folder),/已经存在/);
 for(const [name,content] of before)assert.equal(fs.readFileSync(path.join(folder,name),'utf8'),content);
 // Feed the generated files into the actual relay; only map the Linux state path to the isolated directory.
 const service=createRelay({...relay,passwordFile:path.join(folder,'password.local.json')});
 await new Promise(resolve=>service.server.listen(0,'127.0.0.1',resolve));t.after(()=>service.close());
 const response=await fetch('http://127.0.0.1:'+service.server.address().port+'/api/login',{method:'POST',headers:{Origin:relay.origin,'Content-Type':'application/json'},body:JSON.stringify({password})});
 assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/Secure/);
});

test('deployment generator accepts an explicit IP origin and rejects unsupported public URLs before writing',t=>{
 const root=directory(t);createConfig('https://203.0.113.10',path.join(root,'ip'));
 assert.equal(JSON.parse(fs.readFileSync(path.join(root,'ip/relay.local.json'),'utf8')).origin,'https://203.0.113.10');
 for(const [i,origin] of ['http://chat.example.com','https://user:secret@chat.example.com','https://chat.example.com/subpath','https://chat.example.com?token=x','https://chat.example.com#x','https://chat.example.com:8443'].entries()){
  const folder=path.join(root,String(i));assert.throws(()=>createConfig(origin,folder),/HTTPS 根地址/);assert.equal(fs.existsSync(folder),false);
 }
});
