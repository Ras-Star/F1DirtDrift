import type { CompiledTrack } from './trackMath';

const lines = new WeakMap<CompiledTrack, ReturnType<typeof calculateLine>>();
export function racingLine(track: CompiledTrack) {
  let line = lines.get(track);
  if (!line) { line = calculateLine(track); lines.set(track,line); }
  return line;
}
function calculateLine(track: CompiledTrack) {
  const road = track.samples;
  const n = road.length;
  const path = road.map(p => ({x:p.x,y:p.y,z:p.z,brake:false}));
  // Relax the path towards each neighbouring chord, constrained to the road.
  // Wide passes set up the corner; short passes smooth the turn-in and exit.
  for (const span of [5,3,1]) for (let pass=0;pass<15;pass++) {
    const offsets = road.map((p,i) => {
      const a=path[(i-span+n)%n], b=path[(i+span)%n];
      const shift=((a.x+b.x)*.5-p.x)*p.rx + ((a.z+b.z)*.5-p.z)*p.rz;
      const edge=Math.max(0,p.width*.5-1.65);
      return Math.max(-edge,Math.min(edge,shift));
    });
    road.forEach((p,i)=>{path[i].x=p.x+p.rx*offsets[i];path[i].z=p.z+p.rz*offsets[i];path[i].y=p.y-Math.sin(p.banking)*offsets[i];});
  }
  const distances = path.map((p,i)=>Math.hypot(p.x-path[(i+1)%n].x,p.z-path[(i+1)%n].z));
  const speed = path.map((p,i)=>{
    const a=path[(i+n-1)%n], b=path[(i+1)%n];
    const curvature=2*Math.abs((p.x-a.x)*(b.z-a.z)-(p.z-a.z)*(b.x-a.x)) /
      Math.max(.01,distances[(i+n-1)%n]*distances[i]*Math.hypot(b.x-a.x,b.z-a.z));
    return Math.min(94,Math.sqrt((road[i].surface==='asphalt'?20:10)/Math.max(.0001,curvature)));
  });
  for(let k=2*n-1;k>=0;k--) {
    const i=k%n, next=speed[(i+1)%n], decel=road[i].surface==='asphalt'?9:5;
    speed[i]=Math.min(speed[i],Math.sqrt(next*next+2*decel*distances[i]));
  }
  path.forEach((p,i)=>{p.brake=speed[i]*speed[i]-speed[(i+1)%n]**2>distances[i]*3;});
  return path;
}
