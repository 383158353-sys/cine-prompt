import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSkillUpdater, validateSkillPack, appendSkillRules, portableImagePrompt } from '../server/skill-updates.mjs';

const bundled = JSON.parse(fs.readFileSync(new URL('../server/skill-pack.json', import.meta.url),'utf8'));
test('portable image prompts preserve the meaning of legacy syntax', () => {
  assert.equal(portableImagePrompt('portrait --ar 16:9 --raw --v 6 --no blur'), 'portrait, aspect ratio 16:9\nAvoid: blur');
  assert.equal(portableImagePrompt('肖像 --ar 2.39:1 --v 8.2', 'zh'), '肖像，画幅比例 2.39:1');
  assert.equal(portableImagePrompt('natural text'), 'natural text');
});
test('pack validates allowed scopes and applies only relevant rules', () => {
  assert.ok(validateSkillPack(bundled));
  assert.equal(validateSkillPack({...bundled,rules:{...bundled.rules,other:'x'}}),false);
  assert.equal(validateSkillPack({...bundled,revision:0}),false);
  const text = appendSkillRules('base',bundled,'video');
  assert.ok(text.includes(bundled.rules.video));
  assert.ok(!text.includes(bundled.rules.character));
});
test('automatic refresh accepts new revision, persists and keeps last good on failure', async () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cine-skill-'));
  try {
    let clock=1000, count=0;
    let candidate={...bundled,revision:bundled.revision+1,rules:{...bundled.rules,video:'new rule'}};
    const updater=createSkillUpdater(dir,{enabled:true,now:()=>clock,fetcher:async (_url,options)=>{
      assert.equal(options.redirect,'error'); count++;
      return new Response(JSON.stringify(candidate));
    }});
    assert.equal(updater.snapshot().revision,bundled.revision);
    assert.equal((await updater.refresh()).revision,candidate.revision);
    assert.equal(count,1);
    const loaded=createSkillUpdater(dir,{enabled:false});
    assert.equal(loaded.snapshot().rules.video,'new rule');
    clock+=7*60*60*1000;
    candidate={schema:1,revision:999,rules:{}};
    assert.equal((await updater.refresh()).rules.video,'new rule');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('network failure and stale revision leave bundled rules usable', async () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cine-skill-'));
  try {
    const down=createSkillUpdater(dir,{enabled:true,fetcher:async()=>{throw Error('offline')}});
    assert.equal((await down.refresh()).revision,bundled.revision);
    const old=createSkillUpdater(dir,{enabled:true,fetcher:async()=>new Response(JSON.stringify(bundled))});
    assert.equal((await old.refresh()).revision,bundled.revision);
    assert.equal(fs.existsSync(path.join(dir,'skill-pack-cache.json')),false);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
