export function screenshotImage(value){
 if(value?.mime!=='image/jpeg'||typeof value.data!=='string'||value.data.length>699052||!Number.isInteger(value.width)||!Number.isInteger(value.height)||value.width<1||value.height<1||Math.max(value.width,value.height)>1920)throw Error('截图数据无效，请重新获取');
 const bytes=Uint8Array.from(atob(value.data),c=>c.charCodeAt(0));
 if(bytes.length>512*1024||bytes.length<3||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw Error('截图内容无效，请重新获取');
 const date=new Date(value.capturedAt);if(!Number.isFinite(date.getTime()))throw Error('截图时间无效');
 return {blob:new Blob([bytes],{type:'image/jpeg'}),width:value.width,height:value.height,capturedAt:date,displayName:value.displayName||'主屏幕',name:'Codex-截图-'+date.toISOString().replace(/[:.]/g,'-')+'.jpg'};
}
