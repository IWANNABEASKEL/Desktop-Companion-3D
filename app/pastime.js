import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const v=(...a)=>new T.Vector3(...a);
// Props and their grips use the same frame, relative to the neck.
const up=v(1,0,0);
export const notebookTilt=-.56;
export const bob=t=>.035*Math.sin(2.6*t);
export const paperVector=p=>p.applyAxisAngle(up,notebookTilt);
export function paperPoint(t,p){
 return paperVector(p).add(v(0,-3.57+bob(t),3.03));
}
export function writingPose(t){
 const cycle=t%3.2,u=Math.min(1,cycle/2.68);
 const reset=Math.max(0,(cycle-2.68)/.52);
 const x=.52-.92*u+.92*reset*reset*(3-2*reset);
 const line=Math.floor(t/3.2)%3;
 const z=.26-.23*(line+(((line+1)%3)-line)*reset*reset*(3-2*reset));
 const lift=Math.sin(Math.PI*reset)**2;
 const tip=v(x+.035*Math.sin(19*t),.20+.105*lift,z+.076*Math.sin(14*t));
 const grip=paperPoint(t,tip.clone().add(v(-.34,.62,-.055)));
 const wrist=grip.clone().add(v(-1.14,.49,-.26));
 return {tip,grip,wrist};
}
export function pastime(id,group){
 const root=new T.Group();root.name='activityProp';group.add(root);root.visible=false;
 function put(parent,geo,color,x,y,z){
  const o=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.72}));
  parent.add(o);o.position.set(x,y,z);return o;
 }
 const box=(p,c,x,y,z,w,h,d,r=.025)=>put(p,new RoundedBoxGeometry(w,h,d,1,r),c,x,y,z);
 const ink=0x29233b,cream=0xfff1cd,gold=0xdba55b;
 const keys=[],lines=[];let pen,berry;
 if(id==='character_1'){
   for(const s of [-1,1]){
    const leaf=new T.Group();root.add(leaf);leaf.rotation.y=s*.29;
    box(leaf,0x563460,s*.91,0,0,1.86,2.12,.13);
    box(leaf,cream,s*.9,.02,-.115,1.73,2,.114);
    for(let i=0;i<10;i++)box(leaf,0x554452,s*.9,.72-.15*i,-.178,1.24-(i%4)*.06,.023,.009);
    for(const y of [-.88,.88])box(leaf,gold,s*.92,y,.072,1.56,.041,.025);
    for(const x of [.16,1.68])box(leaf,gold,s*x,0,.073,.04,1.77,.025);
    if(s>0)box(leaf,gold,.92,.14,.08,.38,.38,.03).rotation.z=.785;
   }
   box(root,0x44283c,0,0,0,.23,2.15,.24,.09);
   box(root,0xbe445f,.22,-1.14,-.15,.12,.67,.03);
 }else if(id==='character_2'){
   box(root,0xd85b69,0,0,0,2.76,.24,1.85,.09);
   box(root,cream,0,.145,0,2.56,.104,1.69);
   for(let i=-4;i<5;i++)box(root,ink,i*.27,.17,.76,.055,.22,.29);
   for(let row=0;row<3;row++){
     const pts=Array.from({length:97},(_,i)=>{
       const p=writingPose(row*3.2+2.68*i/96).tip;
       p.y=.201;return p;
     });
     const inkLine=new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color:ink}));
     root.add(inkLine);lines.push(inkLine);
   }
   pen=new T.Group();root.add(pen);
   box(pen,0xf9aa36,0,.69,0,.094,1.31,.094);
   box(pen,0xfb8096,0,1.42,0,.11,.16,.11);
   box(pen,ink,0,.02,0,.064,.1,.064);
   pen.quaternion.setFromUnitVectors(v(0,1,0),v(-.34,.62,-.055).normalize());
 }else if(id==='character_4'){
   box(root,ink,0,-.054,0,4.16,.37,1.56,.1);
   for(let i=0;i<14;i++){
    keys.push(box(root,0xfff9ea,(i-6.5)*.265,.198,-.1,.254,.146,1.13));
    if(![3,6].includes(i%7))box(root,ink,(i-6)*.265,.34,.24,.14,.16,.51);
   }
   box(root,0xc49952,0,0,.79,.91,.07,.03);
   for(const s of [-1,1]){
     const strap=new T.CatmullRomCurve3([v(s*.84,3.65,-3.26),v(s*.96,3.37,-2.18),v(s*1.12,2.7,-1.55),v(s*1.97,0,-.51)]);
     put(root,new T.TubeGeometry(strap,20,.072,7,false),0x49324a,0,0,0);
     box(root,gold,s*1.97,.1,-.51,.18,.2,.22);
   }
 }else{
   put(root,new T.CylinderGeometry(1.26,1.07,.14,32),cream,0,-.43,0);
   const lip=put(root,new T.TorusGeometry(1.24,.044,8,40),cream,0,-.36,0);
   lip.rotation.x=Math.PI/2;
   put(root,new T.CylinderGeometry(.74,.5,.79,18),0xe985a4,0,.015,0);
   for(let i=0;i<3;i++)put(root,new T.SphereGeometry(.75-i*.17,18,12),i===1?0xffbecc:0xffedda,0,.46+.24*i,0).scale.y=.53;
   berry=put(root,new T.SphereGeometry(.22,16,10),0xbc2549,0,1.25,0);
   berry.scale.y=1.16;
 }
 return function update(neck,t,w,song){
  root.visible=w>.49;
  const p=Math.min(1,Math.max(0,(w-.49)/.44));root.scale.setScalar(p*p*(3-2*p));
  const wave=Math.sin(t*2.6),tap=Math.sin(t*8);
  const y=id==='character_1'?-2.43:id==='character_4'?-3.92:-3.57;
  root.position.copy(neck).add(v(0,y+.035*wave,id==='character_4'?3.47:3.03));
  root.rotation.x=id==='character_1'?1.03+.034*Math.sin(t*1.54):id==='character_2'?notebookTilt:0;
  if(pen){pen.position.copy(writingPose(t).tip);lines.forEach((line,i)=>line.geometry.setDrawRange(0,Math.max(0,Math.min(97,1+Math.floor((t%9.6-3.2*i)*96/2.68)))))}
  if(berry)berry.position.y=1.21+cherry(t);
  if(keys.length&&song)for(let i=0;i<keys.length;i++){
   const j=song.keys.indexOf(i);
   keys[i].position.y=.198-(j<0?0:.087*song.pressed[j]);
  }
 };
}
export const release=t=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,(t-2.8)/.73)));export const cherry=t=>.98*(1-Math.min(1,Math.max(0,(t-1.1)/1.6))**2*(3-2*Math.min(1,Math.max(0,(t-1.1)/1.6))));
export function pastimePose(id,s,t){
 const a=Math.sin(2.6*t),b=Math.sin(t*8);
 const pole=[s*2.46,-2.65,-.82];
 if(id==='character_1')return [[s*2.30,-3.075+bob(t),2.31],pole,[-s*.74,.43,.44]];
 if(id==='character_4')return [[s*1.105,-3.17+bob(t),1.93],[s*1.91,-2.79,-1.08],[-s*.06,-.3,1]];
 if(id==='character_2')return s>0?[paperPoint(t,v(1.46,-.34,-.28)).toArray(),pole,[-.94,.14,.18]]:
   [writingPose(t).wrist.toArray(),[-2.59,-2.78,-.89],[.87,-.41,.16]];
 return s>0?[[1.31,-4.265+bob(t),2.73],pole,[-.74,.05,.76]]:[[-1.09-.99*release(t),-1.61+cherry(t)+.32*release(t),2.86],pole,[.74,-.33,.28]];
}

export function dancePose(id,s,p,fast){
 const shift=Math.sin(p*.25-.35),swing=Math.sin(p*.5-.65),rise=.5+.5*Math.cos(p-.48);
 const back=[[s*.92,-4.78+.12*shift*s,-2.25],[s*1.35,-2.38,-2.27],[-s*.36,-1,-.21]];
 if(id==='character_1')return back;
 const beat=s*swing;
 if(id==='character_4')return [[s*.76,-4.77+.09*shift*s,-2.27],[s*1.38,-2.54,-2.34],[-s*.48,-1,-.12]];
 if(id==='character_3')return [[s*(2.46+.15*shift),-3.12+.39*beat+.14*rise,2.15],[s*1.86,-3,-1.1],[-s*.26,.75,.45]];
 return [[s*(1.11+.13*shift),-4.58+.16*beat,-2.24],[s*1.57,-2.58,-2.32],[-s*.52,-.93,-.2]];
}
