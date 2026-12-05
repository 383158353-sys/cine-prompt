const {clipboard} = require('electron');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const path = require('node:path');

function startMacHelper() {
  const {createVoiceServer, PORT} = require(path.join(process.resourcesPath,'ps-companion/scripts/voice-server.cjs'));
  const unsupported = () => {throw new Error('Mac 请使用添加图片或粘贴截图；听写可使用 macOS 系统听写。');};
  const server = createVoiceServer({
    spawnWorker() {
      const child = new EventEmitter();
      child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough();
      child.kill = () => child.emit('exit',0);
      process.nextTick(()=>child.stdout.write(JSON.stringify({type:'ready',language:'macOS'})+'\n'));
      return child;
    },
    async clipboardReader() {
      const image=clipboard.readImage();
      return {text:clipboard.readText(),...(image.isEmpty()?{}:{image:image.toDataURL()})};
    },
    dropWindowLauncher:unsupported, overlayLauncher:unsupported, annotationWindowLauncher:unsupported
  });
  server.on('error', error => {if(error.code!=='EADDRINUSE')console.error('Mac 图片助手无法启动:',error.message);});
  server.listen(PORT,'127.0.0.1');
  return server;
}
module.exports={startMacHelper};
