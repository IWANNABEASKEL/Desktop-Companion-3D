'use strict';
// The only window information passed beyond the local classifier is one of
// these fixed labels. No titles, paths, screenshots or document contents.
const activities=[
  [/Visual Studio|VS Code|JetBrains|PyCharm|IntelliJ|WebStorm|Android Studio|Codex|Cursor|Sublime Text|Windows Terminal|PowerShell/i,'редактор кода или терминал'],
  [/Photoshop|Krita|Blender|Illustrator|Figma|Clip Studio Paint|Paint\.NET|Affinity Photo/i,'графический редактор'],
  [/Ableton Live|FL Studio|REAPER|Cubase|Audacity/i,'звуковой редактор'],
  [/LibreOffice|Microsoft Word|Microsoft Excel|PowerPoint|Google Docs|Google Таблицы|Блокнот|Notepad|Obsidian/i,'документ или заметки'],
  [/Spotify|Яндекс Музыка|AIMP|Apple Music/i,'музыкальный плеер'],
  [/YouTube|Twitch|VLC media player|Кинопоиск/i,'видеоплеер'],
  [/Telegram|Discord|WhatsApp|Microsoft Teams|Zoom Meeting/i,'мессенджер или звонок'],
  [/Firefox|Google Chrome|Microsoft Edge|Яндекс Браузер|Brave Browser/i,'браузер']
];
function category(title){
  if(/приватн|инкогнито|incognito|InPrivate|private browsing|1Password|KeePass|Bitwarden|банк|banking/i.test(title))return '';
  return activities.find(([match])=>match.test(title))?.[1]||'';
}
function cue(category){
  return category?'Предположительно открыто приложение категории «'+category+'». Не видно текста, конкретных действий, звука и изображения. Не утверждай, что знаешь, над чем занят человек.':'Нет сведений об открытом приложении.';
}
function conversationContext(){
  let previous='',since=0,used='',recent=0;
  return {
    observe(name,now){
      if(name!==previous){previous=name;since=now}
    },
    topic(now){
      if(!previous||now-since<65000||previous===used&&now-recent<2400000)return '';
      if(previous==='мессенджер или звонок'||previous==='видеоплеер')return '';
      used=previous;recent=now;
      return cue(previous)+' Если есть повод, задай один ненавязчивый вопрос по теме со своей точки зрения. Не называй название категории и не сообщай о наблюдении за окном.';
    }
  };
}
module.exports={category,cue,conversationContext};
