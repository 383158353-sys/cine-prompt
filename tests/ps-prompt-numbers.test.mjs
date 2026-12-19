import test from 'node:test';
import assert from 'node:assert/strict';
import { psPayload } from '../src/lib/psPromptNumbers.js';

const newImage = {file: {}};
const original = psSlot => ({psSlot});
const result = (images, count, prompt) => psPayload({prompt, images: images.filter(i => i.file)}, images, count).prompt;

test('annotation and new reference move once in all three PS fields', () => {
  const data = {prompt:'用图2替换图1，见图2', prompt_zh:'图二放到图一，第一张图', prompt_en:'Image 2 on image #1', images:[{},{}]};
  const mapped = psPayload(data,[newImage,newImage],1);
  assert.equal(mapped.prompt,'用图3替换图2，见图3');
  assert.equal(mapped.prompt_zh,'图三放到图二，第二张图');
  assert.equal(mapped.prompt_en,'Image 3 on image #2');
  assert.equal(data.prompt,'用图2替换图1，见图2');
  assert.equal(mapped.images,data.images);
});
test('unchanged references and no base preserve original text', () => {
  for (const [images,count] of [[[original(1),newImage],1],[[newImage,newImage],0],[[original(1),original(2)],2]]) {
    assert.equal(result(images,count,'图1和图2'),'图1和图2');
  }
});
test('retained PS reference stays at 2 and annotated base appends at 3', () => {
  assert.equal(result([newImage,original(2),newImage],2,'图1 图2 图3'),'图3 图2 图4');
  assert.equal(result([original(1),newImage,original(3)],3,'图1 图2 图3'),'图1 图4 图3');
});
test('unrelated quantities and missing slots', () => {
  assert.equal(result([newImage,newImage],1,'图片 1，图12，图一百，2秒，第1次，35mm，16:9'),'图片 2，图12，图一百，2秒，第1次，35mm，16:9');
  assert.throws(()=>psPayload({images:[]},[newImage],1),/图号/);
});
