// Acceleration-driven, damped angular springs. Integrate in bounded substeps,
// including at low refresh rates. Each agent owns its velocities.
const bound=(n,m)=>Math.max(-m,Math.min(n,m));
const axis=()=>({q:0,v:0});
function solve(s,goal,h,w,damping,limit) {
  s.v+=h*(w*w*(goal-s.q)-2*damping*w*s.v);
  s.q+=h*s.v;
  if(Math.abs(s.q)>limit){s.q=bound(s.q,limit);s.v*=.2}
  return s.q;
}
export function secondary(parts,bones,pivots) {
  // Names in some GLBs are truncated or non-Unicode. Follow skin weights.
  const strands=new Map(),panels=new Map();
  for(const m of parts.values()){
    const name=m.name;
    if(!/^(hair_|blouse_ribbon)/.test(name))continue;
    const {skinIndex:j,skinWeight:w}=m.geometry.attributes;
    for(let i=0;i<j.count;i++)for(let k=0;k<4;k++){
      if(w.getComponent(i,k)<.01)continue;
      const index=j.getComponent(i,k),bone=bones[index];
      if(strands.has(bone)||!bone||bone.name==='Head')continue;
      let p=bone,depth=0;
      while(p && p.name!=='Head'){p=p.parent;depth++}
      const ribbon=/Ribbon/.test(bone.name);if(!p&&!ribbon)continue;
      const tail=/ponytail|ribbon|twintails/.test(name);
      const back=/back/.test(name);
      const fringe=/bang|bow|clip/.test(name);
      strands.set(bone,{bone,x:axis(),z:axis(),depth,tail,back,fringe,ribbon,side:Math.sign(pivots[index].x)});
    }
  }
  for(const [i,b] of bones.entries()){
    const m=/^Skirt_(\d+)_(\d+)$/.exec(b.name);
    if(!m)continue;
    const [row,panel]=m.slice(1).map(Number);
    if(!panels.has(panel)){
      const {x,z}=pivots[i],len=Math.hypot(x,z)||1;
      panels.set(panel,{nx:x/len,nz:z/len,links:[],a:axis(),tip:axis(),hem:axis()});
    }
    panels.get(panel).links[row]=b;
  }
  const rings=[...panels.values()].sort((a,b)=>Math.atan2(a.nz,a.nx)-Math.atan2(b.nz,b.nx));
  // Verlet particles at the tips of the longer hair bones. Solve in rig space
  // with a length constraint, a bend limit and chest/shoulder colliders.
  const locks=[...strands.values()].filter(s=>!s.ribbon&&!s.fringe&&s.depth>1&&s.bone.children.length)
    .sort((a,b)=>a.depth-b.depth);
  for(const s of locks){
    s.tip=s.bone.children[0].position.clone();
    s.length=s.tip.length();
    s.ready=false;
  }
  const point=pivots[0].clone(),root=point.clone(),rest=point.clone(),axisDir=point.clone();
  const rotation=bones[0].quaternion.clone(),correction=rotation.clone();
  let forceX=0,forceY=0;
  function drape(dt,group,rig){
    if(!locks.length)return;
    const inverse=group.matrixWorld.clone().invert();
    const center=point.setFromMatrixPosition(rig.UpperBody2.matrixWorld).applyMatrix4(inverse).clone();
    const shoulders=['L','R'].map(k=>point.setFromMatrixPosition(rig['Arm_'+k].matrixWorld).applyMatrix4(inverse).clone());
    const capsules=[];
    for(const side of ['L','R']){
      const joints=['Arm','Elbow','Wrist'].map(k=>point.setFromMatrixPosition(rig[k+'_'+side].matrixWorld).applyMatrix4(inverse).clone());
      for(let j=0;j<2;j++)for(let k=1;k<=3;k++)capsules.push(joints[j].clone().lerp(joints[j+1],k/3));
    }
    for(const s of locks){
      if(s.length<.16)continue;
      const bone=s.bone;
      root.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse);
      rest.copy(s.tip).applyMatrix4(bone.matrixWorld).applyMatrix4(inverse);
      if(!s.ready){s.pos=rest.clone();s.prev=rest.clone();s.ready=true;s.dt=dt}
      const h=Math.min(.033,dt);
      point.copy(s.pos).sub(s.prev).multiplyScalar(Math.exp(-15*h)*Math.min(2.2,h/s.dt)).add(s.pos);
      s.dt=h;s.prev.copy(s.pos);
      point.y-=h*h*(18+forceY*19);
      point.x+=h*h*forceX*25;
      point.lerp(rest,1-Math.exp(-h*h*(s.tail?148:295)));
      const project=(x,y,z,rx,ry,rz)=>{
        const dx=point.x-x,dy=point.y-y,dz=point.z-z;
        const dist2=(dx/rx)**2+(dy/ry)**2+(dz/rz)**2;
        if(dist2>=1)return;
        const d=Math.sqrt(dist2);
        if(d<1&&d>.001)point.set(x+dx/d,y+dy/d,z+dz/d);
      };
      for(let i=0;i<3;i++){
        project(center.x,center.y-.55,center.z,2.04,3.34,2.07);
        for(const a of shoulders)project(a.x,a.y-.42,a.z,.84,1.19,.92);
        for(const a of capsules)project(a.x,a.y,a.z,.77,.83,.86);
        if(s.back||s.tail)point.z=Math.min(point.z,rest.z+.16);
        else point.z=Math.max(point.z,rest.z-.12);
        point.sub(root).setLength(s.length).add(root);
        axisDir.copy(point).sub(rest).clampLength(0,s.length*(s.tail?.072:s.back?.044:.042));
        point.copy(rest).add(axisDir);
      }
      s.pos.copy(point);
      rotation.copy(group.quaternion).invert().multiply(correction.setFromRotationMatrix(bone.matrixWorld)).invert();
      axisDir.copy(point).sub(root).normalize().applyQuaternion(rotation);
      correction.setFromUnitVectors(rest.copy(s.tip).normalize(),axisDir);
      bone.quaternion.multiply(correction);
      bone.updateMatrixWorld(true);
    }
  }
  let lastYaw=0,lastX=0,lastZ=0,lastMove=0,vel=0,spin=0;
  function reset(){
    for(const s of locks)s.ready=false;
    for(const m of strands.values()){m.x=axis();m.z=axis();m.bone.rotation.set(0,0,0)}
    for(const r of rings){r.a=axis();r.tip=axis();r.hem=axis();for(const b of r.links)if(b)b.rotation.set(0,0,0)}
    lastYaw=lastX=lastZ=lastMove=vel=spin=0;
  }
  function update(dt,yaw,pitch,roll,move,sway,left,right,angle=0,angular=0,vertical=0){
    forceX=bound(angular*.52+angle,1);forceY=vertical;
    const steps=Math.ceil(dt*120),h=dt/steps;
    const turnRate=bound((yaw-lastYaw)/dt,6),ax=bound((move-lastMove)/dt,7);
    const nod=bound((pitch-lastX)/dt,2.4),tilt=bound((roll-lastZ)/dt,2.4);
    lastYaw=yaw;lastX=pitch;lastZ=roll;lastMove=move;
    vel+=(ax-vel)*(1-Math.exp(-dt*12));
    spin+=(turnRate-spin)*(1-Math.exp(-dt*10));
    for(let n=0;n<steps;n++){
      for(const s of strands.values()){
        const {x,z,depth,tail,back,fringe,side}=s;
        const parent=strands.get(s.bone.parent);
        if(s.ribbon){
          const loose=/Lower|HeadRibbon/.test(s.bone.name);
          solve(x,.012*move-.019*nod+.014*vertical,h,loose?17:25,.53,.075);
          solve(z,.032*forceX+.012*spin-.014*tilt+.009*side*sway,h,loose?15:24,.49,.073);
          s.bone.rotation.set(x.q,0,z.q);continue;
        }
        const flex=fringe?.16:tail?1.32:back?.9:.62;
        const f=fringe?27:Math.max(8,19-depth*1.35);
        const lag=parent?.z.q||0;
        const xGoal=(.019*move+.006*vel-.049*nod+.016*sway*side)*flex-.12*pitch;
        const zGoal=(.023*spin-.048*tilt-.015*sway+.016*forceX)*flex-.13*roll;
        const cap=(fringe?.035:tail?.098:back?.068:.045);
        solve(x,bound(xGoal,cap)+(parent?.x.q||0)*.22,h,f,.82,cap);
        solve(z,bound(zGoal,cap)+lag*.29,h,f,.77,cap*1.15);
        // Keep front locks in front of the blazer, back locks behind it.
        s.bone.rotation.x=back||tail?Math.max(-.021,x.q):Math.min(.014,x.q);
        s.bone.rotation.z=z.q-(back&&!tail&&depth<5?.013*side:0);
      }
      for(const [index,r] of rings.entries()){
        const {nx,nz}=r;
        const l=Math.max(0,nz*left),rLeg=Math.max(0,nz*right);
        const contact=Math.max(l*(1+Math.min(0,nx)),rLeg*(1-Math.max(0,nx)))*.95;
        const dynamic=.033*move+.065*nx*forceX+.039*vertical-.056*nx*sway+.027*nx*spin-.011*nz*vel;

        const adjacent=(rings[(index+1)%rings.length].a.q+rings[(index+rings.length-1)%rings.length].a.q)*.5;
        const goal=contact+dynamic+.034*Math.abs(spin)+.45*(adjacent-r.a.q);
        solve(r.a,goal,h,21,.81,.50);
        solve(r.tip,r.a.q+.026*r.a.v-.018*nz*vel+.071*nx*forceX+.037*vertical,h,15,.7,.55);
        const neighbor=(rings[(index+1)%rings.length].hem.q+rings[(index+rings.length-1)%rings.length].hem.q)*.5;
        solve(r.hem,r.tip.q+.43*(neighbor-r.hem.q)+.084*nx*forceX+.043*vertical,h,17,.68,.59);
        r.min=contact*.86;
      }
    }
    for(let i=0;i<rings.length;i++){
      const r=rings[i],{links,nx,nz}=r;
      const next=rings[(i+1)%rings.length],prev=rings[(i+rings.length-1)%rings.length];
      const lift=Math.max(.67*r.min,.66*r.a.q+.17*(prev.a.q+next.a.q),-.07);
      for(let j=0;j<links.length;j++){
        const b=links[j];if(!b)continue;
        const bend=lift*(j===0?.37:j<4?.17:.018)+(r.tip.q-lift)*(j>3?.13:0)+(r.hem.q-r.tip.q)*(j>4?.19:0);
        b.rotation.set(-nz*bend,0,nx*bend);
      }
    }
  }
  return {reset,update,strands,rings,drape};
}

