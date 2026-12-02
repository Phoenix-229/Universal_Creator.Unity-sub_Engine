// UC-T08-15: print checked local HTML with installed Edge; no extra npm packages or Unity process.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '../..');
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '');
const logPath = path.join(root, 'Logs/UC_ISOLATED_GUIDE_RENDER_' + stamp + '.log');
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = path.join(root, '.work/UC_T08_15_GUIDE_EDGE_' + Date.now());
const log = line => { fs.appendFileSync(logPath, line + '\n', 'utf8'); console.log(line); };

/**
 * Connects to the owned headless browser and bounds every protocol request.
 * @param {string} endpoint WebSocket URL emitted by this script's Edge process.
 * @returns {Promise<object>} Request/notification client; rejected commands retain their actual protocol errors.
 */
async function connect(endpoint) {
  const socket = new WebSocket(endpoint), pending = new Map(), listeners = new Set();
  let serial = 0;
  await new Promise((resolve,reject)=> {
    const timer=setTimeout(()=>reject(new Error('Browser socket timeout')),15000);
    socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});
    socket.addEventListener('error',evt=>{clearTimeout(timer);reject(new Error('Browser socket error: '+evt.message));},{once:true});
  });
  socket.addEventListener('message',evt=> {
    const message=JSON.parse(evt.data);
    if(message.id) {
      const request=pending.get(message.id); if(!request)return;
      pending.delete(message.id); clearTimeout(request.timer);
      if(message.error)request.reject(new Error(JSON.stringify(message.error)));else request.resolve(message.result);
    } else for(const callback of listeners)callback(message);
  });
  socket.addEventListener('close',()=> {
    for(const request of pending.values()){clearTimeout(request.timer);request.reject(new Error('Owned browser connection closed'));}
    pending.clear();
  });
  return {
    send(method,params={},sessionId) {
      return new Promise((resolve,reject)=> {
        const id=++serial;
        const timer=setTimeout(()=>{pending.delete(id);reject(new Error(method+' timed out'));},60000);
        pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
      });
    },
    wait(method,sessionId) {
      return new Promise((resolve,reject)=> {
        const callback=message=>{if(message.method===method&&message.sessionId===sessionId){clearTimeout(timer);listeners.delete(callback);resolve(message.params);}};
        const timer=setTimeout(()=>{listeners.delete(callback);reject(new Error(method+' notification timed out'));},30000);
        listeners.add(callback);
      });
    },
    close(){socket.close();}
  };
}

/** Prints both manifest candidates in .work for inspection before replacing the delivered PDFs; closes its owned browser. */
async function main() {
  if(!fs.existsSync(edge))throw new Error('Installed Edge executable missing');
  const manifestPath=path.resolve(process.argv[2] || '');
  if(!process.argv[2] || !fs.existsSync(manifestPath))throw new Error('Pass the manifest .log produced by build_world_guides.cjs');
  const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8').replace(/^\uFEFF/,''));
  if(manifest.worlds?.length!==2 || manifest.worlds.map(w=>w.version).join(',')!=='V5.5,V6.5')throw new Error('Expected both distinct world recipes');
  for(const world of manifest.worlds) {
    const expected=path.join(__dirname,'UniverseCreator_World_Build_'+world.version+'.pdf');
    if(path.resolve(world.output)!==expected || !path.resolve(world.input).startsWith(path.join(root,'.work')+path.sep))throw new Error('Guide paths must remain in this workspace');
    if(path.resolve(world.candidate)!==path.join(path.dirname(world.input),path.basename(expected)))throw new Error('Candidate PDF must accompany its checked print source');
    if(!fs.existsSync(world.input))throw new Error('Missing checked print candidate: '+world.version);
  }
  log('Checked manifest: '+path.relative(root,manifestPath));
  fs.mkdirSync(profile,{recursive:true});
  const child=spawn(edge,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
  let exited=false,client,stderr='';
  const exit=new Promise(resolve=>child.once('exit',(code,signal)=>{exited=true;log('Owned Edge exit: '+code+' '+(signal||''));resolve();}));
  const endpoint=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Headless browser startup timeout')),30000);
    child.once('error',error=>{clearTimeout(timer);reject(error);});
    child.once('exit',()=>{clearTimeout(timer);reject(new Error('Headless browser exited before startup: '+stderr));});
    child.stderr.on('data',chunk=>{
      stderr=(stderr+chunk.toString()).slice(-4000);
      const match=stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if(match){clearTimeout(timer);resolve(match[1]);}
    });
  });
  log('Owned headless Edge PID: '+child.pid+'; profile: '+profile);
  try {
    client=await connect(await endpoint);
    const {targetId}=await client.send('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await client.send('Target.attachToTarget',{targetId,flatten:true});
    await client.send('Page.enable',{},sessionId);
    await client.send('Emulation.setEmulatedMedia',{media:'print'},sessionId);
    for(const {version,input,candidate} of manifest.worlds) {
      const loaded=client.wait('Page.loadEventFired',sessionId);
      const navigation=await client.send('Page.navigate',{url:pathToFileURL(input).href},sessionId);
      if(navigation.errorText)throw new Error(navigation.errorText);
      await loaded;
      await client.send('Runtime.evaluate',{expression:'document.fonts.ready.then(() => true)',awaitPromise:true},sessionId);
      const layout=await client.send('Runtime.evaluate',{expression:`JSON.stringify({sections:document.querySelectorAll('.page').length,
        title:document.title, horizontalOverflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,
        tallSections:[...document.querySelectorAll('.page')].filter(s=>s.scrollHeight>998).map(s=>({title:s.querySelector('h1').innerText,height:s.scrollHeight}))})`,returnByValue:true},sessionId);
      log(version+' layout: '+layout.result.value);
      const pdf=await client.send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:true,
        headerTemplate:'<span></span>',footerTemplate:'<div style="font-size:8px;width:100%;text-align:center;color:#46616a">Universe Creator '+version+' · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
        transferMode:'ReturnAsStream'},sessionId);
      const fd=fs.openSync(candidate,'w');let bytes=0;
      try {
        for(;;) {
          const chunk=await client.send('IO.read',{handle:pdf.stream,size:262144},sessionId);
          const buffer=Buffer.from(chunk.data,chunk.base64Encoded?'base64':'utf8');fs.writeSync(fd,buffer);bytes+=buffer.length;
          if(chunk.eof)break;
        }
      } finally {fs.closeSync(fd);await client.send('IO.close',{handle:pdf.stream},sessionId);}
      log('PDF candidate: '+path.relative(root,candidate)+'; bytes: '+bytes);
    }
  } finally {
    if(client&&!exited){
      try {await client.send('Browser.close');}
      catch(error){log('Browser close response: '+error.message);}
      client.close();
    }
    if(!exited)await Promise.race([exit,new Promise(resolve=>setTimeout(resolve,10000))]);
    // A startup/close failure still retires only this live launch's process tree.
    if(!exited) {
      log('Retiring owned headless Edge tree after timeout: '+child.pid);
      await new Promise((resolve,reject)=> {
        const stop=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
        stop.once('error',reject);stop.once('exit',code=>code===0?resolve():reject(new Error('Owned browser cleanup exit '+code)));
      });
      await exit;
    }
  }
}
main().catch(error=>{log('RENDER FAILED: '+error.stack);process.exitCode=1;});
