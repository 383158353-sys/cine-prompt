const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');

async function stopLegacyService(userData) {
  if(process.platform!=='win32')return;
  // Keep the old shortcut recoverable; it must not relaunch a second service.
  const shortcut=path.join(process.env.APPDATA||'','Microsoft','Windows','Start Menu','Programs','Startup','局部改图独立助手.lnk');
  if(fs.existsSync(shortcut)){
    const backup=path.join(userData,'legacy-startup-backup');fs.mkdirSync(backup,{recursive:true});
    const target=path.join(backup,path.basename(shortcut));
    if(!fs.existsSync(target))fs.renameSync(shortcut,target);
    else fs.renameSync(shortcut,path.join(backup,Date.now()+'-'+path.basename(shortcut)));
  }
  let info;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),1200);
  try{info=await(await fetch('http://127.0.0.1:17402/health',{headers:{'X-PS-Local-Voice':'1'},signal:controller.signal})).json();}catch{return;}finally{clearTimeout(timer);}
  if(info.service!=='ps-local-edit-helper'||info.integrated||!Number.isInteger(info.pid)||info.pid<1||info.pid===process.pid)return;
  // Verify the executable and script name before terminating an old Node worker.
  const command=`$p=Get-CimInstance Win32_Process -Filter "ProcessId=${info.pid}" -ErrorAction SilentlyContinue; if($p -and $p.Name -eq 'node.exe' -and $p.CommandLine -match '[\\\\/]voice-server\\.cjs(?:["\\s]|$)'){Stop-Process -Id ${info.pid} -ErrorAction Stop}`;
  spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,timeout:5000,stdio:'ignore'});
  await new Promise(resolve=>setTimeout(resolve,300));
}
module.exports={stopLegacyService};
