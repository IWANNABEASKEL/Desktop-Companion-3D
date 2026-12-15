
const api = window.companion;
const $ = id => document.getElementById(id);
const mode = new URLSearchParams(location.search).get('mode');
const avatar = mode === 'avatar';
let data, state, current, speechTimer, walking=false;
let lastHit=null,dragSerial=0;
let page = null, down = null, pending = false, analyzer, spectrum, beat = 0, petUntil = 0, speechDuration = 0;
const stage = avatar ? createAvatar($('model')) : null;
const now = () => performance.now()/1000;
const label=(ru,en)=>state.language==='en'?en:ru;
let seated=false,menuOffset=0,limitsMenu={left:0,right:520,top:0,bottom:380},menuSide=0;
let plan=null,walkStart=null, pendingMood=null,loaded=null;
function receiveEmotion({actor,mood,sustained}){
  if(actor!==state.girl)return;
  if(loaded!==actor){pendingMood={actor,mood,sustained};return}
  stage.feel(mood,now(),sustained?0:3.3);
}
async function sprite() {
  const id=state.girl;
  const stamp=id+':'+(state.slotRevisions?.[id]||0);
  if(current===stamp)return;
  current=stamp;
  loaded=null;
  try {
    const input=await api.slotModel(id);
    if(current!==stamp)return;
    if(await stage.select(id,input)&&current===stamp){
      const warning=stage.warnings().join(' · ');
      if(warning){speak(warning);$('sprite').title=warning;}else $('sprite').title=input.bytes?'':label('Пустой слот. Добавь GLB в настройках.','Empty slot. Import a GLB in Settings.');
      loaded=id;
      $('model').animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'none'}],{duration:380,easing:'cubic-bezier(.2,.7,.25,1)'});
      if(pendingMood?.actor===id) receiveEmotion(pendingMood);
      pendingMood=null;
    }
  }
  catch(e) { if (current===stamp) { current=null; speak(label('Не удалось загрузить модель','Model failed to load')+' '+id); } window.slotError=String(e.stack||e); console.error(e); }
}
let driveX=0,driveY=0, pulse=0, low=0, lastOnset=0, tempo=520, musicPhase=0,lastFrame=0;
let systemLevel=0,levelAt=0;
if(avatar){
  api.onPeak(v=>{systemLevel=v;levelAt=performance.now()});
  api.onFavorite(async({url,name})=>{
    try{await playTrack(url);speak(name)}catch{speak('Не удалось включить запись.')}
  });
}
let musicMode=0;
const tastes=new Map();
function musicAffinity(id,bpm,dt,stable){
 const preferred={character_1:85,character_4:112,character_2:136,character_3:154}[id]||110;
 const key='rhythm-v2-'+id+'-'+(state.slotIdentities?.[id]||'empty');
 if(!tastes.has(key)){
   let saved;
   try{saved=JSON.parse(localStorage.getItem(key))}catch{}
   tastes.set(key,{center:Number.isFinite(saved)?Math.max(preferred-24,Math.min(preferred+24,saved)):preferred,ms:0,sum:0});
 }
 const profile=tastes.get(key);
 if(stable){
   profile.ms+=dt;profile.sum+=bpm*dt;
   if(profile.ms>=60000){
     const target=profile.sum/profile.ms;
     profile.center=Math.max(preferred-24,Math.min(preferred+24,profile.center+.045*(target-profile.center)));
     profile.ms=profile.sum=0;
     try{localStorage.setItem(key,String(profile.center))}catch{}
   }
 }
 return .45+.55*Math.exp(-(((bpm-profile.center)/46)**2));
}
let strength=0,confidence=0,previousSpan=0,nextReport=0,reportedActor=null;
function rhythm(time){
  const dt=Math.min(80,time-lastFrame);lastFrame=time;
  let power=0;
  const local=analyzer&&!$('audio').paused;
  if(local||state.systemMusic&&time-levelAt<350){
    if(local){
    analyzer.getByteFrequencyData(spectrum);
    } 
    const bass=local?(spectrum[1]+spectrum[2]+spectrum[3])/765:Math.sqrt(systemLevel);
    let mid=local?0:bass;if(local)for(let i=4;i<32;i++)mid+=spectrum[i]/7140;
    power=.55*bass+.45*mid;
    if(bass>low+.095&&bass>.19&&time-lastOnset>280){
      let span=time-lastOnset;
      if(span>850)span/=2;
      if(span>=300&&span<=850){
        const stable=previousSpan&&Math.abs(span-previousSpan)<.22*previousSpan;
        confidence=Math.min(1,confidence+(stable?.37:.08));
        tempo+=.32*(span-tempo);previousSpan=span;
      }else confidence*=.4;
      lastOnset=time;pulse=1;
      musicPhase+=Math.sin(-musicPhase)*.28;
    }
    low+=(bass-low)*(1-Math.exp(-dt/180));
  }else low=0;
  pulse*=Math.exp(-dt/160);
  beat+=(power-beat)*(1-Math.exp(-dt/105));
  musicPhase+=dt*2*Math.PI/tempo;
  if(time-lastOnset>1100)confidence*=Math.exp(-dt/720);
  strength+=(beat-strength)*(1-Math.exp(-dt/640));
  const affinity=musicAffinity(state.girl,60000/tempo,dt,confidence>.67&&power>.09&&musicMode===0);
  stage.rhythm(musicPhase,pulse,tempo,musicMode===1?0:musicMode===2?1:affinity*Math.min(1,confidence+(local?.16:0)));
  if(time>nextReport&&(local||state.systemMusic)){
    nextReport=time+1100;
    api.levels({local:!!local,level:strength>.47?3:strength>.18?2:strength>.035?1:0,tempo:confidence>.54?Math.round(60000/tempo):0});
  }
}
function animate(time) {
  let route=null;
  if(walking && plan) {
    walkStart??=time;
    route=stage.travel.sample(plan,time-walkStart);
    api.frame(time);
  }
  rhythm(time);
  const held=!!down?.drag;
  stage.interact(false,0,held?false:seated,held,driveX,driveY);
  stage.output((state.appearance?.volume??65)/100);
  stage.draw(time/1000,0,!held&&time<petUntil,beat,route);
  const activeActor=stage.busy()?state.girl:null;
  if(activeActor!==reportedActor){reportedActor=activeActor;api.practiceState(activeActor)}
  if(held&&loaded){
    const [u,v]=stage.jointAt('Neck'),r=$('sprite').getBoundingClientRect();
    const p=Math.min(1,Math.max(0,(time-down.start)/310)),w=p*p*(3-2*p);
    const x=down.x+(r.left+r.width*u-down.x)*w;
    const y=down.y+(r.top+r.height*(v+.009)-down.y)*w;
    if(Number.isFinite(x+y))api.grip({id:down.id,x,y,adjust:true});
  }
  requestAnimationFrame(animate);
}
function closeMenu() {
  
  page = null;
  lastHit=null;
  $('radial').classList.remove('visible');
  $('radial').inert = true;
  api.menu(false);
}
const glyphs={
 'Разговор':'M20 11a8 8 0 0 1-8 8H5l1-3a8 8 0 1 1 14-5ZM8 10h8m-8 4h5',
 'Слоты':'M9 4a3 3 0 1 1 0 6 3 3 0 1 1 0-6ZM3 20v-1a6 6 0 0 1 12 0v1m0-16a3 3 0 0 1 0 6m2 3q4 1 4 7',
 'Погладить':'M12 20 4 12C-2 5 7 0 12 7c5-7 14-2 8 5Z',
 'Движение':'M2 12h20m-5-5 5 5-5 5M7 7l-5 5 5 5',
 'Музыка':'M9 17V6l11-2v11M9 9l11-2M9 17a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0m11-2a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0',
 'Пауза':'M8 5v14m8-14v14',
 'Настройки':'M12 3 20 7v10l-8 4-8-4V7ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 'Влево':'M21 12H3m8-8-8 8 8 8','Вправо':'M3 12h18m-8-8 8 8-8 8',
 'На окно':'M3 5h18v14H3ZM3 9h18','На экран':'M3 4h18v12H3Zm9 12v4m-5 0h10',
 'Telegram':'m3 11 18-7-3 16-6-5-4 3v-5l9-6-7 7',
 'Помощь':'M4 7h16v14H4zM8 7V4h8v3M8 12h8m-8 4h5',
 'Контекст':'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 'Автономия':'M20 12a8 8 0 1 1-8-8v8Zm-4-9v5m-2.5-2.5h5'
};
function slot(text, callback, x, y, center = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'slot' + (center ? ' center' : '');
  button.style.left = x + 'px';
  button.style.top = y + 'px';
  const caption=document.createElement('span');
  caption.textContent=translate(text.replace(' ✓',''),state.language);
  button.append(caption);
  if(text.endsWith(' ✓')||text==='Telegram'||text==='Автономия'||text===label('Контекст','Context')){
    button.setAttribute('aria-pressed',String(text.endsWith(' ✓')));
  }
  if(!center){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',glyphs[text.replace(' ✓','').replace('Context','Контекст')]||'M12 3Q13 11 21 12Q13 13 12 21Q11 13 3 12Q11 11 12 3Z');
    svg.setAttribute('viewBox','0 0 24 24');svg.append(path);button.prepend(svg);
    button.style.setProperty('--dx',(x<260?42:-42)+'px');
    button.style.setProperty('--delay',Math.round(y*.17)+'ms');
  }
  button.onclick = callback;
  if (text === 'Погладить') button.disabled = performance.now() < petUntil;
  return button;
}
function act(name, value) {
  closeMenu();
  return api.action(name, value);
}
async function music() {
  const audio = $('audio');
  if (!audio.paused) { audio.pause(); closeMenu(); return; }
  try {
    const chosen = await act('music');
    if (!chosen) return;
    await playTrack(chosen.url);
    speak(chosen.name);
  } catch { speak('Этот файл не удалось воспроизвести.'); }
}
async function playTrack(url) {
  const player = $('audio');
  if (!analyzer) {
    const context = new AudioContext();
    analyzer = context.createAnalyser();
    analyzer.fftSize = 256;
    spectrum = new Uint8Array(analyzer.frequencyBinCount);
    context.createMediaElementSource(player).connect(analyzer).connect(context.destination);
  }
  await analyzer.context.resume();
  player.volume=(state.appearance?.volume??65)/100;
  strength=beat=confidence=previousSpan=lastOnset=low=pulse=0;tempo=520;
  player.src = url;
  await player.play();
}
window.testTrack = async url => {
  await ready;
  await playTrack(url);
  const deadline = performance.now() + 1500;
  let energy = 0;
  while (energy === 0 && performance.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 40));
    analyzer.getByteFrequencyData(spectrum);
    energy = Math.max(...spectrum);
  }
  $('audio').pause();
  return energy > 0;
};
function radial(next) {
  const previousPage=page;
  page = next;
  const entries = {
    main: [['Разговор', () => act('chat')], ['Слоты', () => radial('girls')], ['Погладить', () => act('pet')], ['Движение', () => radial('move')], ['Музыка',()=>radial('music')], ['Настройки', () => radial('settings')],[state.appearance?.closeUp?label('В рост','Full body'):label('Ближе','Closer'),()=>act('zoom')],[label('Помощь','Assistant'),()=>radial('tasks')]],
    tasks:[[label('Задача','Task'),()=>act('compose','agent')],[label('Напомни','Remind'),()=>act('compose','remind')],[label('Код','Code'),()=>act('compose','code')],[label('Правка','Edit'),()=>act('compose','edit')],[label('Список','List'),()=>act('compose','list')]],
    music:[[$('audio').paused?label('Мой файл','Local file'):'Пауза',music],
      [label('Звук ПК','PC audio')+(state.systemMusic?' ✓':''),()=>api.action('system-music')],
      [label('Что играет?','Playing?'),()=>act('now-playing')],
      [label(['Авто','Слушать','Танец'][musicMode],['Auto','Listen','Dance'][musicMode]),()=>{musicMode=(musicMode+1)%3;radial('music')}],
      ...data.tracks[state.girl].map((name,i)=>[name,()=>act('favorite',i)])],
    girls: Object.keys(data.catalog).map(girl => [data.titles[girl], () => { closeMenu(); void api.select(girl, state.outfits[girl]); }]),
    move: [['Влево', () => act('walk', 'step_left')], ['Вправо', () => act('walk', 'step_right')], ['На окно', () => radial('window')], ['На экран', () => radial('screens')]],
    window:[[label('Встать','Stand'),()=>act('pin','stand')],[label('Сесть','Sit'),()=>act('pin','sit')],[label('Внутрь','Inside'),()=>act('pin','inside')],[label('Повиснуть','Hang'),()=>act('pin','hang')]],
    screens: data.displays.map(display => [display.label, () => act('desktop', display.id)]),
    settings: [['Настройки', () => act('settings')], [state.autonomy ? 'Автономия ✓' : 'Автономия', () => api.action('life')], [state.telegram ? 'Telegram ✓' : 'Telegram', () => api.action('telegram')],[label('Контекст','Context')+(state.context===false?'':' ✓'),()=>api.action('context')],[label('Имя слота','Slot name'),()=>act('rename-slot')]]
  }[next];
  const menu = $('radial');
  const switching=previousPage&&previousPage!==next&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(switching){
    for(const b of [...menu.children]){
      if(b.inert){b.remove();continue}
      const start=getComputedStyle(b);
      const from={opacity:start.opacity,transform:start.transform};
      b.inert=true;b.classList.add('departing');
      const dx=parseFloat(b.style.left)<260?14:-14;
      const exit=b.animate([from,{opacity:0,transform:'translateX('+dx+'px) scale(.94)'}],
        {duration:155,easing:'cubic-bezier(.34,0,.66,1)',fill:'forwards'});
      exit.finished.then(()=>b.remove(),()=>b.remove());
    }
  }else menu.replaceChildren();
  menu.style.translate='0 '+menuOffset+'px';
  const scale=(state.appearance?.scale??100)/100;
  const close=state.appearance?.closeUp;
  const radius=Math.min(192,Math.round(62+scale*(close?89:47)));
  const cy=Math.min(250,Math.round(380-150*scale));
  if(next!=='main') entries.push(['← Назад',()=>radial(next==='window'||next==='screens'||next==='corners'?'move':'main')]);
  const {left,right,top,bottom}=limitsMenu;
  menuSide=left>260-radius-62?1:right<260+radius+62?-1:0;
  const rows=menuSide?entries.length:Math.ceil(entries.length/2);
  const step=menuSide?46:Math.min(54,264/Math.max(1,rows-1));
  const half=(rows-1)*step/2+25;
  menuOffset=Math.max(Math.max(0,top)+half,Math.min(Math.min(736,bottom)-half,cy))-cy;
  menu.style.translate='0 '+menuOffset+'px';
  entries.forEach(([title,callback],index)=>{
    const col=index%2;
    const row=(menuSide?index:Math.floor(index/2))-(rows-1)/2;
    const x=260+(menuSide||(col?1:-1))*radius;
    const y=cy+row*step;
    const back=title==='← Назад';
    const b=slot(title,callback,x,y,back);
    if(back)b.classList.add('back');
    if(next==='corners'&&!back){b.querySelector('svg')?.remove();b.style.fontSize='11px';}
    b.style.setProperty('--delay',((switching?102:0)+Math.floor(index/2)*22)+'ms');
    if(previousPage===next)b.style.animation='none';
    if(next==='music'&&index>=4&&!back){
      b.classList.add('track');b.title=title;
      b.querySelector('span').textContent=title.split(' — ')[0];
    }
    if(next==='settings'&&index===2){
      b.title=label('Личные сообщения только от Character 1','Private messages from character_1 only');
      b.querySelector('span').textContent=label('TG · Character 1','TG · character_1');
    }
    if(next==='music'&&index===1)b.setAttribute('aria-pressed',String(!!state.systemMusic));
    menu.append(b);
  });
  lastHit=null;
  menu.classList.add('visible');
  menu.inert = false;
  api.menu(true);
}
let reveal=0,queue=[],due=0,frameId=0;
function tickGlyphs(t){
  if(reveal>=queue.length){frameId=0;resumeSpeechTimer();return}
  for(let n=0;n<4&&t>=due&&reveal<queue.length;n++){
    const node=queue[reveal++],c=node.textContent;
    node.style.visibility='visible';
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      node.animate([{opacity:0,color:'#f5d8ff'},{opacity:1,color:'#fff'}],{duration:115});
    if(/[\p{L}!?….,:;]/u.test(c))api.articulate(c);
    due=Math.max(t-18,due||t)+(/[.!?…]/.test(c)?78:/[,—]/.test(c)?40:queue.length>150?10:16);
  }
  frameId=requestAnimationFrame(tickGlyphs);
}
const speech=$('speech'), line=$('line'), more=$('more');
let limits={width:420,height:340}, source='', flowing=false, shown=0, closing, cursor=0;
const segments=new Intl.Segmenter(undefined,{granularity:'grapheme'});
function hideLine(){
  
  cancelAnimationFrame(frameId);frameId=0;queue=[];reveal=0;
  clearTimeout(speechTimer);clearTimeout(closing);
  speech.classList.add('out');
  closing=setTimeout(()=>{
    speech.hidden=true;source='';line.replaceChildren();api.hideSpeech();
  },185);
}
function resumeSpeechTimer(){
  clearTimeout(speechTimer);
  if(flowing||speech.matches(':hover')||speech.hidden||speech.classList.contains('out'))return;
  if(reveal>=queue.length)speechTimer=setTimeout(advance,speechDuration);
}
function advance(){
  if(!more.hidden){cursor+=shown;paint(true)}
  else if(!flowing)hideLine();
}
function paint(fresh=false){
  clearTimeout(speechTimer);clearTimeout(closing);
  const text=source.slice(cursor);
  const width=Math.min(limits.width,flowing||!fresh&&shown?(fresh?382:Math.max(180,parseFloat(speech.style.width)+20||382)):Math.max(175,Math.min(422,Math.round(128+Math.sqrt(source.length)*27))));
  const was=speech.hidden?'':line.textContent;
  speech.hidden=false;
  speech.classList.remove('out');
  speech.style.width=(width-20)+'px';
  const measure=speech.cloneNode(false);
  measure.className='measuring';measure.removeAttribute('aria-live');
  document.body.append(measure);
  const fits=str=>{measure.textContent=str;return measure.offsetHeight+36<=limits.height};
  let chunk=text;
  if(!fits(text)){
    let l=1,r=text.length;
    while(l<r){
      const k=Math.ceil((l+r)/2);
      if(fits(text.slice(0,k)+'\n…'))l=k;else r=k-1;
    }
    const cut=text.slice(0,l).search(/\s\S*$/u);
    if(cut>l*.65)l=cut+1;
    else if(/[\uD800-\uDBFF]/.test(text[l-1]))l--;
    chunk=text.slice(0,Math.max(1,l));
  }
  measure.remove();
  shown=chunk.length;
  more.hidden=shown===text.length;
  more.textContent='•••   '+label('Дальше','Next')+'  →';
  const keep=!fresh && was && chunk.startsWith(was) ? was.length:0;
  if(!keep){line.replaceChildren();queue=[];reveal=0;due=0;}
  const chars=Array.from(segments.segment(chunk.slice(keep)),s=>s.segment);
  for(const c of chars){
    const s=document.createElement('span');s.textContent=c;s.style.visibility='hidden';line.append(s);queue.push(s);
  }
  if(!frameId)frameId=requestAnimationFrame(tickGlyphs);
  speechDuration=Math.min(28000,3400+chunk.length*38);
  api.fit({width,height:speech.offsetHeight+36});
  resumeSpeechTimer();
}
function speak(text,partial=false){
  if(avatar){api.notify(text);return}
  if(!text)return;
  const fresh=!flowing||!text.startsWith(source);
  if(fresh)cursor=0;
  source=text;flowing=partial;
  paint(fresh);
}
function resizeInput(){
  const el=$('message');
  el.style.height='36px';
  el.style.height=Math.min(216,el.scrollHeight)+'px';

  api.fit({height:el.form.offsetHeight+25,composing:!!el.value.trim()});
}
let dismissing = false;
function dismissChat() {
  if (dismissing) return;
  dismissing = true;
  const chat = $('chat');
  chat.classList.add('leaving');
  chat.inert = true;
  const form=chat.querySelector('form');
  const exit=form.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(6px) scale(.965)'}],{duration:190,easing:'cubic-bezier(.35,0,.7,.45)',fill:'forwards'});
  exit.finished.then(()=>window.close()).catch(()=>window.close());
}
async function send(event) {
  event.preventDefault();
  const text = $('message').value.trim();
  if (!text || pending) return;
  pending = true;
  $('chat-error').hidden = true;
  $('send').disabled = true;
  $('message').value = '';
  $('message').placeholder = label('Слушаю…','Listening…');resizeInput();
  try {
    const reply = await api.chat(text);
    if (typeof reply !== 'string' || !reply.trim()) throw Error('Модель вернула пустой ответ');
    $('message').placeholder = translate('Написать сообщение…',state.language);
  } catch (error) {
    const message = String(error.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
    $('chat-error').textContent = message;
    $('chat-error').hidden = false;
    if(!$('message').value)$('message').value=text;
    $('message').placeholder = label('Повтори отправку…','Try again…');
  } finally {
    pending = false;
    resizeInput();
    $('send').disabled = false;
    $('message').focus();
  }
}
if (mode === 'speech') {
  const speech = $('speech');
  document.body.classList.add('speech-window');
  document.body.append(speech);
  speech.onmouseenter = () => clearTimeout(speechTimer);
  speech.onmouseleave = resumeSpeechTimer;
  speech.onclick=advance;
  api.onLimits(size=>{limits=size;});
  api.onSpeech(text=>speak(text));
  api.onSpeechProgress(text=>speak(text,true));
  api.onSpeechCancel(()=>{flowing=false;hideLine()});
}
if (mode === 'chat') {
  const chat = $('chat');
  $('message').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      event.currentTarget.form.requestSubmit();
    }
  });
  chat.dataset.side = new URLSearchParams(location.search).get('side') || 'left';
  api.onCompose(prefix=>{
    const field=$('message');
    if(!field.value.trim())field.value=prefix;
    resizeInput();field.focus();field.setSelectionRange(field.value.length,field.value.length);
  });
  api.onChatSide(side => { chat.dataset.side = side; });
  api.onChatShow(() => {  chat.classList.add('entered'); $('message').focus(); });
}
const ready = api.initial().then(async initial => {
  if (mode === 'speech') {state=initial.state;api.onState(s=>state=s);return;}
  data = initial;
  state = initial.state;
  localize(state.language);
  const resizeSprite=()=>applySize(state);
  function applySize(s){
    const el=$('sprite'),scale=(s.appearance?.scale??100)/100;
    if(avatar){
      const density=Math.min(4,Math.max(1.5,Math.ceil((s.appearance?.closeUp?1.85:1)*scale*devicePixelRatio*1.06*4)/4));
      if($('model').width!==Math.round(246*density))stage.resize(Math.round(246*density),Math.round(309*density));
    }
    el.style.transformOrigin='top center';
    el.style.transform='translateY('+((1-scale)*309)+'px) scale('+(scale*(s.appearance?.closeUp?1.85:1))+')';
  }
  resizeSprite();
  if(avatar){
    const onDpi=()=>{
      resizeSprite();
      matchMedia('(resolution: '+devicePixelRatio+'dppx)').addEventListener('change',onDpi,{once:true});
    };
    onDpi();
  }
  if(avatar)api.onGlyph(c=>{
    stage.glyph(c,now());
    if(state.appearance?.voice&&/\p{L}/u.test(c))playDialogueSounds(c,state.girl,state.appearance.volume??65);
  });
  api.onState(next => {
    localize(next.language);
    applySize(next);
    state = next;
    Object.assign(data.titles,next.titles||{});
    if (avatar) {
      $('audio').volume=(state.appearance?.volume??65)/100;
      void sprite();
      if (page) radial(page);
    } else $('actor').textContent = translate(data.titles[state.girl],state.language);
  });
  if (!avatar) {
    localize(initial.state.language);
    $('chat').hidden = false;
    $('message').oninput=resizeInput;resizeInput();
    $('close').onclick = () => dismissChat();
    api.onFocus(() => {$('message').focus()});
    document.querySelector('form').onsubmit = send;
    document.addEventListener('keydown', event => { if (event.key === 'Escape') dismissChat(); });
    $('actor').textContent = translate(data.titles[state.girl],state.language);
    return;
  }
  $('desktop').hidden = false;
  const el = $('sprite');
  let lastX,lastY,lastSample=0;
  const buttonAt=(x,y)=>!!document.elementFromPoint(x,y)?.closest('#radial button');
  api.onOutside(({x,y})=>{if(page&&!buttonAt(x,y))closeMenu()});
  api.onDismiss(()=>{if(page)closeMenu()});
  api.onDrive(({x,y})=>{driveX=x;driveY=y});

  const modelLayer = document.getElementById('body');
  let lastClip = null;
  api.onLook(({clipY, x,y,sit,top,bottom,left,right})=>{
    const prev=limitsMenu;limitsMenu={left,right,top,bottom};
    if(page&&(prev.left!==left||prev.top!==top||prev.bottom!==bottom||prev.right!==right))radial(page);
    seated = sit;
    if (clipY !== lastClip) {
      lastClip = clipY;
      lastHit = null;
      const bottomInset = clipY == null ? -innerHeight : modelLayer.offsetTop + modelLayer.offsetHeight - clipY;
      modelLayer.style.transition = clipY == null ? 'clip-path 280ms ease-in' : 'none';
      modelLayer.style.clipPath = 'inset(-1000px -1000px ' + bottomInset + 'px -1000px)';
    }
    const rect=el.getBoundingClientRect();
    const bound=v=>Math.max(-1,Math.min(1,v));
    stage.pointer(bound((x-rect.left-rect.width*.5)/320),bound((rect.top+rect.height*.12-y)/260),now());
    if(down){lastHit=null;return}
    if(!page&&x===lastX&&y===lastY&&performance.now()-lastSample<76&&lastHit!==null)return;
    lastX=x;lastY=y;lastSample=performance.now();
    const hit=page?buttonAt(x,y):(clipY == null || y < clipY) && stage.hit((x-rect.left)/rect.width,(y-rect.top)/rect.height);
    if(lastHit!==hit){api.hit(hit);lastHit=hit}
  });
  el.onpointerdown = event => {
    event.preventDefault();
    if (event.button === 0) {
      const r=el.getBoundingClientRect(),x=(event.clientX-r.left)/r.width,y=(event.clientY-r.top)/r.height;
      if(page)return;
      down={id:++dragSerial,pointer:event.pointerId,x:event.clientX,y:event.clientY,pet:false,head:stage.headAt(x,y)};
      if(!loaded){down=null;return}
      try{el.setPointerCapture(event.pointerId)}catch{down=null}
    }
  };
  el.onpointermove = event => {
    if(down?.pet){
      const r=el.getBoundingClientRect();
      if(stage.headAt((event.clientX-r.left)/r.width,(event.clientY-r.top)/r.height))
        petUntil=Math.max(petUntil,performance.now()+630);
    }
    if(down&&!down.drag&&!down.pet&&Math.hypot(event.clientX-down.x,event.clientY-down.y)>9){
      if(down.head&&!event.shiftKey&&Math.abs(event.clientY-down.y)<7){down.pet=true;void api.action('pet')}
      else {down.drag=true;down.start=performance.now();petUntil=0;api.grip({id:down.id,x:down.x,y:down.y})}
    }
  };
  function release(click){
    if(down?.drag)api.grip(null);
    else if(click&&down&&!down.pet)void api.action('chat');
    down=null;driveX=driveY=0;
  }
  api.onCancelGrip(()=>{
    const pointer=down?.pointer;
    down=null;lastHit=null;driveX=driveY=0;
    if(pointer!==undefined&&el.hasPointerCapture(pointer))el.releasePointerCapture(pointer);
  });
  el.onpointerup=()=>release(true);
  el.onlostpointercapture=el.onpointercancel=()=>release(false);
  el.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') void api.action('chat'); };
  $('desktop').oncontextmenu = event => { event.preventDefault(); if (page) closeMenu(); else radial('main'); };
  window.addEventListener('blur',()=>{if(page)closeMenu()});
  document.addEventListener('pointerdown',e=>{
    if(page&&!e.target.closest('#radial button')){e.stopPropagation();closeMenu()}
  },true);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && page) closeMenu(); });
  let partial='';
  api.onSpeechProgress(text=>{
    stage.speak(text,now(),partial.length>0&&text.startsWith(partial));
    partial=text;
  });
  api.onSpeech(text=>{
    stage.speak(text,now(),partial.length>0&&text.startsWith(partial));
    partial='';
  });
  api.onSpeechCancel(()=>{partial='';stage.speak('',now())});
  api.onEmotion(receiveEmotion);
  api.onPractice(actor=>{if(actor===state.girl&&!down&&!walking&&!page&&$('audio').paused)stage.practice(35)});
  api.onWriting(active=>stage.writing(active));
  api.onPet(() => {
    petUntil = performance.now() + 1050;
    if (page) radial(page);
    setTimeout(() => { if (page) radial(page); }, 1050);
  });
  api.onWalk(({active,plan:next})=>{
    walking=active;
    plan=next;walkStart=null;
  });
  for (const event of ['playing', 'pause', 'waiting', 'ended', 'error']) {
    $('audio').addEventListener(event, () => {
      const active = event === 'playing';
      api.media(active);
      $('body').classList.toggle('music', active);
    });
  }
  pendingMood={actor:state.girl,mood:data.mood,sustained:true};
  await sprite();
  animate(performance.now());
});
if (mode === "chat") window.companionChatReady = ready;
