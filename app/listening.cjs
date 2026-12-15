const {execFile}=require('node:child_process');
const path=require('node:path');
function decode(line){
 const fields=line.trim().split('|');
 if(fields.length!==3)return null;
 const [title,artist,genre]=fields.map(f=>Buffer.from(f,'base64').toString('utf8').replace(/[\x00-\x1f]/g,' ').trim().slice(0,100));
 return title?{title,artist,genre}:null;
}
function session(){
 return new Promise(resolve=>execFile(path.join(__dirname,'Song.exe'),[],{timeout:3500,windowsHide:true,maxBuffer:8192},(err,out)=>resolve(err?null:decode(out))));
}
function describe(song,signal,lang){
 const ru=lang!=='en';
 const parts=[];
 if(song)parts.push([song.title,song.artist,song.genre].filter(Boolean).join(' · '));
 else parts.push(ru?'Название трека недоступно.':'Track title unavailable.');
 if(signal?.tempo)parts.push('≈ '+signal.tempo+' BPM');
 if(signal?.local&&signal.level>0)parts.push((ru?['Тихое звучание','Умеренная громкость','Энергичное звучание']:['Soft','Moderate','Energetic'])[signal.level-1]);
 return parts.join('  ·  ');
}
module.exports={session,decode,describe};