// A Photoshop-owned native component. It never starts CinePrompt or port 5173.
const {app,dialog}=require('electron');
const syncPlugin=require('./sync-plugin.cjs');
const path=require('node:path');
let service;
app.setName('局部改图');
app.setPath('userData',path.join(app.getPath('appData'),'ps-local-edit-desktop'));
app.on('open-url',event=>event.preventDefault());
app.whenReady().then(async()=>{
  if(!app.requestSingleInstanceLock())return app.quit();
  app.dock?.hide();
  app.setAsDefaultProtocolClient('pslocaledit');
  const target=path.join(app.getPath('appData'),'Adobe','UXP','Plugins','External','com.local.lk888.psedit');
  try{
    syncPlugin(path.join(process.resourcesPath,'ps-plugin'),target);
    await require('./legacy-service.cjs').stopLegacyService(app.getPath('userData'));
    service=await require('./local-service.cjs').startLocalService({port:17402,updatePlugin:require('./plugin-update.cjs')(target)});
  }catch(error){
    dialog.showErrorBox('局部改图连接未能启动',error.code==='EADDRINUSE'?'旧版连接程序占用了端口，请退出旧版后重开插件。':error.message);
    app.quit();
  }
});
app.on('window-all-closed',()=>{});
app.on('before-quit',()=>service?.close());
process.on('SIGTERM',()=>app.quit());
