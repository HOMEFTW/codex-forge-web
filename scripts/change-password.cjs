'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {passwordRecord}=require('../relay/server.cjs');

(async()=>{
 const root=path.resolve(__dirname,'..'),folder=path.join(root,'output/deployment');
 const inputFile=path.resolve(process.argv[2]||path.join(folder,'password-change.local.json'));
 const {newPassword}=JSON.parse(fs.readFileSync(inputFile,'utf8'));
 assert(typeof newPassword==='string'&&newPassword.length>=8&&newPassword.length<=256,'Invalid new password length');
 const accessFile=path.join(folder,'网页访问凭据.local.txt'),access=fs.readFileSync(accessFile,'utf8');
 const currentPassword=/访问口令：([^\r\n]+)/.exec(access)?.[1];assert(currentPassword,'Current login credential missing');
 const {url}=JSON.parse(fs.readFileSync(path.join(folder,'connection.local.json'),'utf8'));
 const post=(route,input,cookie)=>fetch(url+route,{method:'POST',headers:{Origin:url,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(input),signal:AbortSignal.timeout(20000)});
 const login=await post('/api/login',{password:currentPassword});assert.equal(login.status,200,'Current login failed');
 const changed=await post('/api/password',{currentPassword,newPassword},login.headers.get('set-cookie'));
 const result=await changed.json();if(!changed.ok)throw Error(result.error||'Password change failed');assert.equal(result.changed,true);
 // Update the local credential source immediately after the server confirms persistence.
 fs.writeFileSync(accessFile,access.replace(/访问口令：[^\r\n]+/,()=> '访问口令：'+newPassword),{mode:0o600});
 const relayFile=path.join(folder,'relay.local.json'),relay=JSON.parse(fs.readFileSync(relayFile,'utf8'));
 const record=passwordRecord(newPassword);
 if(relay.passwordFile)fs.writeFileSync(path.join(folder,'password.local.json'),JSON.stringify(record,null,2)+'\n',{mode:0o600});
 else {Object.assign(relay,record);fs.writeFileSync(relayFile,JSON.stringify(relay,null,2)+'\n',{mode:0o600});}
 const verified=await post('/api/login',{password:newPassword});assert.equal(verified.status,200,'New login failed');
 const old=await post('/api/login',{password:currentPassword});assert.equal(old.status,currentPassword===newPassword?200:401,'Old login status unexpected');
 await post('/api/logout',{},verified.headers.get('set-cookie'));
 fs.unlinkSync(inputFile);
 const report={time:new Date().toISOString(),origin:url,passwordChanged:true,newLoginPassed:true,oldPasswordRejected:currentPassword!==newPassword,localCredentialUpdated:true,deviceTokenChanged:false};
 fs.writeFileSync(path.join(root,'output/password-verification.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error.message);process.exitCode=1});
