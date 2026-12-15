'use strict';
// A single clock for world displacement and foot placement. Distances are in DIP.
function plan(dx,dy,scale,jump,actor='character_1',gait) {
  const [strideLength,stepTime]=gait||({character_1:[3.38,605],character_2:[3.65,503],character_4:[3.82,555],character_3:[3.06,520]})[actor]||[4.4,500];
  const projection=309/21.6 * scale * Math.sin(1.21);
  const steps=Math.max(1,Math.ceil(Math.abs(dx)/(strideLength*projection)));
  const stride=Math.min(5.15,Math.abs(dx)/(steps*projection));
  const pivot=Math.round(stepTime*1.21),settle=Math.round(stepTime*1.21);
  const cadence=Math.round(stepTime*(.79+.21*Math.min(1,stride/3)));
  const duration=jump?Math.max(700,Math.min(1450,Math.hypot(dx,dy)/.86)):pivot+(steps+1)*cadence+settle;
  return {direction:Math.sign(dx),steps,stride,duration,jump,cadence,pivot,settleTime:settle};
}
function sample(plan,ms) {
  const {duration,jump,steps,direction,stride}=plan;
  const cut=x=>Math.min(1,Math.max(0,x));
  const ease=x=>{x=cut(x);return x*x*(3-2*x)};
  const t=cut(ms/duration);
  if(plan.settle){
    const progress=t*t*t*(10+t*(6*t-15));
    const crouch=plan.landing?.22*Math.sin(Math.PI*cut((t-.65)/.35))**2:0;
    return {progress,crouch,move:0,turn:0,phase:0,stride:0};
  }
  if(jump){
    const flight=cut((t-.155)/.67);
    const air=4*flight*(1-flight);
    const crouch=.5*Math.sin(Math.PI*cut(t/.25))**2+.61*Math.sin(Math.PI*cut((t-.76)/.24))**2;
    return {progress:ease(flight),air,crouch,jump:true,move:0,turn:direction*air*.53,phase:0,stride:0};
  }
  // Step i swings across a stationary support point. The first and last
  // swings are half length, so both feet meet without a final slide.
  const {pivot,settleTime,cadence}=plan;
  const q=cut((ms-pivot)/((steps+1)*cadence))*(steps+1);
  const i=Math.min(steps,Math.floor(q)),s=q-i;
  const center=i===0?s*s*.5:i===steps?steps-.5+s-.5*s*s:i-.5+s;
  const from=Math.max(0,i-1),to=Math.min(steps,i+1);
  const toe=cut((s-.025)/.95),arc=toe===1?0:Math.sin(Math.PI*toe)**2;
  const strength=Math.min(1,stride/3.1)*Math.sqrt(.5*(to-from));
  const swing={
    reach:(from+(to-from)*ease(toe)-center)*stride,
    lift:arc*strength*(.47+.12*Math.cos(Math.PI*toe)),
    pitch:arc*strength*(.1+.22*Math.cos(Math.PI*toe))
  };
  const support={reach:(i-center)*stride,lift:0,pitch:0};
  const move=ease((ms-pivot+215)/475)*ease((duration-ms-settleTime+260)/490);
  const feet=i%2?{L:support,R:swing}:{L:swing,R:support};
  // Begin the turn with the gaze, follow with the shoulders, then
  // pivot from one foot onto the first real step. Reverse on arrival.
  const tail=duration-ms;
  const yaw=(delay,span,endDelay,endSpan)=>direction*ease((ms-delay)/span)*ease((tail-endDelay)/endSpan);
  const turn=yaw(.09*pivot,pivot*.91,.09*settleTime,settleTime*.91);
  const lead=yaw(0,pivot*.86,.34*settleTime,settleTime*1.1)-turn;
  let pivotStep=0,pivotSide=1;
  for(const side of [1,-1]){
    const foot=side===1?feet.L:feet.R;
    const start=ease((ms/pivot-(side===direction?.03:.51))/.46);
    const end=ease((tail/settleTime-(side===direction?.51:.03))/.46);
    const lift=start*end===1?0:Math.sin(Math.PI*start*end)**2;
    foot.lift+=.32*lift;
    foot.pitch+=.09*lift;
    foot.twist=.72*(direction*start*end-turn);
    if(lift>pivotStep){pivotStep=lift;pivotSide=side}
  }
  const dip=move*(.058+.012*stride*stride*Math.cos(Math.PI*s)**2);
  return {progress:center/steps,move,turn,lead,pivotStep,pivotSide,phase:q*Math.PI,stride,feet,dip};
}
module.exports={plan,sample};


