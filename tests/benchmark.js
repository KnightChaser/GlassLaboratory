import { seeded, replay } from './replay.mjs';
import * as T from 'three';
import {PhysicsWorld} from '../src/physics/PhysicsWorld';
import {GlassWindow} from '../src/glass/GlassWindow';
import {buildRoom,loadEnvironment} from '../src/scene/RoomBuilder';
import {FireExtinguisher} from '../src/scene/FireExtinguisher';

const scene = new T.Scene(), camera = new T.PerspectiveCamera(62,16/9,.05,80);
const renderer = new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(480,270);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = .94;
document.body.append(renderer.domElement);
const out = document.querySelector('pre');
const log = msg => out.textContent += msg + '\n';
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const physics = await PhysicsWorld.create();
await loadEnvironment(scene,renderer);
const loaded = new Promise(resolve => T.DefaultLoadingManager.onLoad = resolve);
buildRoom(scene,physics);
const tank = new FireExtinguisher(scene,physics);
const glass = new GlassWindow(scene,physics);
await loaded;
const point = new T.Vector3(0,1.7,-3.24), zero = new T.Vector3();
function step(n) {
  for(let i=0;i<n;i++) physics.advance(1/120,dt=>glass.updateDebris(camera.position,zero,dt));
  tank.syncFromPhysics();
  glass.syncFromPhysics();
}
function draw() {
  glass.reflect(renderer,camera,tank.group,performance.now());
  renderer.render(scene,camera);
}
function home() {
  glass.reset();
  tank.reset();
  camera.position.set(0,1.68,-1.05);
  camera.lookAt(point);
  step(60);
  draw();
}
function replayHits() {
  const run = () => {
    home();
    const result = replay(step, (x,y,speed) => glass.strike(new T.Vector3(x,y,point.z), speed));
    const snapshot = glass.shards.map(s => [s.shape.area, s.isStatic, ...Object.values(s.body.linvel())]);
    step(120);
    draw();
    log(result.join(' ')+' / '+snapshot.length+' pieces');
    return JSON.stringify([result,snapshot,glass.shards.map(s=>s.isStatic)]);
  };
  const first = run();
  if (!glass.isShattered || first !== run()) throw Error('Replay mismatch');
  log('Replay matched across reset');
}
const memory = () => [physics.world.bodies.len(),physics.world.colliders.len(),renderer.info.memory.geometries,
  renderer.info.memory.textures,renderer.info.programs.length].join('/');
