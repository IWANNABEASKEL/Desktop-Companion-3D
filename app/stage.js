import { score,keyboard } from './keys.js';
import { articulate } from './digits.js';
import { dancePose,pastime,pastimePose } from './pastime.js';
import { performanceTrack, handTarget } from './acting.js';
import { secondary, footPose } from './motion.js';
import travel from './travel.cjs';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from 'three';
import { createGeneric } from './generic.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const clamp = (x,lo=0,hi=1) => Math.min(hi,Math.max(lo,x));
const smooth = x => clamp(x)**2*(3-2*clamp(x));
const vec = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const loader = new GLTFLoader();

const iris = { character_1:11, character_4:11, character_2:12, character_3:12 };
const moods = {
  // brow slope, lift, smile, lid, head tilt, chin, gaze, blush
  neutral:[0,0,0,0,0,0,0,0],
  happy:[-.10,.026,.87,.13,.06,-.035,.04,.22],
  shy:[.43,.014,.33,.23,-.125,.147,-.74,.74],
  sad:[.88,.035,-.56,.32,.13,.19,-.42,0],
  laugh:[-.16,.045,1,1,.075,-.095,0,.33],
  cry:[.9,-.03,-.74,.47,-.07,.15,.1,.24],
  angry:[-1,-.079,-.95,.12,-.068,-.073,.02,.19],
  surprise:[.07,.11,-.04,-.09,0,-.08,0,0],
  fear:[.83,.07,-.51,-.08,-.045,-.04,.41,0],
  disgust:[-.5,-.025,-.67,.42,.1,-.04,-.37,0]
};
const vowels = [[/[ааяa]/i,.89,.06],[/[оёo]/i,.65,-.3],[/[уюuw]/i,.37,-.43],
  [/[иыiey]/i,.33,.2],[/[эеe]/i,.56,.1],[/[бпмbmp]/i,0,0],[/[вфvf]/i,.13,.09]];
function syllables(text) {
  const keys=[];
  let time=0;
  for (const char of text) {
    const match=vowels.find(([pattern])=>pattern.test(char));
    const pause=/[!?,.:;—…]/.test(char);
    const space=/\s/.test(char);
    const duration=pause?.19:space?.045:match?.093:.061;
    const [,open,width]=match||[null,pause||space?0:.19,0];
    keys.push({time:time+duration*.45,open,width});
    time+=duration;
  }
  keys.push({time,open:0,width:0});
  return keys;
}
function lips(keys,t) {
  const i=keys.findIndex(k=>k.time>=t);
  if(i<0||t<0)return [0,0];
  const a=keys[i-1]||{time:0,open:0,width:0}, b=keys[i];
  const u=smooth((t-a.time)/Math.max(.001,b.time-a.time));
  return [a.open+(b.open-a.open)*u,a.width+(b.width-a.width)*u];
}

