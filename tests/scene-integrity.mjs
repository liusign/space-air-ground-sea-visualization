// Run: node tests/scene-integrity.mjs
// CPU scene/data checks. Browser WebGL rendering must be checked separately.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {createCoastalEnvironment} from '../coastal-environment.js';
import {createDevice} from '../devices3d.js';
const environment=createCoastalEnvironment();
const frames=JSON.parse(fs.readFileSync(new URL('../replay.json',import.meta.url))).steps;
const source=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const functionText=source.slice(source.indexOf('function worldPosition(node)'),source.indexOf('function makeLabel'));
const bounds=new Map();
for(const f of frames) for(const n of f.nodes){
 if(!bounds.has(n.id))bounds.set(n.id,{min:[Infinity,Infinity],max:[-Infinity,-Infinity]});
 const b=bounds.get(n.id);for(let k=0;k<2;k++){b.min[k]=Math.min(b.min[k],n.position[k]);b.max[k]=Math.max(b.max[k],n.position[k]);}
}
for(const mode of ['presentation','original']){
 const position=new Function('THREE','environment','trajectoryBounds','layoutMode',functionText+'return worldPosition;')(THREE,environment,bounds,mode);
 for(const f of frames) for(const n of f.nodes){
  const p=position(n);assert(p.toArray().every(Number.isFinite));
  if(n.role==='shore')assert(p.equals(environment.stationPosition));
  if(n.role==='auv')assert(p.y>environment.groundHeight(p.x,p.z)+.4,`Seabed clearance ${mode}/${f.t}/${n.id}`);
 }
}
let meshes=0,vertices=0,instances=0;
environment.root.traverse(o=>{
 if(o.geometry){meshes++;const a=o.geometry.attributes.position;vertices+=a.count;assert(a.array.every(Number.isFinite));}
 if(o.isInstancedMesh){instances+=o.count;assert(o.instanceMatrix.array.every(Number.isFinite));}
});
for(const role of ['auv','usv','uav','leo','shore']){
 const d=createDevice(role,{coastalBase:false});let count=0;d.traverse(o=>{if(o.geometry){count++;assert(o.geometry.attributes.position.array.every(Number.isFinite));}});assert(count>0);
}
environment.setMood('sunset');assert.equal(environment.uniforms.mood.value,1);
environment.setMood('daylight');assert.equal(environment.uniforms.mood.value,0);
environment.update(12,true);assert.equal(environment.uniforms.underwater.value,1);assert.equal(environment.root.getObjectByName('sky').visible,false);
environment.update(12,false);assert.equal(environment.root.getObjectByName('sky').visible,true);
// Shader sources can be checked by a separate graphics compiler when available.
if(process.env.SHADER_OUTPUT){
 const shaders=[];environment.root.traverse(o=>{if(o.material?.isShaderMaterial)shaders.push({name:o.name,vertex:o.material.vertexShader,fragment:o.material.fragmentShader});});
 fs.writeFileSync(process.env.SHADER_OUTPUT,JSON.stringify(shaders));
}
console.log(JSON.stringify({status:'PASS',frames:frames.length,layouts:2,deviceTypes:5,meshes,vertices,instances,checks:['finite geometry','seabed clearance','station anchoring','daylight/sunset','underwater visibility']}));
