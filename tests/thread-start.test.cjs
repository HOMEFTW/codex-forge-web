'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');

test('a missing local working directory opens its control and explains how to retry without losing the draft',async()=>{
 const {describeThreadStartFailure}=await import('../src/thread-start.js');
 assert.deepEqual(describeThreadStartFailure(Error('本机路径不存在')),{openWorkingDirectory:true,message:'本机路径不存在。请将“本机工作目录”改为本机上存在的文件夹，然后重新发送；消息草稿和附件已保留。'});
});

test('other new chat errors keep their message and do not open the working-directory control',async()=>{
 const {describeThreadStartFailure}=await import('../src/thread-start.js');
 assert.deepEqual(describeThreadStartFailure(Error('连接中断')),{openWorkingDirectory:false,message:'连接中断'});
});
