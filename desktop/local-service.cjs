const {clipboard,nativeImage,dialog} = require('electron');
const {readClipboard}=require('./clipboard.cjs');
const {createToolWindows}=require('./tool-windows.cjs');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const path = require('node:path');

async function startLocalService({port=17402,updatePlugin}={}) {
  const {annotationWindow,dropWindow}=createToolWindows(port);
  const {createVoiceServer} = require(path.join(process.resourcesPath,'ps-companion/scripts/voice-server.cjs'));
  const server = createVoiceServer({
    updatePlugin,
    ...(process.platform==='darwin'?{spawnWorker(probe) {
      const child = new EventEmitter();
      child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough();
      child.kill = () => child.emit('exit',0);
      process.nextTick(()=>child.stdout.write(JSON.stringify(probe?{type:'ready',language:'macOS'}:{type:'error',message:'请使用 macOS 系统听写。'})+'\n'));
      return child;
    }}:{}),
    clipboardReader:()=>readClipboard(clipboard,nativeImage),
    imagePicker:async()=>{const result=await dialog.showOpenDialog({title:'添加参考图',properties:['openFile','multiSelections'],filters:[{name:'图片',extensions:['png','jpg','jpeg','webp']}]});return result.canceled?[]:result.filePaths;},
    dropWindowLauncher:dropWindow,overlayLauncher:()=>dropWindow(),annotationWindowLauncher:annotationWindow
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});
  });
  server.on('error',()=>{});
  return server;
}
module.exports={startLocalService};
