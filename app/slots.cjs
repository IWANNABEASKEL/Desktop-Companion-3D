
const fs = require('node:fs');
const path = require('node:path');
const { createHash,randomUUID } = require('node:crypto');
const ids = Object.freeze(Array.from({length:4},(_,i)=>'character_'+(i+1)));
const defaults = Object.fromEntries(ids.map((id,i)=>[id,'Character '+(i+1)]));
const files = { model:['model','model.glb',128*1024*1024], animations:['animations','pack.json',2*1024*1024], persona:['persona','persona.txt',16384] };
const keys = ['name','speech','personality','initiative','activities','interests','tracks','emotions','memory','actions'];
function parsePersona(buffer) {
  const fields = {};
  for (const line of new TextDecoder('utf-8',{fatal:true}).decode(buffer).split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const match = /^([a-z]+):\s*(.+)$/.exec(line);
    if (!match || !keys.includes(match[1]) || Object.hasOwn(fields,match[1])) throw Error('Invalid or duplicate persona field: '+line.slice(0,60));
    fields[match[1]] = match[2].trim();
  }
  if (!fields.name || fields.name.length>80 || !fields.personality || !fields.speech) throw Error('Required persona fields: name, speech, personality');
  if (fields.actions && fields.actions !== 'none') throw Error('Set actions: none. Profiles cannot authorize actions.');
  return fields;
}
function parseModel(buf) {
  if (buf.length<20 || buf.toString('ascii',0,4)!=='glTF'||buf.readUInt32LE(4)!==2||buf.readUInt32LE(8)!==buf.length) throw Error('Expected a self-contained glTF 2.0 .glb file.');
  const length=buf.readUInt32LE(12);
  if(buf.toString('ascii',16,20)!=='JSON'||length+20>buf.length)throw Error('Invalid GLB metadata.');
  const gltf=JSON.parse(buf.toString('utf8',20,20+length));
  if(!gltf.meshes?.length)throw Error('GLB has no meshes.');
  if([...(gltf.buffers||[]),...(gltf.images||[])].some(item=>item.uri && !item.uri.startsWith('data:')))throw Error('GLB must embed all buffers and textures.');
  return gltf;
}
function parsePack(buf) {
  const p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf));
  if(p.version!==1 || !p.clips || typeof p.clips!=='object' || Array.isArray(p.clips))throw Error('Expected animation pack version 1 with a clips object.');
  const gait=p.parameters?.gait;
  const clean={version:1,rig:p.rig==='mmd-bind-v1'?p.rig:null,clips:{},variant:ids.includes(p.variant)?p.variant:null};
  if(Array.isArray(gait)&&gait.length===2&&gait.every(Number.isFinite)&&gait[0]>=1&&gait[0]<=6&&gait[1]>=250&&gait[1]<=1600)clean.parameters={gait};
  for(const [name,clip] of Object.entries(p.clips)){
    if(!/^[a-z][a-z_]{0,31}$/.test(name)||!clip||typeof clip!=='object')throw Error('Invalid clip: '+name);
    if(clip.procedural){
      if(clean.rig!=='mmd-bind-v1'||!({idle:['idle'],talk:['talk'],walk:['walk'],dance:['dance'],read:['book'],write:['notebook'],play_piano:['keys'],decorate:['pastry']})[name]?.includes(clip.procedural))throw Error('Unknown procedural clip: '+name);
      clean.clips[name]={procedural:clip.procedural};
      continue;
    }
    if(!Number.isFinite(clip.duration)||clip.duration<=0||clip.duration>600||!Array.isArray(clip.tracks)||!clip.tracks.length)throw Error('Invalid tracks: '+name);
    clean.clips[name]={duration:clip.duration,tracks:clip.tracks.map(track=>{
      const node=p.binding?.[track.bone]??track.bone;
      if(typeof node!=='string'||!node.trim()||node.length>120||!Array.isArray(track.keys)||!track.keys.length)throw Error('Invalid bone binding: '+name);
      let previous=-1;
      for(const values of track.keys){
        if(!Array.isArray(values)||values.length!==4||!values.every(Number.isFinite)||values[0]<=previous||values[0]<0||values[0]>clip.duration||values.slice(1).some(a=>Math.abs(a)>Math.PI))throw Error('Invalid rotation key: '+name);
        previous=values[0];
      }
      return {node,keys:track.keys};
    })};
  }
  return clean;
}
function atomic(file, data) {
  const temp=file+'.'+randomUUID()+'.tmp';
  try { fs.writeFileSync(temp,data,{flag:'wx'});fs.renameSync(temp,file); }
  finally { if(fs.existsSync(temp))fs.unlinkSync(temp); }
}
const validPreset=name=>typeof name==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(name);
function store(root, library=null, bindings={}){
  const selected={};
  const types={model:'.glb',animations:'.json',persona:'.txt'};
  const parsers={model:parseModel,animations:parsePack,persona:parsePersona};
  const compare=(a,b)=>a.toLowerCase()===b.toLowerCase();
  function presets(){
    if(!library||!fs.existsSync(library))return [];
    return fs.readdirSync(library,{withFileTypes:true}).filter(item=>item.isDirectory()&&validPreset(item.name))
      .map(item=>item.name).sort();
  }
  function presetFile(name,kind){
    if(!name||!library)return null;
    const dir=path.join(library,name,files[kind][0]);
    if(!fs.existsSync(dir))return null;
    const items=fs.readdirSync(dir,{withFileTypes:true}).filter(item=>item.isFile()&&item.name.toLowerCase().endsWith(types[kind])).map(item=>item.name);
    const chosen=items.find(item=>compare(item,name+types[kind]))||
      items.find(item=>compare(item,name.replace(/^character_([1-4])$/,'character$1')+types[kind]))||
      items.find(item=>compare(item,files[kind][1]))||(items.length===1?items[0]:null);
    if(!chosen&&items.length>1)throw Error('Multiple files in '+name+'/'+files[kind][0]+'; keep one or name the desired file '+name+types[kind]);
    return chosen?path.join(dir,chosen):null;
  }
  function hasPresetFiles(name){
    return Object.keys(types).some(kind=>{try{return !!presetFile(name,kind)}catch{return true}});
  }
  function folder(id){if(!ids.includes(id))throw Error('Unknown slot');return path.join(root,'characters',id);}
  function file(id,kind){if(!Object.hasOwn(files,kind))throw Error('Unknown import type');return path.join(folder(id),...files[kind].slice(0,2));}
  function read(id,kind){
    const target=selected[id]?presetFile(selected[id],kind):file(id,kind);
    if(!target||!fs.existsSync(target))return null;
    const info=fs.statSync(target);
    if(!info.isFile()||info.size>files[kind][2])throw Error('File is too large or invalid: '+kind);
    return fs.readFileSync(target);
  }
  for(const id of ids)for(const dir of ['model','animations','persona','interests','memory','chats'])fs.mkdirSync(path.join(folder(id),dir),{recursive:true});
  const versions={};
  const current={};
  function snapshot(id){
    const result={revision:versions[id]||0,preset:selected[id]||''};
    const hash=createHash('sha256');
    for(const [kind,parse] of Object.entries(parsers)){
      try{
        const bytes=read(id,kind);
        if(!bytes)continue;
        if(kind!=='animations')hash.update(kind).update(createHash('sha256').update(bytes).digest());
        const value=parse(bytes);
        result[kind]=kind==='model'?true:value;
      }catch(error){(result.errors??={})[kind]=error.message;}
    }
    result.identity=hash.digest('hex');
    return current[id]=result;
  }
  const available=presets();
  for(const id of ids){
    if(Object.hasOwn(bindings,id)){
      if(available.includes(bindings[id]))selected[id]=bindings[id];
    }else if(available.includes(id)&&hasPresetFiles(id))selected[id]=id;
    snapshot(id);
  }
  return {folder, ids, presets, info:id=>current[id], model:id=>current[id]?.model?read(id,'model'):null,
    selectPreset(id,name){
      folder(id);
      if(name&&!presets().includes(name))throw Error('Unknown preset');
      selected[id]=name||null;
      versions[id]=(versions[id]||0)+1;
      return snapshot(id);
    },
    import(id,kind,source){
      let target=file(id,kind);
      const preset=selected[id];
      if(preset){
        const directory=path.join(library,preset,files[kind][0]);
        fs.mkdirSync(directory,{recursive:true});
        target=path.join(directory,preset+types[kind]);
      }
      const info=fs.statSync(source);
      if(!info.isFile()||info.size>files[kind][2])throw Error('File is too large or invalid.');
      const bytes=fs.readFileSync(source);
      parsers[kind](bytes);
      atomic(target,bytes);
      for(const slot of preset?ids.filter(slot=>selected[slot]===preset):[id]){
        versions[slot]=(versions[slot]||0)+1;
        snapshot(slot);
      }
      return current[id];
    }
  };
}
module.exports={ids,defaults,store,parseModel,parsePersona,parsePack,atomic};

