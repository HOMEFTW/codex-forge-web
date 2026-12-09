export function describeThreadStartFailure(error) {
 const missingLocalPath=error?.message==='本机路径不存在';
 return {
  message:missingLocalPath?'本机路径不存在。请将“本机工作目录”改为本机上存在的文件夹，然后重新发送；消息草稿和附件已保留。':error?.message||'新建聊天失败。',
  openWorkingDirectory:missingLocalPath
 };
}
