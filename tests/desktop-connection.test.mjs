import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('plugin wakes only its own native component once for concurrent paste requests',async()=>{
  const source=fs.readFileSync(new URL('../desktop/integration/ps-plugin/voice.js',import.meta.url),'utf8');
  const module={exports:{}};let running=false;const opened=[];let reads=0;
  const fetchImpl=async url=>{
    if(!running)throw new Error('network unavailable');
    if(url.endsWith('/health'))return {ok:true,json:async()=>({service:'ps-local-edit-helper',integrated:true})};
    reads++;return {ok:true,json:async()=>({image:'data:image/png;base64,test'})};
  };
  vm.runInNewContext(source,{module,require:()=>({shell:{openExternal:async url=>{opened.push(url);running=true;}}}),fetch:fetchImpl,AbortController,setTimeout,clearTimeout,Date,Promise});
  const client=new module.exports.VoiceController({fetchImpl});
  const result=await Promise.all([client.request('/clipboard'),client.request('/clipboard')]);
  assert.deepEqual(opened,['pslocaledit://start']);assert.equal(reads,2);assert.ok(result.every(item=>item.image));
  assert.ok(!opened.some(url=>url.startsWith('cineprompt:')),'pasting must not launch CinePrompt');
});

test('native image preprocessing is loadable from the distributed component',()=>{
  // Missing jpeg-js formerly got misreported by the panel as an inactive helper.
  const source=fs.readFileSync(new URL('../desktop/integration/ps-companion/plugin/image-budget.js',import.meta.url),'utf8');
  assert.match(source,/require\('\.\/jpeg-js'\)/);
  for(const name of ['index.js','lib/encoder.js','lib/decoder.js']){
    assert.ok(fs.statSync(new URL('../desktop/integration/ps-companion/plugin/jpeg-js/'+name,import.meta.url)).isFile());
  }
});