// A seam on this rig separates the upper and lower lip islands. Distances
// along the mesh distinguish the two even where the lips meet.
function distances(geometry,seed) {
  const pos=geometry.attributes.position, indices=geometry.index.array;
  const edges=Array.from({length:pos.count},()=>[]);
  for(let i=0;i<indices.length;i+=3)for(let k=0;k<3;k++){
    const a=indices[i+k], b=indices[i+(k+1)%3];
    const d=vec().fromBufferAttribute(pos,a).distanceTo(vec().fromBufferAttribute(pos,b));
    edges[a].push([b,d]);edges[b].push([a,d]);
  }
  const dist=new Float32Array(pos.count).fill(10), queue=[seed];
  dist[seed]=0;
  for(const i of queue)for(const [j,w] of edges[i]){
    const next=dist[i]+w;
    if(next<dist[j]-.000001&&next<.47){dist[j]=next;queue.push(j)}
  }
  return dist;
}
function makeFace(parts,head,origin,actor) {
  const face=parts.get(1).geometry, position=face.attributes.position;
  const mouthY=position.getY(734), depth=position.getZ(734);
  const upper=distances(face,711), lower=distances(face,734);
  // Export splits vertex indices at UV boundaries. All copies of each lip
  // vertex must move together, including the ones on the cheek island.
  const seam=new Map();
  const key=i=>[position.getX(i),position.getY(i),position.getZ(i)].map(n=>Math.round(n*1e5)).join(',');
  for(let i=0;i<position.count;i++){
    const id=key(i),old=seam.get(id);
    if(old===undefined || Math.min(upper[i],lower[i])<Math.min(upper[old],lower[old])) seam.set(id,i);
  }
  const eye=parts.get(8).geometry.attributes.position;
  let top=-Infinity;
  for(let i=0;i<eye.count;i++)top=Math.max(top,eye.getY(i));
  const eyeY=top-.16;
  const deform=[];
  for(const [id,part] of parts){
    if(![1,6,7,8,9,10,11,12,13,15,16].includes(id)||!/^face_|^eye/.test(part.name))continue;
    const attr=part.geometry.attributes.position, base=attr.array.slice();
    const points=[];
    for(let i=0;i<attr.count;i++){
      const x=attr.getX(i), y=attr.getY(i), z=attr.getZ(i), r=Math.abs(x);
      const dy=y-mouthY;
      if(id===1 && z<.21)continue;
      const lip=id===1&&r<.36&&Math.abs(dy)<.35;
      const lid=id!==7&&Math.abs(y-eyeY)<.47&&r>.075&&r<.92;
      if(!lip&&!lid&&id!==7)continue;
      const opening=lip?Math.exp(-((r/.168)**3.6)-((dy/.212)**4)):0;
      const j=lip?seam.get(key(i)):i;
      const lipSide=lip&&Math.min(upper[j],lower[j])<.39
        ? Math.tanh((lower[j]-upper[j])*26):Math.tanh(dy*90);
      const lidWeight=id===1?Math.exp(-(((r-.43)/.353)**8)-(((y-eyeY)/.32)**4)):1;
      points.push({i,x,y,z,r,lip,opening,lipSide,lidWeight});
    }
    deform.push({id,attr,base,points});
  }
  function patch(w,h,color,y,z) {
    const mesh=new T.Mesh(new T.SphereGeometry(1,28,16),new T.MeshBasicMaterial({color}));
    mesh.scale.set(w,h,.026);
    mesh.position.copy(vec(0,y,z).sub(origin));head.add(mesh);
    return mesh;
  }
  patch(.237,.145,0x63253c,mouthY,depth-.172);
  const tongue=patch(.157,.052,0xe68c97,mouthY-.104,depth-.131);
  const teeth=patch(.156,.019,0xffeee6,mouthY+.028,depth-.131);
  const drops=[-1,1].map(side=>{
    const mesh=patch(.035,.06,0xb9e8ff,eyeY-.25,depth);
    mesh.material.transparent=true;
    mesh.material.depthWrite=false;
    const glint=patch(.012,.019,0xffffff,eyeY-.25,depth);
    return {mesh,glint,side};
  });
  return (pose,blink,open,width,gazeX,gazeY,tears,t,asym=0)=>{
    for(const {mesh,glint,side} of drops){
      mesh.visible=glint.visible=tears>.07;
      if(!mesh.visible)continue;
      const p=((t+side*.36)%1.75)/1.75;
      const x=side*(.56-.036*p),y=eyeY-.21-p*p*.39;
      let z=-1;
      for(let i=0;i<position.count;i++){
        const d=Math.hypot(position.getX(i)-x,position.getY(i)-y);
        if(d<.09)z=Math.max(z,position.getZ(i)-.23*d);
      }
      mesh.position.copy(vec(x,y,z+.016).sub(origin));glint.position.copy(mesh.position).add(vec(-.01,.018,.024));
      mesh.material.opacity=tears*.77;
      glint.scale.setScalar(.011*tears);
    }
    const [slope,lift,expression,lid]=pose;
    const smile=expression-(actor==='character_4'||actor==='character_2'?.75*(1-Math.max(0,expression)*.8):0);
    const close=clamp(lid+(1-lid)*blink,-.14,1);
    for(const {id,attr,base,points} of deform){
      attr.array.set(base);
      for(const {i,x,y,z,r,lip,opening,lipSide,lidWeight} of points){
        if(lip){
          const edge=Math.exp(-((r/.285)**6)-(((y-mouthY)/.138)**2));
          const corner=(.082*(r/.22)**2-.012)*edge;
          const aperture=open*opening*(lipSide*.078-.049);
          const soften=-.006*edge*Math.exp(-((x/.06)**2))*open;
          attr.setXYZ(i,x*(1+width*edge+.065*smile*edge),y+aperture+corner*(smile+.17*asym*Math.sign(x))+soften,z-.014*opening*open);
        }else if(id===7){
          const side=Math.sign(x);
          const arc=Math.exp(-(((r-.49)/.24)**2));
          attr.setY(i,y+lift+slope*(.415-r)*.52+.043*side*asym+.018*arc*lift*10-.017*blink);
        }else{
          const edge=eyeY-.085+(.55-.97*smile)*(r-.41)**2;
          const lash=id===8||id===9;
          const amount=clamp(close+.043*asym*Math.sign(x)*(1-blink),-.14,1)*lidWeight*(lash?.76:.997);
          const move=id===iris[actor]||parts.get(id).name==='eye_HL';
          attr.setXYZ(i,x+(move?gazeX*.079*(1-blink):0),y+(edge-y)*amount+(move?gazeY*.058*(1-blink):0)-(lash?.036*close:0),
            z+(lash?.073*Math.max(0,close)+.012:0)+(move?.009:0));
        }
      }
      attr.needsUpdate=true;
    }
    tongue.visible=open>.34;teeth.visible=open>.24;
    teeth.scale.x=.145*(1+width);
  };
}
// Apply garment clearance in skinned model space. Two moving, tapered
// thigh capsules share a smooth envelope between the knees.
function clothGuard(parts,rig){
  const cloth=[...parts.values()].find(m=>m.name==='skirt');
  const names=['LegD_L','KneeD_L','LegD_R','KneeD_R'];
  const legs=names.map(()=>vec());
  cloth.geometry.computeBoundingBox();
  const waistY=cloth.geometry.boundingBox.max.y;
  cloth.material.customProgramCacheKey=()=> 'pleated-skirt-v3';
  cloth.material.onBeforeCompile=shader=>{
    shader.uniforms.legs={value:legs};
    shader.uniforms.waistY={value:waistY};
    shader.vertexShader='uniform float waistY; uniform vec3 legs[4];\n'+shader.vertexShader.replace('#include <skinning_vertex>',`
      #include <skinning_vertex>
      float top=.5*(legs[0].y+legs[2].y);
      float depth=top-transformed.y;
      if(depth>-.35){
        float blend=smoothstep(-1.28,1.28,transformed.x);
        vec3 a=mix(legs[2],legs[0],blend);
        vec3 b=mix(legs[3],legs[1],blend);
        vec3 ab=b-a;
        float at=clamp(dot(transformed-a,ab)/max(.01,dot(ab,ab)),0.,1.);
        vec3 diff=transformed-(a+at*ab);
        float r=mix(1.13,.85,at);
        float d=max(.0001,length(diff));
        float pad=r-d;
        float overlap=pad>.12?pad:pow(max(0.,pad+.12),2.)/.48;
        transformed+=diff*(overlap/d)*smoothstep(-.35,.5,depth);
        // Bend the pleats around the upper thigh, retaining the rest length.
        float rise=smoothstep(.38,.9,ab.z/length(ab));
        float front=smoothstep(-1.12,.56,position.z);
        float side=smoothstep(1.52,2.52,abs(position.x));
        float along=max(0.,waistY-position.y);
        float angle=atan(ab.z,max(.01,-ab.y));
        float bend=angle*(1.-.36*side);
        float fold=position.z-1.39;
        float reach=along*sin(bend)+.28*fold;
        float drop=along*cos(bend)+.39*smoothstep(1.4,3.35,along);
        vec2 lap=vec2(top+1.36-drop+.16*fold,a.z+1.12+reach);
        float thighY=a.y+ab.y*clamp((lap.y-a.z)/max(.01,ab.z),0.,1.);
        float surface=thighY+1.13-.065*along+.14*fold;
        lap.x=max(lap.x,surface-.87*side);
        float fit=rise*front*smoothstep(.1,1.35,along);
        transformed.yz=mix(transformed.yz,lap,fit);
      }
    `);
  };
  const inverse=new T.Matrix4();
  function fit(){
    
    let p=rig.LegD_L;
    while(p.parent?.isBone)p=p.parent;
    inverse.copy(p.parent.matrixWorld).invert();
    names.forEach((n,i)=>legs[i].setFromMatrixPosition(rig[n].matrixWorld).applyMatrix4(inverse));
  }
  return {fit,metrics:()=>({legColliders:2})};
}
async function loadModel(id,input){
  if(!input?.bytes)return createGeneric(null);
  const gltf=await loader.parseAsync(input.bytes,'');
  const pack=input.pack;
  const first=gltf.scene.getObjectByProperty('isSkinnedMesh',true);
  const names=new Set(first?.skeleton.bones.map(b=>b.name.replace(/_\d+$/,''))||[]);
  const required=['Head','Neck','UpperBody','UpperBody2','LowerBody',
    ...['L','R'].flatMap(side=>['Arm','Elbow','Wrist','LegD','KneeD','AnkleD'].map(n=>n+'_'+side))];
  const missing=required.filter(name=>!names.has(name));
  if(pack?.rig!=='mmd-bind-v1'||missing.length||gltf.animations.length||
     Object.values(pack.clips).some(clip=>clip.tracks)){
    const value=createGeneric(gltf,pack);
    if(pack?.rig==='mmd-bind-v1'&&missing.length)value.warnings.unshift('Procedural rig missing: '+missing.join(', '));
    return value;
  }
  id=pack.variant||id;
  const group=new T.Group(),parts=new Map(),layers=[];
  const raw=[];
  gltf.scene.traverse(o=>{if(o.isSkinnedMesh)raw.push(o)});
  const source=raw[0].skeleton;
  const pivots=source.boneInverses.map(m=>vec().setFromMatrixPosition(m.clone().invert()));
  const indices=new Map(source.bones.map((b,i)=>[b,i]));
  const bones=source.bones.map(()=>new T.Bone()), rig={};
  // Use bind-space axes so a given gesture can be shared across the four rigs.
  for(const [i,b] of source.bones.entries()){
    const bone=bones[i], name=b.name.replace(/_\d+$/,'');
    bone.name=name;rig[name]=bone;
    let parent=b.parent;
    while(parent&&!indices.has(parent))parent=parent.parent;
    const j=indices.get(parent);
    bone.position.copy(pivots[i]);
    if(j!==undefined){bone.position.sub(pivots[j]);bones[j].add(bone)}
    else group.add(bone);
  }
  group.updateMatrixWorld(true);
  const skeleton=new T.Skeleton(bones);
  for(const o of raw){
    const idx=gltf.parser.associations.get(o).meshes;
    const name=o.material.name.split('.')[0];
    const overlay=/^facial_(blush_1|tears_1)$/.test(name);
    if(!idx||[3,4].includes(idx)||/^(ghost|facial|eye_sclera_black)/.test(name)&&!overlay)continue;
    if(idx!==iris[id] && /^(material|eyes?(_?\d+|_facials?)?)$/.test(name))continue;
    if(id==='character_1'&&[21,22,38,39,40,41].includes(idx))continue;
    const mat=new T.MeshStandardMaterial({map:o.material.map,side:T.DoubleSide,roughness:.93,
      transparent:overlay,depthWrite:!overlay,alphaTest:overlay?.01:0});
    const mesh=new T.SkinnedMesh(o.geometry,mat);
    // Relax the wind-swept bind silhouette behind the shoulders. Retain
    // length along the outside of the locks and leave the roots untouched.
    if(id==='character_1'&&/^hair_back/.test(name)){
      mesh.geometry=o.geometry.clone();
      const a=mesh.geometry.attributes.position;
      for(let i=0;i<a.count;i++){
        const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
        const w=smooth((18.2-y)/4.1)*smooth((Math.abs(x)-.82)/2.65);
        const inset=Math.max(0,Math.abs(x)-1)*.38*w;
        a.setXYZ(i,x-Math.sign(x)*inset,y-.42*inset,z+(-1.98-z)*w*.63);
      }
      mesh.geometry.computeVertexNormals();
    }
    if(mat.map){mat.map.anisotropy=4;mat.map.minFilter=T.LinearMipmapLinearFilter;mat.map.needsUpdate=true}
    mesh.normalizeSkinWeights();mesh.bind(skeleton,new T.Matrix4());
    mesh.name=name;mesh.frustumCulled=false;group.add(mesh);parts.set(idx,mesh);
    if(overlay){mesh.visible=false;layers.push(mesh)}
  }
  // The school outfits on these two rigs include a second waist surface
  // inside the vest and waistband. Cull only its covered triangles, on a
  // private render index. Keep skin data and the GLB untouched.
  if(id==='character_2'||id==='character_3'){
    const body=[...parts.values()].find(m=>m.name==='body');
    const g=body.geometry,idx=g.index.array,p=g.attributes.position;
    const hip=rig.LegD_L.getWorldPosition(vec()).y;
    const inside=i=>Math.abs(p.getX(i))<2.08&&p.getY(i)>hip+.17&&p.getY(i)<hip+2.42;
    const visible=[];
    for(let i=0;i<idx.length;i+=3){
      if(inside(idx[i])&&inside(idx[i+1])&&inside(idx[i+2]))continue;
      visible.push(idx[i],idx[i+1],idx[i+2]);
    }
    body.geometry=g.clone();body.geometry.setIndex(visible);
  }
  const origin=rig.Head.getWorldPosition(vec());
  const face=makeFace(parts,rig.Head,origin,id);
  const soles=[...parts.values()].find(m=>m.name==='shoes');
  soles.geometry.computeBoundingBox();
  const floor=soles.geometry.boundingBox.min.y;
  const solePoints=[],a=soles.geometry.attributes.position;
  for(let i=0;i<a.count;i++)if(a.getY(i)<floor+.12)solePoints.push(i);
  // Correct the final skinned locks against the animated torso and both sleeves.
  const anchors=['UpperBody2','Arm_L','Elbow_L','Wrist_L','MiddleFinger3_L','Arm_R','Elbow_R','Wrist_R','MiddleFinger3_R'];
  const centers=anchors.map(()=>vec()),bookClearance={value:0};
  for(const m of parts.values()){
    if(!/^hair_(side|back|ponytail|twintail)/.test(m.name))continue;
    const front=m.name==='hair_side';
    m.material.customProgramCacheKey=()=>front?'frontal':'back';
    m.material.onBeforeCompile=shader=>{
      shader.uniforms.joints={value:centers};shader.uniforms.reading=bookClearance;
      shader.vertexShader='uniform float reading; uniform vec3 joints[9];\\n'.replace('\\n','\n')+shader.vertexShader.replace('#include <skinning_vertex>',`
        #include <skinning_vertex>
        if(transformed.y<joints[0].y+2.3){
          float dir=${front?'1.0':'-1.0'};
          if(dir>0. && reading>0.){
            // Ease the two locks around the forearms and the outer edges of the book.
            float x=transformed.x-joints[0].x;
            float y=transformed.y-joints[0].y;
            float f=reading*(1.-smoothstep(-1.05,1.82,y))*smoothstep(-6.6,-2.6,y);
            transformed.x+=sign(x)*f*clamp(2.33-abs(x)*.83,0.,1.35);
          }
          float shell=0.;
          vec3 c=joints[0]+vec3(0.,-.58,-.42);
          vec2 rel=(transformed.xy-c.xy)/vec2(2.18,3.38);
          shell=max(shell,dir*(c.z-transformed.z)+2.1*sqrt(max(.0,1.-dot(rel,rel)))-2.*smoothstep(.9,1.35,length(rel)));
          for(int i=1;i<8;i++){
            if(i==4)continue;
            vec3 a=joints[i],d=joints[i+1]-a;
            vec2 diff=transformed.xy-a.xy;
            float u=clamp(dot(diff,d.xy)/max(.0001,dot(d.xy,d.xy)),0.,1.);
            vec3 at=a+u*d;
            float r=length(transformed.xy-at.xy);
            float radius=(i==1||i==5)?.88:((i==3||i==7)?.51:.70);
            float gap=dir*(at.z-transformed.z)+radius*(1.-smoothstep(.28*radius,1.29*radius,r));
            shell=max(shell,gap*(1.-smoothstep(radius*.47,radius+.68,r)));
          }
          transformed.z+=dir*clamp(shell,0.,2.08)*(1.-smoothstep(1.55,2.3,transformed.y-joints[0].y));
        }
      `);
    }
  }
  function colliders(hobby){
    bookClearance.value=id==='character_1'?smooth((hobby-.18)/.64):0;
    const inv=group.matrixWorld.clone().invert();
    anchors.forEach((b,i)=>centers[i].setFromMatrixPosition((rig[b]||rig['Wrist_'+b.at(-1)]).matrixWorld).applyMatrix4(inv));
  }
  const dynamics=secondary(parts,bones,pivots);
  return {pastime:pastime(id,group),phone:makePhone(group),colliders,guard:clothGuard(parts,rig),id,group,rig,parts,face,layers,dynamics,origin,floor,solePoints,soles};
}

