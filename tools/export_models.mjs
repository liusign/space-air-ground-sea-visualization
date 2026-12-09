import fs from 'node:fs';
import {createDevice} from '../devices3d.js';
const out = new URL('../models/', import.meta.url);fs.mkdirSync(out,{recursive:true});
function exportGLB(root,path){
  root.updateMatrixWorld(true);
  const gltf={asset:{version:'2.0',generator:'FAR-PAC reference mesh builder'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:root.name,children:[]}],meshes:[],materials:[],buffers:[{byteLength:0}],bufferViews:[],accessors:[]};
  const chunks=[],materials=new Map();let offset=0;
  function accessor(array,size,type,target,minmax=false){
    const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);const pad=(4-bytes.length%4)%4;
    const view=gltf.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target})-1;chunks.push(bytes,Buffer.alloc(pad));offset+=bytes.length+pad;
    const a={bufferView:view,componentType:type,count:array.length/size,type:({1:'SCALAR',2:'VEC2',3:'VEC3'})[size]};
    if(minmax){a.min=Array(size).fill(Infinity);a.max=Array(size).fill(-Infinity);for(let i=0;i<array.length;i++){const k=i%size;a.min[k]=Math.min(a.min[k],array[i]);a.max[k]=Math.max(a.max[k],array[i]);}}
    return gltf.accessors.push(a)-1;
  }
  root.traverse(obj=>{
    if(!obj.isMesh)return;
    const geometry=obj.geometry,mat=obj.material;
    if(!materials.has(mat.uuid))materials.set(mat.uuid,gltf.materials.push({pbrMetallicRoughness:{baseColorFactor:[...mat.color.toArray(),1],metallicFactor:mat.metalness??0,roughnessFactor:mat.roughness??.5},doubleSided:mat.side===2})-1);
    const attrs={POSITION:accessor(new Float32Array(geometry.attributes.position.array),3,5126,34962,true)};
    if(geometry.attributes.normal)attrs.NORMAL=accessor(new Float32Array(geometry.attributes.normal.array),3,5126,34962);
    const primitive={attributes:attrs,material:materials.get(mat.uuid)};
    if(geometry.index)primitive.indices=accessor(new Uint32Array(geometry.index.array),1,5125,34963);
    const mi=gltf.meshes.push({primitives:[primitive]})-1;
    const ni=gltf.nodes.push({name:obj.name||obj.geometry.type,mesh:mi,matrix:obj.matrixWorld.toArray()})-1;gltf.nodes[0].children.push(ni);
  });
  gltf.buffers[0].byteLength=offset;
  const data=Buffer.from(JSON.stringify(gltf));const json=Buffer.concat([data,Buffer.alloc((4-data.length%4)%4,32)]),bin=Buffer.concat(chunks);
  const header=Buffer.alloc(12);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+json.length+8+bin.length,8);
  const jh=Buffer.alloc(8);jh.writeUInt32LE(json.length);jh.writeUInt32LE(0x4e4f534a,4);
  const bh=Buffer.alloc(8);bh.writeUInt32LE(bin.length);bh.writeUInt32LE(0x004e4942,4);
  fs.writeFileSync(path,Buffer.concat([header,jh,json,bh,bin]));
}
for(const role of ['auv','usv','uav','leo','shore']){const m=createDevice(role);exportGLB(m,new URL(`${role}.glb`,out));console.log(role,fs.statSync(new URL(`${role}.glb`,out)).size);}
