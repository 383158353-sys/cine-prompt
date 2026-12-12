const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const base='https://api.github.com/repos/383158353-sys/cine-prompt/git/';
const prefix='desktop/integration/ps-plugin/';
const id='com.local.lk888.psedit';
function version(manifest){
  if(manifest.id!==id||!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(manifest.version))throw Error('invalid plugin');
  return manifest.version.split('.').map(Number);
}
module.exports=function updater(target,fetchImpl=fetch){
  let pending;
  async function run(){
    const signal=AbortSignal.timeout(75000);
    async function get(route){
      const response=await fetchImpl(base+route,{signal,redirect:'error',headers:{'User-Agent':'PS-LocalEdit','Cache-Control':'no-cache'}});
      if(!response.ok)throw Error('update unavailable');
      return response.json();
    }
    const tree=await get('trees/main?recursive=1');
    if(tree.truncated)throw Error('partial response');
    const files=tree.tree.filter(e=>e.path.startsWith(prefix)&&e.type!=='tree');
    if(files.length>100||files.some(e=>e.mode!=='100644'||e.type!=='blob'||!/^[a-f0-9]{40}$/.test(e.sha)||
      !/^(modules\/)?[a-zA-Z0-9_-]+\.(js|html|css|json|txt|md)$/.test(e.path.slice(prefix.length))))throw Error('unexpected files');
    async function read(file){
      const blob=await get('blobs/'+file.sha);
      const bytes=Buffer.from(blob.content,'base64');
      if(bytes.length!==file.size||createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==file.sha)throw Error('invalid blob');
      return bytes;
    }
    const manifest=files.find(e=>e.path===prefix+'manifest.json');
    const raw=await read(manifest),remote=JSON.parse(raw);
    const current=JSON.parse(await fs.readFile(path.join(target,'manifest.json'),'utf8'));
    const a=version(current),b=version(remote),index=b.findIndex((n,i)=>n!==a[i]);
    if(index<0||b[index]<a[index])return {updated:false,version:current.version};
    if(remote.main!=='index.html'||JSON.stringify(remote.requiredPermissions)!==JSON.stringify(current.requiredPermissions))throw Error('permissions changed');
    for(const name of ['main.js','index.html','api.js','task-queue.js','voice.js','modules/ps.js']){
      if(!files.some(e=>e.path===prefix+name))throw Error('missing file');
    }
    if((await fs.lstat(target)).isSymbolicLink())throw Error('unexpected link');
    const scratch=await fs.mkdtemp(path.join(path.dirname(target),'.ps-update-'));
    const next=path.join(scratch,'next'),old=path.join(scratch,'old');
    let preserve=false;
    try{
      await fs.mkdir(path.join(next,'modules'),{recursive:true});
      for(const file of files){
        const name=file.path.slice(prefix.length);
        let data;
        try{data=await fs.readFile(path.join(target,name));}catch{}
        if(!data||createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex')!==file.sha){
          data=file===manifest?raw:await read(file);
        }
        await fs.writeFile(path.join(next,name),data);
      }
      // Preserve unknown local files. Never replace a local file outside the package.
      for(const name of await fs.readdir(target,{recursive:true})){
        const entry=await fs.lstat(path.join(target,name));
        if(entry.isSymbolicLink())throw Error('unexpected link');
        if(entry.isFile()&&!files.some(e=>e.path===prefix+name.split(path.sep).join('/'))){
          await fs.mkdir(path.dirname(path.join(next,name)),{recursive:true});
          await fs.copyFile(path.join(target,name),path.join(next,name));
        }
      }
      await fs.rename(target,old);
      try{await fs.rename(next,target);}catch(error){
        preserve=true;await fs.rename(old,target);preserve=false;throw error;
      }
      return {updated:true,version:remote.version};
    }finally{if(!preserve)await fs.rm(scratch,{recursive:true,force:true}).catch(()=>{});}
  }
  return ()=>pending??(pending=run().finally(()=>{pending=null;}));
};
