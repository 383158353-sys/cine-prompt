const { execFile } = require('node:child_process');
const { stat } = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');

const run = promisify(execFile);

async function readFinderImage(nativeImage) {
  if (process.platform !== 'darwin') return null;
  let files;
  try {
    const { stdout } = await run(path.join(__dirname, 'clipboard-file-urls'), [], { timeout: 2000, maxBuffer: 16384 });
    files = JSON.parse(stdout);
  } catch {
    return null;
  }
  for (const filename of files) {
    const info = await stat(filename).catch(() => null);
    if (!info?.isFile() || info.size < 1 || info.size > 100 * 1024 * 1024) continue;
    const image = nativeImage.createFromPath(filename);
    if (!image.isEmpty()) return { image: image.toDataURL() };
  }
  return null;
}

// Electron 44 uses asynchronous ClipboardItem objects. Older supported desktop
// runtimes expose readImage/readText; keep both formats behind one adapter.
async function readClipboard(clipboard, nativeImage) {
  if (typeof clipboard.read === 'function') {
    const items = await clipboard.read();
    let text = '';
    for (const item of items) {
      const type = ['image/png', 'image/jpeg', 'image/webp', 'image/tiff'].find(type => item.types.includes(type));
      if (type) {
        const blob = await item.getType(type);
        const bytes = Buffer.from(await blob.arrayBuffer());
        if (!bytes.length || bytes.length > 100 * 1024 * 1024) throw new Error(bytes.length ? '每张图片不超过 100MB。' : '剪贴板图片为空。');
        const image = nativeImage.createFromBuffer(bytes);
        if (image.isEmpty()) throw new Error('无法读取这张剪贴板图片，请重新截图。');
        return { image: image.toDataURL() };
      }
      if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
    }
    return await readFinderImage(nativeImage) || (text ? { text: text.slice(0, 20000) } : {});
  }
  const image = clipboard.readImage();
  if (!image.isEmpty()) return { image: image.toDataURL() };
  const text = await clipboard.readText();
  return await readFinderImage(nativeImage) || (text ? { text: text.slice(0, 20000) } : {});
}
module.exports = { readClipboard };