// Work in the model's bind axes. Solve the elbow on a sphere intersection
// and preserve the authored twist by applying only the shortest correction.
function makePhone(group){
  const phone=new T.Group();
  const shell=new T.Mesh(new RoundedBoxGeometry(.99,1.79,.135,3,.082),new T.MeshStandardMaterial({color:0x39294d,roughness:.46}));
  phone.add(shell);
  const glass=new T.Mesh(new RoundedBoxGeometry(.91,1.65,.03,2,.04),new T.MeshBasicMaterial({color:0x493d6a}));
  glass.position.z=-.069;phone.add(glass);
  const layout=document.createElement('canvas');layout.width=128;layout.height=224;
  const ink=layout.getContext('2d');ink.fillStyle='#252237';ink.fillRect(0,0,128,224);
  for(let i=0;i<3;i++){
    ink.fillStyle=i%2?'#9377b7':'#625e77';ink.fillRect(i%2?9:27,26+34*i,90,25);
    ink.fillStyle='#ebdffa';ink.fillRect(i%2?18:36,35+34*i,57,2);ink.fillRect(i%2?18:36,41+34*i,41,2);
  }
  ink.fillStyle='#bbb0ca';
  for(let i=0;i<3;i++)for(let j=0;j<8;j++)ink.fillRect(4+j*15,149+i*20,12,16);
  ink.fillRect(27,210,74,8);
  const screen=new T.Mesh(new T.PlaneGeometry(.88,1.59),new T.MeshBasicMaterial({map:new T.CanvasTexture(layout)}));
  screen.position.z=-.086;screen.rotation.y=Math.PI;phone.add(screen);
  const lens=new T.Mesh(new T.CircleGeometry(.12,16),new T.MeshStandardMaterial({color:0x100e1c}));
  lens.position.set(-.28,.66,.072);
  phone.add(lens);
  phone.visible=false;group.add(phone);
  return phone;
}
function constrainArms(rig,group,hang,acting,typing,phone,t,sit,lie,overlay=null){
  group.updateWorldMatrix(true,false);
  const inverse=group.matrixWorld.clone().invert();
  const at=b=>b.getWorldPosition(vec()).applyMatrix4(inverse);
  const orient=(bone,child,destination,blend)=>{
    const origin=at(bone);
    const q=new T.Quaternion().setFromUnitVectors(at(child).sub(origin).normalize(),destination.clone().sub(origin).normalize());
    const parent=bone.parent.getWorldQuaternion(new T.Quaternion()).premultiply(group.quaternion.clone().invert());
    const goal=parent.clone().invert().multiply(q).multiply(parent).multiply(bone.quaternion);
    bone.quaternion.slerp(goal,blend);
  };
  const neck=at(rig.Neck||rig.Head);
  const writing=typing>.002&&hang<=.001;
  if(!overlay)phone.visible=writing;
  if(writing){
    phone.position.copy(neck).add(vec(.02,-2.61,2.75));
    phone.rotation.set(.43,.065+.043*Math.sin(t*3),-.045);
    phone.scale.setScalar(smooth((typing-.55)/.38));
  }
  for(const [k,sign] of [['L',1],['R',-1]]){
    const arm=rig['Arm_'+k],elbow=rig['Elbow_'+k],wrist=rig['Wrist_'+k];
    const a=at(arm),b=at(elbow),c=at(wrist);
    const hip=at(rig['LegD_'+k]);
    const tip=rig['MiddleFinger3_'+k];
    const palm=tip?at(tip):c;
    let push=0;
    const tips=[c,palm];
    for(const digit of ['IndexFinger3','LittleFinger3','RingFinger3','Thumb2']){
      const joint=rig[digit+'_'+k];
      if(joint)tips.push(at(joint));
    }
    for(const p of tips){
      const y=hip.y-p.y;
      if(y<-.85||y>3.7)continue;
      const radius=2.04+.28*clamp(y,0,3);
      const depth=(p.z+.28)/2.35;
      push=Math.max(push,(radius*Math.sqrt(Math.max(0,1-depth*depth))+.14-sign*p.x)*smooth((y+.85)/.76));
    }
    const reach=hang>.001;
    const talk=writing&&!reach;
    const l=a.distanceTo(b),m=b.distanceTo(c);
    let target=acting.blend>.002?handTarget(acting,sign):null;
    if(target && acting.walk>0 && !overlay){
      const w=acting.walk;
      const swing=sign*acting.swing;
      const span=l+m;
      const armScale=span/4.96;
      const dx=sign*2.51*armScale+neck.x-a.x;
      const dz=.14+.92*swing;
      const drop=Math.sqrt(Math.max(0,(span*.982)**2-dx*dx-dz*dz));
      const relaxed=[
        [sign*2.51,(a.y-neck.y-drop)/armScale,(a.z-neck.z+dz)/armScale],
        [sign*.54,-2.4,-1.65],
        [sign*.08,-1,.11+.19*swing]
      ];
      for(let i=0;i<3;i++){
        for(let j=0;j<3;j++)target[i][j]+=(relaxed[i][j]-target[i][j])*w;
      }
      target[0][0]+=sign*.83*Math.sin(Math.PI*w);
    }
    // The hand rests above the shoulder. Keep a little slack at the elbow.
    const lap=sit>.002&&sit>=lie;
    const resting=lie>.002&&lie>sit;
    if(lap)target=[[sign*1.15,-4.48,2.62],[sign*1.61,-2.56,-.12],[-sign*.14,-.33,1]];
    if(resting)target=[[sign*1.79,-5.1,.6],[sign*2.05,-1.78,-1.42],[-sign*.05,-1,.17]];
    if(reach)target=[[1.95*sign,3.86,.67],[2.75*sign,-.5,-1.05],[-.1*sign,.47,1]];
    if(talk)target=sign===1?[[1.14,-3.91,2.49],[1.88,-2.65,-.58],[-.53,.47,.71]]:
      [[-1.18,-3.59+.018*Math.sin(t*13),2.47],[-1.93,-2.67,-.68],[.56,.55,.48]];
    if(overlay){
      target=overlay.dance?dancePose(overlay.dance,sign,overlay.phase,overlay.fast):overlay.hobby?pastimePose(overlay.hobby,sign,overlay.clock):overlay.bow
        ? [[sign*.94,sign>0?-2.38:-2.49,2.55],[sign*1.42,-3.41,.72],[-sign*.48,.97,-.17]]
        : [[sign*(2.44+.16*sign*overlay.swing),-5.48,.98+.32*sign*overlay.swing],[sign*1.25,-2.67,-1.56],[sign*.17,-1,.15]];
    }
    if(push<.001&&!target)continue;
    const goal=c.clone();goal.x+=sign*Math.min(1.5,push);
    const dir=goal.clone().sub(a);
    const rest=target?[arm,elbow,wrist].map(j=>j.quaternion.clone()):null;
    // Correct the relaxed pose first. Keep the clearance at both ends
    // of a transition, including the outer fingers.
    if(!overlay&&target&&push>.001&&!lap&&!talk&&!reach&&!resting){
      orient(arm,elbow,b.clone().add(vec(sign*Math.min(.82,push*.58),0,0)),1);
      rest[0].copy(arm.quaternion);
      orient(elbow,wrist,goal,1);
      rest[1].copy(elbow.quaternion);
    }
    if(target){
      const scale=talk||overlay?.hobby?1:(l+m)/4.96;
      goal.copy(neck).addScaledVector(vec(...target[0]),scale);
      if(lap&&!reach&&!talk)goal.set(sign*(sign===1?1.24:1.03),hip.y+1.01,hip.z+(sign===1?2.26:2.46));
      if(reach)goal.set(sign*1.9,a.y+.961*(l+m),a.z+.72);
      if(overlay?.bow||overlay?.hobby||talk){
        // Sweep outside the jacket before flexing the wrists toward the bow.
        const w=talk?smooth(typing):overlay.amount, arc=Math.sin(Math.PI*w), seated=talk?0:smooth(overlay.seated);
        const lapGoal=c.clone().lerp(goal,w).add(vec(sign*.45*arc,0,.54*arc));
        const side=neck.clone().add(vec(sign*3.06,-5.12,.12));
        const front=neck.clone().add(vec(sign*2.34,-4.42,2.92));
        new T.CatmullRomCurve3([c,side,front,goal.clone()]).getPoint(w,goal);
        goal.lerp(lapGoal,seated);
        const lift=smooth((w-.37)/.53);
        target[2]=vec(sign*.15,-.92,.46).lerp(vec(-sign*.06,-.22,1),seated)
          .lerp(vec(-sign*.05,.12,1),smooth(w/.6)).lerp(vec(...target[2]),lift).toArray();
        target[1]=b.clone().sub(a).lerp(vec(sign*1.93,-2.8,-1.35),smooth(w/.37))
          .lerp(vec(...target[1]),smooth((w-.4)/.6)).toArray();
      }
      dir.copy(goal).sub(a);
    }
    const d=clamp(dir.length(),Math.abs(l-m)+.01,l+m-.003);
    dir.normalize();goal.copy(a).addScaledVector(dir,d);
    const along=(l*l-m*m+d*d)/(2*d);
    const pole=b.clone().sub(a).lerp(vec(sign*1.25,-2.2,.6),hang);
    if(target)pole.set(...target[1]);
    pole.addScaledVector(dir,-pole.dot(dir)).normalize();
    const bend=a.clone().addScaledVector(dir,along).addScaledVector(pole,Math.sqrt(Math.max(0,l*l-along*along)));
    orient(arm,elbow,bend,1);orient(elbow,wrist,goal,1);
    if(target){
      if(tip){
        const direction=vec(...target[2]).normalize();
        if(!talk && !reach && !lap && !resting && (!overlay || overlay.bow)){
          // Limit wrist flexion relative to the solved forearm during idle sweeps.
          const forearm=goal.clone().sub(bend).normalize();
          const rotation=new T.Quaternion().setFromUnitVectors(forearm,direction);
          const limited=new T.Quaternion().rotateTowards(rotation,.55);
          direction.copy(forearm).applyQuaternion(limited);
        }
        orient(wrist,tip,goal.clone().add(direction),.88);
      }
      if((lap||overlay?.bow)&&!talk&&!reach&&tip){
        // Rotate around the long axis of the hand, thumb facing the
        // other knee. Support the palm on the lap instead of cupping it.
        const index=rig['IndexFinger3_'+k],little=rig['LittleFinger3_'+k];
        if(index&&little){
          const axis=at(tip).sub(at(wrist)).normalize();
          const across=at(index).sub(at(little)).projectOnPlane(axis).normalize();
          const inward=(overlay?.bow?vec(sign,.25,0):vec(-sign,0,0)).projectOnPlane(axis).normalize();
          const roll=Math.atan2(axis.dot(across.clone().cross(inward)),across.dot(inward));
          const parent=wrist.parent.getWorldQuaternion(new T.Quaternion()).premultiply(group.quaternion.clone().invert());
          wrist.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(axis.applyQuaternion(parent.invert()),roll*.87*(overlay?.bow?smooth((overlay.amount-.52)/.45):1)));
        }
      }
      const mix=overlay?.dance?overlay.amount:talk?smooth(smooth(typing)/.18):overlay?.bow||overlay?.hobby||overlay?.dance?smooth(overlay.amount/.18):overlay?overlay.amount:reach?smooth(hang):talk?smooth(typing):lap?smooth(sit):resting?smooth(lie):acting.blend;
      arm.quaternion.slerp(rest[0],1-mix);
      elbow.quaternion.slerp(rest[1],1-mix);
      wrist.quaternion.slerp(rest[2],1-(overlay?.dance?overlay.amount:talk?smooth(smooth(typing)/.46):overlay?.bow||overlay?.hobby||overlay?.dance?smooth(overlay.amount/.46):mix));
    }
  }
}
function create(canvas) {
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:false});
  renderer.setClearColor(0x000000,0);
  renderer.setSize(492,618,false);
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-8.6,8.6,10.8,-10.8,.01,100);
  const sky=new T.HemisphereLight(0xfffaf6,0xe3e2fb,2.23);
  const key=new T.DirectionalLight(0xfff3ea,1.01);
  key.position.set(-3,5,9);
  const rim=new T.DirectionalLight(0xf1ebff,.73);
  rim.position.set(4,4,-3);
  scene.add(sky,key,rim);
  const piano=keyboard();
  let monitor=null,volume=0,hobbyStart=0,hobbyEnd=0,hobby=0;
  function practice(seconds=20){if(seconds>0)hobbyStart=previous;hobbyEnd=previous+seconds;if(seconds>0)until=previous}
  let writingNow=false,typing=0;
  let stroke=0,armHistory=[],filters={};
  // Exact critically damped response, independent of display refresh rate.
  function damp(key,goal,dt,freq,limit){
    const state=filters[key]??={x:goal,v:0};
    const d=state.x-goal,k=state.v+freq*d,e=Math.exp(-freq*dt);
    const next=goal+(d+k*dt)*e;
    state.v=clamp((state.v-freq*k*dt)*e,-limit,limit);
    state.x+=clamp(next-state.x,-limit*dt,limit*dt);
    return state.x;
  }
  function filterJoint(j,dt,freq,limit){
    for(const axis of ['x','y','z'])j.rotation[axis]=damp(j.name+axis,j.rotation[axis],dt,freq,limit);
  }
  // Keep angular velocity finite across interrupted gestures and IK pole changes.
  function softenArms(dt){
    for(const item of armHistory){
      const q=item.bone.quaternion, angle=item.previous.angleTo(q);
      if(angle<1e-6)continue;
      const ease=1-Math.exp(-dt*item.rate);
      item.previous.slerp(q,Math.min(ease,dt*item.limit/angle));
      q.copy(item.previous);
    }
  }
  const writing=active=>{writingNow=!!active};
  let rhythmicity=0,fast=0,groove=0,performing=false,sustainedLevel=0;
  let hanging=false,hang=0,beatPhase=0,beatPeak=0,bpmInterval=520;
  function rhythm(phase,peak,interval,confidence=1){rhythmicity=confidence;beatPhase=phase;beatPeak=peak;bpmInterval=interval}
  let lean=0,gesture=0,accent=0,eyes=0,meter=0,curious=0;
  let seated=false,sit=0,lying=false,lie=0,idleStart=0,nextIdle=4,idleKind=0;
  let lastLetter=-20,letter='',sentenceAt=0;
  let inflection=0,stressTime=-5,breathIn=0;
  function glyph(c,t){
    if(/[!?….,:;]/u.test(c)){
      inflection=c==='?'?1:c==='!'?.78:c==='…'?-.6:-.32;
      stressTime=t;
      return;
    }
    if(t-lastLetter>.48)sentenceAt=t;
    lastLetter=t;letter=c;
  }
  let rawDrive=0,rawVertical=0;
  let reservedTime=0;
  let track,shaking=0,priorX=0,priorY=0;
  let held=false,weight=0,drive=0,vertical=0,angle=0,velocity=0,legLag=0,legV=0,gripAt=0;
  function interact(close,side,seat=false,drag=!!side,vx=0,vy=0){
    if(drag&&!held){gripAt=previous;feel('surprise',previous,.56)}
    if(!drag&&held)feel(current?.id==='character_3'?'angry':current?.id==='character_2'?'happy':'shy',previous,1.7);
    held=drag;hanging=seat==='hang';seated=seat==='sit'||seat===true;lying=seat==='lie';

    rawDrive=drag?clamp(vx,-1,1):0;rawVertical=drag?clamp(vy,-1,1):0;
  }
  function jointAt(name){
    if(current?.generic)return [.5,.33];
    const v=current.rig[name].getWorldPosition(vec()).project(camera);
    return [(1+v.x)/2,(1-v.y)/2];
  }
  function headAt(x,y){
    if(!current)return false;
    const [u,v]=jointAt('Head');
    return Math.hypot((x-u)*17.2,(y-v)*21.6+.81*camera.zoom)<1.92*camera.zoom;
  }
  let tears=0,caress=0,aperture=0,rounding=0;
  let current,serial=0,previous=0,emotion='neutral',until=0;
  let repeatBlink=false;
  let wink=-1,nextBlink=2,voice=[],start=0,phase=0,speed=0,turn=0;
  let mouseX=0,mouseY=0,lastMoved=-20,lookX=0,lookY=0,nextLook=0,watch=false;
  const pose=moods.neutral.slice();
  let shownMouth=0;
  function frame(close=false){
    camera.zoom=close?5:1;
    camera.position.set(0,close?current.origin.y+.45:10.73,44);
    camera.updateProjectionMatrix();
  }
  async function select(id,input){
    const token=++serial;
    let value;
    try {value=await loadModel(id,input)}
    catch(error){value=createGeneric(null);value.warnings.push('Model: '+error.message)}
    value.warnings??=[];
    value.warnings.push(...Object.values(input?.errors||{}));
    value.pack=input?.pack;
    if(token!==serial)return false;
    if(current)scene.remove(current.group);
    piano(null,0);current=value;performing=false;sustainedLevel=0;hobbyEnd=hobby=groove=fast=0;current.pastime?.(vec(),0,0);
    track=performanceTrack(value.id||id);
    armHistory=[];filters={};stroke=0;shownMouth=0;
    shaking=priorX=priorY=typing=weight=hang=lie=sit=angle=velocity=legLag=legV=drive=vertical=0;
    current.dynamics?.reset();
    lean=gesture=accent=eyes=meter=curious=lookX=lookY=0;
    speed=turn=aperture=rounding=tears=caress=0;
    scene.add(current.group);
    pose.fill(0);emotion='neutral';voice=[];phase=0;
    frame();return true;
  }
  function feel(name,t,duration=3.3){
    emotion=Object.hasOwn(moods,name)?name:'neutral';
    until=t+duration;
  }
  function speak(text,t,continuing=false){
    const oldEnd=voice.at(-1)?.time||0;
    voice=syllables(text);
    start=continuing?Math.max(start,t-oldEnd):t;
    if(t<until && !['laugh','surprise','cry'].includes(emotion))until=Math.max(until,start+Math.min(11,voice.at(-1)?.time||0));
  }
  function pointer(x,y,t){
    if(Math.hypot(x-mouseX,y-mouseY)>.012)lastMoved=t;
    mouseX=x;mouseY=y;
  }
  function draw(t,walk=0,pet=false,energy=0,route=null){
    if(!current)return;
    if(current.generic){
      previous=t;
      const n=t<until?emotion:'neutral';
      const hobbyName=current.hobbyName;
      const active=held?'hold':hanging?'hang':seated?'sit':route?.jump?'jump':route?.move?'walk':t-lastLetter<.25?'talk':t<hobbyEnd?(hobbyName||'hobby'):rhythmicity>.62&&energy>.20?'dance':n;
      current.update(t,[active,'idle'],route?.turn?route.turn*.9:0,held,seated?'sit':'stand');
      hobby=t<hobbyEnd&&hobbyName&&active===hobbyName?1:0;
      renderer.render(scene,camera);
      return;
    }
    const {rig,group,face,layers,dynamics,floor}=current;
    const dt=clamp(t-previous,.001,.065);previous=t;
    const follow=(a,b,k)=>a+(b-a)*(1-Math.exp(-dt*k));
    drive=follow(drive,rawDrive,17);
    vertical=follow(vertical,rawVertical,16);
    const contact=route?.jump?smooth((route.progress-.48)/.47):1;
    sit=damp('sit',seated?contact:0,dt,10,2.6);
    weight=follow(weight,held?1:0,held?7.5:6.4);
    caress=follow(caress,pet&&!held?1:0,pet?6.8:3.9);
    typing=follow(typing,writingNow&&current.id==='character_1'&&!held&&!pet&&!seated&&!hanging&&!lying&&!route?1:0,4.3);
    if(held&&t-gripAt>.53&&t-gripAt<.8&&emotion==='surprise')feel(current.id==='character_3'?'angry':current.id==='character_2'?'laugh':'shy',t,3);
    const n=Math.ceil(dt*120),h=dt/n;
    for(let j=0;j<n;j++){
      velocity+=h*(71*(-drive*.245-angle)-12*velocity);
      angle+=velocity*h;
      legV+=h*(62*(angle-legLag)-8*legV);
      legLag+=legV*h;
    }
    hang=damp('hang',hanging?contact:0,dt,9,2.8);
    lie=damp('lie',lying?contact:0,dt,9,2.55);
    if(lie<.001&&!lying)lie=0;
    if(!camera.rotation.x&&camera.zoom<2){
      camera.zoom=1-.3*lie-.136*hang;
      camera.position.y=10.73+10.8*(1/camera.zoom-1);
      camera.updateProjectionMatrix();
    }
    const active=t<until?emotion:'neutral';
    if(t>=hobbyEnd||!['read','write','play_piano','decorate'].some(name=>current.pack?.clips[name]?.procedural))hobbyEnd=0;
    if(held||pet||route||writingNow||hanging||lying||active!=='neutral')hobbyEnd=0;
    hobby=damp('pastime',t<hobbyEnd?1:0,dt,7,1.75);
    stroke=follow(stroke,pet?clamp(mouseX*4.7,-1,1):0,5.6);
    const speaking=t-lastLetter<.21||voice.length>0&&t-start<(voice.at(-1)?.time||0);
    const change=Math.hypot(drive-priorX,vertical-priorY)/dt;
    priorX=drive;priorY=vertical;
    shaking=follow(shaking,held?clamp((change-2)/10):0,held?8:4);
    const idleFreedom=(1-typing)*(1-weight)*(1-sit)*(1-hang)*(1-lie)*(1-groove*.8)*
      (1-clamp((route?.move||0)+(route?.air||0)+Math.abs(route?.turn||0)));
    const acting=track(t,dt,idleFreedom*(1-.75*hobby),t-lastMoved<1.65,speaking,shaking);
    // Only start a two-handed gesture in a settled idle pose.
    const reserved=acting.kind==='reserved' && !held && !route && !pet && !writingNow &&
      !hanging && !lying && !seated && idleFreedom>.97 && hobby<.01 && groove<.01;
    reservedTime=reserved ? reservedTime+dt : 0;
    const bow=damp('bow',reservedTime>2.5 && acting.holdTime-acting.elapsed>1.1 ? 1 : 0,dt,6,1.65);
    // The categorical expression is brief. Keep a softer version of the
    // requested mood in the brow, eyes and posture while it fades.
    const carry=active==='neutral'?.30*Math.exp(-Math.max(0,t-until)/90):1;
    const target=moods[emotion];
    const punctuation=inflection*Math.exp(-Math.max(0,t-stressTime)*3.5);
    const soft=active==='neutral'?1:.17;
    const strain=acting.shock;
    const fond=[.25,.024,current.id==='character_3'?.41:.81,.26,.072,.05,-.12,current.id==='character_1'?.61:.39];
    for(let i=0;i<pose.length;i++){
      const strength=current.id==='character_2'?1.13:current.id==='character_3'&&i===0?1.16:current.id==='character_1'&&i===7?1.2:1;
      const expression=(target[i]*carry*strength+acting.face[i]*soft)*(1-caress)+fond[i]*caress;
      const emphasis=i===1?.043*punctuation:i===5?-.064*punctuation:i===3?-.052*punctuation:0;
      pose[i]=follow(pose[i],expression+emphasis,active==='surprise'?15:i===2?5.2:7.2);
    }
    pose[3]=clamp(pose[3],-.14,1);pose[7]=clamp(pose[7]);
    if(t>nextLook){watch=!watch;nextLook=t+(watch?1.8+Math.random()*2.4:.65+Math.random()*1.1)}
    const attentive=(watch||t-lastMoved<.5)&&t-lastMoved<3.6&&!['shy','cry','sad'].includes(active);
    const gaze=active==='neutral'?1:.32;
    const gx=attentive?mouseX:clamp(pose[6]+gaze*acting.gazeX,-1,1);
    const gy=attentive?mouseY:clamp(-pose[5]*2.35+gaze*acting.gazeY,-.92,.85);
    lookX=follow(lookX,gx*(1-typing)*(1-hobby)+.26*hobby*Math.sin(t*1.5),15);lookY=follow(lookY,gy*(1-typing)*(1-hobby)-.78*typing-.65*hobby,14);
    if(t>=nextBlink){
      wink=t;
      const double=!repeatBlink&&Math.random()<.17;
      repeatBlink=double;
      nextBlink=t+(double?.285:2.1+Math.random()*3.9);
    }
    const elapsed=t-wink;

    const blinkTime=active==='shy'?.252:active==='surprise'?.135:.19;
    const blink=.91*caress+(1-.91*caress)*smooth(elapsed/.06)*smooth((blinkTime-elapsed)/(blinkTime-.07));
    let [open,width]=lips(voice,t-start);
    if(t-lastLetter<.098){
      const vowel=vowels.find(v=>v[0].test(letter));
      open=(vowel?.[1]??.17)*.81;width=vowel?.[2]??0;
    }
    if(active==='laugh')open=Math.max(open,.41+.22*Math.sin(16*t));
    if(active==='surprise')open=Math.max(open,.45);
    if(active==='fear')open=Math.max(open,.23);
    if(active==='cry')open=Math.max(open,.18+.07*Math.sin(12*t));
    breathIn=follow(breathIn,!speaking&&active==='neutral'?smooth((acting.interest-.68)/.32):0,4.2);
    shownMouth=follow(shownMouth,open,.35<open?27:15);
    open=Math.max(shownMouth,.111*breathIn+.23*strain);
    width-=.09*strain;
    const joy=active==='laugh'?Math.sin(12*t):0;
    aperture=follow(aperture,open,open<.05?55:33);
    rounding=follow(rounding,width,35);
    tears=follow(tears,active==='cry'?1:0,6);
    face(pose,Math.max(blink,groove*smooth((Math.sin(beatPhase*.125-.39)-.51)/.31)),aperture,rounding,lookX,lookY,tears,t,acting.asym+.32*punctuation);
    for(const layer of layers){
      layer.material.opacity=layer.name.includes('tears')?(active==='cry'?.86:0):pose[7];
      layer.visible=layer.material.opacity>.02;
    }
    speed=route?route.move:follow(speed,Math.abs(walk),11);
    turn=route?route.turn:follow(turn,walk,9);
    phase=route?route.phase:phase+dt*6.45*speed;
    const stride=Math.cos(phase-.22)*speed;
    const air=route?.air||0,land=route?.crouch||0;
    const style={character_1:.72,character_2:1.04,character_4:.94,character_3:.84}[current.id];
    const rest=(1-speed)*(1-air);
    const sentence=clamp(t-(t-lastLetter<.21?sentenceAt:start),0,3.8);
    const phrase=smooth(sentence/.33)*smooth((1.85-sentence)/.61);
    const energyHit=Math.max(0,energy-meter);
    meter=follow(meter,energy,3.8);
    accent=follow(accent,energyHit,18);
    eyes=follow(eyes,attentive?lookX:0,4.7);
    curious=follow(curious,active==='surprise'||active==='fear'?1:0,9);
    gesture=follow(gesture,rest*(speaking?phrase*style:0)*(1-caress)*(1-typing)*(1-weight),6);
    lean=follow(lean,rest*(.023*Math.sin(.82*t)+.014*Math.sin(1.37*t)+.047*caress+.044*pose[5]),4);
    const freedom=rest*(1-caress)*(1-typing)*(1-weight)*(1-lie)*(1-hang)*(1-bow)*(1-hobby);
    const listen=clamp(meter*3.4)*freedom;
    fast=follow(fast,smooth((605-bpmInterval)/190)*smooth((meter-.23)/.28),2.5);
    sustainedLevel=follow(sustainedLevel,meter,2.6);
    if(!performing&&sustainedLevel>.16&&rhythmicity>.56)performing=true;
    if(sustainedLevel<.078||rhythmicity<.33)performing=false;
    groove=follow(groove,performing&&freedom>.93&&sit<.02&&!seated&&t>=hobbyEnd&&!held&&!route&&!writingNow?1:0,3.55);
    const dancing=(.22*listen+.76*groove)*style;
    const pulseStep=groove*(.87+.13*fast)*style*freedom*(1-sit);
    const count=beatPhase/(2*Math.PI);
    const cross=Math.sin(beatPhase*.25-.72);
    const flourish=Math.sin(beatPhase*.25);
    const bounce=dancing*(.42+.58*beatPeak)*clamp(720/bpmInterval,.8,1.6);
    const lightStep=current.id==='character_2',waltz=current.id==='character_4';
    const sway=dancing*(lightStep?.85*cross+.15*Math.sin(beatPhase*.5):waltz?.84*cross:cross);
    const nod=groove*(lightStep?.047*Math.cos(beatPhase-.83):waltz?.036*Math.sin(beatPhase*.5):0)+.026*Math.sin(phase*2-.6)*speed-.037*breathIn+.05*land+.023*listen*Math.cos(beatPhase-.35)+.035*bounce+.018*dancing*Math.cos(beatPhase-.4)+weight*(.19+.043*vertical)+.043*gesture*Math.sin(5.2*sentence)+.048*accent+.04*caress+.039*hang;
    const balance=rest*(1-caress)*(1-typing)*(1-weight)*(1-sit)*(1-lie)*(1-hang);
    const idleShift=acting.support+(1.46+.28*fast)*sway+balance*(.055*Math.sin(.71*t)+.027*Math.sin(.36*t+.5));
    const shift=Math.sin(phase-.07)*speed;
    const weightTransfer=-.235*Math.sin(phase)*speed-.32*(route?.pivotStep||0)*(route?.pivotSide||0);
    if(t>nextIdle&&!held&&!speaking&&!speed&&!pet){
      idleStart=t;idleKind=(idleKind+1)%3;nextIdle=t+5.5+Math.random()*6.5
    }
    const f=t-idleStart;
    const idle=idleStart?smooth(f/1.22)*smooth((5.05-f)/1.52)*balance*(1-gesture)*(1-clamp(dancing)):0;
    const glance=idleKind===1?idle:0,read=idleKind===2?idle:0,stretch=idleKind===0?idle:0;
    const breath=Math.sin(2.08*t*style+.19*Math.sin(.72*t));
    const relaxed=balance*(1-gesture)*(1-clamp(dancing));
    const asymmetry=Math.sin(t*.53+.42*Math.sin(t*.29));
    const habit=relaxed*(.55+.32*asymmetry+.13*Math.sin(t*1.4));
    const followGaze=idleKind===1?smooth((f-.24)/1.35)*smooth((5.23-f)/1.4)*balance*(1-gesture):0;
    const leadTurn=route?.lead||0;
    const headTurn=.46*leadTurn-.15*turn+.026*stride+.12*eyes+.02*Math.sin(.93*t)-.72*acting.yaw+.044*lookX;
    rig.Head.rotation.set(pose[5]+.36*hobby+.33*typing+.18*read-.095*stretch+.13*lie+nod-.05*air+.013*breath+.008*open+.012*joy-.032*lookY,headTurn+-.19*groove*flourish+.13*glance-.43*lie,pose[4]+(lightStep?.16:waltz?.087:.134)*groove*Math.sin(beatPhase*.25-.69)-.1*lie+.017*Math.sin(1.34*t)+caress*(.084+.043*Math.sin(t*3.35)-.138*stroke)+.038*gesture);
    rig.UpperBody.rotation.set(.012*breath+.062*accent+.063*speed+.12*land+.127*weight+(.1+.028*Math.sin(t*3.35))*caress+.09*typing+(acting.actor==='character_2'?.087:0)*acting.blend-.051*curious,.17*groove*Math.sin(beatPhase*.25-.71)+.29*leadTurn+.108*stride+.079*gesture+.076*followGaze+.03*eyes-.14*acting.yaw,lean+.061*sway-.13*acting.support+.018*habit-.032*shift+.04*read-.25*angle);
    filterJoint(rig.Head,dt,14,1.58);
    filterJoint(rig.UpperBody,dt,16,1.34);
    group.position.x=idleShift+weightTransfer*Math.cos(turn*1.21);
    group.position.z=-weightTransfer*Math.sin(turn*1.21);
    const step=route?.stride??4.55;
    let left=footPose(rig,'L',phase,step,speed,land+.42*air+.25*bounce,route);
    let right=footPose(rig,'R',phase+Math.PI,step,speed,land+.67*air+.25*bounce,route);
    if(weight>.001){
      for(const [k,sign] of [['L',1],['R',-1]]){
        const lift=weight*(.73+.22*sign+.085*sign*Math.sin(3.1*t)+.1*vertical+.14*sign*legLag);
        const leg=rig['LegD_'+k];
        leg.rotation.x-=.36*lift+sign*.135*weight;
        rig['KneeD_'+k].rotation.x+=lift;
        rig['AnkleD_'+k].rotation.x+=.26*weight;
        if(sign===1)left=-leg.rotation.x;else right=-leg.rotation.x;
      }
    }
    // Counter-rotate the legs as the pelvis moves so the planted feet stay put.
    for(const [k,sign] of [['L',1],['R',-1]]){
      const shin=rig['KneeD_'+k],ankle=rig['AnkleD_'+k];
      const compensation=(idleShift+weightTransfer)/Math.max(1,-shin.position.y-ankle.position.y);
      rig['LegD_'+k].rotation.z=.64*(legLag-angle)+sign*.037*weight-compensation;
      ankle.rotation.z=compensation;
      ankle.rotation.y=sign*.065*(1-speed)*(1-weight)+(route?.feet?.[k]?.twist||0);
      rig['LegD_'+k].rotation.y=sign*.036*balance-.043*shift;
    }
    if(pulseStep>.001){
      for(const k of ['L','R']){
        const side=k==='L'?1:-1;
        // Each foot travels only during its own swing. Keep it planted on
        // the other three counts while the pelvis passes over it.
        const u=(count+(side>0?0:2))%4;
        const stepOut=smooth((u-.08)/.84),stepIn=smooth((u-3.08)/.84);
        const travel=side*(stepOut-stepIn-.5)*pulseStep*(1.47+.51*fast);
        const off=Math.sin(Math.PI*(stepOut-stepIn))**2;
        const lift=off*pulseStep;
        const dip=.5+.5*Math.cos(beatPhase-.36);
        const knee=lift*(lightStep?.68:current.id==='character_1'?.24:waltz?.33:.43)+pulseStep*(.045+.17*dip);
        rig['LegD_'+k].rotation.x-=knee*.54;
        rig['KneeD_'+k].rotation.x+=knee;
        rig['AnkleD_'+k].rotation.x+=knee*(-.46+.75*off);
        rig['LegD_'+k].rotation.z+=travel/Math.max(1,-rig['KneeD_'+k].position.y-rig['AnkleD_'+k].position.y);
        rig['AnkleD_'+k].rotation.z-=travel/9;
        if(side>0)left+=knee*.54;else right+=knee*.54;
      }
    }
    if(hang>.001){
      for(const k of ['L','R']){
        const bend=hang*(k==='L'?.64+.07*Math.sin(t*2.1):.24+.05*Math.sin(t*1.9));
        rig['LegD_'+k].rotation.x-=bend*.42;
        rig['KneeD_'+k].rotation.x+=bend;
        rig['AnkleD_'+k].rotation.x+=.12*hang;
        rig['LegD_'+k].rotation.z+=hang*((k==='L'?-.037:.018)+.025*Math.sin(t*1.7));
        rig['LegD_'+k].rotation.y+=hang*(k==='L'?.18:-.1);
      }
      left+=.19*hang;right+=.09*hang;
    }
    if(lie>.001){
      for(const side of ['L','R']){
        const bend=side==='L'?.45:.095;
        rig['LegD_'+side].rotation.x-=bend*lie;rig['KneeD_'+side].rotation.x+=bend*lie*2.02;
        rig['AnkleD_'+side].rotation.x-=.14*lie;
      }
      left+=.52*lie;right+=.12*lie;
    }
    if(sit>.001){
      for(const side of ['L','R']){
        const swing=.048*Math.sin(3*t+(side==='L'?0:1.5));
        const leg=rig['LegD_'+side],knee=rig['KneeD_'+side],foot=rig['AnkleD_'+side];
        leg.rotation.x-=1.16*sit;knee.rotation.x+=(1.17+swing)*sit;foot.rotation.x+=.15*sit;
      }
      left+=1.16*sit;right+=1.16*sit;
      rig.UpperBody.rotation.x+=.09*sit;
    }
    rig.UpperBody2.rotation.set(.019*joy+.025*open+.035*gesture,.03*Math.cos(phase-.48)*speed,-.012*shift+.014*Math.sin(1.6*t));
    for(const [side,sign] of [['L',1],['R',-1]]){
      const swing=route?.feet?damp('swing'+side,clamp(route.feet[side].reach/1.85,-1,1),dt,13,5):sign*Math.cos(phase-.16)*speed;
      const arm=rig['Arm_'+side], elbow=rig['Elbow_'+side], hand=rig['Wrist_'+side];
      const lead=side===(current.id==='character_4'||current.id==='character_3'?'L':'R');
      const cycle=t*.63+({character_1:0,character_4:1.3,character_3:2.4,character_2:4}[current.id]);
      

      const personal={character_1:lead?.94:.55,character_2:lead?.34:.56,character_4:lead?.8:.26,character_3:lead?.46:1.02}[current.id];
      const restBend=relaxed*(.15+.033*Math.sin(cycle+sign))+personal*.20*habit+.13*read;
      const shoulder=rig['Shoulder_'+side];
      if(shoulder){
        const rise=groove*(lightStep?.045*sign*Math.cos(beatPhase*.5):waltz?.023*sign*Math.sin(beatPhase*.25):0)+.026*swing+.011*breath+.04*gesture*(lead?1:.22)+.19*weight+.18*hang+.03*stretch;
        shoulder.rotation.z=sign*rise;
        shoulder.rotation.y=-sign*(.024*restBend+.03*read);
      }
      const explain=gesture*(lead?1:.14)*(1-weight);
      
      const petRelax={character_1:.28,character_4:.2,character_3:.33,character_2:.13}[current.id];
      const flex=petRelax*caress+.26*curious+.115*meter+.12*pose[7];
      const trailing=Math.cos(phase-.86)*sign*speed;
      arm.rotation.set(.046+swing*(lead?.147:.115)+.027*trailing-.05*explain-.14*read-(sign>0?.21:.55)*lie-.09*sit-.18*air+.17*land,
        -sign*(.037*speed+.14*explain),-sign*(.636+.009*breath-.027*speed-.04*explain-.25*air-.025*sit-.024*curious-.015*weight-.061-.032*stretch),'XZY');
      elbow.rotation.set(-.238+.06*trailing-(lead?.34:.12)*speed+.098*swing-.74*explain-flex-.16*read-(sign>0?1.1:.48)*lie-(side==='L'?.065:.175)*weight-.29*air,
        sign*.085*explain,sign*(.026+.085*explain),'XZY');
      hand.rotation.set(.082+.053*swing+.046*sign*shift+.13*explain+.024*Math.sin(2.1*t+sign),sign*(.05+.46*explain),-sign*(.04+.08*flex));
      // Relax the arms forward, then curl the fingers around the picked surface.
      arm.rotation.x-=.16*restBend+.25*dancing;
      arm.rotation.z+=sign*(.009*relaxed+.012*Math.sin(cycle)*relaxed+.15*dancing+.33*hang);
      elbow.rotation.x-=restBend+dancing*(.64+.28*Math.sin(beatPhase*.5+sign));
      elbow.rotation.z-=sign*(.32*restBend+.12*dancing);
      hand.rotation.y+=sign*(.29*restBend);
      hand.rotation.x+=.12*restBend;
      for(const n of ['Thumb0','Thumb1','Thumb2'])rig[n+'_'+side]?.quaternion.identity();
      for(const [j,digit] of ['IndexFinger','MiddleFinger','RingFinger','LittleFinger'].entries()){
        for(let k=1;k<=3;k++){
          const joint=rig[digit+k+'_'+side];
          if(joint)joint.rotation.set(0,0,-sign*(.122+j*.042+.021*Math.sin(3*t+j*.71)+.038*caress-.072*explain+.41*hang+.055*restBend+.05*acting.blend+(.165+(j===0&&side==='R'?.08*Math.sin(t*13):0))*typing+.09*weight+.09*bow));
        }
      }
    }
    const busy=Math.max(weight,hang,sit,lie,typing);
    if(caress>.001){
      const lift=caress*(current.id==='character_2'?.178:.043);
      rig.Arm_L.rotation.z+=lift;
      rig.Arm_R.rotation.z-=lift;
    }
    // Release both hands during the pivot, then follow the opposite foot.
    const walkingPose=route && !route.jump && !route.settle;
    acting.walk=smooth(damp('walkHands',walkingPose ? 1 : 0,dt,9,3));
    acting.swing=damp('armStride',route?.feet ? (route.feet.R.reach-route.feet.L.reach)/3.4 : 0,dt,16,6);
    acting.blend=Math.max(acting.blend,acting.walk)*(1-smooth(busy))*(1-air);
    // Crossfade directly from the supported rest, bypass the open bind pose.
    if(Math.max(hang,sit,lie,typing)>.001){
      const rest={...acting,blend:(1-weight)*(1-speed)*(1-air)*(1-smooth(Math.max(hang,sit,lie,typing)))};
      constrainArms(rig,group,0,rest,0,current.phone,t,0,0);
    }
    constrainArms(rig,group,hang,acting,typing,current.phone,t,sit,lie);
    if(groove>.001)constrainArms(rig,group,0,acting,0,current.phone,t,0,0,{amount:smooth(groove),seated:sit,dance:current.id,phase:beatPhase,fast});
    if(hobby>.001)constrainArms(rig,group,0,acting,0,current.phone,t,0,0,{amount:smooth(hobby),seated:sit,hobby:current.id,clock:t-hobbyStart});
    for(const lifted of [false,true]){
      if((lifted?weight:bow)<=.001)continue;
      const amount=smooth(lifted?weight:bow)*(1-Math.max(lifted?sit:0,lie,hang,typing));
      constrainArms(rig,group,0,acting,0,current.phone,t,0,0,{amount,seated:sit,bow:!lifted,swing:legLag});
    }
    if(!armHistory.length){
      for(const name of ['Arm','Elbow','Wrist'])for(const side of ['L','R']){
        const bone=rig[name+'_'+side];
        armHistory.push({bone,previous:bone.quaternion.clone(),rate:name==='Wrist'?17:23,limit:name==='Arm'?5.9:8.3});
      }
    }else softenArms(dt);
    group.rotation.order='ZXY';group.rotation.y=damp('yaw',acting.yaw+1.21*turn+.18*sit+.26*weight+1.49*lie,dt,23,3.8);
    group.rotation.z=angle+lie*1.57;
    group.position.x+=5.1*angle+10*lie;
    dynamics.update(dt,group.rotation.y+rig.Head.rotation.y,rig.Head.rotation.x,rig.Head.rotation.z,speed+.43*air,shift+.64*accent+.44*sway,left,right,angle,velocity,vertical*weight);
    group.position.y=0;
    group.updateMatrixWorld(true);
    const clock=t-hobbyStart;
    const song=current.id==='character_4'&&hobby>.65?score(clock):null;
    piano(hobbyEnd&&song?song:null,volume,monitor);
    articulate(current,t,hobby,typing,song,groove,beatPhase,clock);
    if(hobby>.001||current.wasBusy){
      current.pastime(group.worldToLocal(rig.Neck.getWorldPosition(vec())),clock,smooth(hobby),song);
      current.wasBusy=hobby>.001;
    }
    dynamics.drape(dt,group,rig);
    current.colliders(hobby);current.guard.fit();
    let lowest=Infinity;
    const foot=vec();
    for(const i of current.solePoints){
      current.soles.getVertexPosition(i,foot);
      lowest=Math.min(lowest,foot.y);
    }
    group.position.y=-.062+weight*(.38+.09*vertical)-(Number.isFinite(lowest)?lowest:floor);
    if(lie>.001){
      // Contact at shoulder, pelvis and heels. Do not raise the body to
      // accommodate a loose lock of hair or skin every vertex on the CPU.
      let support=Infinity;
      for(const [name,pad] of [['UpperBody2',1.82],['LegD_L',1.54],['LegD_R',1.54],['Head',1.43],['AnkleD_L',.64],['AnkleD_R',.64]]){
        support=Math.min(support,rig[name].matrixWorld.elements[13]-pad);
      }
      group.position.y+=(-.062-support-group.position.y)*smooth(lie);
    }
    if(hang>.001){
      // Place the middle of each curled hand on the actual window edge.
      const palmY=k=>{
        const wrist=rig['Wrist_'+k].matrixWorld.elements[13];
        const knuckle=rig['MiddleFinger1_'+k]?.matrixWorld.elements[13]??wrist+.7;
        return knuckle;
      };
      const gripHeight=.5*(palmY('L')+palmY('R'));
      const hook=284*21.6/(309*camera.zoom)-.07;
      group.position.y+=(hook-gripHeight-group.position.y)*smooth(hang);
    }
    renderer.render(scene,camera);
  }
  // Screen-space capsules avoid stalling the render queue on a GPU readback.
  const point=vec(),p=vec(),q=vec(),canvasScale=vec(8.6,10.8,0);
  function hit(x,y){
    if(!current||x<0||y<0||x>=1||y>=1)return false;
    if(current.generic){
      if(current.empty)return Math.hypot(x-.5,y-.57)<.24;
      const ray=new T.Raycaster();
      ray.setFromCamera(new T.Vector2(2*x-1,1-2*y),camera);
      return ray.intersectObject(current.group,true).length>0;
    }
    const {rig}=current;
    const project=(b,out)=>out.setFromMatrixPosition(b.matrixWorld).project(camera).multiply(canvasScale);
    point.set((2*x-1)*8.6,(1-2*y)*10.8,0);
    function near(a,b,radius,head=false){
      project(a,p);project(b,q);
      if(head)q.y+=1.46*camera.zoom;
      q.sub(p);
      const u=clamp(((point.x-p.x)*q.x+(point.y-p.y)*q.y)/Math.max(1e-6,q.lengthSq()));
      return p.addScaledVector(q,u).distanceToSquared(point)<(camera.zoom*radius)**2;
    }
    if(near(rig.Head,rig.Head,1.68,true)||near(rig.Neck,rig.UpperBody2,1.76))return true;
    for(const k of ['L','R']){
      const leg=rig['LegD_'+k],knee=rig['KneeD_'+k],foot=rig['AnkleD_'+k];
      const arm=rig['Arm_'+k],elbow=rig['Elbow_'+k],wrist=rig['Wrist_'+k];
      if(near(rig.UpperBody2,leg,1.61)||near(leg,knee,1.02)||near(knee,foot,.65)||
         near(foot,foot,.91)||near(arm,elbow,.79)||near(elbow,wrist,.65)||
         near(wrist,rig['MiddleFinger3_'+k]||wrist,.64))return true;
    }
    return false;
  }
  function studio(close){
    const floor=scene.getObjectByName('studioFloor');
    if(!floor){
      const plane=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.25,color:0x493960}));
      plane.rotation.x=-Math.PI/2;
      plane.name='studioFloor';plane.receiveShadow=true;scene.add(plane);
      renderer.shadowMap.enabled=true;
      renderer.shadowMap.type=T.PCFSoftShadowMap;
      key.castShadow=true;
      key.position.set(-10,26,10);
      key.shadow.mapSize.set(1024,1024);
      Object.assign(key.shadow.camera,{left:-16,right:16,top:17,bottom:-17,far:65});
      key.shadow.camera.updateProjectionMatrix();
    }
    for(const mesh of current.parts.values()) mesh.castShadow=!mesh.material.transparent;
    camera.zoom=close?4.25:.95;
    camera.left=-10.8*canvas.width/canvas.height;
    camera.right=-camera.left;
    camera.position.set(0,close?current.origin.y+.16:13.6,44);
    camera.rotation.x=close?0:-.085;
    camera.updateProjectionMatrix();
  }
  function clearance(){
    const {rig,group}=current,inv=group.matrixWorld.clone().invert();
    const pos=name=>vec().setFromMatrixPosition(rig[name].matrixWorld).applyMatrix4(inv);
    const center=pos('UpperBody2'),hands=[];
    for(const k of ['L','R'])for(const n of ['Wrist','IndexFinger3','MiddleFinger3','LittleFinger3']){
      const p=pos(n+'_'+k).sub(center);
      hands.push([Math.hypot(p.x/1.82,(p.y+.67)/3.46,(p.z+.48)/1.67),p.x*(k==='L'?1:-1)]);
    }
    return hands.reduce((a,b)=>a.map((x,i)=>Math.min(x,b[i])));
  }
  function detail(yaw=0,pitch=.5,scale=4){
    const c=camera.clone(),p=current.rig.Neck.getWorldPosition(vec());
    p.add(vec(0,current.id==='character_4'?-3.45:-2.69,2.64).applyQuaternion(current.group.quaternion));
    c.position.copy(p).add(vec(30*Math.sin(yaw)*Math.cos(pitch),30*Math.sin(pitch),30*Math.cos(yaw)*Math.cos(pitch)));
    c.lookAt(p);c.zoom=scale;c.updateProjectionMatrix();renderer.render(scene,c);
    const at=b=>b.getWorldPosition(vec());
    const tips={};
    for(const side of ['L','R'])for(const name of ['Thumb','IndexFinger','MiddleFinger','RingFinger','LittleFinger']){
      const joint=n=>current.rig[n+'_'+side].getWorldPosition(vec()).sub(at(current.rig.Neck)).applyQuaternion(current.group.quaternion.clone().invert()).toArray().map(a=>+a.toFixed(2));
      if(side==='L'&&name==='Thumb')tips.base=['Wrist','IndexFinger1','LittleFinger1','Thumb0','Thumb1','Thumb2'].map(joint);
      const end=current.rig[name+(name==='Thumb'?2:3)+'_'+side];
      const l=at(end),pt=l.clone().addScaledVector(l.clone().sub(at(current.rig[name+(name==='Thumb'?1:2)+'_'+side])).normalize(),.165);
      const local=pt.sub(at(current.rig.Neck)).applyQuaternion(current.group.quaternion.clone().invert());
      tips[side+name]=local.toArray().map(x=>+x.toFixed(3));
    }
    return tips;
  }
  return {warnings:()=>current?.warnings||[],detail,output:(level,record)=>{volume=clamp(level);monitor=record},practice,busy:()=>hobby>.1,clearance,select,draw,writing,feel,rhythm,headAt,jointAt,interact,glyph,speak,pointer,hit,frame,studio,travel,
    metrics:()=>!current?{}:current.generic?{generic:true,empty:!!current.empty,clip:current.activeClip?.()}:({
      ...current.guard.metrics(),
      bangs:[...current.parts.values()].some(p=>p.name==='hair_bangs'),
      hair:Math.max(...Array.from(current.dynamics.strands.values(),s=>Math.hypot(s.bone.rotation.x,s.bone.rotation.z))),
      hem:Math.max(...current.dynamics.rings.map(r=>Math.abs(r.a.q))),
      floor:current.group.position.y,
      knee:current.rig.KneeD_L.rotation.x,
      propVisible:!!current.group.getObjectByName('activityProp')?.visible,
      boneCount:current.dynamics.strands.size,panels:current.dynamics.rings.length
    }),
    resize:(w,h)=>renderer.setSize(w,h,false),background:color=>{scene.background=new T.Color(color)}};
}
window.createAvatar=create;

