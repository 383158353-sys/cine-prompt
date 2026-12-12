import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sync from '../desktop/sync-plugin.cjs';

test('upgrades the bundled plugin, preserves unrelated files and blocks rollback on restart', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-sync-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const target = path.join(root,'External','com.local.lk888.psedit');
  const bundle = path.resolve('desktop/integration/ps-plugin');
  const old = path.join(root,'old');
  fs.mkdirSync(old);
  const write = (dir, version, id='com.local.lk888.psedit') =>
    fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({id,version}));
  write(old,'0.1.9');
  fs.writeFileSync(path.join(old,'api.js'),'old');
  assert.equal(sync(old,target),true);
  fs.writeFileSync(path.join(target,'local-only'),'preserve');
  assert.equal(sync(bundle,target),true);
  assert.equal(sync(bundle,target),false);
  assert.equal(sync(old,target),false);
  for(const file of ['api.js','main.js','manifest.json','task-queue.js','modules/ps.js']) {
    assert.deepEqual(fs.readFileSync(path.join(target,file)),fs.readFileSync(path.join(bundle,file)));
  }
  assert.equal(fs.readFileSync(path.join(target,'local-only'),'utf8'),'preserve');
  write(target,'0.2.0');
  assert.equal(sync(bundle,target),false);
  write(target,'unknown');
  assert.throws(()=>sync(bundle,target));
  write(target,'0.0.1','different');
  assert.throws(()=>sync(bundle,target));
});
