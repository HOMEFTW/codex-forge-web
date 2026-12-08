'use strict';
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {randomUUID}=require('node:crypto');

const config='/var/lib/forge-web-codex/.codex/config.toml';
const credential='/etc/forge-web-codex/provider.env';
const service='forge-web-codex';
const atomicWrite=(file,text,owner)=>{
  const swap=file+'.'+randomUUID();
  fs.writeFileSync(swap,text,{flag:'wx',mode:0o600});
  if(owner)fs.chownSync(swap,owner.uid,owner.gid);
  fs.renameSync(swap,file);
};
async function main(){
  if(process.getuid()!==0)throw Error('Run this script with sudo.');
  let input='';
  for await(const part of process.stdin){input+=part;if(input.length>16384)throw Error('Provider settings are too long.');}
  let provider;
  try{provider=JSON.parse(input);}catch{throw Error('Invalid provider settings JSON.');}
  let url;
  try{url=new URL(provider.base_url);}catch{throw Error('Provide a valid HTTPS base_url.');}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('Use an HTTPS base_url without embedded credentials, query, or fragment.');
  if(typeof provider.model!=='string'||!/^[\x21-\x7e]{1,160}$/.test(provider.model))throw Error('Provide the exact model ID.');
  if(typeof provider.api_key!=='string'||!/^[\x21-\x7e]{1,4096}$/.test(provider.api_key))throw Error('Provide an API key.');
  const previousConfig=fs.readFileSync(config),owner=fs.statSync(config);
  const previousKey=fs.existsSync(credential)?fs.readFileSync(credential):null;
  const encode=JSON.stringify;
  const content=[
    `model = ${encode(provider.model)}`,
    'model_provider = "forge_web_responses"',
    'model_catalog_json = "/var/lib/forge-web-codex/.codex/models.json"',
    'sandbox_mode = "workspace-write"',
    'approval_policy = "on-request"',
    'cli_auth_credentials_store = "file"',
    '',
    '[shell_environment_policy]',
    'exclude = ["FORGE_CODEX_PROVIDER_KEY"]',
    '',
    '[model_providers.forge_web_responses]',
    'name = "Responses API"',
    `base_url = ${encode(url.toString().replace(/\/$/,''))}`,
    'env_key = "FORGE_CODEX_PROVIDER_KEY"',
    'wire_api = "responses"',
    'requires_openai_auth = false',
    '',
  ].join('\n');
  try{
    atomicWrite(credential,`FORGE_CODEX_PROVIDER_KEY=${encode(provider.api_key)}\n`);
    atomicWrite(config,content,owner);
    execFileSync('systemctl',['restart',service],{stdio:'inherit'});
  }catch{
    atomicWrite(config,previousConfig,owner);
    if(previousKey)atomicWrite(credential,previousKey);else fs.rmSync(credential,{force:true});
    execFileSync('systemctl',['restart',service],{stdio:'inherit'});
    throw Error('Provider configuration failed. The previous settings were restored.');
  }
  console.log('Responses provider configured.');
}
main().catch(cause=>{console.error(cause.message);process.exitCode=1;});
