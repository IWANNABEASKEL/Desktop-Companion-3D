
const { app, BrowserWindow, ipcMain, screen, nativeImage, Tray, Menu, dialog, powerMonitor, shell, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { createLife, read, save } = require('./life.cjs');
const { createTelegram } = require('./telegram.cjs');
const windows = require('./windows.cjs');
const { makeTools } = require('./assistant-tools.cjs');
const attention=require('./attention.cjs');
const activities=attention.conversationContext();
function activity(allowPrevious=false){
  if(smoke||state.context===false)return '';
  const hwnd=windows.capture()||(allowPrevious?lastExternal:null);
  return hwnd?attention.category(windows.title(hwnd)):'';
}
const travelClock=require('./travel.cjs');
const {store,defaults}=require('./slots.cjs');
const settings={};
const titles={...defaults};
let slots,shared;
const size={width:520,height:736};
const baseLine=380;
// Electron converts coordinates to signed V8 integers. Math.round(-0.2)
// produces negative zero, which fails that conversion on some builds.
function pixel(value){
  if(!Number.isFinite(value))return null;
  return Math.round(Math.max(-1000000,Math.min(1000000,value)))|0;
}
function positionWindow(win,x,y){
  x=pixel(x);y=pixel(y);
  if(x===null||y===null||!contents(win))return false;
  const old=win.getBounds();
  if(old.x===x&&old.y===y)return true;
  try{
    if(win===avatar && (Math.abs(old.width-size.width)>1||Math.abs(old.height-size.height)>1)){
      win.setBounds({x,y,...size},false);return true;
    }
    if(!windows.move(win,x,y,screen))win.setBounds({x,y,...size},false);
    return true;
  }
  catch(error){
    try{win.setBounds({x,y,...size},false);return true}
    catch{motionError('position',error);return false}
  }
}
let lastMotionError=-Infinity;
function motionError(source,error){
  if(performance.now()-lastMotionError<2500)return;
  lastMotionError=performance.now();
  try{fs.writeFileSync(path.join(app.getPath('userData'),'motion-error.log'),
    new Date().toISOString()+' '+source+'\n'+String(error.stack||error).slice(0,1800))}catch{}
}
function feet(){return baseLine+Math.round((appearance().closeUp?309*.85:0)*appearance().scale/100)}
const smoke = process.argv.includes('--smoke');
let seated=false,ledge=false,temporaryFull=false;
let grip=null,seatX=null,petId=0;
let avatar, panel, tray, state, life, file, catalog, target, lastExternal, travel, petting = false, mouseIgnored = true;
let busyUntil = 0, lastActivity = 0, unansweredSince = 0, thinking = false, tools;
let pendingChat = 0, lastTagged=false;
let menuPressed=false;
let lastSpontaneous=0,missed=0,nextInitiative=Date.now()+4*60000;
let lastInput = Date.now(), menuOpen = false, mediaName = '';
app.setName('Desktop Companion 3D');
const profile=smoke?fs.mkdtempSync(path.join(os.tmpdir(),'desktop-companion-qa-')):path.join(app.getPath('appData'),'Desktop Companion 3D');
fs.mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);
if (!smoke && !process.argv.includes('--api-check') && !app.requestSingleInstanceLock()) app.exit(0);
function loadCatalog() {
  return Object.fromEntries(Object.keys(titles).map(girl => [girl, {default:{label: '3D'}}]));
}
function display() { return screen.getDisplayMatching(avatar.getBounds()); }
function ground() { return windows.bounds(target, screen) ?? display().workArea; }
let corner=null;
function inset(){
  const a=appearance();
  return Math.ceil((state.girl==='character_4'?75:65)*a.scale/100*(a.closeUp?1.85:1))+6;
}
function cornerPoint(area,key){
  const point=position(area,key.endsWith('l')?area.x-260:area.x+area.width);
  if(key.startsWith('t'))point.y=Math.round(area.y+12+260*appearance().scale/100-baseLine);
  return point;
}
function dock(area,key){
  target=null;pendingEdge=null;ledge=false;seatX=null;corner=key;seated='sit';
  syncView();
  const from=avatar.getBounds(),point=cornerPoint(area,key);
  const plan={settle:true,duration:Math.min(870,420+Math.hypot(point.x-from.x,point.y-from.y)*.28)};
  travel={from,point,jump:false,start:null,plan,duration:plan.duration};
  contents(avatar).send('walk',{active:true,plan});
}
function position(area, x) {
  if (![area?.x,area?.y,area?.width,area?.height].every(Number.isFinite) || area.width<=0 || area.height<=0) {
    area=screen.getPrimaryDisplay().workArea;
    target=null;
  }
  const margin=Math.min(area.width/2,inset());
  const left=Math.max(area.x+margin-260,Math.min(area.x+area.width-margin-260,Number.isFinite(x)?x:area.x));
  return {x:Math.round(left),y:Math.round(area.y+area.height-baseLine)};
}
let pendingEdge=null;
// Projected hip at 100% minus the distance from the joint to the seat.
const seatDepth={character_1:112,character_4:110,character_2:108,character_3:101};
function edgeHeight(pose){
  return (pose==='hang'?56:pose==='lie'?84:pose==='sit'?300-seatDepth[state.girl]:294)*appearance().scale/100;
}
function followEdge(box,x){
  const margin=box.y-screen.getDisplayMatching(box).workArea.y;
  const before=ledge;
  if(!ledge&&pendingEdge&&pendingEdge.target===target&&margin>=edgeHeight(pendingEdge.pose)+30){
    seated=pendingEdge.pose;ledge=true;pendingEdge=null;syncView();
  }
  const pose=seated;
  const next=attached(box,x);
  if(before&&!ledge)pendingEdge={target,pose};
  syncView();
  if(before!==ledge){
    const from=avatar.getBounds();
    const plan={settle:true,landing:!ledge,duration:Math.round(510+Math.min(440,Math.abs(next.y-from.y)*.53))};
    travel={from,point:next,plan,start:null,jump:false,duration:plan.duration};
    contents(avatar).send('walk',{active:true,plan});
  }else if(travel)travel.point=next;
  else positionWindow(avatar,next.x,next.y);
}
function attached(box,x){
  const point=position(box,x);

  const area=screen.getDisplayMatching(box).workArea;
  if(ledge){
    const scale=appearance().scale/100*(appearance().closeUp?1.85:1);
    const offset=seated==='hang'?Math.round(284*scale):seated==='sit'?seatDepth[state.girl]*scale:0;
    const top=box.y-edgeHeight(seated);
    if(top>=area.y-4)point.y=Math.round(box.y-feet()+offset);
    else {ledge=false;seated=false}
  }
  if(!ledge)point.y=Math.max(area.y,Math.round(Math.min(area.y+area.height,box.y+box.height)-baseLine));
  return point;
}
function contents(win) {
  if (!win || win.isDestroyed()) return null;
  const wc = win.webContents;
  return wc && !wc.isDestroyed() ? wc : null;
}
function overlay(win) {
  win.setAlwaysOnTop(true,'screen-saver');
  win.on('show',()=>windows.raise(win));
  return win;
}
function raiseStack(){
  for(const win of [avatar,balloon,panel,settingsWindow])windows.raise(win);
}
function hideWindow(win) {
  if (contents(win)) win.hide();
}
function transmit(type, value) {
  for (const win of [avatar, panel, balloon]) contents(win)?.send(type, value);
}
function refreshTray(){
  if(!tray)return;
  const tr=(ru,en)=>state.language==='en'?en:ru;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: tr('Настройки','Settings'), click: () => action(null,'settings') }, { label: tr('Разговор','Chat'), click: showChat }, { label: tr('К левому краю','To the left edge'), click: () => move('left') },
    { label: tr('К правому краю','To the right edge'), click: () => move('right') }, { label: tr('Выйти','Quit'), click: () => app.quit() }
  ]));
}
function prefs() {
  refreshTray();
  if (!smoke) save(file, state);
  transmit('state', viewState());
}
function base(extra) {
  return { ...extra, webPreferences: { preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true, sandbox: true, backgroundThrottling: extra.transparent !== true } };
}
let balloon, settingsWindow, voiceMood = 'neutral';
async function checkApi() {
  const config=settings.connection;
  if (!config?.endpoint || !config.model) throw Error('Сначала сохрани адрес API, модель и ключ.');
  const response=await require('./model-api.cjs').request(config,settings.getApiKey(),'Reply with OK only.','Connection test.',false,'en');
  const {message}=await response.json();
  if (!message?.content?.trim()) throw Error('API вернул пустой ответ');
  return 'API отвечает';
}
function appearance() {
  return {scale:100,volume:65,closeUp:false,voice:false,voices:{},...state.appearance,...(temporaryFull?{closeUp:false}:{})};
}
function viewState(){return {...state,titles:{...titles},slotIdentities:Object.fromEntries(slots.ids.map(id=>[id,slots.info(id).identity])),slotRevisions:Object.fromEntries(slots.ids.map(id=>[id,slots.info(id).revision])),appearance:appearance()}}
function syncView(){
  const full=!!((ledge||corner)&&state.appearance?.closeUp);
  if(full===temporaryFull)return;
  temporaryFull=full;
  transmit('state',viewState());
}
let composing=false;
let chatHeight=84,speechSize={width:320,height:110};
function space(){
  const area=display().workArea,box=avatar.getBounds();
  const shown=seated==='lie'?84:seated==='sit'?174:appearance().closeUp?309:296;
  const head=box.y+baseLine-Math.round(shown*appearance().scale/100)-5;
  const above=head-area.y;
  const prior=balloon?.isVisible()?placements.get(balloon)?.side:null;
  const side=above<(prior==='above'?135:prior?188:152);
  const separation=appearance().closeUp?Math.ceil(111*appearance().scale/100):98;
  const maxWidth=side?Math.max(156,Math.max(box.x+260-area.x,area.x+area.width-box.x-260)-separation-8):area.width-12;
  const width=Math.min(422,maxWidth);
  const height=Math.floor(side?Math.max(145,area.height-chatHeight-18):above);
  return {area,box,head,side,width,height,separation};
}
// Animate only the layout delta. A moving owner contributes its full
// displacement on every frame, even while its accessory changes sides.
const placements=new WeakMap();
function placeAccessory(win,bounds,side){
  bounds={...bounds,x:pixel(bounds.x),y:pixel(bounds.y)};
  if(bounds.x===null||bounds.y===null)return;
  const old=placements.get(win);
  const now=performance.now(),visible=win.isVisible();
  if(!old||!visible){
    if(old)clearTimeout(old.timer);
    placements.set(win,{side,bounds});
    win.setBounds(bounds,false);return;
  }
  if(old.side!==side){
    clearTimeout(old.timer);
    const cur=win.getBounds();
    old.start=now;old.dx=cur.x-bounds.x;old.dy=cur.y-bounds.y;old.side=side;
  }
  old.bounds=bounds;
  const paint=()=>{
    old.timer=null;
    if(!contents(win)||!win.isVisible())return;
    const t=old.start?Math.min(1,(performance.now()-old.start)/245):1;
    const k=(1-t)**3;
    const next={...old.bounds};
    if(t<1){
      next.x=pixel(next.x+k*old.dx);next.y=pixel(next.y+k*old.dy);
      old.timer=setTimeout(paint,12);
    }else old.start=0;
    const actual=win.getBounds();
    if(Object.keys(next).some(key=>next[key]!==actual[key]))win.setBounds(next,false);
  };
  clearTimeout(old.timer);paint();
}
function placeBalloon(){
  if(!contents(balloon)||!contents(avatar))return;
  const {area,box,head,side,separation}=space(),{width,height}=speechSize;
  const center=box.x+box.width/2;
  const oldSide=placements.get(balloon)?.side;
  const mid=area.x+area.width/2;
  const preferLeft=center>mid+(oldSide==='left'?-64:oldSide==='right'?64:0);
  const left=side?(preferLeft?center-separation-width:center+separation):center-width/2;
  const x=Math.round(Math.max(area.x,Math.min(area.x+area.width-width,left)));
  const y=Math.round(Math.max(area.y,Math.min(area.y+area.height-height,side?box.y+18:Math.min(head,menuOpen?box.y:head)-height)));
  placeAccessory(balloon,{x,y,width,height},side?(left<center?'left':'right'):'above');
}
function bubble(event,text){
  if(!contents(balloon))return;
  const {width,height}=space();
  contents(balloon).send('limits',{width,height});
  contents(balloon).send(event,text);
  if(event==='speech')voiceMood='neutral';
}
ipcMain.on('fit',(event,value)=>{
  if(!Number.isFinite(value?.height))return;
  const height=Math.max(68,Math.min(display().workArea.height,Math.ceil(value.height)));
  if(event.sender===contents(panel)){
    composing=!!value.composing;
    if(height!==chatHeight){chatHeight=height;followChat()}
  }else if(event.sender===contents(balloon)&&Number.isFinite(value.width)){
    speechSize={width:Math.max(145,Math.min(display().workArea.width,Math.ceil(value.width))),height};
    placeBalloon();
    if(!balloon.isVisible()){balloon.showInactive()}
  }
});
ipcMain.on('articulate',(event,value)=>{
  if(event.sender===contents(balloon)&&typeof value==='string')contents(avatar)?.send('articulate',value.slice(0,12));
});
ipcMain.on('notice',(event,text)=>{if(event.sender===contents(avatar)&&typeof text==='string')say(text.slice(0,600))});
function say(text) { bubble('speech', text); }
function emotion(actor, mood, sustained=false) {
  if (state.girl !== actor) return;
  voiceMood = mood;
  contents(avatar)?.send('emotion', {mood,actor,sustained});
}
let samplePoint=null,grabOrigin=null,gripFrame=0;
function moveHeld(cur){
  if(!grip||!contents(avatar))return;
  const now=performance.now();
  const last=samplePoint||{...cur,at:now-8},dt=Math.max(3,now-last.at);
  if(!samplePoint||cur.x!==last.x||cur.y!==last.y||dt>34){
    contents(avatar).send('drive',{x:(cur.x-last.x)/dt,y:(cur.y-last.y)/dt});
    samplePoint={...cur,at:now};
  }
  if(!positionWindow(avatar,cur.x-grip.x,cur.y-grip.y))cancelGrab();
}
function cancelGrab(){
  grip=null;samplePoint=null;grabOrigin=null;target=null;travel=null;seated=ledge=false;seatX=null;
  if(!contents(avatar))return;
  syncView();
  contents(avatar).send('cancel-grip');
  const point=position(display().workArea,avatar.getBounds().x);
  positionWindow(avatar,point.x,point.y);
}
function moveTo(point, jump = false) {
  corner=null;
  grip=null;seatX=null;if(!target){seated=false;ledge=false}
  syncView();
  jump=jump||Math.abs(point.y-avatar.getBounds().y)>3;

  const from = avatar.getBounds();
  const scale=appearance().scale/100*(appearance().closeUp?1.85:1);
  const plan=travelClock.plan(point.x-from.x,point.y-from.y,scale,jump,state.girl,slots.info(state.girl).animations?.parameters?.gait);
  travel={from,point,jump,start:null,plan,duration:plan.duration};
  avatar.webContents.send('walk', {active:true,plan});
}
function changeView(closeUp){
  corner=null;
  temporaryFull=false;
  state.appearance={...appearance(),closeUp};
  prefs();
  if(contents(avatar)){
    target=null;ledge=seated=false;seatX=null;
    const from=avatar.getBounds(),point=position(display().workArea,from.x);
    const plan={settle:true,duration:510};
    travel={from,point,plan,start:null,jump:false,duration:plan.duration};
    contents(avatar).send('walk',{active:true,plan});
  }
}
function move(side) {
  corner=null;syncView();
  resumeDesktop();
  const area = ground();
  seated=false;
  const x = avatar.getBounds().x;
  seatX=null;
  const choices = { left: area.x-260, right: area.x + area.width, step_left: x - 180, step_right: x + 180 };
  moveTo(target?attached(area,choices[side]):position(area, choices[side]));
}
function chatPlacement() {
  const area = display().workArea;
  const box = avatar.getBounds();
  const width = Math.min(400, area.width - 12), height = chatHeight;
  const left = box.x + (appearance().closeUp?95:170) - width;
  const right = box.x + (appearance().closeUp?425:350);
  const min = area.x + 6, max = area.x + area.width - width - 6;
  const previous=panel&&placements.get(panel)?.side;
  const shift=box.x+box.width/2-area.x-area.width/2;
  const preferred=Math.abs(shift)<45&&['left','right'].includes(previous)?previous:shift>0?'left':'right';
  const fits = { left: left >= min, right: right <= max };
  const side = fits[preferred] ? preferred : fits.left ? "left" : fits.right ? "right" : "above";
  const x = side === "left" ? left : side === "right" ? right : box.x + box.width / 2 - width / 2;
  const y = side === "above" ? box.y - height - 8 : box.y + baseLine - height - 12;
  return { side, bounds: { width, height, x: Math.round(Math.max(min,Math.min(max,x))),
    y: Math.max(area.y + 6,Math.min(area.y + area.height - height - 6,y)) } };
}
function followChat() {
  if (!panel || panel.isDestroyed()) return;
  const { side, bounds } = chatPlacement();
  placeAccessory(panel,bounds,side);
  panel.webContents.send("chat-side", side);
}
function resumeDesktop() {
  if (!contents(avatar)) return;
  if (state.gameUntil) { state.gameUntil = 0; prefs(); }
  if (!avatar.isVisible()) avatar.showInactive();
}
let chatOpening;
function showChat() {
  resumeDesktop();
  if (chatOpening) return chatOpening;
  if (contents(panel)) {
    followChat();
    windows.raise(panel);
    panel.show();
    panel.focus();
    contents(panel)?.focus();
    contents(panel)?.send('focus');
    return;
  }
  const { side, bounds } = chatPlacement();
  panel = new BrowserWindow(base({ ...bounds, show: false, resizable: false,
    frame: false, transparent: true, skipTaskbar: true, alwaysOnTop: true, backgroundColor: "#00000000", title: "Разговор" }));
  const current = panel;
  current.once('closed', () => {
    if (panel === current) panel = null;
  });
  chatOpening = (async () => {
    await current.loadFile(path.join(__dirname,'index.html'), {query:{mode:'chat',side}});
    const wc = contents(current);
    if (!wc) return;
    await wc.executeJavaScript('window.companionChatReady');
    if (!contents(current)) return;
    followChat();
    overlay(current);
    current.show();
    current.focus();
    contents(current)?.focus();
    contents(current)?.send('chat-show');
  })().catch(error => {
    if (contents(current)) current.close();
    console.error('Could not open chat:', error.message);
  }).finally(() => { chatOpening = null; });
  return chatOpening;
}
let meterProcess;
const listening=require('./listening.cjs');
let levels=null,localSong='',hobbyActor=null;
function currentSound(){
 return levels&&Date.now()-levels.time<2800&&(levels.local?!!localSong:state.systemMusic)?levels:null;
}
async function whatsPlaying(){
 const actor=state.girl;
 const song=localSong?{title:localSong.replace(/\.(?:mp3|wav|flac|aac|ogg|opus|m4a|webm)$/i,'')}:
  state.systemMusic&&!smoke?await listening.session():null;
 const text=listening.describe(song,currentSound(),state.language);
 if(actor===state.girl)say(text);
 return text;
}
function systemRhythm(){
  const old=meterProcess;meterProcess=null;old?.kill();
  contents(avatar)?.send('peak',0);
  if(!state.systemMusic||smoke)return;
  const child=require('node:child_process').spawn(path.join(__dirname,'Peak.exe'),[String(process.pid)],{windowsHide:true,stdio:['ignore','pipe','ignore']});
  meterProcess=child;
  child.stdout.on('data',data=>{if(meterProcess===child)contents(avatar)?.send('peak',data[data.length-1]/255)});
  const ended=()=>{
    if(meterProcess!==child)return;
    meterProcess=null;state.systemMusic=false;prefs();
    contents(avatar)?.send('peak',0);say('Не удалось прочитать уровень звука Windows.');
  };
  child.once('error',ended);child.once('exit',ended);
}
app.on('before-quit',()=>{const child=meterProcess;meterProcess=null;child?.kill()});
async function chooseTrack(actor,index){
  const tracks=life.tracks(actor);
  const track=tracks[Number(index)];
  if(!track)return 'В профиле нет такого трека.';
  const identity=slots.info(actor).identity;
  const parent=panel?.isVisible()?panel:avatar;
  const linksFile=path.join(slots.folder(actor),'interests',identity+'-tracks.json');
  const paths=read(linksFile,{}),saved=Object.hasOwn(paths,track)?paths[track]:null;
  const available=saved&&fs.existsSync(saved);
  const answer=await dialog.showMessageBox(parent,{message:titles[actor]+' · '+track,
    detail:available?path.basename(saved):'Можно выбрать аудиофайл для этой песни или открыть поиск YouTube Music в браузере.',
    buttons:[available?'Включить':'Выбрать файл','Открыть поиск','Отмена'],defaultId:2,cancelId:2,noLink:true});
  if(answer.response===2)return 'Отменено.';
  if(answer.response===1){
    await shell.openExternal('https://music.youtube.com/search?q='+encodeURIComponent(track));
    return 'Открыла поиск YouTube Music.';
  }
  let file=saved;
  if(!available){
    const choice=await dialog.showOpenDialog(parent,{properties:['openFile'],filters:[{name:'Аудио',extensions:['mp3','wav','ogg','m4a','flac','aac','opus','webm']}]});
    if(choice.canceled)return 'Отменено.';
    file=choice.filePaths[0];Object.defineProperty(paths,track,{value:file,enumerable:true,configurable:true});save(linksFile,paths);
  }
  if(slots.info(actor).identity!==identity||state.girl!==actor)return 'Слот изменился.';
  mediaName=track;contents(avatar)?.send('play-favorite',{url:pathToFileURL(file).href,name:track});
  return 'Выбрала '+track;
}
function action(event, name, value) {
  lastInput = Date.now(); unansweredSince = 0;
  switch (name) {
    case 'rename-slot':
    case 'settings': {
      if (settingsWindow && !settingsWindow.isDestroyed()) { settingsWindow.show(); settingsWindow.focus(); if(name==='rename-slot')settingsWindow.webContents.send('focus-slot-name',state.girl); return; }
      settingsWindow = new BrowserWindow(base({width:480,height:666,resizable:false,frame:false,title:'Настройки Companion',autoHideMenuBar:true,alwaysOnTop:true}));
      const current = overlay(settingsWindow);
      current.once('closed', () => { if (settingsWindow === current) settingsWindow = null; });
      return current.loadFile(path.join(__dirname,'settings.html'),{query:name==='rename-slot'?{rename:state.girl}:{}});
    }
    case 'chat': return showChat();
    case 'compose':{
      const prefix={agent:'/задача ',code:'/код ',edit:'/правка ',remind:'Напомни через 20 минут ',list:'Покажи напоминания'}[value];
      if(typeof prefix!=='string')return;
      return Promise.resolve(showChat()).then(()=>contents(panel)?.send('compose',prefix));
    }
    case 'pet': {
      if (petting) return false;
      petting = true;
      const actor = state.girl;
      avatar.webContents.send('pet');
      setTimeout(() => { petting = false; }, 1050);
      life.pet(actor);
      const ticket=++petId,deadline=Date.now()+3500;
      const reaction={character_1:'Робкая улыбка или тихое смущение.',character_3:'Сдержи улыбку. Можно смутиться или попросить остановиться.',character_4:'Тепло или с лёгкой иронией.',character_2:'Игриво или просто улыбнись.'}[actor];
      void life.ask(actor, reaction+' Собеседник бережно провёл рукой по твоим волосам. Это жест внимания к тебе. Реагируй с учётом ваших отношений, до пяти слов. Без метафор, кошек, мурлыканья и описаний действий. Можно промолчать, вернув ПРОПУСК.', 'desktop', true).then(reply => {
        if (ticket===petId&&Date.now()<deadline&&!grip&&!travel&&state.girl === actor && !pendingChat && !/^\s*пропуск[.!\s]*$/iu.test(reply)) {emotion(actor,life.mood(actor));say(reply);life.delivered(actor,'desktop',reply);}
      }).catch(() => {});
      return true;
    }
    case 'bow': if(state.girl==='character_1')emotion('character_1','shy');break;
    case 'corner':
      if(['tl','tr','bl','br'].includes(value))dock(display().workArea,value);
      break;
    case 'walk': move(value); break;
    case 'zoom': changeView(!appearance().closeUp);return;
    case 'desktop': {
      const leaving=!!target;
      target = null;
      const area = (screen.getAllDisplays().find(item => item.id === value) ?? display()).workArea;
      moveTo(position(area, area.x + area.width - size.width), leaving);
      break;
    }
    case 'pin': {
      
      const area = windows.bounds(lastExternal, screen);
      if (!area) { say('Выбери обычное окно и попробуй ещё раз.'); return false; }
      corner=null;pendingEdge=null;seatX=null;seated=['sit','hang'].includes(value)?value:false;ledge=value!=='inside';
      syncView();
      target = lastExternal;
      const next=attached(area,avatar.getBounds().x);
      syncView();
      if(value!=='inside'&&!ledge)say(state.language==='en'?'Move the window down a little for more room.':'Опусти окно чуть ниже, сверху мало места.');
      moveTo(next,true);
      break;
    }
    case 'context': state.context=state.context===false;activities.observe('',Date.now());prefs();break;
    case 'life': state.autonomy = !state.autonomy; prefs(); break;
    case 'telegram': state.telegram = !state.telegram; prefs(); break;
    case 'now-playing':return whatsPlaying();
    case 'system-music':state.systemMusic=!state.systemMusic;prefs();systemRhythm();return;
    case 'favorite':return chooseTrack(state.girl,value);
    case 'music':
      return dialog.showOpenDialog(avatar,{ properties: ['openFile'], filters: [
        { name: 'Аудио', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus', 'webm'] }
      ] }).then(({ canceled, filePaths }) => {
        if (canceled) return;
        mediaName = path.basename(filePaths[0]);
        return { url: pathToFileURL(filePaths[0]).href, name: mediaName };
      });
  }
}
app.on('second-instance', () => { if (avatar) void showChat(); });
app.whenReady().then(async () => {
  catalog = loadCatalog();
  tools = makeTools(app, shell);
  const userDir = app.getPath('userData');
  fs.mkdirSync(userDir, { recursive: true });
  file = path.join(userDir, 'companion-v2.json');
  shared=userDir;
  const library=smoke?process.env.COMPANION_TEST_LIBRARY:path.join(__dirname,'..','characters');
  const previous=read(file,{});
  slots=store(userDir,library,previous.slotPresets);

  if(smoke&&process.env.COMPANION_TEST_MODEL){
    slots.import('character_1','model',process.env.COMPANION_TEST_MODEL);
    if(process.env.COMPANION_TEST_PACK)slots.import('character_1','animations',process.env.COMPANION_TEST_PACK);
  }
  state={girl:'character_1',outfits:{},autonomy:false,context:false,telegram:false,language:'ru',...previous};
  for(const id of slots.ids)if(typeof state.slotNames?.[id]==='string')titles[id]=state.slotNames[id];
  if (!smoke && !['ru','en'].includes(previous.language)) {
    const choice = await dialog.showMessageBox({title:'Companion',message:'Choose your language · Выберите язык',buttons:['English','Русский'],defaultId:0,noLink:true});
    state.language = choice.response === 1 ? 'ru' : 'en';
    save(file,state);
  }
  settings.language = state.language;
  if (!Object.hasOwn(catalog, state.girl)) state.girl = 'character_1';
  for (const [girl, items] of Object.entries(catalog)) {
    if (!Object.hasOwn(items, state.outfits[girl])) state.outfits[girl] = Object.keys(items)[0];
  }
  const configDir=userDir;
  settings.connection = read(path.join(configDir,'model-api.json'), {});
  settings.getApiKey = () => {
    if (!settings.connection.secret) return '';
    try { return safeStorage.decryptString(Buffer.from(settings.connection.secret,'base64')); }
    catch { throw Error('Windows не смог прочитать сохранённый API-ключ. Вставь ключ заново и нажми «Сохранить».'); }
  };
  if (process.argv.includes('--api-check')) {
    const result = await (async () => {
      const temp = fs.mkdtempSync(path.join(os.tmpdir(),'companion-api-check-'));
      try {
        const isolated = createLife(store(temp),temp,settings,true);
        const reply = await isolated.ask('character_1','Привет! Ответь одним словом: привет.','desktop',false,undefined,()=>{});
        if (!reply.trim()) throw Error('API вернул пустую реплику');
        return 'Dialogue: OK';
      } finally { fs.rmSync(temp,{recursive:true,force:true}); }
    })().catch(error => error.message);
    fs.writeFileSync(path.join(userDir,'api-check-result.txt'),result);
    app.exit(0);
    return;
  }
  const createSession=()=>createLife(slots,userDir,settings,smoke);
  life=createSession();
  const area = screen.getPrimaryDisplay().workArea;
  lastExternal=windows.capture();
  avatar = new BrowserWindow(base({ ...size,minWidth:size.width,minHeight:size.height,maxWidth:size.width,maxHeight:size.height,maximizable:false,fullscreenable:false, ...position(area, area.x + area.width),
    frame: false, transparent: true, backgroundColor:'#00000000', resizable: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, show: false }));
  overlay(avatar);
  avatar.setIgnoreMouseEvents(true, { forward: true });
  setInterval(() => {
    const wc=contents(avatar);
    if (!wc || !avatar.isVisible()) return;
    const pos=screen.getCursorScreenPoint(), box=avatar.getBounds();
    const area=display().workArea;
    const inside = target && !ledge && !grip;
    const boundary = inside ? windows.bounds(target, screen) : null;
    const clipY = boundary ? Math.min(area.y + area.height, boundary.y + boundary.height) - box.y : null;
    wc.send('look',{clipY: travel?.jump && travel.start == null ? null : clipY,sit:travel?.jump&&travel.start==null?false:seated,x:pos.x-box.x,y:pos.y-box.y,
      left:area.x-box.x,right:area.x+area.width-box.x,top:area.y-box.y,bottom:area.y+area.height-box.y});
  },16).unref();
  avatar.on('move', () => { if(panel?.isVisible())followChat(); if (balloon?.isVisible()) placeBalloon(); });
  ipcMain.on('speech-hide', event => { if (event.sender === contents(balloon)) balloon.hide(); });
  ipcMain.handle('initial', () => ({ catalog, titles, tracks:Object.fromEntries(Object.keys(titles).map(id=>[id,life.tracks(id)])), state:viewState(), mood:life.mood(state.girl), displays: screen.getAllDisplays().map((d, i) => ({ id: d.id, label: 'Экран ' + (i + 1) })) }));
  ipcMain.handle('select', (_, girl, outfit) => {
    if (!Object.hasOwn(catalog, girl) || !Object.hasOwn(catalog[girl], outfit)) return false;
    lastInput = Date.now(); unansweredSince = 0;
    missed=0;nextInitiative=Date.now()+4*60000;
    state = { ...state, girl, outfits: { ...state.outfits, [girl]: outfit } };
    hideWindow(balloon);contents(balloon)?.send('speech-cancel');
    prefs();
    if(corner)dock(display().workArea,corner);
    emotion(girl,life.mood(girl),true);
    return true;
  });
  const slotList=()=>slots.ids.map(id=>{
    const info=slots.info(id);
    return {id,label:titles[id],model:!!info.model,animations:!!info.animations,persona:info.persona?.name,preset:info.preset,errors:info.errors};
  });
  ipcMain.handle('slot-rename',(event,id,name)=>{
    if(event.sender!==contents(settingsWindow)||!slots.ids.includes(id)||typeof name!=='string'||!name.trim()||name.trim().length>80)throw Error('Invalid display name');
    titles[id]=name.trim();
    (state.slotNames??={})[id]=titles[id];
    prefs();
    return slotList();
  });
  ipcMain.handle('slot-import',async(event,id,kind)=>{
    if(event.sender!==contents(settingsWindow))throw Error('Invalid settings window');
    const extension={model:'glb',animations:'json',persona:'txt'}[kind];
    if(!extension||!slots.ids.includes(id))throw Error('Invalid slot or format');
    const {filePaths,canceled}=await dialog.showOpenDialog(settingsWindow,{properties:['openFile'],filters:[{name:kind,extensions:[extension]}]});
    if(canceled)return slotList();
    const previous=Object.fromEntries(slots.ids.map(slot=>[slot,slots.info(slot).identity]));
    slots.import(id,kind,filePaths[0]);
    for(const slot of slots.ids)if(previous[slot]!==slots.info(slot).identity)life.reload(slot);
    prefs();
    return slotList();
  });
  ipcMain.handle('slot-preset',(event,id,name)=>{
    if(event.sender!==contents(settingsWindow)||typeof name!=='string')throw Error('Invalid settings window or preset');
    const before=slots.info(id)?.identity;
    const selected=slots.selectPreset(id,name);
    (state.slotPresets??={})[id]=selected.preset;
    if(selected.identity!==before)life.reload(id);
    prefs();
    return slotList();
  });
  ipcMain.handle('slot-folder',async(event,id,target)=>{
    if(event.sender!==contents(settingsWindow)||!slots.ids.includes(id))throw Error('Invalid settings window or slot');
    if(!['library','chats','memory'].includes(target))throw Error('Invalid folder');
    const error=await shell.openPath(target==='library'?library:path.join(slots.folder(id),target));
    if(error)throw Error(error);
  });
  ipcMain.handle('slot-model',(event,id)=>{
    if(event.sender!==contents(avatar)||!slots.ids.includes(id))throw Error('Invalid model request');
    const info=slots.info(id),bytes=slots.model(id);
    return {bytes:bytes?.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),pack:info.animations,errors:info.errors};
  });
  ipcMain.handle('api-check', async event => {
    if(event.sender !== contents(settingsWindow)) return 'Открой настройки';
    return checkApi();
  });
  ipcMain.handle('settings', (event, value) => {
    if (event.sender !== contents(settingsWindow)) throw Error('Настройки доступны в отдельном окне');
    if (value) {
      const offline=!value.connection?.key&&!value.connection?.forget&&!settings.connection.secret&&!value.connection?.model;
      const connection = offline?settings.connection:require('./model-api.cjs').configure(value.connection, settings.connection, safeStorage);
      save(path.join(userDir,'model-api.json'), connection);
      settings.connection = connection;
      const voices = {};
      for (const id of Object.keys(titles)) voices[id] = String(value.voices?.[id] || '').slice(0,200);
      state.appearance = {volume:Math.min(100,Math.max(0,Number(value.volume)||0)),closeUp:!!state.appearance?.closeUp,scale:Math.min(120,Math.max(85,Number(value.scale)||100)),voice:value.voice===true,voices};
      state.language = value.language === "en" ? "en" : "ru";
      settings.language = state.language;
      prefs();
      if(corner)dock(display().workArea,corner);
    }
    const {secret, ...connection} = settings.connection;
    return {...appearance(),slots:slotList(),presets:slots.presets(),girl:state.girl,language:state.language,connection:{format:"openai",endpoint:"",model:"",zen:false,...connection,hasKey:!!secret}};
  });
  ipcMain.handle('action', action);
  ipcMain.on('hit', (event, hit) => {
        if (event.sender !== contents(avatar)) return;
    const ignore = !hit;
    if (ignore !== mouseIgnored) { mouseIgnored = ignore; avatar.setIgnoreMouseEvents(ignore, { forward: true }); }
  });
  ipcMain.on('menu', (event, open) => {
    if (event.sender !== contents(avatar)) return;
    menuOpen = !!open;

    if (open) { hideWindow(panel); hideWindow(settingsWindow); }
    if(balloon?.isVisible())placeBalloon();
    if(open){raiseStack();menuPressed=windows.pressed()}
    if (!open&&!mouseIgnored){mouseIgnored=true;avatar.setIgnoreMouseEvents(true,{forward:true})}
    if (open) { lastInput = Date.now(); unansweredSince = 0; }
  });
  ipcMain.on('media', (event, playing) => {
    if(event.sender===contents(avatar)){localSong=playing?mediaName:'';life.media(localSong||null);levels=null;}
  });
  ipcMain.on('practice-state',(event,actor)=>{
    if(event.sender===contents(avatar))hobbyActor=actor===state.girl?actor:null;
  });
  ipcMain.on('levels',(event,value)=>{
    if(event.sender!==contents(avatar)||!value)return;
    levels={time:Date.now(),local:value.local===true,level:[1,2,3].includes(value.level)?value.level:0,
      tempo:Number.isInteger(value.tempo)&&value.tempo>=65&&value.tempo<=200?value.tempo:null};
  });
  ipcMain.on('grip',(event,point)=>{
    try{updateGrip(event,point)}
    catch(error){motionError('drag',error);cancelGrab()}
  });
  function updateGrip(event,point){
    if(event.sender!==contents(avatar))return;
    if(point&&[point.x,point.y].every(Number.isFinite)){
      if(smoke&&point.id===99312&&point.adjust){
        const step=(grip?.count||0)+1;
        grip={...point,count:step};
        const pointer={x:area.x+410+Math.sin(step*.27)*407,y:area.y+210+Math.cos(step*.28)*198};
        if(!positionWindow(avatar,pointer.x-point.x,pointer.y-point.y))throw Error('Shake motion failed');
        return;
      }
      if(Math.abs(point.x)>size.width*2||Math.abs(point.y)>size.height*2)return;
      if(point.adjust){
        if(grip&&point.id===grip.id){gripFrame=performance.now();grip=point;moveHeld(screen.getCursorScreenPoint())}
        return;
      }
      corner=null;pendingEdge=null;samplePoint=null;grabOrigin={...screen.getCursorScreenPoint(),target,seated,ledge};

      seated=ledge=false;travel=null;target=null;seatX=null;grip=point;lastInput=Date.now();
      contents(avatar).send('walk',{active:false});return;
    }
    if(!grip)return;
    finishGrab(screen.getCursorScreenPoint());
  }
  function finishGrab(cur){
    grip=null;
    samplePoint=null;
    const close=appearance().closeUp;
    const area=screen.getDisplayNearestPoint(cur).workArea;
    const dx=cur.x-area.x,dy=cur.y-area.y;
    if(Math.min(dx,area.width-dx)<90&&Math.min(dy,area.height-dy)<95){
      dock(area,(dy<area.height/2?'t':'b')+(dx<area.width/2?'l':'r'));return;
    }
    let found=null;try{if(!close)found=windows.under(avatar.getNativeWindowHandle(),cur,screen)}catch{}
    const box=close?null:windows.bounds(found||lastExternal,screen);
    const inside=box&&cur.x>=box.x&&cur.x<box.x+box.width&&cur.y>=box.y-42&&cur.y<box.y+box.height;
    ledge=!!inside&&!appearance().closeUp&&cur.y-box.y<=52;
    target=ledge?(found||lastExternal):null;
    seated=ledge&&cur.y-box.y<50?'sit':false;
    if(!appearance().closeUp&&grabOrigin&&!ledge&&Math.abs(cur.y-grabOrigin.y)<32){
      target=grabOrigin.target;seated=grabOrigin.seated;ledge=grabOrigin.ledge;
    }
    const surface=windows.bounds(target,screen);
    const from=avatar.getBounds();
    syncView();
    const destination=surface?attached(surface,from.x):position(area,from.x);
    syncView();
    const dist=Math.hypot(destination.x-from.x,destination.y-from.y);
    if(dist<=3){positionWindow(avatar,destination.x,destination.y);return}
    const jump=!!surface||!!grabOrigin?.target;
    const plan=jump?travelClock.plan(destination.x-from.x,destination.y-from.y,appearance().scale/100,true,state.girl,slots.info(state.girl).animations?.parameters?.gait):
      {settle:true,landing:true,duration:Math.min(620,260+dist*.67)};
    travel={from,point:destination,plan,start:null,jump,duration:plan.duration};
    contents(avatar)?.send('walk',{active:true,plan});
  }
  ipcMain.on('frame', (event, stamp) => {
    if (event.sender !== contents(avatar) || !travel || !Number.isFinite(stamp)) return;
    travel.start ??= stamp;
    const t = Math.min(1, Math.max(0, (stamp - travel.start) / travel.duration));
    const sample=travelClock.sample(travel.plan,stamp-travel.start);
    const eased=sample.progress;
    const { from, point, jump } = travel;
    const x = Math.round(from.x + (point.x - from.x) * eased);
    const y = Math.round(from.y + (point.y - from.y) * eased - (jump ? sample.air * 46 : 0));
    if (travel.x !== x || travel.y !== y) positionWindow(avatar,x,y);
    Object.assign(travel, { x, y });
    if (t === 1) { travel = null; avatar.webContents.send('walk', { active: false }); }
  });
  const runTask=smoke?async()=>null:require('./tasks.cjs').createTasks(userDir,settings,message=>{
    if(avatar.isVisible())say(message);
  },()=>contents(panel)?panel:avatar);
  ipcMain.handle('chat', async (event, input) => {
    if(event.sender!==contents(panel))throw Error('Доступно из окна разговора.');
    const text = String(input).trim().slice(0, 4000);
    if (!text) return '';
    petId++;lastInput = Date.now(); unansweredSince = 0;missed=0;nextInitiative=Date.now()+360000;
    const actor = state.girl;
    const conversation = life.dialogue.inbound(actor,'desktop',text);
    if (/(?:^|[\s,.!?])(?:я\s+)?(?:иду\s+спать|спать\s+иду|ложусь\s+спать|пойду\s+спать)(?=$|[\s,.!?])/iu.test(text)) {
      state.quietUntil = Date.now() + 8 * 3600000;
      prefs();
    } else if (state.quietUntil) { state.quietUntil = 0; prefs(); }
    if(/^(?:что (?:сейчас )?играет|что за (?:песня|музыка|трек)|какая (?:песня|музыка) (?:сейчас )?играет|what.s playing|what song is this)[?.! ]*$/iu.test(text))return whatsPlaying();
    if(/^(?:покажи (?:свою |последнюю )?заметку|что ты написала в блокноте)[?.!]?$/iu.test(text)){
      const note=life.latest(actor)||'В блокноте пока пусто.';
      say(note);return note;
    }
    if(/^(?:включи|поставь|давай послушаем) (?:свою любимую (?:песню|музыку)|свой любимый трек|твою любимую песню|твой любимый трек)[.!]?$/iu.test(text)){
      return chooseTrack(actor,life.recentTrack(actor));
    }
    const onto=text.match(/(?:^|\s)(повисни|ухватись|сядь|присядь|садись|встань|прыгни|запрыгни|sit|stand).*?(?:окн[оае]|window)/iu);
    if(onto&&!/^не /i.test(text)){
      const verb=onto[1].toLowerCase();
      action(null,'pin',/повисни|ухватись/.test(verb)?'hang':/сядь|садись|sit/.test(verb)?'sit':'stand');return '✓';
    }
    if(/(?:прыг|спустись|вернись|перейди|иди|слезь|jump|return).{0,45}(?:рабочий стол|на стол|desktop)/iu.test(text)&&!/^не /i.test(text)){
      target=null;moveTo(position(display().workArea,avatar.getBounds().x),true);return '✓';
    }
    if(/^(?:подойди ближе|приблизься|отойди подальше|отдались|come closer|step back)/iu.test(text)){
      changeView(/ближе|приблизься|closer/iu.test(text));return '✓';
    }
    const directions = [...text.matchAll(/(?:^|[\s,])(?:в\s*|на\s*)(право|лево)(?=$|[\s.,!?])/gi)].map(m => m[1].toLowerCase());
    if (new Set(directions).size === 1 && /(?:отойди|отходи|подвинься|переместись|иди)/i.test(text) && !/(?:^|\s)не\s/i.test(text)) {
      const side = directions[0] === 'право' ? 'right' : 'left';
      const edge = /максимально|до упора|кра[йяю]/i.test(text);
      move(edge ? side : 'step_' + side);
      const line=state.language==='en'?'Okay.':edge?'Иду к краю.':'Подвигаюсь.';say(line);return line;
    }
    let result;
    pendingChat++;
    try{
      const task=await runTask(text,titles[actor],tools);
      if(task){if(state.girl===actor)say(task);return task}
    }finally{pendingChat--}
    try { result = await tools.handle(text); } catch { result = 'Проверь путь и доступ к папке.'; }
    if (result) { say(result); return result; }
    const gaming = /(?:играю|поиграю|поиграть|пойду в игру|запущу игру|\b(?:i.m going to play|i.ll play)\b)/iu.test(text) && !/(?:не буду|не хочу)\s+(?:играть|запускать)/iu.test(text);
    if (gaming) {
      state.gameUntil = Date.now() + 90 * 60000;
      prefs();
      life.activity(actor);
    }
    pendingChat++;
    try {
      const sound=currentSound();
      const scene=[
        hobbyActor===actor?({character_1:'Сейчас читаешь книгу.',character_3:'Украшаешь капкейк ягодой.',character_2:'Пишешь в блокноте.',character_4:'Подбираешь мотив на клавишах.'})[actor]:'',
        sound?.level&&/музык|трек|танц|слуша|мелоди|песн|music|song|danc/iu.test(text)?
          'Уровень звука '+['','тихий','средний','высокий'][sound.level]+(sound.tempo?', пульс примерно '+sound.tempo+' BPM':' без уверенного ритма')+'. Не угадывай название или жанр по громкости.':''
      ].filter(Boolean).join(' ');
      const reply = await life.ask(actor, text, 'desktop', false, partial => {
        if (state.girl === actor && life.dialogue.current(conversation)) bubble('speech-progress', partial);
      }, (mood,tagged) => {if(life.dialogue.current(conversation)){emotion(actor,mood); if(smoke) lastTagged=tagged;}}, 
      scene+' '+(/на экране|что открыто|чем я занят|что я делаю|что ты видишь|what am i doing|on my screen/iu.test(text)?attention.cue(activity(true)):''));
      if (state.girl === actor && life.dialogue.current(conversation)) {
        say(reply);
        if (!gaming) life.dialogue.delivered(conversation,actor,'desktop',text,reply);
      }
      if (gaming) setTimeout(() => {
        if (Date.now() < (state.gameUntil || 0) && !menuOpen) avatar.hide();
      }, 5000).unref();
      return reply;
    } catch (error) {
      if (state.girl === actor && life.dialogue.current(conversation)) { contents(balloon)?.send('speech-cancel'); contents(avatar)?.send('speech-cancel'); }
      throw error;
    } finally { pendingChat--; }
  });
  await avatar.loadFile(path.join(__dirname, 'index.html'), { query: { mode: 'avatar' } });
  await contents(avatar).executeJavaScript('ready.then(()=>true)');
  avatar.showInactive();
  balloon = new BrowserWindow(base({ width:350,height:186,show:false,frame:false,transparent:true,backgroundColor:'#00000000',
    focusable:false,skipTaskbar:true,alwaysOnTop:true,resizable:false,hasShadow:false }));
  overlay(balloon);
  await balloon.loadFile(path.join(__dirname,'index.html'), { query:{ mode:'speech' } });
  const pixels=Buffer.alloc(16*16*4);
  for(let y=0;y<16;y++)for(let x=0;x<16;x++)if(Math.hypot(x-7.5,y-7.5)<6.5)pixels.set([225,168,178,255],(y*16+x)*4);
  tray=new Tray(nativeImage.createFromBitmap(pixels,{width:16,height:16}));
  tray.setToolTip('Desktop Companion 3D');
  tray.on('click',()=>action(null,'settings'));
  refreshTray();
  if(smoke){
    await action(null,'settings');
    await contents(settingsWindow).executeJavaScript("new Promise((resolve,reject)=>{let n=0;const id=setInterval(()=>{if(document.querySelector('#slot').options.length===4){clearInterval(id);resolve(true)}else if(++n>150){clearInterval(id);reject(Error('Settings did not initialize'))}},25)})");
    const edited=await contents(settingsWindow).executeJavaScript("companion.renameSlot('character_2','QA Preview')");
    if(edited[1].label!=='QA Preview'||titles.character_2!=='QA Preview')throw Error('Rename did not update settings');
    if(process.env.COMPANION_TEST_LIBRARY){
      const chosen=await contents(settingsWindow).executeJavaScript("companion.choosePreset('character_1','studio-guide')");
      if(chosen[0].preset!=='studio-guide'||chosen[0].persona!=='Test Companion'||!chosen[0].model||!chosen[0].animations)throw Error('Preset selection failed');
    }
    const translations=await contents(settingsWindow).executeJavaScript("(()=>{const language=document.querySelector('#language'),button=document.querySelector('#renameSlot');const text=()=>button.textContent;language.value='en';language.dispatchEvent(new Event('change'));const en=text();language.value='ru';language.dispatchEvent(new Event('change'));return [en,text()]})()");
    if(translations.join('|')!=='Rename|Переименовать')throw Error('Language switch failed');
    let props=null;
    if(process.env.COMPANION_TEST_PACK){
      props=await contents(avatar).executeJavaScript('ready.then(async()=>{stage.practice(3);await new Promise(r=>setTimeout(r,1050));const shown=stage.metrics().propVisible,clipDuring=stage.metrics().clip;stage.practice(0);await new Promise(r=>setTimeout(r,1100));return {shown,clipDuring,hidden:stage.metrics().propVisible===false}})');
    }
    const result=await contents(avatar).executeJavaScript('ready.then(()=>({slot:state.girl,slots:Object.keys(data.catalog),ready:!!loaded,stage:loaded?stage.metrics():null,error:window.slotError,warnings:stage.warnings(),renamed:data.titles.character_2,practice:stage.busy()}))');
    result.props=props;
    fs.writeFileSync(path.join(userDir,"smoke.json"),JSON.stringify(result));if(!result.ready)throw Error(JSON.stringify(result));console.log(JSON.stringify(result));
    app.exit(result.ready&&result.slots.length===4?0:1);
    return;
  }
  const loadedModel=await contents(avatar).executeJavaScript('ready.then(()=>!!loaded)');
  save(path.join(userDir,'v2-status.json'),{started:new Date().toISOString(),actor:state.girl,loadedModel,bounds:avatar.getBounds(),visible:avatar.isVisible(),telegram:state.telegram,autonomy:state.autonomy,configured:!!settings.connection.secret});
  fs.mkdirSync(path.join(shared,'data'),{recursive:true});
  createTelegram(shared, life, () => state.telegram, () => ({
    writing: active=>contents(avatar)?.send('writing',active),
    away: Date.now() >= (state.gameUntil || 0) && Date.now() >= (state.quietUntil || 0) && (powerMonitor.getSystemIdleTime() >= 1200 || state.girl==='character_1' && unansweredSince > 0 && Date.now() - unansweredSince >= 2700000 && powerMonitor.getSystemIdleTime() >= 240),
    busy: Date.now() < busyUntil,
    quiet: focusedFullscreen()||!state.autonomy || Date.now() < (state.quietUntil || 0) || Date.now() < (state.gameUntil || 0)
      || new Date().getHours() < 7,
    reset: () => { unansweredSince = 0;missed=0;nextInitiative=Date.now()+420000; }
  }));
  function focusedFullscreen(){
    const hwnd=windows.capture();
    const box=windows.bounds(hwnd,screen);
    if(!box||windows.isDesktop(hwnd))return false;
    const b=screen.getDisplayMatching(box).bounds;
    return box.x<=b.x&&box.y<=b.y&&box.x+box.width>=b.x+b.width&&box.y+box.height>=b.y+b.height;
  }
  const maySpeak = actor => !focusedFullscreen()&& !grip&&!settingsWindow?.isVisible()&&Date.now()-lastSpontaneous>120000&&state.autonomy && state.girl === actor && slots.info(actor).persona && slots.info(actor).persona.initiative?.toLowerCase()!=='never' && !(panel?.isVisible()&&composing) && !menuOpen && !travel && !thinking
    && !pendingChat && !balloon?.isVisible() && Date.now() >= (state.quietUntil || 0)
    && Date.now() >= (state.gameUntil || 0) && powerMonitor.getSystemIdleTime() < 120
    && new Date().getHours() >= 7;
  setInterval(() => {
    void life.continueDialogue('desktop',maySpeak,(reply,actor) => { lastSpontaneous=Date.now();nextInitiative=Date.now()+720000;unansweredSince||=Date.now();missed++;emotion(actor,life.mood(actor)); say(reply); return true; }).catch(() => {});
  }, 3000).unref();
  let previousForeground, nextFocusCheck=0;
  screen.on('display-metrics-changed',()=>{
    if(corner&&contents(avatar))dock(display().workArea,corner);
    else if(!target&&!grip&&contents(avatar))moveTo(position(display().workArea,avatar.getBounds().x),true);
  });
  let releasedAt=0;
  function followWindows(){
    if(!contents(avatar))return;
    try{pollWindows()}catch(error){
      motionError('follow',error);
      if(grip)cancelGrab();
      else target=null;
    }finally{setTimeout(followWindows,target||menuOpen||grip?7:48).unref()}
  }
  function pollWindows(){
    const now=performance.now();
    if(now>=nextFocusCheck){
      nextFocusCheck=now+85;
      const active=windows.activeId();
      if(active!==previousForeground){
        previousForeground=active;
        const external=windows.capture();
        if(external){lastExternal=external;raiseStack()}
      }
    }
    if(grip&&contents(avatar)){
      const cur=screen.getCursorScreenPoint();
      if(windows.leftDown())releasedAt=0;
      else if(!releasedAt)releasedAt=now;
      if(releasedAt&&now-releasedAt>90){
        contents(avatar).send('cancel-grip');
        finishGrab(cur);releasedAt=0;
      }else if(performance.now()-gripFrame>32)moveHeld(cur);
    }
    if(menuOpen&&contents(avatar)){
      const pressed=windows.pressed();
      if(pressed&&!menuPressed){
        const p=screen.getCursorScreenPoint(),b=avatar.getBounds();
        contents(avatar).send('outside',{x:p.x-b.x,y:p.y-b.y});
      }
      menuPressed=pressed;
    }
    syncTarget();
    if(!grip)releasedAt=0;
  }
  function syncTarget(){
    if(target&&contents(avatar)){
      const box=windows.bounds(target,screen),old=avatar.getBounds();
      if(!box){
        pendingEdge=null;target=null;seatX=null;
        moveTo(position(display().workArea,old.x),true);
      }else{
        const margin=Math.min(inset(),box.width/2),start=box.x+margin-260;
        const span=box.width-2*margin;
        seatX??=Math.max(0,Math.min(1,((travel?.point.x??old.x)-start)/Math.max(1,span)));
        followEdge(box,start+seatX*span);
      }
    }
  }
  followWindows();
  // Taking a few steps is independent of the dialogue API and its cooldown.
  let lastMusicChat=0,nextPractice=Date.now()+180000;
  let nextWalk=Date.now()+75000,homeX=null,returning=false;
  setInterval(()=>{
    const now=Date.now();
    if(now<nextWalk||!contents(avatar)||!avatar.isVisible())return;
    if(hobbyActor||!state.autonomy||corner||target||travel||menuOpen||grip||petting||pendingChat||thinking||
       panel?.isVisible()||balloon?.isVisible()||settingsWindow?.isVisible()||
       now-lastInput<45000||now<(state.gameUntil||0)||now<(state.quietUntil||0)||
       life.dialogue.isQuiet()||powerMonitor.getSystemIdleTime()>180||focusedFullscreen())return;
    const area=display().workArea,box=avatar.getBounds(),cur=screen.getCursorScreenPoint();
    const distance=returning?200:Math.round((Math.random()<.52?34+Math.random()*26:97+Math.random()*66)*(appearance().closeUp?.8:1));
    if(homeX===null||Math.abs(box.x-homeX)>distance+15){homeX=box.x;returning=false}
    const direction=box.x+260>area.x+area.width/2?-1:1;
    const dest=position(area,returning?homeX:box.x+distance*direction);
    if(Math.abs(cur.x-dest.x-260)<155&&cur.y>dest.y+12)return;
    if(Math.abs(dest.x-box.x)>24)moveTo(dest);
    returning=!returning;
    nextWalk=now+(returning?45000:110000)+Math.random()*75000;
  },5000).unref();
  setInterval(async () => {
    const now = Date.now(), idle = powerMonitor.getSystemIdleTime(), actor = state.girl;
    if (state.gameUntil && now >= state.gameUntil) { state.gameUntil = 0; prefs(); avatar.showInactive(); }
    if (grip || settingsWindow?.isVisible() || now < (state.gameUntil || 0) || !state.autonomy || life.dialogue.isQuiet() || menuOpen || travel || thinking || pendingChat || now - lastInput < 150000) return;
    if(idle<90)activities.observe(activity(),now);
    if(now>=nextPractice&&idle<150&&!hobbyActor&&!panel?.isVisible()&&!balloon?.isVisible()&&
       !focusedFullscreen()&&avatar.isVisible()&&!currentSound()?.level&&!life.hasMedia()&&
       now>=(state.quietUntil||0)&&new Date().getHours()>=7&&seated!=='lie'&&seated!=='hang'){
      nextPractice=now+420000+Math.random()*360000;
      contents(avatar)?.send('practice',actor);
      return;
    }
    if (idle >= 300) {
      if (now - lastActivity >= 1800000 && now >= (state.quietUntil||0) && new Date().getHours()>=7) {
        lastActivity = now;
        contents(avatar)?.send('practice',actor);
        void life.journal(actor).catch(()=>{});
        
        busyUntil = now + 25000 + Math.random() * 50000;
      }
      return;
    }
    if (now<nextInitiative||idle > 90 || (panel?.isVisible()&&composing) || balloon?.isVisible() || new Date().getHours()<7 || now < (state.quietUntil || 0)) return;
    nextInitiative=now+(missed>=2?90:missed?24:5+Math.random()*4)*60000;
    if(missed>=2&&now-lastSpontaneous<90*60000)return;
    if(!settings.connection?.secret||!maySpeak(actor))return;

    const here=activity();
    if(here==='мессенджер или звонок'||here==='видеоплеер')return;
    activities.observe(here,now);
    const contextual=activities.topic(now);
    const sound=currentSound();
    const musical=sound?.tempo&&now-(lastMusicChat||0)>3600000;
    if(!slots.info(actor).persona||slots.info(actor).persona.initiative?.toLowerCase()==='never')return;
    const receipt={},note=contextual||(musical?'Ты заметила пульс звука примерно '+sound.tempo+' ударов в минуту. Если уместно, спроси про музыку, не выдумывай название.':life.topic(actor,receipt));

    const started = lastInput;
    thinking = true;
    try {
      const reply = await life.ask(actor, [
        'Выбери: ПРОПУСК или одна короткая естественная реплика по конкретному поводу. Не начинай с обычного дежурного вопроса.',
        note
      ].join('\n'), 'desktop', true);
      if (/^\s*пропуск[.!\s]*$/iu.test(reply) || reply.split(/\s+/).length > 19 || reply.includes('\n')) return;
      thinking=false;
      if ((contextual||!musical||currentSound()?.tempo)&&(!contextual||activity()===here)&&maySpeak(actor)&&!life.dialogue.isQuiet()&&lastInput === started && !menuOpen && !(panel?.isVisible()&&composing) && !pendingChat && !balloon?.isVisible() && powerMonitor.getSystemIdleTime() < 120) {emotion(actor,life.mood(actor));say(reply);if(!contextual&&musical)lastMusicChat=Date.now();life.delivered(actor,'desktop',reply,receipt);unansweredSince ||= Date.now();lastSpontaneous=Date.now();missed++;nextInitiative=lastSpontaneous+(missed>=2?90:24)*60000;

      }
    } catch {} finally { thinking = false; }
  }, 35000).unref();
}).catch(error => {
  fs.writeFileSync(path.join(app.getPath('userData'), 'startup-error.log'), error.stack || error.message);
  app.exit(1);
});

