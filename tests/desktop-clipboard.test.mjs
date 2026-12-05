import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readClipboard}=require('../desktop/clipboard.cjs');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const native={createFromBuffer(bytes){assert.deepEqual(bytes,png);return {isEmpty:()=>false,toDataURL:()=>`data:image/png;base64,${png.toString('base64')}`};}};
const item=(values)=>({types:Object.keys(values),getType:async type=>new Blob([values[type]],{type})});

test('Electron 44 asynchronous image and text clipboard contracts',async()=>{
  const result=await readClipboard({read:async()=>[item({'text/plain':'caption','image/png':png})]},native);
  assert.match(result.image,/^data:image\/png;base64,/);
  assert.equal((await readClipboard({read:async()=>[item({'text/plain':'文字 paste'})]},native)).text,'文字 paste');
  assert.deepEqual(await readClipboard({read:async()=>[]},native),{});
});
test('older Windows Electron clipboard remains compatible',async()=>{
  const image={isEmpty:()=>false,toDataURL:()=>`data:image/png;base64,${png.toString('base64')}`};
  assert.ok((await readClipboard({readImage:()=>image},native)).image);
  assert.deepEqual(await readClipboard({readImage:()=>({isEmpty:()=>true}),readText:async()=>'Windows text'},native),{text:'Windows text'});
});
test('invalid or oversized native images produce actionable errors',async()=>{
  const empty={read:async()=>[item({'image/png':Buffer.alloc(0)})]};
  await assert.rejects(readClipboard(empty,native),/为空/);
  const invalidNative={createFromBuffer:()=>({isEmpty:()=>true})};
  await assert.rejects(readClipboard({read:async()=>[item({'image/png':png})]},invalidNative),/重新截图/);
});
