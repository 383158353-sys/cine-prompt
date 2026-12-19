import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=name=>fs.readFileSync(new URL('../desktop/integration/ps-plugin/'+name,import.meta.url),'utf8');
function setup(online,denied=false){
  const calls=[],mod={exports:{}};
  const shell={async openExternal(url){calls.push(url);if(denied)throw Error('denied');online=true;}};
  vm.runInNewContext(src('voice.js'),{module:mod,require:()=>({shell}),setTimeout,clearTimeout,AbortController});
  const voice=new mod.exports.VoiceController({fetchImpl:async url=>{
    const path=new URL(url).pathname;
    calls.push(path);
    if(!online)throw Error('network');
    return {ok:true,json:async()=>({service:'ps-local-edit-helper'})};
  }});
  return {voice,calls};
}
test('startup requests only a health check for an existing helper',async()=>{
  assert.equal(JSON.parse(src('manifest.json')).host.data.loadEvent,'startup');
  assert.match(src('main.js'),/voice\.ensureHelper\(\)\.then/);
  const {voice,calls}=setup(true);
  await voice.ensureHelper();
  assert.deepEqual(calls,['/health']);
});
test('concurrent startup and paste share one launch and one clipboard request',async()=>{
  const {voice,calls}=setup(false);
  await Promise.all([voice.ensureHelper(),voice.request('/clipboard')]);
  assert.deepEqual(calls,['/health','pslocaledit://start','/health','/clipboard']);
});
test('denied launch allows retry and does not direct Mac users to cmd',async()=>{
  const {voice,calls}=setup(false,true);
  for(let i=0;i<2;i++)await assert.rejects(voice.ensureHelper(),/请打开「局部改图」/);
  assert.equal(calls.length,4);
  assert.doesNotMatch(src('voice.js')+src('main.js'),/打开局部改图插件\.cmd/);
});
test('clipboard transport loss after health check retries once, never sends a generation',async()=>{
  const {voice}=setup(true);
  const paths=[];
  voice.fetch=async url=>{
    const path=new URL(url).pathname;
    paths.push(path);
    if(path==='/clipboard')throw Error('network');
    return {ok:true,json:async()=>({service:'ps-local-edit-helper'})};
  };
  await assert.rejects(voice.request('/clipboard'),/截图粘贴服务未连接/);
  assert.deepEqual(paths,['/health','/clipboard','/health','/clipboard']);
});
