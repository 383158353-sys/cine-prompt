import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import updater from '../desktop/plugin-update.cjs';

test('refresh verifies the repository snapshot, rejects corruption and preserves the previous install',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'ps-online-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const src='desktop/integration/ps-plugin',target=path.join(root,'installed');
  await fs.cp(src,target,{recursive:true});
  const manifest=JSON.parse(await fs.readFile(src+'/manifest.json'));
  await fs.writeFile(target+'/manifest.json',JSON.stringify({...manifest,version:'0.1.18'}));
  await fs.writeFile(target+'/api.js','previous');
  await fs.writeFile(target+'/local.txt','keep');
  const tree=[],blobs=new Map();
  for(const file of await fs.readdir(src,{recursive:true})){
    if(!(await fs.stat(path.join(src,file))).isFile())continue;
    const data=await fs.readFile(path.join(src,file));
    const sha=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
    tree.push({path:src+'/'+file.split(path.sep).join('/'),type:'blob',mode:'100644',sha,size:data.length});
    blobs.set(sha,data.toString('base64'));
  }
  let corrupt=true;
  const check=updater(target,async url=>{
    assert.ok(url.startsWith('https://api.github.com/repos/383158353-sys/cine-prompt/git/'));
    const sha=url.split('/').at(-1);
    return {ok:true,json:async()=>url.includes('trees/')?{tree}:{content:corrupt&&tree.find(f=>f.sha===sha).path.endsWith('/api.js')?'AAAA':blobs.get(sha)}};
  });
  await assert.rejects(check(),/invalid blob/);
  assert.equal(await fs.readFile(target+'/api.js','utf8'),'previous');
  corrupt=false;
  const first=check();
  assert.equal(first,check());
  assert.equal((await first).updated,true);
  assert.equal((await check()).updated,false);
  assert.deepEqual(await fs.readFile(target+'/api.js'),await fs.readFile(src+'/api.js'));
  assert.equal(await fs.readFile(target+'/local.txt','utf8'),'keep');
});
