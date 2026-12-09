export function scrollApprovalCardIntoView(conversation,approvalId,schedule=globalThis.requestAnimationFrame,cancel=globalThis.cancelAnimationFrame) {
 if(!conversation||!approvalId)return ()=>{};
 const scroll=()=>{
  const card=[...conversation.querySelectorAll('[data-approval-id]')].find(item=>item.dataset.approvalId===approvalId);
  if(!card)return;
  const viewport=conversation.getBoundingClientRect(),target=card.getBoundingClientRect();
  if(target.bottom>viewport.bottom)conversation.scrollTop+=target.bottom-viewport.bottom;
  else if(target.top<viewport.top)conversation.scrollTop-=viewport.top-target.top;
 };
 scroll();
 if(typeof schedule!=='function')return ()=>{};
 const frame=schedule(scroll);
 return ()=>cancel?.(frame);
}
