const humanApprovals = new Set([
  'item/commandExecution/requestApproval', 'item/fileChange/requestApproval',
  'item/permissions/requestApproval', 'mcpServer/elicitation/request',
]);

export function approvalTitle(requests, outcomes, online) {
  if (!online) return 'Codex';
  const pending = new Set();
  for (const request of requests) {
    const status = (request.outcome || outcomes[request.id])?.state;
    if (humanApprovals.has(request.method) && status !== 'accepted' && status !== 'submitting') pending.add(request.id);
  }
  return pending.size ? '【待审批 ' + pending.size + '】Codex' : 'Codex';
}

export function reviewerOf(settings) {
  if (settings?.approvalPolicy === 'never') return 'never';
  const value = settings?.approvalsReviewer;
  if (value === 'guardian_subagent' || value === 'auto_review') return 'auto_review';
  return value === 'user' ? 'user' : '';
}
