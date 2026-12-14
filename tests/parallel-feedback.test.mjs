import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';

const localDir = await fs.mkdtemp(path.join(os.tmpdir(),'cine-dual-'));
process.env.LOCAL_DATA_DIR = localDir;
after(()=>fs.rm(localDir,{recursive:true,force:true}));

test('two simultaneous PS requests can be received and completed in reverse order', async () => {
  const bridge = await import('../server/bridge.mjs');
  const requests = ['left','right'].map(text => bridge.optimizeBridge({text}));
  const events = [];
  for(let i=0; i<100 && events.length<2; i++){
    await new Promise(resolve=>setTimeout(resolve,5));
    const event=bridge.bridgeActivity(events.at(-1)?.sequence || 0);
    if(event.sessionId)events.push(event);
  }
  assert.equal(events.length,2);
  assert.notEqual(events[0].sessionId,events[1].sessionId);
  for(const {sessionId:id} of events.reverse()){
    bridge.completeBridgeSession({id,prompt:'result-'+bridge.getBridgeSession(id).text});
    assert.throws(()=>bridge.completeBridgeSession({id,prompt:'duplicate'}),/已经处理/);
  }
  assert.deepEqual((await Promise.all(requests)).map(x=>x.prompt),['result-left','result-right']);
});

test('switching the plugin document while optimizing keeps the background result isolated',async()=>{
  const source=await fs.readFile(new URL('../desktop/integration/ps-plugin/main.js',import.meta.url),'utf8');
  const jobs=[{id:'A'},{id:'B'}], field={value:'first'};
  const pending=[];
  const context=vm.createContext({
    undoOptimizeTimer:null,queue:{jobs,save(){}},selectedJobId:'A',busy:false,sourceImage:null,references:[],
    $:()=>field, clearTimeout, setTimeout:()=>0, voice:{cancel(){}}, show(){}, refresh(){},
    status(){},syncInputs(){},saveCurrent:async()=>{},promptEditor:{changed(){}},
    OptimizerClient:class {optimize(){return new Promise(resolve=>pending.push(resolve));}}
  });
  vm.runInContext(source.slice(source.indexOf('const optimizers ='),source.indexOf('async function undoOptimization')),context);
  const a=context.optimizePrompt();
  context.selectedJobId='B';field.value='second';
  const b=context.optimizePrompt();
  pending[1]({prompt:'B result'});await b;
  pending[0]({prompt:'A result'});await a;
  assert.equal(field.value,'B result');
  context.selectedJobId='A';field.value='first';
  await context.applyPendingOptimization(jobs[0]);
  assert.equal(field.value,'A result');
});

test('digest waits five days across launches and catches up once overdue',async ()=>{
  const {reviewDelay}=await import('../server/local-client.mjs');
  const day=86400000, start=Date.UTC(2026,11,29);
  assert.equal(await reviewDelay(start),5*day);
  assert.equal(await reviewDelay(start+4*day),day);
  assert.equal(await reviewDelay(start+5*day),0);
  assert.equal(await reviewDelay(start+8*day),0);
});

test('local digest tracks real votes without any project content',async ()=>{
  const dataDir=localDir;
  const {entity,refreshFeedbackSummary}=await import('../server/local-client.mjs');
  const db=entity('Prompt');
  await db.create({rating:3});
  const r=await db.create({rating:null,raw_input:'do not export'});
  await db.update(r.id,{rating:3,rated_at:'now',feedback_at:'now',feedback_note:'private note',feedback_topics:['空间机位']});
  const summary=await refreshFeedbackSummary();
  assert.deepEqual(summary.ratings,[0,0,1,0,0]);
  assert.deepEqual(summary.explicit,{'空间机位':1});
  assert.doesNotMatch(await fs.readFile(path.join(dataDir,'feedback-summary.json'),'utf8'),/private note|do not export/);
});
