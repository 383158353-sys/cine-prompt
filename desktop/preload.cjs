const { contextBridge, ipcRenderer } = require('electron');
const sessions = [];
let receive;
ipcRenderer.on('cine:session', (_event,id) => {
  if (typeof id !== 'string' || !id) return;
  if (receive) receive(id);
  else sessions.push(id);
});
contextBridge.exposeInMainWorld('cineDesktop',{
  onSession: callback => {
    receive = callback;
    for (const id of sessions.splice(0)) callback(id);
    return () => { if (receive === callback) receive = undefined; };
  },
  hide:()=>ipcRenderer.invoke('cine:hide')
});

