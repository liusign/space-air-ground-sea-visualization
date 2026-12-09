// CPU integration test of the actual view source. Renderer and DOM only are
// substituted; this does NOT assert real GPU output or browser font rendering.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as Three from '../vendor/three.module.js';
import {createDevice} from '../devices3d.js';
import {createCoastalEnvironment} from '../coastal-environment.js';
class Element {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.style={};this.attrs={};this.dataset={};this.events={};this.hidden=false;this.value='daylight';this.clientWidth=1440;this.clientHeight=760;const set=new Set();this.classList={add:x=>set.add(x),contains:x=>set.has(x)};}
 appendChild(e){e.parent=this;this.children.push(e);return e;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 setAttribute(k,v){this.attrs[k]=String(v);}
 addEventListener(k,v){this.events[k]=v;} removeEventListener(k){delete this.events[k];}
 getBoundingClientRect(){return {x:0,y:0,left:0,top:0,width:this.clientWidth,height:this.clientHeight};}
}
const elements=new Map();
const document={querySelector(s){if(!elements.has(s))elements.set(s,new Element());return elements.get(s);},createElement:t=>new Element(t),createElementNS:(ns,t)=>new Element(t)};
const frames=JSON.parse(fs.readFileSync(new URL('../replay.json',import.meta.url))).steps;
const window={FAR_PAC_REPLAY:{steps:frames},devicePixelRatio:1,addEventListener(){},removeEventListener(){}};
new Function('window',fs.readFileSync(new URL('../task-links.js',import.meta.url),'utf8'))(window);
window.FAR_PAC_TASK_LINKS.setMode('record');
for(const type of ['auv_usv','usv_uav','usv_shore','uav_shore','uav_leo','leo_shore']){
 const [src,dst]=type.split('_'),link={src,dst,type},key=src+'_to_'+dst+'_tasks';
 const sample={actions:{[src]:{target:dst,link:type}},transitions:{[key]:1}};
 assert(window.FAR_PAC_TASK_LINKS.isActive(sample,link),'each task category can appear');
 sample.transitions[key]=0;assert(!window.FAR_PAC_TASK_LINKS.isActive(sample,link),'zero transfer category hidden');
 sample.transitions[key]=1;sample.actions[src]={target:src,link:'compute'};assert(!window.FAR_PAC_TASK_LINKS.isActive(sample,link),'local compute hidden');
}
window.FAR_PAC_TASK_LINKS.setMode('record');
class Renderer {constructor(){this.domElement=new Element('canvas');this.shadowMap={};}setPixelRatio(){}setClearColor(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);}dispose(){}}
class OrbitControls {constructor(camera){this.camera=camera;this.target=new Three.Vector3();}update(){this.camera.lookAt(this.target);this.camera.updateMatrixWorld(true);}addEventListener(){}dispose(){}}
class ResizeObserver {observe(){}disconnect(){}}
let tick;
const source=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/^import .*;\s*/gm,'').replace('export function createThreeView','function createThreeView');
const factory=new Function('THREE','OrbitControls','createDevice','createCoastalEnvironment','window','document','ResizeObserver','requestAnimationFrame','cancelAnimationFrame',source+'\nreturn createThreeView;');
const create=factory({...Three,WebGLRenderer:Renderer},OrbitControls,createDevice,createCoastalEnvironment,window,document,ResizeObserver,cb=>{tick=cb;return 1;},()=>{});
const view=create({onSelect(){},onError(e){throw e;}}),state=view.getState();
function seek(i,phase=0){view.update(frames[i],null,{playing:false,phase,startedAt:performance.now(),speed:1,nextFrame:frames[Math.min(i+1,149)]});view.setVisible(true);return new Map([...state.positionCache].map(([id,p])=>[id,p.clone()]));}
const first=seek(0),annotations=document.querySelector('#scene-container').children.find(e=>e.className==='scene-annotations');
const svg=annotations.children[0],labels=annotations.children.slice(1);
assert.equal(labels.length,frames[0].nodes.length);assert.equal(svg.children.length,frames[0].links.length);
for(const l of labels){assert(l.className==='scene-node-label');assert(!l.hidden);assert(Number.isFinite(parseFloat(l.style.left)));}
assert(!state.environment.root.getObjectByName('coastal_tree_canopies'));
let checks=0;
const world=state.scene.children.find(o=>o.isGroup&&o.children[0]?.isGroup),links=world.children[0];
for(let i=0;i<150;i++)for(const phase of [0,.5,.95]){
 const positions=seek(i,phase);
 assert(positions.get('shore_0').equals(state.environment.stationPosition));
 for(const [id,p] of positions){
  assert(p.toArray().every(Number.isFinite));
  if(id.startsWith('auv'))assert(p.y>state.environment.groundHeight(p.x,p.z)+.4&&p.y<-.5,'seabed clearance');
  const q=p.clone().project(state.camera);assert(Math.abs(q.x)<.97&&Math.abs(q.y)<.95,'overview bounds '+id);
 }
 for(let j=0;j<frames[i].links.length;j++){
  const link=frames[i].links[j],a=links.children[j].geometry.attributes.position;
  assert(new Three.Vector3().fromBufferAttribute(a,0).distanceTo(positions.get(link.src))<1e-5);
  assert(new Three.Vector3().fromBufferAttribute(a,1).distanceTo(positions.get(link.dst))<1e-5);
  const action=frames[i].actions[link.src],roles=link.type.split('_');
  const expected=Array.isArray(frames[i].transfers)
   ? frames[i].transfers.some(event=>event.src===link.src&&event.dst===link.dst&&event.type===link.type)
   : action?.target===link.dst&&action?.link===link.type&&frames[i].transitions[roles[0]+'_to_'+roles[1]+'_tasks']>0;
  assert.equal(svg.children[j].style.display!=='none',expected,'task-only link visibility');
  checks++;
  if(!expected)continue;
  const stroke=svg.children[j].children[1];assert(Number(stroke.attrs['stroke-opacity'])>=.76);
  assert(Number(stroke.attrs['stroke-width'])>=1.6);
  for(const k of ['x1','x2','y1','y2'])assert(Number.isFinite(Number(stroke.attrs[k])));
  const projected=positions.get(link.src).clone().project(state.camera);
  assert(Math.abs(Number(stroke.attrs.x1)-(projected.x+1)*720)<.001,'SVG anchor x');
  assert(Math.abs(Number(stroke.attrs.y1)-(1-projected.y)*380)<.001,'SVG anchor y');
 }
}
const emptyFrame=frames.findIndex(f=>Object.values(f.transitions).every(n=>n===0));
seek(emptyFrame);assert(svg.children.every(g=>g.style.display==='none'));assert.equal(world.children[3].children.length,0,'no particles without transfer tasks');
seek(frames.findIndex(frame=>frame.transfers?.length || Object.values(frame.transitions).some(n=>n>0)));assert(svg.children.some(g=>g.style.display!=='none'));assert(world.children[3].children.length>0);
const staticIds=frames[0].nodes.filter(n=>['auv','usv','uav'].includes(n.role)&&frames.every(f=>f.nodes.find(x=>x.id===n.id).position.every((v,k)=>v===n.position[k]))).map(n=>n.id);
const stillA=seek(30,0),stillB=seek(30,.8);
for(const id of staticIds)assert(stillA.get(id).distanceTo(stillB.get(id))>.015,'previously stationary device moves '+id);
const frozen=JSON.stringify([...state.positionCache]);const waves=state.environment.uniforms.time.value;tick(performance.now()+2000);
assert.equal(JSON.stringify([...state.positionCache]),frozen);assert.equal(state.environment.uniforms.time.value,waves);
view.setLayout('original');const originalA=seek(20),originalB=seek(50);
for(const id of staticIds)assert(originalA.get(id).equals(originalB.get(id)),'original mode does not add display drift');
view.setLayout('presentation');seek(0);view.toggleLabels();tick(performance.now());assert(labels.every(l=>l.hidden));view.toggleLabels();
for(const shot of ['ship','underwater','coast','overview']){view.setCameraMode(shot);tick(performance.now());assert(state.camera.position.toArray().every(Number.isFinite));for(const g of svg.children)if(g.style.display!=='none')for(const k of ['x1','x2','y1','y2'])assert(Number.isFinite(Number(g.children[1].attrs[k])));}
window.FAR_PAC_TASK_LINKS.setMode('demo');
const seenTypes=new Set();
for(let i=0;i<48;i++){
 seek(i,.25);
 const events=window.FAR_PAC_TASK_LINKS.getTransfers(frames[i],frames[i].t+.25);
 assert.equal(svg.children.filter(g=>g.style.display!=='none').length,events.length);
 assert.equal(world.children[3].children.length,events.length);
 for(const event of events){
  seenTypes.add(event.link.type);assert(event.progress>=0&&event.progress<1);
  const particle=world.children[3].children[0],a=state.positionCache.get(event.link.src),b=state.positionCache.get(event.link.dst);
  assert(particle.position.distanceTo(a.clone().lerp(b,event.progress))<1e-6,'demo particle follows hop progress');
 }
}
assert.equal(seenTypes.size,6,'all six traffic categories demonstrated');
seek(21);assert(svg.children.every(g=>g.style.display==='none'),'demo idle hides links');
window.FAR_PAC_TASK_LINKS.setMode('record');
const emptyRecordFrame=frames.findIndex(frame=>!frame.transfers?.length);
seek(emptyRecordFrame < 0 ? 21 : emptyRecordFrame);
assert(svg.children.every(g=>g.style.display==='none'),'record mode restored');
view.setVisible(false);assert(annotations.hidden);view.dispose();assert(!document.querySelector('#scene-container').children.includes(annotations));
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');assert(!html.includes('class="legend"'));assert(!html.includes('class="scene-hint"'));
console.log(JSON.stringify({status:'PASS',frames:150,subframes:450,linkChecks:checks,labels:labels.length,checks:['projected line endpoints','six demo link categories and hop progress','record/demo switching','task-only links and particles','idle frames hide all links','motion of static-record devices','paused clock freezes motion','original data mode','camera presets','overlay disposal','no trees/legend/hint']}));