async function sample(label, n=20) {
  let last = await frame();
  const times = [];
  for(let i=0;i<n;i++){
    step(2);
    draw();
    const now = await frame();
    times.push(now-last);
    last = now;
  }
  times.sort((a,b)=>a-b);
  log(label+' median/p95 ms '+times[n/2-1].toFixed(1)+'/'+times[Math.ceil(n*.95)-1].toFixed(1)+' calls '+renderer.info.render.calls);
}
async function benchmark() {
  home();
  await sample('intact');
  const start = performance.now();
  seeded(()=>glass.shatter(point,13));
  log('fracture CPU ms '+(performance.now()-start).toFixed(1));
  await sample('falling');
  step(1200);
  camera.position.set(0,1.55,-2.85);
  camera.lookAt(0,0,-4.7);
  await sample('settled');
  const crushStart = performance.now();
  seeded(()=>{
    for(let pass=0;pass<8;pass++){
      step(18);
      for(const s of [...glass.shards]){
        if (!s.isStatic) glass.breakLooseShard(s.body.handle,s.mesh.position,5);
      }
    }
  });
  log('crush CPU incl 144 ticks '+(performance.now()-crushStart).toFixed(1)+' ms, pieces '+glass.shards.length);
  await sample('crushed');
  step(1200);
  await sample('dense settled');
  log('awake '+glass.shards.filter(s=>!s.isStatic&&!s.body.isSleeping()).length);
  const sleeper = glass.shards.find(s=>!s.isStatic && s.body.isSleeping());
  if (sleeper) {
    const start = sleeper.mesh.position.clone();
    sleeper.body.applyImpulse({x:0,y:sleeper.body.mass()*2,z:0},true);
    step(15);
    draw();
    log('wake travel '+start.distanceTo(sleeper.mesh.position).toFixed(3)+' m');
  }
}
async function resets() {
  home();
  log('bodies/colliders/geometries/textures/programs');
  for(let i=1;i<=30;i++){
    seeded(()=>glass.shatter(point,13));
    step(4);
    draw();
    home();
    if(i===1||i%5===0)log(i+' '+memory());
    await frame();
  }
}
function throws() {
  home();
  const results = [];
  physics.setCallbacks({
    onExtinguisherGlassImpact({point,speed}) {
      const kind = glass.strike(point,speed);
      if(kind !== 'ignored') results.push(kind+' '+speed.toFixed(2));
    },
  });
  for (let i=0;i<3 && !glass.isShattered;i++) {
    tank.reset();
    tank.body.setTranslation({x:0,y:1.85,z:-2.62},true);
    tank.body.setLinvel({x:0,y:0,z:-4.25},true);
    step(60);
  }
  physics.setCallbacks({});
  step(720);
  camera.position.set(0,.85,-3.56);
  camera.lookAt(0,0,-4.32);
  draw();
  log('solver '+results.join(', '));
}
function strike(speed, x=0) {
  step(30);
  const result = glass.strike(point.clone().setX(x),speed);
  step(10);
  draw();
  log(result+' segments '+(glass.cracks.parent ? glass.cracks.geometry.attributes.position?.count ?? 0 : 0)/(glass.isShattered?4:2)+' bodies '+physics.world.bodies.len());
}
function reportSupport() {
  const retained = glass.shards.filter(s => s.isStatic);
  const lodged = glass.shards.filter(s => !s.isStatic && Math.abs(s.mesh.position.z - point.z) < .02 && s.mesh.position.y > .85);
  log('loose near pane '+lodged.length);
  log('attached '+retained.length+' area '+retained.reduce((sum,s)=>sum+s.shape.area,0).toFixed(3));
  draw();
}
function angled() {
  home();
  seeded(()=>glass.shatter(point,13,new T.Vector3(.6,0,-.8)));
  step(8);
  reportSupport();
}
function view(x,y,z,u,v,w) {
  camera.position.set(x,y,z);
  camera.lookAt(u,v,w);
  draw();
}
let side = -1;
function reflect() {
  side *= -1;
  home();
  tank.body.setTranslation(new T.Vector3(side*.32,1.48,-2.6),true);
  tank.syncFromPhysics();
  view(-.55,1.6,-1.55,0,1.65,-3.24);
}
async function compare() {
  reflect();
  for (const local of [false,true]) {
    const times = [];
    let last = await frame();
    for (let i=0;i<70;i++) {
      tank.group.position.x = .3 + .45*Math.sin(i*.09);
      if (local) draw();
      else {
        glass.reflection.active.value = false;
        renderer.render(scene,camera);
      }
      const now = await frame();
      if (i >= 10) times.push(now-last);
      last = now;
    }
    times.sort((a,b)=>a-b);
    log((local?'planar':'HDRI')+' median/p95 '+times[29].toFixed(1)+'/'+times[56].toFixed(1));
  }
}
function probe() {
  const preview = new T.Scene();
  preview.background = glass.reflection.target.texture;
  renderer.render(preview,camera);
}
function budget() {
  const previous = glass.bodyLimit;
  try {
    home();
    glass.bodyLimit = 200;
    seeded(()=>glass.shatter(point,13));
    for (const [limit, expected] of [[200,200],[350,350],[200,350],[400,400]]) {
      glass.bodyLimit = limit;
      seeded(()=>{
        for(let pass=0;pass<12;pass++) {
          step(18);
          for(const s of [...glass.shards]) {
            if (!s.isStatic) glass.breakLooseShard(s.body.handle,s.mesh.position,5);
          }
        }
      });
      const count = physics.world.bodies.len();
      const area = glass.shards.reduce((sum,s)=>sum+s.shape.area,0);
      log('limit '+limit+' bodies '+count+' area '+area.toFixed(4));
      if (count !== expected || Math.abs(area - 3.356*2.116)>1e-6) throw Error('Body budget regression');
    }
  } finally {
    glass.bodyLimit = previous;
    home();
  }
}
function pile() {
  home();
  seeded(()=>glass.shatter(point,13));
  step(480);
  view(.38,.38,-3.74,0,0,-4.55);
}
function resize() {
  const w = renderer.domElement.width === 480 ? 960 : 480;
  renderer.setSize(w,w*9/16,false);
  renderer.domElement.style.width = '480px';
  renderer.domElement.style.height = '270px';
  log('width '+w);
  draw();
}
home();
for(const [id,fn] of Object.entries({replayHits,budget,probe,compare,reflect,pile,resize,graze:()=>view(2.55,1.6,-2.84,0,1.7,-3.24),rear:()=>view(1.5,1.55,1.1,3.6,.92,3.2),angled,settle:()=>{step(120);reportSupport()},throws,stress:()=>sample("extended",300),run:benchmark,cycles:resets,tap:()=>strike(.6),hit:()=>strike(4.2),far:()=>strike(9,1),reset:home})){
  const button = document.getElementById(id);
  button.disabled=false;
  button.onclick=async()=>{
    for(const b of document.querySelectorAll('button')) b.disabled=true;
    try {await fn();log(id+' done');}
    finally {for(const b of document.querySelectorAll('button')) b.disabled=false;}
  };
}
log('ready');
