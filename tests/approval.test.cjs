const {test}=require('node:test'),assert=require('node:assert/strict'),{buildSync}=require('esbuild'),vm=require('node:vm');
const moduleValue={exports:{}};vm.runInNewContext(buildSync({entryPoints:[require('node:path').resolve(__dirname,'../src/Approval.jsx')],bundle:true,platform:'node',format:'cjs',write:false,external:['react']}).outputFiles[0].text,{module:moduleValue,exports:moduleValue.exports,require});
const {formContent,default:Approval}=moduleValue.exports,React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
test('MCP forms preserve boolean false and numeric answers, and special approvals stay on desktop',()=>{
 const values=formContent({properties:{ok:{type:'boolean'},count:{type:'integer'},optional:{type:'string'}},required:['ok','count']},{ok:'false',count:'3'});assert.equal(values.ok,false);assert.equal(values.count,3);assert.equal('optional'in values,false);
 assert.throws(()=>formContent({properties:{ok:{type:'boolean'}},required:['ok']},{}),/请填写/);
 const html=renderToStaticMarkup(React.createElement(Approval,{request:{id:'a',method:'mcpServer/elicitation/request',params:{serverName:'codex_apps',mode:'form',requestedSchema:{properties:{ok:{type:'boolean'}}}}}}));
 assert.match(html,/请到本机 Codex/);assert.doesNotMatch(html,/提交回答|允许一次/);assert.match(html,/拒绝/);
});
