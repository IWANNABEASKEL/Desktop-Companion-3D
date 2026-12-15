import {writingPose,paperVector,paperPoint,bob,cherry,release} from './pastime.js';
import * as T from 'three';
const v=(...a)=>new T.Vector3(...a),q=()=>new T.Quaternion();
const sat=x=>Math.max(0,Math.min(1,x));
const smooth=x=>sat(x)**2*(3-2*sat(x));
const fingers=['IndexFinger','MiddleFinger','RingFinger','LittleFinger'];
function frame(forward,thumb){
 const x=forward.normalize(),z=thumb.projectOnPlane(x).normalize();
 return q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,z.clone().cross(x),z));
}
function orient(j,axis,direction,blend){
 const parent=j.parent.getWorldQuaternion(q()).invert();
 const goal=direction.clone().normalize().applyQuaternion(parent);
 const rot=q().setFromUnitVectors(axis.clone().normalize(),goal);
 j.quaternion.slerp(rot,blend);
}
// Solve two phalanges in their bend plane. The final segment includes the fingertip.
// MMD inserts helper bones between anatomical joints. Accumulate their
// bind offsets, otherwise a segment points toward the model origin.
function offset(child,parent){
 if(child.userData.span)return child.userData.span;
 const axis=v();let b=child;
 while(b&&b!==parent){axis.add(b.position);b=b.parent}
 return child.userData.span=axis;
}
function reach(j1,j2,j3,end,pole,w){
 const origin=j1.getWorldPosition(v()),dir=end.clone().sub(origin);
 const first=offset(j2,j1),second=offset(j3,j2);
 const a=first.length(),b=second.length()+.165;
 const d=Math.max(Math.abs(a-b)+.001,Math.min(a+b-.001,dir.length()));
 dir.normalize();
 const x=(a*a-b*b+d*d)/(2*d);
 const bend=dir.clone().multiplyScalar(x).addScaledVector(pole.projectOnPlane(dir).normalize(),Math.sqrt(Math.max(0,a*a-x*x)));
 orient(j1,first,bend,w);
 orient(j2,second,end.clone().sub(j2.getWorldPosition(v())),w);
 j3.quaternion.slerp(q(),w);
}
export function articulate(current,t,hobby,typing,song,dance,phase,bookTime){
 const {id,group,rig,phone}=current;
 const keys=id==='character_4'?smooth((hobby-.63)/.33):0;
 const book=id==='character_1'?smooth((hobby-.62)/.34):0;
 const text=smooth((typing-.6)/.36);
 const curl=smooth((hobby-.59)/.38);
 if(!keys&&!book&&!text&&!curl&&!dance)return;
 const neck=rig.Neck.getWorldPosition(v());
 const toWorld=p=>p.applyQuaternion(group.quaternion).add(neck);
 for(const [side,s] of [['L',1],['R',-1]]){
   const bone=n=>rig[n+'_'+side],wrist=bone('Wrist');
   const hand=(direction,thumb,mix)=>{
     const fix=frame(v(.78*s,-.625,0),v(0,0,1)).invert();
     const goal=frame(direction,thumb).multiply(fix).premultiply(group.quaternion);
     wrist.quaternion.slerp(goal.premultiply(wrist.parent.getWorldQuaternion(q()).invert()),mix);
   };
   const tap=Math.pow(Math.max(0,Math.cos(2*Math.PI*(t*3.56+.15*Math.sin(4*t))+(s>0?0:Math.PI))),2);
   if(keys)hand(v(-s*.05,-.04,1),v(-s,0,0),keys);
   if(book)hand(v(-s*.92,.2,.38),v(0,.6,.82),book);
   if(text)hand(v(-s*.26,.89,.48),v(0,.53,-1),text);
   const craft=curl&&s<0&&(id==='character_2'||id==='character_3');
   const berry=id==='character_3';
   const center=craft?(berry?v(-.99*release(bookTime),-2.38+.32*release(bookTime)+cherry(bookTime)+.035*Math.sin(bookTime*2.6),3.26):writingPose(bookTime).grip):null;
   if(craft)hand(berry?v(.84,-.46,.28):v(.86,-.22,.43),v(.15,0,-1),curl);
   const support=curl&&s>0&&(id==='character_2'||berry);
   if(support)hand(berry?v(-1,-.071,.09):paperVector(v(-1,-.045,.12)),berry?v(0,0,1):paperVector(v(0,0,1)),curl);
   const thumb=[0,1,2].map(k=>bone('Thumb'+k));
   if(support&&thumb.every(Boolean)){
     const p=berry?v(.9,-3.89+bob(bookTime),3.91):paperPoint(bookTime,v(.92,-.22,.63));
     reach(...thumb,toWorld(p),v(.68,-.18,1).applyQuaternion(group.quaternion),curl);
   }else if(craft&&thumb.every(Boolean)){
     reach(...thumb,toWorld(center.clone().add(v(0,.02,berry?-.18:-.068))),v(-.3,.4,-1).applyQuaternion(group.quaternion),curl);
   }else if(text&&thumb.every(Boolean)){
     const point=phone.localToWorld(v(s*(.255+.09*Math.sin(t*5+s)),-.45+.13*Math.sin(t*7+s),-.14-.145*(1-tap)));
     reach(...thumb,point,v(s*.34,.7,-1).applyQuaternion(group.quaternion),text);
   }else if(book&&thumb.every(Boolean)){
     reach(...thumb,toWorld(v(s*1.72,-1.98+bob(bookTime),1.94)),v(s,.3,-.8).applyQuaternion(group.quaternion),book);
   }else if(thumb.every(Boolean)){
     thumb[0].rotation.z=s*(book*.37+keys*.14+dance*.26);
     thumb[1].rotation.z=-s*(book*.18+dance*.32+keys*.11);
   }
   for(const [j,f] of fingers.entries()){
     const bones=[1,2,3].map(k=>bone(f+k));
     if(!bones.every(Boolean))continue;
     if(craft&&j===0){
       reach(...bones,toWorld(center.clone().add(v(0,.05,berry?.18:.075))),v(0,1,.45).applyQuaternion(group.quaternion),curl);
     }else if(text){
       const p=phone.localToWorld(v(s*(.24+.073*j),.04-.195*j+(s<0?.32:0),.151));
       reach(...bones,p,v(s*.32,.25,1).applyQuaternion(group.quaternion),text);
     }else if(book){
       const bend=.124+j*.016;
       bones.forEach((b,i)=>b.rotation.z+=(-s*bend*[.59,1,.52][i]-b.rotation.z)*book);
     }else if(support){
       bones.forEach((b,i)=>b.rotation.z+=(-(berry ? [.019,.035,.032][i]+j*.003 : (.021+j*.003)*[.68,1,.6][i])-b.rotation.z)*curl);
     }else if(keys&&song){
       const idx=s>0?1:0;
       const key=s>0?9+j:4-j;
       const press=key===song.keys[idx]?song.pressed[idx]:0;
       const y=-3.92+.198+.073+.061+.035*Math.sin(bookTime*2.6)+.18*(1-press)-.087*press;
       const point=toWorld(v((key-6.5)*.265,y,3.25-(j===3?.09:0)));
       reach(...bones,point,v(0,1,.45).applyQuaternion(group.quaternion),keys);
     }else{
       const moving=(.5+.5*Math.sin(phase*.5+s+j*.28));
       const grip=book*(.025+j*.024+.03*Math.sin(bookTime*2+j))+
         text*(.094+.036*j+.022*tap)+dance*((id==='character_3'?.62:.19)+j*.058+.09*moving)+
         (id==='character_3'||id==='character_2'?curl*(s<0?.37:.15):0);
       bones.forEach((b,i)=>b.rotation.z-=s*grip*[.69,1,.52][i]);
     }
     if(berry&&craft)bones.forEach((b,i)=>b.quaternion.rotateTowards(q(),Math.max(0,b.quaternion.angleTo(q())-[.77,1.12,.68][i])));
   }
 }
}
