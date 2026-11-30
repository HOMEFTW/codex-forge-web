const parentOrigin=new URL(location.href).origin;
window.addEventListener('message',event=>{
 if(event.source!==parent||event.origin!==parentOrigin||event.data?.type!=='forge-web-plugin-load'||typeof event.data.html!=='string')return;
 document.open();
 document.write(event.data.html);
 document.write('<script>parent.postMessage({type:"forge-web-plugin-loaded"},"'+parentOrigin+'");<\/script>');
 document.close();
},{once:true});
parent.postMessage({type:'forge-web-plugin-ready'},parentOrigin);
