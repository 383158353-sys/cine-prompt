const {contextBridge,ipcRenderer,webUtils}=require('electron');
contextBridge.exposeInMainWorld('cineTool',{send(message){
  if(message && ['ready','cancel','save'].includes(message.type))ipcRenderer.send('cine:tool',message);
}});
ipcRenderer.on('cine:tool:data',(_event,message)=>window.postMessage(message,'*'));
window.addEventListener('dragenter',event=>event.preventDefault());
window.addEventListener('dragover',event=>{
  event.preventDefault();
  if(event.dataTransfer)event.dataTransfer.dropEffect='copy';
});
window.addEventListener('drop',event=>{
  event.preventDefault();
  const paths=Array.from(event.dataTransfer?.files||[]).slice(0,5).map(file=>webUtils.getPathForFile(file)).filter(Boolean);
  if (!paths.length) {
    const uriList = event.dataTransfer?.getData('text/uri-list') || event.dataTransfer?.getData('text/plain') || '';
    for (const value of uriList.split(/\r?\n/).slice(0, 5)) {
      try {
        const url = new URL(value.trim());
        if (url.protocol === 'file:' && (!url.hostname || url.hostname === 'localhost')) {
          const filename = decodeURIComponent(url.pathname);
          paths.push(/^\/[A-Za-z]:\//.test(filename) ? filename.slice(1) : filename);
        }
      } catch { /* Other drag data is not a local file. */ }
    }
  }
  if(paths.length)ipcRenderer.send('cine:tool',{type:'files',paths});
});
