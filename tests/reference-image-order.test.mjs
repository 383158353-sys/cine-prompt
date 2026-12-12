import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveOrderedImageUrls } from '../src/lib/orderedImageUrls.js';

test('existing and newly uploaded references retain their UI positions even if uploads finish out of order', async () => {
  const images = [{ url: '/uploads/left.png' }, { file: 'middle' }, { url: '/uploads/existing.png' }, { file: 'right' }];
  let finishMiddle;
  const completed = [];
  const urls = await resolveOrderedImageUrls(images, {
    compressImages: async files => {
      assert.deepEqual(files, ['middle', 'right']);
      return files.map(f => f + '.jpg');
    },
    uploadFile: async ({ file }) => {
      if (file === 'middle.jpg') await new Promise(resolve => { finishMiddle = resolve; });
      else finishMiddle();
      completed.push(file);
      return { file_url: '/uploads/' + file };
    }
  });
  assert.deepEqual(completed, ['right.jpg', 'middle.jpg']);
  assert.deepEqual(urls, ['/uploads/left.png', '/uploads/middle.jpg', '/uploads/existing.png', '/uploads/right.jpg']);
});

test('an annotated replacement keeps its position and a missing image never silently shifts numbering', async () => {
  const options = { compressImages: async files => files, uploadFile: async ({ file }) => ({ file_url: file }) };
  assert.deepEqual(await resolveOrderedImageUrls([{ file: 'annotated', url: 'old' }, { url: 'second' }], options), ['annotated', 'second']);
  await assert.rejects(resolveOrderedImageUrls([{ url: 'first' }, {}, { url: 'third' }], options), /图2无法读取/);
});
