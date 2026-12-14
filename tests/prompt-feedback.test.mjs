import test from 'node:test';
import assert from 'node:assert/strict';
import { feedbackSummary, feedbackInstruction, revisionOf, scoreOf } from '../shared/prompt-feedback.mjs';

test('automatic 3 is not an opinion; explicit 3 and older votes survive', () => {
  assert.deepEqual(feedbackSummary([{rating:3},{rating:null},{rating:3,rated_at:'now'},{rating:1},{rating:5}]).ratings,[1,0,1,0,1]);
  for (const n of [-1,0,3.5,6,'4']) assert.equal(scoreOf({rating:n}),null);
});
test('track only related drafts; changing reference order is not a negative vote', () => {
  const parent = {id:'a', scope:'repair',images:['a','b','c'],text:'修复光线'};
  assert.deepEqual(revisionOf(parent,{...parent,images:['d']}),{});
  assert.deepEqual(revisionOf(parent,{...parent,scope:'video'}),{});
  const revision = revisionOf(parent,{...parent,images:['a','c','b'],text:'修复光线，门的位置靠右侧'});
  assert.deepEqual(revision.revision_topics,['空间机位','图号对应']);
  assert.equal(revision.references_changed,true);
  assert.deepEqual(feedbackSummary([revision]).ratings,[0,0,0,0,0]);
});
test('retries count once, distinct tasks can introduce a scoped check, no prior content leaks', () => {
  const row = {feedback_scope:'repair',revision_topics:['空间机位'],revision_root:'a',parent_prompt_id:'a'};
  const request = {mode:'repair'};
  assert.equal(feedbackInstruction([row,row,row],request),'');
  const rows = ['a','b','c'].map(revision_root => ({...row,revision_root}));
  assert.match(feedbackInstruction(rows,request),/朝向/);
  assert.equal(feedbackInstruction(rows,{mode:'video_director'}),'');
  const rating = {...row,rating:4,raw_input:'secret',feedback_note:'图号 secret',feedback_topics:['secret']};
  const checks = feedbackInstruction([{...row,id:'a',rating:1},rating],{...request,file_urls:['x','y']});
  assert.match(checks,/附件顺序/);
  assert.match(checks,/朝向/);
  assert.doesNotMatch(checks,/secret/);
  assert.equal(feedbackInstruction([rating],request),'');
});
