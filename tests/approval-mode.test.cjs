const {test}=require('node:test'), assert=require('node:assert/strict');
test('tab counts pending human approvals across threads and resets on completion or sign-out',async()=>{
 const {approvalTitle}=await import('../src/approval-mode.js');
 const a={id:'one',method:'item/commandExecution/requestApproval',params:{threadId:'A'}};
 const b={id:'two',method:'item/permissions/requestApproval',params:{threadId:'B'}};
 const question={id:'three',method:'item/tool/requestUserInput'};
 assert.equal(approvalTitle([a,b,a,question],{},true),'【待审批 2】Codex');
 assert.equal(approvalTitle([a,b],{one:{state:'accepted'}},true),'【待审批 1】Codex');
 assert.equal(approvalTitle([{...b,outcome:{state:'accepted'}}],{},true),'Codex');
 assert.equal(approvalTitle([question],{},true),'Codex');
 assert.equal(approvalTitle([a],{},false),'Codex');
 assert.equal(approvalTitle([],{},true),'Codex');
});
test('reviewer display follows native session settings including legacy Guardian',async()=>{
 const {reviewerOf}=await import('../src/approval-mode.js');
 for(const name of ['auto_review','guardian_subagent'])assert.equal(reviewerOf({approvalsReviewer:name}),'auto_review');
 assert.equal(reviewerOf({approvalsReviewer:'user'}),'user');
 assert.equal(reviewerOf({approvalPolicy:'never',approvalsReviewer:'user'}),'never');
 assert.equal(reviewerOf({}),'');
});
