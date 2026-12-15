const words={
 'Язык':'Language','Слот':'Slot','Пресет':'Preset','Пресеты':'Presets','Чаты':'Chats','Память':'Memory',
 'Имя в меню':'Menu name','Переименовать':'Rename','Анимации':'Animations','Характер':'Persona','Адрес API':'API endpoint',
 'Выход':'Quit','К левому краю':'To the left edge','К правому краю':'To the right edge','Настройки Companion':'Companion settings',
 'Звуки при печати реплик':'Typing sounds','Послушать звуки':'Preview sounds','Проверить API':'Check API','API-ключ':'API key',
 'API получает реплику, историю и память беседы. При включённом «Контексте» он также может получать категорию приложения.':'The API receives messages, chat history and memories. With Context enabled it may also receive an app category.',
 'Настройки':'Settings','Разговор':'Chat','Слоты':'Slots','Одежда':'Outfits','Погладить':'Pet','Движение':'Movement','Музыка':'Music','Пауза':'Pause','Влево':'Left','Вправо':'Right','На окно':'On a window','На экран':'On a display','Автономия':'Autonomy','Автономия ✓':'Autonomy ✓','← Назад':'← Back','Повседневная':'Casual','Написать сообщение…':'Write a message…','Формат API':'API format','ID модели':'Model ID','Подключение модели':'Model connection','Удалить сохранённый ключ':'Remove saved key','Голос и размер':'Voice and size','Масштаб':'Scale','Озвучивать реплики на рабочем столе':'Read desktop replies aloud','Голос':'Voice','Послушать':'Preview','Сохранить':'Save','Закрыть':'Close','Отправить':'Send','Сообщение':'Message','Внешний API получает текущую реплику. Архив остаётся на ПК.':'The external API receives the current message. Your archive stays on this PC.'
};
const originals=new WeakMap();
function translate(text,language){return language==='en'?(words[text]??text):text;}
function localize(language){
 document.documentElement.lang=language==='en'?'en':'ru';
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
  const node=walker.currentNode, raw=originals.get(node)??node.nodeValue;
  if(words[raw.trim()]){originals.set(node,raw);node.nodeValue=raw.replace(raw.trim(),translate(raw.trim(),language));}
 }
 const elements=document.querySelectorAll('[aria-label]');
 for(const element of elements){
  const text=element.dataset.originalLabel??element.getAttribute('aria-label');
  element.dataset.originalLabel=text;
  element.setAttribute('aria-label',translate(text,language));
 }
 const field=document.getElementById('message');
 if(field) field.placeholder=translate('Написать сообщение…',language);
}