'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {passwordRecord}=require('../relay/server.cjs');

function createConfig(origin,folder=path.resolve(__dirname,'../output/deployment')) {
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||url.port)throw Error('请提供 HTTPS 根地址（443端口），例如 https://chat.example.com');
 folder=path.resolve(folder);
 const names=['connection.local.json','relay.local.json','password.local.json','网页访问凭据.local.txt'];
 if(names.some(name=>fs.existsSync(path.join(folder,name))))throw Error('部署配置已经存在，保留原凭据；更新服务时不要重新生成。');
 fs.mkdirSync(folder,{recursive:true,mode:0o700});
 const token=crypto.randomBytes(32).toString('hex'),password=crypto.randomBytes(18).toString('base64url');
 const write=(name,value)=>fs.writeFileSync(path.join(folder,name),value,{mode:0o600,flag:'wx'});
 write(names[0],JSON.stringify({url:url.origin,token},null,2)+'\n');
 write(names[1],JSON.stringify({origin:url.origin,host:'127.0.0.1',port:8787,deviceToken:token,passwordFile:'/var/lib/forge-web/password.json',webRoot:'/opt/forge-web/app/web'},null,2)+'\n');
 write(names[2],JSON.stringify(passwordRecord(password),null,2)+'\n');
 write(names[3],`网页地址：${url.origin}\n访问口令：${password}\n\n设备连接令牌：${token}\n\n访问口令用于网页登录；设备令牌填入本机 Forge 的“网页聊天”面板。请妥善保存此文件。\n`);
 return folder;
}
module.exports={createConfig};
if(require.main===module){
 try{
  if(!process.argv[2]||process.argv.length>4)throw Error('用法：node scripts/create-config.cjs https://chat.example.com [输出目录]');
  console.log('配置已生成：'+createConfig(process.argv[2],process.argv[3])+'（凭据未输出）');
 }catch(error){console.error(error.message);process.exitCode=1;}
}
