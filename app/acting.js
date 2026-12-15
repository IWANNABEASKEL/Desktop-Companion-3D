// Each held pose has an orientation, a supporting leg and a focus point.
// Keep the hands supported between shifts of attention.
const sequences={
  character_1:   ['behind','reserved','listen','reserved'],
  character_4: ['hip','listen','behind','hip'],
  character_3:['aside','guarded','aside','guarded'],
  character_2: ['playful','welcome','listen','playful']
};
// yaw, hip offset, head roll and pitch, smile, lids, warmth
const stances={
  behind:   [ .42, .26,-.065, .066, .46,.03,.05],
  reserved: [ .27,-.12, .072, .11, .29,.10,.18],
  listen:   [ .16,-.13, .082,-.02, .39,.03,.02],
  playful:  [-.34,-.32, .135, .06, .64,.08,.11],
  welcome:  [-.17, .14,-.119,-.05, .7, .06,.09],
  hip:      [ .17, .19, .048,-.04, .38,.04,.01],
  guarded:  [-.35,-.17,-.052,-.09, .21,.14,.05],
  aside:    [-.24, .19,-.08, .012, .19,.16,.19],
};
const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
export function performanceTrack(actor){
  const list=sequences[actor];
  let index=0,elapsed=2,hold=9+Math.random()*4;
  let yaw=stances[list[0]][0],support=0,blend=0,tilt=0,chin=0;
  let focusX=0,focusY=0,next=0,duration=1,expression=0,attention=0,shock=0;
  let openness=1;
  let smile=0,squint=0,brow=0,blush=0,asym=0;
  const face=new Array(8).fill(0);
  return function tick(t,dt,free,watching,talking,stress){
    const mix=(a,b,rate)=>a+(b-a)*(1-Math.exp(-dt*rate));
    openness=mix(openness,free,free<openness?8:4.3);
    free=openness;
    if(free>.55)elapsed+=dt;
    if(elapsed>=hold){
      index=(index+1)%list.length;elapsed=0;hold=8+Math.random()*6;blend=0;
    }
    const kind=list[index];
    const [turn,lean,roll,pitch,joy,lids,pink]=stances[kind];
    const settle=kind==='welcome'?ease(elapsed/1.18)*ease((4.2-elapsed)/1.28):0;
    const accent=actor==='character_2'?1.28:actor==='character_4'?1.1:actor==='character_3'?.78:.88;
    attention=mix(attention,watching?1:0,4.5);
    shock=mix(shock,stress,stress>shock?11:3.4);
    blend=free;
    yaw=mix(yaw,turn*(1-.18*attention),1.85);
    support=mix(support,lean,2.2);
    tilt=mix(tilt,roll*(1+.35*attention),2.9);
    chin=mix(chin,pitch,2.6);
    if(t>=next){
      const down=kind==='reserved'||kind==='aside'||(actor==='character_1'&&Math.random()<.4);
      focusX=Math.random()<.32?0:(Math.random()<.5?-1:1)*(.35+.5*Math.random());
      focusY=down?-.42-Math.random()*.27:(Math.random()-.38)*.52;
      duration=1.4+Math.random()*2.8;
      next=t+duration;
    }
    const glance=ease((next-t)/.42);
    const thought=(1-Math.cos((1-(next-t)/duration)*Math.PI*2))*.5;
    expression=mix(expression,thought,4);
    const warmth=actor==='character_1'?.08:actor==='character_3'?-.07:.18;
    smile=mix(smile,(joy*accent+warmth+.23*attention+.17*expression-.12)*free,3.4);
    squint=mix(squint,(lids+.10*expression-.073*attention)*free,4.7);
    brow=mix(brow,free*(.026*attention+.024*expression+(kind==='listen'?.033:0)),5.2);
    blush=mix(blush,(pink+(actor==='character_1'?.12:.04)*attention)*free,2.2);
    asym=mix(asym,free*focusX*(.4+.6*expression),3.8);
    face[0]=free*(kind==='guarded'?-.28:kind==='reserved'?.27:.07)+.21*shock;
    face[1]=brow+.066*shock;
    face[2]=smile-.22*shock;
    face[3]=squint-.11*shock;
    face[4]=tilt*free;face[5]=chin*free;face[6]=0;face[7]=blush;
    return {kind,blend,elapsed,holdTime:hold,settle,actor,yaw:yaw*free,support:support*free,face,asym,shock,
      gazeX:focusX*glance,gazeY:focusY*glance,interest:expression*free};
  };
}

// Wrist position measured from the neck in units of the original rig.
// The final two vectors give the elbow pole and finger direction.
export function handTarget(acting,sign){
  const {actor,kind,elapsed,settle,holdTime}=acting;
  // The elbow pole is behind the rib cage. Wrists stay behind the jacket
  // even while gaze, hip load and expression are changing.
  const tucked=actor==='character_1'||actor==='character_4';
  const back=[[sign*(tucked?.83:1.14),sign>0?-4.83:-4.91,-2.28],
    [sign*(tucked?1.17:1.3),-2.43,-2.45],[-sign*.39,-1,-.18]];
  if((['listen','aside','playful'].includes(kind)&&sign===-1)||(actor==='character_3'&&kind==='guarded'&&sign===-1)){
    const w=ease(elapsed/1.5)*ease((holdTime-elapsed)/1.45);
    const hip=kind!=='guarded'?[[sign*2.26,-5.27+.09*sign,.56+.23*sign],[sign*1.48,-2.7,-1.34],[sign*.03,-1,.1]]:[[-2.04,-3.68,.48],[-2.92,-2.6,-1.37],[.42,-.87,.32]];
    const result=back.map((row,i)=>row.map((v,j)=>v+(hip[i][j]-v)*w));
    result[0][0]+=sign*1.02*Math.sin(w*Math.PI);
    return result;
  }
  if(actor==='character_3')return [[sign*.91,-4.65,-2.28],[sign*1.16,-2.7,-2.42],[-sign*.45,-1,-.18]];
  if(actor==='character_4')return [[sign*.79,-4.75,-2.21],[sign*1.35,-2.31,-2.2],[-sign*.42,-1,-.2]];
  if(actor==='character_2'&&kind==='welcome'&&sign<0&&settle>0){
    const wave=Math.sin(elapsed*5.45);
    const hello=[[-3.04+.19*wave,-.59,1.32],[-3.22,-2.63,.4],[-.12+.22*wave,1,.09]];
    const result=back.map((row,i)=>row.map((v,j)=>v+(hello[i][j]-v)*settle));
    result[0][0]-=2.15*Math.sin(settle*Math.PI);
    return result;
  }
  return back;
}