// Solve in the sagittal plane, including each rig's rest knee angle.
export function footPose(rig,side,phase,step,weight,crouch=0,route=null){
  const upper=rig['LegD_'+side],lower=rig['KneeD_'+side],ankle=rig['AnkleD_'+side];
  const a=lower.position,b=ankle.position,L=Math.hypot(a.y,a.z),M=Math.hypot(b.y,b.z);
  const u=(phase/(Math.PI*2)+2)%1,stance=.565;
  const v=Math.max(0,(u-stance)/(1-stance));
  // Plant the sole for the support interval. A cubic swing has matching
  // velocity at both contacts, avoiding a pop at lift-off.
  const reach=step*(stance-2*u+2*v*v*(3-2*v));
  const lift=Math.sin(v*Math.PI)**2*(.79+.31*Math.cos(v*Math.PI));
  const toe=Math.max(0,1-Math.abs(u-.62)/.16);
  const heel=Math.max(0,1-Math.min(u,1-u)/.12);
  const planted=route?.feet?.[side];
  const pitch=planted?.pitch??(.283*(.5-.5*Math.cos(Math.PI*toe))-.088*(.5-.5*Math.cos(Math.PI*heel)))*weight;
  const z=a.z+b.z+(planted?.reach??reach*weight);
  const dip=route?.dip??(.065+.265*Math.cos((u-.04)*2*Math.PI)**2+.19*Math.max(0,-reach/2.7))*weight;
  const y=-a.y-b.y-dip-crouch-(planted?.lift??lift*weight)-Math.abs(pitch)*1.12;
  const maxY=Math.sqrt(Math.max(0,L*L+M*M+2*L*M*Math.cos(.173*weight)-z*z));
  const blend=.085*weight;
  const safeY=Math.min(y,maxY)-blend*Math.log1p(Math.exp(-Math.abs(y-maxY)/(blend+.0001)))*weight;
  
  const cos=(z*z+safeY*safeY-L*L-M*M)/(2*L*M);
  const flex=Math.acos(bound(cos,.999997));
  const hip=Math.atan2(-z,safeY)-Math.atan2(M*Math.sin(flex),L+M*Math.cos(flex));
  const base=Math.atan2(-a.z,-a.y);
  upper.rotation.x=hip-base;
  lower.rotation.x=flex-Math.atan2(-b.z,-b.y)+base;
  ankle.rotation.x=pitch-upper.rotation.x-lower.rotation.x;
  return -upper.rotation.x;
}