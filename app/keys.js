// One score drives the keys, fingers and sound. Index zero is C5 on
// the audience's left; the player sees the keyboard in reverse.
const melody=[4,3,2,4,1,2,3,-1, 1,4,3,2,3,-1,4,-1, 2,3,4,2,4,2,3,1, 2,-1,4,3,4,-1,-1,-1];
const bass=[12,10,9,11,12,9,10,12];
export const beat=.258;
export function score(t){
 const h=t-.94,n=Math.floor(h/beat),phase=h/beat-n;
 const keys=[melody[(n+32)%32],bass[Math.floor((n+32)%32/4)]];
 const pressed=[phase,((n+32)%4+phase)/4].map((x,i)=>n<0||keys[i]<0?0:
  Math.min(1,x*(i?32:10))*Math.min(1,Math.max(0,(.83-x)*(i?9:4))));
 return {n,keys,pressed};
}
export function tone(key){
 const midi=48+[0,2,4,5,7,9,11,12,14,16,17,19,21,23][13-key];
 const rate=44100,samples=new Float32Array(rate*1.55|0),hz=440*Math.pow(2,(midi-69)/12);
 for(let i=0;i<samples.length;i++){
   const t=i/rate,p=2*Math.PI*hz*t;
   samples[i]=.26*(1-Math.exp(-t*340))*Math.exp(-3.4*t)*Math.min(1,(1.55-t)*10)*
    (Math.sin(p)+.24*Math.sin(1.0016*p)+.32*Math.sin(2.001*p)*Math.exp(-3*t)+.15*Math.sin(3.005*p)*Math.exp(-6*t)+.061*Math.sin(5.018*p)*Math.exp(-12*t));
 }
 return samples;
}
export function keyboard(){
 let ctx,bus,last=-1;
 const cache=new Map();
 return (song,volume,emit)=>{
   if(!song){last=-1;if(bus){bus.gain.setTargetAtTime(0,ctx.currentTime,.032);bus=null}return}
   if(bus)bus.gain.setTargetAtTime(volume,ctx.currentTime,.03);
   if(song.n===last||song.n<0)return;
   last=song.n;
   for(const [i,key] of song.keys.entries()){
     if(key<0||i&&song.n%4)continue;
     if(emit){emit(key);continue}
     if(volume<=0)continue;
     try{
       ctx??=new AudioContext({latencyHint:'interactive'});
       if(ctx.state==='suspended')ctx.resume().catch(()=>{});
       if(!bus){bus=ctx.createGain();bus.gain.value=volume;bus.connect(ctx.destination)}
       if(!cache.has(key)){
         const data=tone(key),b=ctx.createBuffer(1,data.length,44100);
         b.copyToChannel(data,0);cache.set(key,b);
       }
       const note=ctx.createBufferSource();note.buffer=cache.get(key);
       note.connect(bus);note.start();
     }catch{}
   }
 };
}
