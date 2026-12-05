// Talks only to the user's local Windows helper, never to the image API.
class VoiceController {
  constructor({fetchImpl=fetch,onState=()=>{},onText=()=>{},context=()=>null}={}) {
    this.fetch=fetchImpl;this.onState=onState;this.onText=onText;this.context=context;
    this.session=null;this.epoch=0;this.timer=null;this.phase='idle';
  }
  update(state,message){this.phase=state;this.onState({state,message});}
  async ensureReady() {
    if(this.connectionReadyAt && Date.now()-this.connectionReadyAt<3000)return;
    if(this.connecting)return this.connecting;
    const probe=async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),1000);try{const response=await this.fetch('http://127.0.0.1:17402/health',{headers:{'X-PS-Local-Voice':'1'},signal:controller.signal});const data=await response.json();return response.ok && data.service==='ps-local-edit-helper' && data.integrated===true;}catch{return false;}finally{clearTimeout(timer);}};
    this.connecting=(async()=>{
      if(await probe()){this.connectionReadyAt=Date.now();return;}
      try{await require('uxp').shell.openExternal('pslocaledit://start');}catch{throw new Error('插件连接组件尚未安装，请安装“局部改图”桌面组件，无需打开影词魔方。');}
      for(let n=0;n<30;n++){await new Promise(resolve=>setTimeout(resolve,300));if(await probe()){this.connectionReadyAt=Date.now();return;}}
      throw new Error('插件后台连接未能启动，请重新打开局部改图插件。');
    })();
    try{await this.connecting;}finally{this.connecting=null;}
  }
  async request(path,method='GET',body=null) {
    await this.ensureReady();
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),path.startsWith('/pick-images')?185000:path.startsWith('/clipboard')||path.startsWith('/annotate')||path.startsWith('/images/prepare')||path.startsWith('/drop')?25000:5000);
    const preparing=path.startsWith('/images/prepare');
    try {
      const response=await this.fetch('http://127.0.0.1:17402'+path,{method,signal:controller.signal,credentials:'omit',headers:{'X-PS-Local-Voice':'1',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
      let data={};
      try{data=await response.json();}catch(_){data={};}
      if(!response.ok){
        const raw=String(data.message||'');
        // The helper's unmatched-route 404 is the voice-session sentence. Never let that text leave this class.
        if(preparing||/语音会话|未知语音请求|本机服务没有这个接口/.test(raw)){
          const error=new Error('插件后台连接暂不可用，请重开面板后重试。');
          error.sessionGone=!preparing;
          throw error;
        }
        throw new Error(raw||'本机服务异常。');
      }
      return data;
    } catch(error) {
      if(preparing)throw new Error('插件后台连接暂不可用，请重开面板后重试。');
      if(error.sessionGone)throw error;
      if(error.name==='AbortError'||/fetch|network|connect/i.test(error.message||''))throw new Error((path.startsWith('/clipboard')?'图片粘贴':path.startsWith('/drop')?'本机图片拖入服务':path.startsWith('/annotate')?'本机图片标注服务':'本机语音服务')+'未连接。请重新打开插件面板，连接会自动恢复。');
      throw error;
    } finally {clearTimeout(timer);}
  }
  async start() {
    if(['starting','listening','stopping'].includes(this.phase))return;
    const epoch=++this.epoch,context=this.context();this.update('starting','正在启动中文听写…');
    try {
      const health=await this.request('/health');
      if(health.state!=='ready')throw new Error(health.message||'语音引擎启动中，请稍后再点语音。');
      if(epoch!==this.epoch)return;
      let session;
      for(let attempt=0;attempt<8;attempt++){
        try{session=await this.request('/start','POST');break;}
        catch(error){
          if(!/正在结束上一段语音/.test(error.message)||attempt===7)throw error;
          await new Promise(resolve=>setTimeout(resolve,500));
          if(epoch!==this.epoch)return;
        }
      }
      if(!session)throw new Error('语音启动失败，请再试一次。');
      if(epoch!==this.epoch){await this.request('/stop?id='+encodeURIComponent(session.id),'POST');return;}
      // Photoshop can recreate the UXP panel while Windows dictation keeps
      // running. Adopt that session at its current cursor without repeating
      // text that was already inserted before the panel reload.
      this.session={id:session.id,cursor:Number(session.cursor)||0,context};await this.poll(epoch);
    } catch(error){if(epoch===this.epoch){this.session=null;this.update('error',error.message);}}
  }
  async poll(epoch) {
    if(epoch!==this.epoch||!this.session)return;
    if(this.session.context!==this.context()){this.cancel();return;}
    try {
      const data=await this.request('/status?id='+encodeURIComponent(this.session.id)+'&cursor='+this.session.cursor);
      if(epoch!==this.epoch)return;
      for(const event of data.events||[])if(event.seq>this.session.cursor){this.onText(event.text);this.session.cursor=event.seq;}
      const inputLevel=Math.max(0,Math.min(100,Number(data.audioLevel)||0));
      const listeningMessage=data.state==='listening'?(inputLevel<3?'正在听写 · 暂未检测到声音，请检查麦克风。':`正在听写 · 输入音量 ${inputLevel}%`):'';
      this.update(data.state,data.message||(listeningMessage|| (data.state==='stopping'?'正在结束听写…':'正在启动中文听写…')));
      if(['complete','error'].includes(data.state)){this.session=null;return;}
      this.timer=setTimeout(()=>this.poll(epoch),350);
    } catch(error){if(epoch===this.epoch){const id=this.session?.id;this.session=null;if(error.sessionGone||/语音会话/.test(error.message||'')){this.update('idle','');return;}this.update('error',error.message);if(id)this.request('/stop?id='+encodeURIComponent(id),'POST').catch(()=>{});}}
  }
  async stop() {
    if(!this.session){this.cancel();return;}
    const epoch=this.epoch;this.update('stopping','正在结束听写…');
    try{await this.request('/stop?id='+encodeURIComponent(this.session.id),'POST');}
    catch(error){if(epoch===this.epoch){this.cancel();this.update('error',error.message);}}
  }
  cancel() {
    ++this.epoch;clearTimeout(this.timer);const id=this.session?.id;this.session=null;
    const live=['starting','listening','stopping'].includes(this.phase);
    this.phase='idle';
    if(live)this.update('idle','');
    if(id)this.request('/stop?id='+encodeURIComponent(id),'POST').catch(()=>{});
  }
}
module.exports={VoiceController};
