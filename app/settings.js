const $=id=>document.getElementById(id);
let config;
const ui=(ru,en)=>$('language').value==='en'?en:ru;
function renderLanguage(){
 const language=$('language').value;
 localize(language);
 document.title=ui('Настройки Companion','Companion settings');
 $('key').placeholder=config.connection.hasKey?ui('Ключ сохранён','Key saved'):ui('Вставь ключ','Enter key');
 $('volLabel').textContent=ui('Громкость','Volume');
 if($('preset').options.length)$('preset').options[0].textContent=ui('Локальный импорт','Local imports');
}
function refresh(){ $('percent').textContent=$('scale').value+'%'; }
async function init(){
 config=await companion.settings();
 $('language').value=config.language || 'ru';
 renderLanguage();
 let list=config.slots;
 $('preset').add(new Option(ui('Локальный импорт','Local imports'),''));
 for(const name of config.presets)$('preset').add(new Option(name,name));
 for(const slot of list)$('slot').add(new Option(slot.label,slot.id));
 $('slot').value=config.girl;
 function showSlot(){
   for(const option of $('slot').options)option.textContent=list.find(s=>s.id===option.value).label;
   const slot=list.find(s=>s.id===$('slot').value);
   $('slotName').value=slot.label;
   $('preset').value=slot.preset||'';
   $('slotInfo').textContent=[slot.model?'GLB ✓':ui('Пустой слот','Empty slot'),slot.animations?ui('Анимации ✓','Animations ✓'):ui('Без пакета анимаций','No animation pack'),slot.persona||ui('Без характера','No persona'),...Object.values(slot.errors||{})].join(' · ');
 }
 function focusName(id){$('slot').value=id;showSlot();$('slotName').focus();$('slotName').select();}
 const rename=new URLSearchParams(location.search).get('rename');
 if(rename)focusName(rename);
 companion.onSlotName(focusName);
 $('slot').onchange=showSlot;
 $('language').onchange=()=>{renderLanguage();showSlot();};
 async function update(change){
   try{list=await change;showSlot()}catch(error){$('slotInfo').textContent=error.message;}
 }
 $('preset').onchange=()=>update(companion.choosePreset($('slot').value,$('preset').value));
 for(const button of document.querySelectorAll('[data-folder]'))button.onclick=async()=>{
   try{await companion.openSlotFolder($('slot').value,button.dataset.folder)}
   catch(error){$('slotInfo').textContent=error.message;}
 };
 $('renameSlot').onclick=()=>update(companion.renameSlot($('slot').value,$('slotName').value));
 for(const button of document.querySelectorAll('[data-import]'))button.onclick=()=>update(companion.importSlot($('slot').value,button.dataset.import));
 showSlot();
 const connection=config.connection;
 for(const id of ['format','endpoint','model']) $(id).value=connection[id];
 $('zen').checked=connection.zen;
 
 $('zen').onchange=()=>{if($('zen').checked) $('endpoint').value='https://opencode.ai/zen/v1';};
 $('scale').value=config.scale;
 $('voice').checked=config.voice;
 refresh();
 for(const [id,diff] of [['smaller',-5],['larger',5]])$(id).onclick=()=>{
    $('scale').value=Math.min(120,Math.max(85,Number($('scale').value)+diff));refresh()
 };
 let volume=config.volume??65;

 const show=()=>$('vol').textContent=volume+'%';show();
 for(const [id,step] of [['quieter',-5],['louder',5]])$(id).onclick=()=>{volume=Math.max(0,Math.min(100,volume+step));show()};
 $('sample').onclick=()=>playDialogueSounds('О, привет! Как ты?',config.girl||'character_1',volume);
 $('check').onclick=async()=>{
  $('status').textContent=ui('Проверяю сохранённое подключение…','Checking the saved connection…');
  $('check').disabled=true;
  try { $('status').textContent=await companion.checkApi(); }
  catch(error){ $('status').textContent=String(error.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''); }
  finally { $('check').disabled=false; }
 };
 document.querySelector('form').onsubmit=async e=>{
  e.preventDefault();
  try{
   const connection={format:$('format').value,endpoint:$('endpoint').value,model:$('model').value,zen:$('zen').checked,key:$('key').value,forget:$('forget').checked};
   config=await companion.settings({...config,connection,volume,language:$('language').value,scale:Number($('scale').value),voice:$('voice').checked});
   $('key').value=''; $('forget').checked=false;
   
   renderLanguage();
   $('status').textContent=config.language==='en'?'Saved':'Сохранено';
  }catch(e){$('status').textContent=e.message;}
 };
}
$('exit').onclick=()=>window.close();
init().catch(e=>{$('status').textContent=e.message;});