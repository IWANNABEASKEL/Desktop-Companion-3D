let audioCtx,lastTone=-1;
async function playDialogueSounds(text,actor,volume=65){
 if(!volume)return;
 try{
  const ctx=audioCtx??=new AudioContext({latencyHint:'interactive'});
  if(ctx.state==='suspended')await ctx.resume();
  const [hz,over,tone,decay]=({character_1:[252,.16,970,.097],character_4:[326,.21,1470,.082],character_2:[396,.32,1850,.074],character_3:[472,.38,2220,.062]})[actor]||[300,.25,1200,.08];
  if(text.length===1&&ctx.currentTime-lastTone<.062)return;
  lastTone=ctx.currentTime;
  Array.from(text).slice(0,22).forEach((c,i)=>{
    if(i%2||!/[\p{L}]/u.test(c))return;
    const t=ctx.currentTime+i*.044,base=hz*(.94+(c.codePointAt(0)%9)*.016);
    const env=ctx.createGain(),filter=ctx.createBiquadFilter();
    filter.frequency.value=tone;filter.type='lowpass';filter.connect(env).connect(ctx.destination);
    env.gain.setValueAtTime(.0001,t);
    env.gain.exponentialRampToValueAtTime(.24*volume/100,t+.009);
    env.gain.exponentialRampToValueAtTime(.0001,t+decay);
    for(const k of [1,2]){
      const osc=ctx.createOscillator(),g=ctx.createGain();g.gain.value=k===1?1:over;
      osc.type=k===1?'triangle':'sine';osc.frequency.setValueAtTime(base*k,t);
      osc.frequency.exponentialRampToValueAtTime(base*k*.89,t+decay);
      osc.connect(g).connect(filter);osc.start(t);osc.stop(t+decay+.005);
    }
  })
 }catch{}
}