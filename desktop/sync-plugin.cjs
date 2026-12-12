const fs = require('node:fs');
const path = require('node:path');

function version(file) {
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (manifest.id !== 'com.local.lk888.psedit' ||
      !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
    throw new Error('无法确认局部改图插件的身份或版本，已停止覆盖。');
  }
  return manifest.version.split('.').map(Number);
}

module.exports = function syncPlugin(source, target) {
  const bundled = path.join(source, 'manifest.json');
  const installed = path.join(target, 'manifest.json');
  const next = version(bundled);
  if (fs.existsSync(installed)) {
    const current = version(installed);
    const index = next.findIndex((part, i) => part !== current[i]);
    if (index < 0 || next[index] < current[index]) return false;
  }
  // Only advance the version after copying the bundled files successfully.
  fs.mkdirSync(target, {recursive:true});
  for (const name of fs.readdirSync(source)) {
    if (name !== 'manifest.json') fs.cpSync(path.join(source,name), path.join(target,name), {recursive:true});
  }
  fs.copyFileSync(bundled, installed);
  return true;
};
