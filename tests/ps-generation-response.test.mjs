import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const base = new URL('../desktop/integration/ps-plugin/', import.meta.url);
function load(name, dependencies = {}) {
  const module = {exports:{}};
  vm.runInNewContext(fs.readFileSync(new URL(name+'.js',base),'utf8'), {
    module, require: key => dependencies[key], fetch:()=>{}, URL,
    AbortController, setTimeout, clearTimeout
  });
  return module.exports;
}
const api = load('api');
const {TaskQueue} = load('task-queue', {'./api':api});
const json = value => JSON.parse(JSON.stringify(value));
function client(payload, calls = []) {
  return new api.MediaClient('test-key', async (url, options) => {
    calls.push({url,options});
    return {ok:true,status:200,json:async()=>payload};
  });
}
function queueFor(apiClient, jobs = []) {
  return new TaskQueue({jobs,client:async()=>apiClient,persist:()=>{},onChange:()=>{}});
}
const record = (count = 1) => ({id:'test',count,tasks:[],model:'banana-pro',instruction:'edit'});

test('accepts alternate nested task identifiers without submitting twice', async()=>{
  for(const payload of [{task_id:'a'},{data:{taskId:'a'}},{result:JSON.stringify({job:{id:'a'}})},{data:[{job_id:'a'}]}]) {
    const calls=[];
    assert.equal(await client(payload,calls).submit('banana-pro','edit',[]),'a');
    assert.equal(calls.length,1);
  }
  assert.equal(api.taskIdentifier({id:'request-id',metadata:{task_id:'wrong'},input:{task_id:'wrong'}}),'');
});

test('synchronous URL and inline image responses become candidates without polling', async()=>{
  for(const payload of [{data:[{url:'https://cdn.example/result.png'}]},{data:{b64_json:'YWJj'}},{candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:'YWJj'}}]}}]}]) {
    const calls=[],job=record(),queue=queueFor(client(payload,calls));
    await queue.submit(job,[],{});
    await queue.tick();
    assert.equal(job.state,'ready');
    assert.equal(job.tasks[0].results.length,1);
    assert.equal(job.tasks[0].results[0].imported,false);
    assert.equal(calls.length,1);
  }
});

test('echoed reference images cannot be mistaken for completed images', async()=>{
  const calls=[],job=record(),queue=queueFor(client({params:{images:['https://cdn.example/input.png']},request:{image_url:'https://cdn.example/input.png'}},calls));
  await queue.submit(job,[],{});
  assert.equal(job.state,'uncertain');
  assert.equal(job.tasks.length,0);
  await queue.tick();
  assert.equal(calls.length,1);
});

test('HTTP 200 rejection shows the real provider reason',async()=>{
  for(const payload of [{success:false,message:'模型暂不可用'},{data:{success:false,message:'模型暂不可用'}}]) {
    const job=record(),queue=queueFor(client(payload));
    await queue.submit(job,[],{});
    assert.equal(job.state,'failed');
    assert.match(job.error,/模型暂不可用/);
  }
});

test('unknown and interrupted submissions remain uncertain across reloads',async()=>{
  for(const payload of [{data:{}},null]) {
    const calls=[],job=record(),queue=queueFor(client(payload,calls));
    await queue.submit(job,[],{});await queue.tick();
    assert.equal(job.state,'uncertain');assert.equal(calls.length,1);
  }
  const job={...record(),state:'submitting'};
  queueFor({},[job]);
  assert.equal(job.state,'uncertain');
});

test('network ambiguity is not retried and keeps accepted outputs in a partial batch',async()=>{
  let submissions=0;
  const mixed = new api.MediaClient('test-key',async url=>{
    if(url.includes('/status'))return {ok:true,status:200,json:async()=>({state:'success',output_url:'https://cdn.example/result.png'})};
    if(++submissions===2)throw new Error('network lost');
    return {ok:true,status:200,json:async()=>({task_id:'accepted'})};
  });
  const job=record(2),queue=queueFor(mixed);
  await queue.submit(job,[],{});await queue.tick();
  assert.equal(job.state,'uncertain');assert.equal(submissions,2);
  assert.equal(job.tasks[0].state,'ready');
  assert.deepEqual(json(job.tasks[0].results),[{source:'https://cdn.example/result.png',imported:false}]);
});

test('banana-3 reports provider refusal, never accepts echoed input or retries',async()=>{
  const src='data:image/png;base64,YWJj';
  for(const [payload,pattern] of [
    [{data:{code:413,msg:'图片过大'}},/图片过大/],
    [{status:'failed',message:'模型不可用',url:'https://example.test/help'},/模型不可用/],
    [{images:[src]},/核对平台/],
    [{msg:'服务维护中'},/服务维护中/]
  ]) {
    const calls=[];
    await assert.rejects(client(payload,calls).submit('banana-3','edit',[src]),pattern);
    assert.equal(calls.length,1);
  }
  assert.equal(api.taskIdentifier({data:{id:'123',status:'queued'}}),'123');
  assert.equal(api.taskIdentifier({response:{'task-id':'abc'}}),'abc');
});
