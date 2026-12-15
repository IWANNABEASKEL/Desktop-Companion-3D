
import * as T from 'three';

export function createGeneric(gltf, pack) {
  const group=new T.Group();
  const warnings=[];
  if(!gltf){
    const badge=new T.Mesh(new T.TorusGeometry(1.55,.15,8,40),new T.MeshBasicMaterial({color:0xb39ae0}));
    badge.position.y=9;
    group.add(badge);
    return {group,origin:new T.Vector3(0,10,0),generic:true,empty:true,warnings,update(){}};
  }
  const pivot=new T.Group(), model=gltf.scene;
  const bounds=new T.Box3().setFromObject(model);
  const center=bounds.getCenter(new T.Vector3()), size=bounds.getSize(new T.Vector3());
  if(!Number.isFinite(size.y)||size.y<1e-7)throw Error('Model has no usable height.');
  model.position.sub(new T.Vector3(center.x,bounds.min.y,center.z));
  pivot.scale.setScalar(18.5/size.y);
  pivot.add(model);
  group.add(pivot);
  const mixer=new T.AnimationMixer(model);
  const clips=new Map(gltf.animations.map(clip=>[clip.name.toLowerCase(),clip]));
  const bones=new Map();
  model.traverse(node=>{if(node.isBone)bones.set(node.name,bones.has(node.name)?null:node);});
  for(const [name,clip] of Object.entries(pack?.clips||{})){
    if(clip.procedural){warnings.push(name+': requires a compatible procedural rig');continue;}
    const tracks=[];
    const missing=[];
    for(const track of clip.tracks){
      const bone=bones.get(track.node);
      if(!bone){missing.push(track.node);continue;}
      const rest=bone.quaternion.clone(), values=[], times=[];
      for(const [time,x,y,z] of track.keys){
        times.push(time);
        values.push(...rest.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'XYZ'))).toArray());
      }
      tracks.push(new T.QuaternionKeyframeTrack(bone.uuid+'.quaternion',times,values));
    }
    if(missing.length){warnings.push(name+': missing or ambiguous bones '+missing.join(', '));continue;}
    if(tracks.length)clips.set(name,new T.AnimationClip(name,clip.duration,tracks));
  }
  let active,last;
  return {generic:true,group,origin:new T.Vector3(0,14,0),warnings,
    hobbyName:['read','write','play_piano','decorate','hobby'].find(name=>clips.has(name)),
    activeClip:()=>active?.getClip().name,
    update(time,names,turn,held,seat,anticipation){
      const clip=names.map(name=>clips.get(name)).find(Boolean);
      if(clip!==active?.getClip()){
        active?.fadeOut(.16);
        active=clip?mixer.clipAction(clip).reset().fadeIn(.16).play():null;
      }
      mixer.update(Math.min(.065,Math.max(0,time-(last??time))));
      last=time;
      group.rotation.set(0,turn,held?-.13:0);
      group.position.y=seat==='sit'&&!clips.has('sit')?-1.5:0;
    }
  };
}

