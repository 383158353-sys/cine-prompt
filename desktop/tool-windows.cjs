const {BrowserWindow,ipcMain,screen}=require('electron');
const {EventEmitter}=require('node:events');
const path=require('node:path');
function createToolWindows(port=17402){
const base=`http://127.0.0.1:${port}`;
async function request(route,body){
  const response=await fetch(base+route,{method:body?'POST':'GET',headers:{'X-PS-Local-Voice':'1',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const value=await response.json();if(!response.ok)throw new Error(value.message||'图片操作失败');return value;
}
function toolWindow(file,{width=420,height=420,frame=true}={}){
  const win=new BrowserWindow({width,height,frame,show:false,alwaysOnTop:true,skipTaskbar:true,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'tool-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.setAlwaysOnTop(true,'floating');
  const child=new EventEmitter();child.exitCode=null;child.kill=()=>{if(!win.isDestroyed())win.destroy();};
  win.on('closed',()=>{child.exitCode=0;child.emit('exit',0);});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.loadFile(path.join(__dirname,file)).catch(error=>child.emit('error',error));
  return {win,child};
}
function annotationWindow(id){
  const {win,child}=toolWindow('annotation.html',{width:860,height:680});
  const listener=async(event,message)=>{
    if(event.sender!==win.webContents)return;
    try{
      if(message.type==='ready'){const value=await request('/annotate/image?id='+encodeURIComponent(id));win.webContents.send('cine:tool:data',{type:'open',image:value.image});win.show();}
      if(message.type==='cancel')win.close();
      if(message.type==='save'){await request('/annotate/save?id='+encodeURIComponent(id),{image:message.image});win.close();}
    }catch(error){if(!win.isDestroyed())win.webContents.send('cine:tool:data',{type:'error',message:error.message});}
  };
  ipcMain.on('cine:tool',listener);win.on('closed',()=>ipcMain.removeListener('cine:tool',listener));return child;
}
function dropWindow(initialId,{pinned=false}={}){
  const {win,child}=toolWindow('drop.html',{width:280,height:180,frame:pinned});
  let sessionId=initialId,gen=-1,updating=false;
  if(pinned)win.setTitle('局部改图 · 常驻接图');
  if(process.platform==='darwin' || pinned)win.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true});
  const listener=async(event,message)=>{
    if(event.sender!==win.webContents)return;
    try{
      if(message.type==='ready'){if(!pinned)await request('/drop/ready',{});if(initialId)win.show();win.webContents.send('cine:tool:data',{type:'mode',pinned});}
      if(message.type==='cancel'){if(pinned)win.close();else{win.hide();await request('/drop/hide',{});}}
      if(message.type==='files' && sessionId){const {references}=await request('/drop/read',{paths:message.paths});await request('/drop/upload?id='+encodeURIComponent(sessionId),{references});if(pinned)win.webContents.send('cine:tool:data',{type:'received',count:references.length});else win.hide();}
    }catch(error){if(!win.isDestroyed())win.webContents.send('cine:tool:data',{type:'error',message:error.message});}
  };
  ipcMain.on('cine:tool',listener);
  const timer=initialId?null:setInterval(async()=>{
    if(updating||win.isDestroyed())return;updating=true;
    try{
      const state=await request('/drop/overlay');
      if(state.gen===gen)return;gen=state.gen;
      if(state.action!=='show'){win.hide();return;}
      sessionId=state.id;
      const cursor=screen.getCursorScreenPoint(),area=screen.getDisplayNearestPoint(cursor).workArea;
      const ok=v=>Number.isFinite(v);
      // The plugin sends the image strip's screen rectangle; cover exactly that.
      if(ok(state.left)&&ok(state.top)&&state.width>=40&&state.height>=40&&state.width<=1200&&state.height<=600){
        // Photoshop's screen coordinates don't share Electron's origin on multi-monitor setups,
        // so place the rectangle relative to the live cursor instead of using left/top as-is.
        const w=Math.round(state.width),h=Math.max(90,Math.round(state.height));
        let x=state.left,y=state.top;
        if(ok(state.x)&&ok(state.y)){x=cursor.x-(state.x-state.left);y=cursor.y-(state.y-state.top);}
        x=Math.max(area.x,Math.min(Math.round(x),area.x+area.width-w));
        y=Math.max(area.y,Math.min(Math.round(y),area.y+area.height-h));
        win.setBounds({x,y,width:w,height:h});
      }else{
        win.setSize(280,180);
        win.setPosition(Math.max(area.x,Math.min(cursor.x-140,area.x+area.width-280)),Math.max(area.y,Math.min(cursor.y-50,area.y+area.height-180)));
      }
      win.showInactive();
    }catch{}finally{updating=false;}
  },process.platform==='darwin'?65:200);
  win.on('closed',()=>{clearInterval(timer);ipcMain.removeListener('cine:tool',listener);});return child;
}
return {annotationWindow,dropWindow};
}
module.exports={createToolWindows};
