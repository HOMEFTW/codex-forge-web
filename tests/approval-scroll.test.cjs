'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');

function viewport({top,bottom,cardTop,cardBottom,scrollTop=250,scrollHeight=10000}) {
 const conversation={scrollTop,scrollHeight,getBoundingClientRect:()=>({top,bottom})};
 const initialScrollTop=scrollTop;
 const card={dataset:{approvalId:'new-request'},getBoundingClientRect:()=>{
  const offset=conversation.scrollTop-initialScrollTop;
  return {top:cardTop-offset,bottom:cardBottom-offset};
 }};
 conversation.querySelectorAll=()=>[card];
 return {conversation,card};
}

test('new approval card bottom is brought into view without scrolling to the end of long history',async()=>{
 const {scrollApprovalCardIntoView}=await import('../src/approval-scroll.js'),frames=[];
 const {conversation}=viewport({top:100,bottom:500,cardTop:490,cardBottom:550});
 scrollApprovalCardIntoView(conversation,'new-request',callback=>{frames.push(callback);return frames.length;},()=>{});
 assert.equal(conversation.scrollTop,300);
 assert.equal(conversation.scrollHeight,10000);
 frames[0]();
 assert.equal(conversation.scrollTop,300);
});

test('approval card bottom is visible within a mobile-sized conversation viewport',async()=>{
 const {scrollApprovalCardIntoView}=await import('../src/approval-scroll.js');
 const {conversation,card}=viewport({top:48,bottom:348,cardTop:330,cardBottom:388,scrollTop:0,scrollHeight:20000});
 scrollApprovalCardIntoView(conversation,'new-request',undefined,()=>{});
 assert.equal(conversation.scrollTop,40);
 assert.equal(card.getBoundingClientRect().bottom,348);
});

test('approval scrolling ignores missing targets and cancels the deferred layout adjustment',async()=>{
 const {scrollApprovalCardIntoView}=await import('../src/approval-scroll.js');let callback,cancelled;
 assert.doesNotThrow(()=>scrollApprovalCardIntoView(null,'new-request'));
 const {conversation}=viewport({top:0,bottom:100,cardTop:20,cardBottom:80});
 conversation.querySelectorAll=()=>[];
 assert.doesNotThrow(()=>scrollApprovalCardIntoView(conversation,'missing',fn=>{callback=fn;return 7;},id=>{cancelled=id;}));
 const cleanup=scrollApprovalCardIntoView(conversation,'new-request',fn=>{callback=fn;return 8;},id=>{cancelled=id;});
 cleanup();assert.equal(cancelled,8);callback();
});
