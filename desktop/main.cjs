const { app, BrowserWindow, Menu, Tray, nativeImage, ipcMain } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const PORT = 5173;
const BASE_URL = `http://127.0.0.1:${PORT}`;
let serverProcess;
let mainWindow;
let tray;
let eventCursor = 0;
let stopping = false;
let macHelper;

function appRoot() {
  return app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
}

function prepareLocalData() {
  const userData=app.getPath('userData');
  fs.mkdirSync(userData,{recursive:true});
  if(process.platform==='darwin')return;
  const legacyRoot=path.join(process.env.LOCALAPPDATA || '', 'CinePrompt','app');
  const legacyInstall=path.dirname(legacyRoot);
  const settings=path.join(userData,'.env.local');
  if(!fs.existsSync(settings) && fs.existsSync(path.join(legacyRoot,'.env.local')))fs.copyFileSync(path.join(legacyRoot,'.env.local'),settings);
  const data=path.join(userData,'local-data');
  if(!fs.existsSync(data) && fs.existsSync(path.join(legacyRoot,'local-data')))fs.cpSync(path.join(legacyRoot,'local-data'),data,{recursive:true});
  const legacyPidFile=path.join(legacyInstall,'cine-prompt.pid');
  if(fs.existsSync(legacyPidFile)){
    const pid=Number(fs.readFileSync(legacyPidFile,'utf8').trim());
    const expected=path.join(legacyRoot,'node.exe').replaceAll("'","''");
    if(Number.isInteger(pid) && pid>0)spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`$p=Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -ErrorAction SilentlyContinue;if($p -and $p.ExecutablePath -eq '${expected}'){Stop-Process -Id ${pid} -Force}`],{windowsHide:true});
  }
  const legacyStartup=path.join(process.env.APPDATA || '', 'Microsoft','Windows','Start Menu','Programs','Startup','CinePrompt Connector.cmd');
  if(fs.existsSync(legacyStartup))fs.unlinkSync(legacyStartup);
  if(app.isPackaged){
    app.setLoginItemSettings({openAtLogin:true,path:process.execPath,args:['--hidden']});
  }
}

function startServer() {
  const root=appRoot();
  serverProcess=spawn(process.execPath,[path.join(root,'server','index.mjs')],{
    cwd:app.getPath('userData'),
    env:{...process.env,ELECTRON_RUN_AS_NODE:'1',CINE_APP_ROOT:root,CINE_SETTINGS_FILE:path.join(app.getPath('userData'),'.env.local'),LOCAL_DATA_DIR:path.join(app.getPath('userData'),'local-data'),PORT:String(PORT),LOCAL_SERVICE_PORT:'17403'},
    windowsHide:true,
    stdio:'ignore'
  });
}

async function startPhotoshopHelper() {
  if(!app.isPackaged)return;
  macHelper=await require('./local-service.cjs').startLocalService({port:17403});
}

async function waitForServer() {
  for(let attempt=0;attempt<80;attempt++){
    try{const response=await fetch(`${BASE_URL}/api/bridge/health`,{headers:{'X-Cine-Bridge':'1'}});if(response.ok)return;}
    catch{}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw new Error('影词魔方服务启动超时');
}

function showWindow() {
  if(!mainWindow)return;
  if(!mainWindow.webContents.getURL() && !mainWindow.webContents.isLoading()) mainWindow.loadURL(BASE_URL+'/');
  mainWindow.show();mainWindow.restore();mainWindow.focus();
}

function createWindow() {
  mainWindow=new BrowserWindow({width:430,height:820,minWidth:360,minHeight:560,show:false,alwaysOnTop:true,autoHideMenuBar:true,title:'影词魔方',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false}});
  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.on('close',event=>{if(!stopping){event.preventDefault();mainWindow.hide();}});
  mainWindow.webContents.setWindowOpenHandler(({url})=>{require('electron').shell.openExternal(url);return {action:'deny'};});
}

async function pollBridge() {
  if(stopping)return;
  try{
    const response=await fetch(`${BASE_URL}/api/bridge/activity?after=${eventCursor}`,{headers:{'X-Cine-Bridge':'1'}});
    const event=await response.json();
    if(event.sequence>eventCursor){
      if(event.sessionId && event.state==='waiting'){
        showWindow('/');
        if (!mainWindow.webContents.isLoading() && mainWindow.webContents.getURL().startsWith(BASE_URL+'/')) {
          mainWindow.webContents.send('cine:session',event.sessionId);
          eventCursor=event.sequence;
        }
      } else eventCursor=event.sequence;
    }
  }catch{}
  setTimeout(pollBridge,500).unref?.();
}

function createTray() {
  const icon=nativeImage.createFromPath(path.join(appRoot(),'public','brand-icon.png'));
  tray=new Tray(icon.resize({width:20,height:20}));
  tray.setToolTip('影词魔方');
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'打开影词魔方',click:()=>showWindow('/')},
    {type:'separator'},
    {label:'退出',click:()=>{stopping=true;app.quit();}}
  ]));
  tray.on('double-click',()=>showWindow('/'));
}

ipcMain.handle('cine:hide',()=>mainWindow.hide());

app.whenReady().then(async()=>{
  if(!app.requestSingleInstanceLock())return app.quit();
  prepareLocalData();
  createWindow();createTray();
  try{await startPhotoshopHelper();startServer();await waitForServer();if(!process.argv.includes('--hidden'))showWindow('/');pollBridge();}catch(error){mainWindow.loadURL(`data:text/plain;charset=utf-8,${encodeURIComponent(error.code==='EADDRINUSE'?'旧版影词占用了连接端口，请退出旧版本后重新打开影词魔方。':error.message)}`);mainWindow.show();}
});
app.setAsDefaultProtocolClient('cineprompt');
app.on('open-url',event=>{event.preventDefault();if(mainWindow)showWindow('/');});
app.on('second-instance',()=>showWindow('/'));
app.on('window-all-closed',()=>{});
app.on('activate',()=>showWindow('/'));
process.on('SIGTERM',()=>app.quit());
app.on('before-quit',()=>{macHelper?.close();stopping=true;serverProcess?.kill();});

