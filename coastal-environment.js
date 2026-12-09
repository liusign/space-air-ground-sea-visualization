import * as THREE from './vendor/three.module.js';

// A continuous coast and shallow seabed, all in world coordinates. No backdrop
// photographs or device sprites are used by the 3D view.
export function createCoastalEnvironment() {
  const root=new THREE.Group();root.name='coastal_environment';
  const mood={value:0};
  const clamp=THREE.MathUtils.clamp;
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
  const noise=(x,z)=>Math.sin(x*.91+z*1.17)*Math.sin(z*.73-x*.48)*.45+Math.sin(x*2.7+z*3.1)*.12+Math.sin(x*.23-z*.31)*.5;
  const coastZ=x=>-10+2.0*Math.sin(x*.13)+.65*Math.sin(x*.41);
  const shoreX=-14,shoreZ=coastZ(shoreX)-2.5,shoreY=1.02;
  const inland=(x,z)=>Math.min(coastZ(x)-z,(14-x-.012*(z+18)**2)*1.15);
  function groundHeight(x,z){
    const d=inland(x,z);
    let y;
    if(d>=0)y=.15+Math.min(d*.29,4.8)+noise(x*.55,z*.55)*smooth(.7,7,d)*.9;
    else {
      const shelf=Math.exp(-(((x-1)/20)**4)-((z-4)/19)**4);
      y=-Math.min(-d*.73,11.5-6.5*shelf)+noise(x,z)*.16*smooth(1,5,-d);
    }
    // A level foundation in the landscape keeps all four station feet grounded.
    const pad=1-smooth(1.8,3.4,Math.hypot((x-shoreX)*.85,(z-shoreZ)*1.2));
    return THREE.MathUtils.lerp(y,shoreY,pad);
  }
  const terrain=new THREE.PlaneGeometry(210,200,280,270);terrain.rotateX(-Math.PI/2);terrain.translate(-35,0,-45);
  const p=terrain.attributes.position,colors=[];
  const green=new THREE.Color('#7b9962'),sand=new THREE.Color('#e4d6b4'),wet=new THREE.Color('#b1c5a7'),bed=new THREE.Color('#78ac9e');
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),d=inland(x,z),y=groundHeight(x,z);p.setY(i,y);
    const c=d>1.35?green.clone().lerp(new THREE.Color('#486f55'),smooth(2,9,d)*.35):d>-.3?sand.clone():wet.clone().lerp(bed,smooth(.2,5,-d));
    c.multiplyScalar(1+noise(x*1.7,z*1.7)*.15);colors.push(c.r,c.g,c.b);
  }
  terrain.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));terrain.computeVertexNormals();
  const groundMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0});
  // Fine world-space grain avoids a smooth plastic terrain appearance, including
  // at the underwater close-up. It remains deterministic and fully offline.
  groundMaterial.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 terrainPosition;').replace('#include <begin_vertex>','#include <begin_vertex>\nterrainPosition=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 terrainPosition;
      float hashTerrain(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float terrainNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hashTerrain(i),hashTerrain(i+vec2(1,0)),f.x),mix(hashTerrain(i+vec2(0,1)),hashTerrain(i+1.),f.x),f.y);}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        float grain=terrainNoise(terrainPosition.xz*19.)*.18+terrainNoise(terrainPosition.xz*4.)*.16+terrainNoise(terrainPosition.xz*.8)*.2;
        diffuseColor.rgb*=.75+grain;
        if(terrainPosition.y<-.1){float ripple=sin(terrainPosition.x*13.+sin(terrainPosition.z*2.)*1.7);diffuseColor.rgb*=.96+.04*ripple;}`);
  };
  const ground=new THREE.Mesh(terrain,groundMaterial);ground.name='continuous_coast_and_seabed';ground.receiveShadow=true;root.add(ground);
  // A subtle sky dome provides an actual horizon when orbiting or flying closer.
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1500,32,20),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,uniforms:{mood},
    vertexShader:'varying vec3 direction; void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float mood;varying vec3 direction;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){vec3 d=normalize(direction);float h=max(0.,d.y);vec3 horizon=mix(vec3(.71,.85,.85),vec3(.85,.56,.38),mood);
       vec3 zenith=mix(vec3(.16,.43,.66),vec3(.20,.28,.43),mood);
       vec3 col=mix(horizon,zenith,pow(h,.55));
       vec3 sunDir=normalize(mix(vec3(-.45,.72,.32),vec3(-.7,.18,-.6),mood));
       float sun=pow(max(0.,dot(d,sunDir)),900.);
       col+=mix(vec3(.9,.85,.63),vec3(1.,.62,.25),mood)*sun;
       vec2 uv=d.xz/max(.13,d.y)*2.;float cloud=noise(uv*.8)*.5+noise(uv*2.)*.25+noise(uv*5.)*.125;
       col=mix(col,mix(vec3(.95,.96,.91),vec3(.94,.72,.53),mood),smoothstep(.49,.7,cloud)*smoothstep(.01,.2,d.y)*.5);
       gl_FragColor=vec4(col,1.);#include <colorspace_fragment>
      }`.replace(';#include',';\n#include'),
  }));sky.name='sky';root.add(sky);
  const uniforms={time:{value:0},underwater:{value:0},mood};
  const oceanMaterial=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms,
    vertexShader:`uniform float time;varying vec3 worldPos;
      void main(){vec3 p=position;p.y+=.055*sin(p.x*.65+p.z*.28-time*1.1)+.028*sin(p.z*1.21-p.x*.36-time*1.5);
      worldPos=(modelMatrix*vec4(p,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);}`,
    fragmentShader:`uniform float time;uniform float underwater;uniform float mood;varying vec3 worldPos;
      float wave(vec2 p){p*=1.8;p+=vec2(sin(p.y*.71+sin(p.x*.51)),cos(p.x*.53+sin(p.y*.69)))*.65;return sin(p.x*1.9+p.y*.7-time*1.7)*.065+sin(p.x*-.9+p.y*3.1-time*1.2)*.04+sin(p.x*4.7+p.y*2.8-time*2.4)*.015+sin(p.x*8.8-p.y*5.3-time*2.8)*.008+sin(p.x*15.3+p.y*9.6-time*3.1)*.003;}
      void main(){vec2 p=worldPos.xz;float eps=.025;vec3 n=normalize(vec3((wave(p-vec2(eps,0))-wave(p+vec2(eps,0)))/(2.*eps),1.,(wave(p-vec2(0,eps))-wave(p+vec2(0,eps)))/(2.*eps)));
       vec3 viewDir=normalize(cameraPosition-worldPos);float fres=pow(1.-max(dot(n,viewDir),0.),3.);
       float shallowMask=1.-smoothstep(.73,1.13,length((p-vec2(2,9))/vec2(18,14)));
       vec3 deep=mix(vec3(.018,.18,.26),vec3(.025,.10,.16),mood),shallow=mix(vec3(.04,.47,.43),vec3(.09,.32,.32),mood);
       vec3 col=mix(deep,shallow,shallowMask*.65);vec3 reflected=mix(mix(vec3(.40,.68,.73),vec3(.50,.32,.23),mood),mix(vec3(.12,.34,.48),vec3(.13,.18,.28),mood),max(0.,reflect(-viewDir,n).y));
       col=mix(col,reflected,.22+fres*.48);
       vec3 sun=normalize(mix(vec3(-.45,.72,.32),vec3(-.7,.18,-.6),mood));float highlight=pow(max(dot(n,normalize(sun+viewDir)),0.),95.);
       col+=mix(vec3(.8,.9,.84),vec3(1.,.62,.28),mood)*highlight*.7;
       col+=vec3(.025,.065,.07)*pow(max(0.,n.z+n.x*.6),2.);
       float shore=-10.+2.*sin(p.x*.13)+.65*sin(p.x*.41);float dist=min(shore-p.y,(14.-p.x-.012*(p.y+18.)*(p.y+18.))*1.15);
       float foam=(1.-smoothstep(.08,.65,abs(dist+.25+.12*sin(time*.7+p.x))))*(.5+.5*sin(p.x*10.+p.y*7.));
       col=mix(col,vec3(.87,.93,.86),foam*.6);
       float alpha=mix(.98,.24,shallowMask);alpha=max(alpha,foam*.7);alpha=mix(alpha,.65,fres);
       float haze=1.-exp(-length(cameraPosition-worldPos)*.003);col=mix(col,mix(vec3(.61,.78,.8),vec3(.58,.4,.32),mood),haze);
       if(underwater>.5){col=vec3(.03,.28,.31)+vec3(.03)*highlight;alpha=.98;}
       gl_FragColor=vec4(col,alpha);
       #include <colorspace_fragment>
      }`,
  });
  const waterGeometry=new THREE.PlaneGeometry(2000,2000,180,180);waterGeometry.rotateX(-Math.PI/2);
  const ocean=new THREE.Mesh(waterGeometry,oceanMaterial);ocean.name='animated_ocean';ocean.renderOrder=4;root.add(ocean);
  // Irregular boulders follow the real waterline, not the camera.
  const rockGeometry=new THREE.DodecahedronGeometry(1,1),rockMaterial=new THREE.MeshStandardMaterial({color:0xb1b0a1,roughness:1});
  const rocks=new THREE.InstancedMesh(rockGeometry,rockMaterial,100),dummy=new THREE.Object3D();
  for(let i=0;i<100;i++){
    const x=-45+i*.55,z=coastZ(x)+.1+Math.sin(i*2.7)*.65,s=.09+.34*(.5+.5*Math.sin(i*8.3))**3;
    dummy.position.set(x,groundHeight(x,z)+s*.30,z);dummy.rotation.set(i*.57,i*.36,i*.14);dummy.scale.set(s*1.4,s*.8,s);dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);
  }
  rocks.name='shore_rocks';rocks.castShadow=true;rocks.receiveShadow=true;root.add(rocks);
  const seabedRocks=new THREE.InstancedMesh(rockGeometry,new THREE.MeshStandardMaterial({color:0x7b9c8e,roughness:1}),120);
  for(let i=0;i<120;i++){
    const fract=v=>v-Math.floor(v);const x=-17+34*fract(Math.sin(i*12.989)*43758.54),z=-4+25*fract(Math.cos(i*9.32)*21783.3);
    const s=.08+.28*(.5+.5*Math.sin(i*3.3));dummy.position.set(x,groundHeight(x,z),z);dummy.scale.set(s*1.9,s*.5,s);dummy.rotation.set(i*.3,i*.7,i*.2);dummy.updateMatrix();seabedRocks.setMatrixAt(i,dummy.matrix);
  }
  root.add(seabedRocks);
  // A small working quay joins the station forecourt to the water.
  function block(w,h,d,color,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:.85}));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;root.add(m);return m;}
  block(4,.18,3,0xa6a79a,shoreX,shoreY+.025,shoreZ);
  const quayZ=coastZ(shoreX)+.65;
  block(1.25,.17,3.5,0x92958b,shoreX,shoreY-.03,quayZ-1.15);
  for(const dx of [-.48,.48])for(const dz of [-.3,1.05])block(.14,2.4,.14,0x5d6868,shoreX+dx,-.22,quayZ+dz-1.15);

  // Keep the headland open: remove the stylized trees.
  const fract=v=>v-Math.floor(v);
  // Small field laboratory and pitched roof, beside (not over) the antenna station.
  const bx=shoreX-6,bz=shoreZ-1.6,by=groundHeight(bx,bz);
  block(3.2,.25,2.6,0xd4cbb8,bx,by+.05,bz);
  block(2.7,1.3,2.15,0xf0e6cf,bx,by+.8,bz);
  for(const sign of [-1,1]){
    const roof=block(1.65,.12,2.6,0x586f76,bx+sign*.68,by+1.7,bz);roof.rotation.z=sign*-.34;
    block(.7,.55,.025,0x527d8a,bx+sign*.7,by+.97,bz+1.09);
  }
  block(.42,.94,.03,0x8e947e,bx,by+.58,bz+1.09);
  // Timber decking, bollards and simple guard rails distinguish a working pier.
  for(let i=0;i<18;i++)block(1.24,.025,.15,0xc7b18c,shoreX,shoreY+.07,quayZ-2.8+i*.19);
  for(const dx of [-.58,.58]){
    for(const dz of [-2.8,-1.7,-.6,.45])block(.06,.6,.06,0xeee3c9,shoreX+dx,shoreY+.37,quayZ+dz);
    block(.055,.055,3.35,0xeee3c9,shoreX+dx,shoreY+.65,quayZ-1.16);
  }
  // An unoccupied beacon on the headland adds a recognizable coastal landmark.
  const lx=1.6,lz=-17,ly=groundHeight(lx,lz);
  function cylinder(rt,rb,h,color,y,segments=20){const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,segments),new THREE.MeshStandardMaterial({color,roughness:.8}));m.position.set(lx,y,lz);m.castShadow=true;m.receiveShadow=true;root.add(m);return m;}
  cylinder(.95,1.2,.3,0xd3c9b5,ly+.15);
  cylinder(.48,.72,2.9,0xf5eddb,ly+1.6);
  cylinder(.53,.57,.48,0xb7634d,ly+2.22);
  cylinder(.78,.78,.12,0x405d65,ly+3.1);
  cylinder(.48,.48,.6,0x8db8bd,ly+3.45,8);
  cylinder(.03,.72,.45,0x405d65,ly+3.96,8);
  // Subtle seagrass at the edges of the underwater camera corridor.
  const grass=new THREE.InstancedMesh(new THREE.ConeGeometry(.09,.65,4),new THREE.MeshStandardMaterial({color:0x507f67,roughness:1}),160);
  for(let i=0;i<160;i++){
    const x=-15+30*fract(Math.sin(i*7.13)*4345.2),z=2+18*fract(Math.sin(i*4.53)*7632.3);
    dummy.position.set(x,groundHeight(x,z)+.25,z);dummy.rotation.set(Math.sin(i)*.2,i,Math.cos(i)*.2);dummy.scale.set(1,.6+fract(i*.619),1);dummy.updateMatrix();grass.setMatrixAt(i,dummy.matrix);
  }
  grass.name='seagrass';root.add(grass);

  // Fixed station coordinate. Ground data are never altered by replay motion.
  const stationPosition=new THREE.Vector3(shoreX,shoreY+.16,shoreZ);
  return {root,groundHeight,coastZ,stationPosition,setMood(value){mood.value=value==='sunset'?1:0;},update(seconds,submerged){uniforms.time.value=seconds;uniforms.underwater.value=submerged?1:0;sky.visible=!submerged;ocean.visible=!submerged;},uniforms};
}
