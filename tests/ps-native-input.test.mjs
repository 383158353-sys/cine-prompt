import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const src=name=>fs.readFileSync(new URL('../desktop/integration/ps-plugin/'+name,import.meta.url),'utf8');
function setup(contents){
  const mod={exports:{}},images=[],calls=[];
  vm.runInNewContext(src('prompt-editor.js'),{module:mod,Uint8Array,ArrayBuffer,setTimeout,clearTimeout,btoa});
  const editor=Object.assign(Object.create(mod.exports.PromptEditor.prototype),{
    node:{value:'',selectionStart:0,selectionEnd:0},context:()=>1,clipboard:{getContent:async()=>contents},
    onNotice:()=>{},onImage:image=>images.push(image),readImageClipboard:async()=>{calls.push('bridge');return {image:'data:image/png;base64,AQ=='};}
  });
  return {editor,images,calls};
}
for(const method of ['pasteImage','pasteFallback'])test(method+' accepts large native screenshot with helper offline',async()=>{
  const raw=new Uint8Array(20000).fill(255).subarray(3,19999);
  const {editor,images,calls}=setup({'image/png':new Blob([raw])});
  await editor[method]();
  assert.deepEqual(calls,[]);
  assert.deepEqual(images,['data:image/png;base64,'+Buffer.from(raw).toString('base64')]);
});
test('no native image falls back once',async()=>{
  const {editor,images,calls}=setup({});
  await editor.pasteImage();
  assert.equal(images.length,1);assert.equal(calls.length,1);
});
test('plus button uses native picker and respects cancellation or tab change',async()=>{
  const code=src('main.js').split("$('add-reference').addEventListener('click',()=>withBusy(async()=>{")[1].split('  }));')[0];
  for(const state of ['add','cancel','switch']){
    const added=[],ctx={selectedJobId:1,status:()=>{},$:()=>({}),addFiles:files=>added.push(...files),fs:{getFileForOpening:async()=>{if(state==='switch')ctx.selectedJobId++;return state==='cancel'?null:['file'];}}};
    await vm.runInNewContext('(async()=>{'+code+'})()',ctx);
    assert.deepEqual(added,state==='add'?['file']:[]);
  }
});
