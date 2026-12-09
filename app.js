import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";

import { createDevice } from "./devices3d.js";
import { createCoastalEnvironment } from "./coastal-environment.js";

// Rendering only: fallback.js owns playback, selection and the shared timeline.
export function createThreeView({ onSelect, onError }) {
  const ROLE_STYLE = {
    auv: { color: 0x40cbd3, label: "AUV", height: -4.1 },
    usv: { color: 0x4f8fd3, label: "USV", height: 0.05 },
    uav: { color: 0xf3ad4b, label: "UAV", height: 4.9 },
    leo: { color: 0xba86e8, label: "LEO", height: 10.0 },
    shore: { color: 0xd2d8d7, label: "SHORE", height: 0.25 },
  };

  const container = document.querySelector("#scene-container");

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x06233c, 1);


  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const surfaceFog=new THREE.FogExp2(0xb6d6dc,.004);
  const underwaterFog=new THREE.FogExp2(0x307f86,.09);
  scene.fog=surfaceFog;
  scene.background=new THREE.Color(0xb6d6dc);
  const environment=createCoastalEnvironment();scene.add(environment.root);
  const camera=new THREE.PerspectiveCamera(43,1,.08,2200);
  const cameraHome=new THREE.Vector3(-25,22,43);
  const homeTarget=new THREE.Vector3(-1,3,0);
  camera.position.copy(cameraHome);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping=true;controls.dampingFactor=.075;
  controls.minDistance=3;controls.maxDistance=110;
  controls.maxPolarAngle=Math.PI*.93;
  controls.target.copy(homeTarget);
  const ambient=new THREE.HemisphereLight(0xd9edfa,0x7d8869,1.65);scene.add(ambient);
  const keyLight=new THREE.DirectionalLight(0xfff1d8,2.4);keyLight.position.set(-25,45,20);
  keyLight.castShadow=true;keyLight.shadow.mapSize.set(2048,2048);
  Object.assign(keyLight.shadow.camera,{left:-42,right:42,top:36,bottom:-36,near:1,far:120});
  keyLight.shadow.normalBias=.08;keyLight.shadow.bias=-.0003;scene.add(keyLight);
  const rimLight=new THREE.DirectionalLight(0xa5c9e9,.5);rimLight.position.set(15,9,-25);scene.add(rimLight);

  const world = new THREE.Group();
  const linkGroup = new THREE.Group();
  const nodeGroup = new THREE.Group();
  const labelGroup = new THREE.Group();
  const pulseGroup = new THREE.Group();
  world.add(linkGroup, nodeGroup, labelGroup, pulseGroup);
  scene.add(world);

  // Screen-space annotations stay sharp at every camera distance. Their anchors
  // are projected from the same world positions used by the solid device meshes.
  const annotations=document.createElement('div');annotations.className='scene-annotations';
  annotations.setAttribute('aria-hidden','true');container.appendChild(annotations);
  const svgNS='http://www.w3.org/2000/svg';
  const linkOverlay=document.createElementNS(svgNS,'svg');linkOverlay.classList.add('scene-link-overlay');
  linkOverlay.setAttribute('width','100%');linkOverlay.setAttribute('height','100%');annotations.appendChild(linkOverlay);
  const annotationLinks=new Map();
  const linkColors={auv_usv:'#176b83',usv_uav:'#285e95',usv_shore:'#8c6041',uav_shore:'#8c6041',uav_leo:'#765599',leo_shore:'#765599'};
  const labelPosition=new THREE.Vector3();
  const clipStart=new THREE.Vector3(),clipEnd=new THREE.Vector3();
  const nodeMeshes = new Map();
  const labelSprites = new Map();
  const linkMeshes = new Map();
  const positionCache = new Map();
  let selectedNode = null;
  let visible = false;
  let animationId = null;
  let failed = false;
  const frameListeners = new Set();
  let labelsVisible = true;
  let layoutMode = "presentation";
  let cameraMode="overview",tour=false,tourStart=0,lastShot="",manualOrbit=false;
  const markers=new Map();
  const wakes=new Map();
  const homeRotations=new Map();
  let currentFrame = null;
  let playback = { playing:false, phase:0, startedAt:0, speed:1, nextFrame:null };
  const movementTargets = new Map();
  const trajectoryBounds = new Map();
  // Learn one fixed affine mapping per trajectory, without altering recorded data.
  for (const frame of (window.FAR_PAC_REPLAY || window.__fallbackReplay).steps) {
    for (const node of frame.nodes) {
      if (!trajectoryBounds.has(node.id)) trajectoryBounds.set(node.id, {min:[Infinity,Infinity], max:[-Infinity,-Infinity]});
      const b = trajectoryBounds.get(node.id);
      for (let k=0;k<2;k++) { b.min[k]=Math.min(b.min[k],node.position[k]); b.max[k]=Math.max(b.max[k],node.position[k]); }
    }
  }

  function worldPosition(node) {
    if(node.role==='shore')return environment.stationPosition.clone();
    const n=Number(node.id.split('_').pop())||0;
    const heights={auv:-2.65,usv:.11,uav:5.1,leo:14.8};
    if(layoutMode==='original')return new THREE.Vector3((node.position[0]-.5)*26,heights[node.role],(node.position[1]-.5)*18+5);
    const homes={auv:[[-10,6],[-5,12],[0,6],[5,13],[11,6],[12,16]],usv:[[-9,-1],[0,3],[10,-1]],uav:[[-10,0],[0,10],[10,2]],leo:[[-1,-3]]};
    const base=homes[node.role][n]||[0,0];
    const b=trajectoryBounds.get(node.id),span=Math.max(b.max[0]-b.min[0],b.max[1]-b.min[1]);
    const width={auv:2.8,usv:3.4,uav:4.6,leo:13}[node.role],gain=span>1e-6?width/span:0;
    return new THREE.Vector3(base[0]+(node.position[0]-(b.min[0]+b.max[0])/2)*gain,
      heights[node.role]+(node.role==='uav'?n*.6:0),base[1]+(node.position[1]-(b.min[1]+b.max[1])/2)*gain);
  }

  function addPresentationMotion(pos,node,seconds) {
    if(layoutMode!=='presentation'||!['auv','usv','uav'].includes(node.role))return;
    const n=Number(node.id.split('_').pop())||0;
    const phase=n*1.37+{auv:0,usv:1.7,uav:3.4}[node.role];
    const amplitude={auv:.48,usv:.34,uav:.56}[node.role];
    pos.x+=amplitude*Math.sin(seconds*.56+phase);
    pos.z+=amplitude*.65*Math.cos(seconds*.43+phase);
    pos.y+=({auv:.07,usv:.025,uav:.14}[node.role])*Math.sin(seconds*.83+phase);
  }

  function makeLabel(text) {
    const anchor=new THREE.Object3D();anchor.name=text.toUpperCase();
    const element=document.createElement('span');element.className='scene-node-label';
    element.textContent=anchor.name;element.hidden=true;annotations.appendChild(element);
    anchor.userData.element=element;return anchor;
  }

  function updateAnnotations() {
    const width=container.clientWidth,height=container.clientHeight;
    camera.updateMatrixWorld(true);
    for(const anchor of labelSprites.values()){
      const element=anchor.userData.element;
      labelPosition.copy(anchor.position).applyMatrix4(camera.matrixWorldInverse);
      let show=labelsVisible&&anchor.visible&&labelPosition.z < -camera.near;
      labelPosition.applyMatrix4(camera.projectionMatrix);
      show=show&&Math.abs(labelPosition.x)<1.08&&Math.abs(labelPosition.y)<1.08&&labelPosition.z<1;
      element.hidden=!show;
      if(show){element.style.left=((labelPosition.x+1)*width*.5)+'px';element.style.top=((1-labelPosition.y)*height*.5)+'px';}
    }
    for(const [key,line] of linkMeshes){
      const annotation=annotationLinks.get(key),a=line.geometry.attributes.position;
      clipStart.fromBufferAttribute(a,0).applyMatrix4(camera.matrixWorldInverse);
      clipEnd.fromBufferAttribute(a,1).applyMatrix4(camera.matrixWorldInverse);
      // Clip against the near plane before perspective divide (also for orbiting).
      const near=-camera.near*1.05;
      const behindA=clipStart.z>near,behindB=clipEnd.z>near;
      annotation.group.style.display=!line.userData.taskActive||(behindA&&behindB)?'none':'';
      if(!line.userData.taskActive||(behindA&&behindB))continue;
      if(behindA)clipStart.lerp(clipEnd,(near-clipStart.z)/(clipEnd.z-clipStart.z));
      else if(behindB)clipEnd.lerp(clipStart,(near-clipEnd.z)/(clipStart.z-clipEnd.z));
      clipStart.applyMatrix4(camera.projectionMatrix);clipEnd.applyMatrix4(camera.projectionMatrix);
      const values={x1:(clipStart.x+1)*width*.5,y1:(1-clipStart.y)*height*.5,x2:(clipEnd.x+1)*width*.5,y2:(1-clipEnd.y)*height*.5};
      for(const segment of [annotation.halo,annotation.stroke])for(const [name,value] of Object.entries(values))segment.setAttribute(name,value);
    }
  }

  function buildNodes(nodes) {
    nodes.forEach((node) => {
      const style = ROLE_STYLE[node.role];
      const mesh = createDevice(node.role, {coastalBase:false});
      mesh.traverse(part=>{if(part.isMesh){part.castShadow=true;part.receiveShadow=true;}});
      homeRotations.set(node.id,mesh.rotation.clone());
      mesh.traverse(part => {part.userData.nodeId = node.id;});
      nodeGroup.add(mesh);
      nodeMeshes.set(node.id, mesh);

      const label = makeLabel(node.id.replace("_", " "), `#${style.color.toString(16).padStart(6, "0")}`);
      labelGroup.add(label);
      labelSprites.set(node.id, label);
      if(node.role==='auv'||node.role==='usv'){
        const ring=new THREE.Mesh(new THREE.RingGeometry(.85,.88,72),new THREE.MeshBasicMaterial({color:0x80e3d9,transparent:true,opacity:.50,side:THREE.DoubleSide,depthWrite:false}));
        ring.rotation.x=-Math.PI/2;ring.name='locator_'+node.id;world.add(ring);markers.set(node.id,ring);
      }
      if(node.role==='usv'){
        const pts=[];for(const sign of [-1,1])for(let i=0;i<22;i++)pts.push(new THREE.Vector3(-1.2+i*.105,.01,sign*(.3+i*.055)));
        const wake=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0xc8e5df,transparent:true,opacity:.3,depthWrite:false}));
        wake.name='wake_'+node.id;world.add(wake);wakes.set(node.id,wake);
      }
    });
  }

  function linkKey(src, dst, type) { return `${src}|${dst}|${type}`; }

  function lineGeometry(start, end) {
    return new THREE.BufferGeometry().setFromPoints([start, end]);
  }

  function buildLinks(links) {
    links.forEach((link) => {
      const start = positionCache.get(link.src);
      const end = positionCache.get(link.dst);
      if (!start || !end) return;
      const material = new THREE.LineDashedMaterial({
        color: 0x5eb7c6,
        transparent: true,
        opacity: 0.16,
        dashSize: 0.22,
        gapSize: 0.11,
        depthWrite: false,
      });
      const line = new THREE.Line(lineGeometry(start, end), material);
      line.computeLineDistances();
      line.visible=false; // SVG overlay presents these exact world endpoints.
      const group=document.createElementNS(svgNS,'g');
      const halo=document.createElementNS(svgNS,'line'),stroke=document.createElementNS(svgNS,'line');
      halo.setAttribute('stroke','#f6fbf7');halo.setAttribute('stroke-opacity','.6');
      for(const segment of [halo,stroke]){segment.setAttribute('stroke-linecap','round');group.appendChild(segment);}
      linkOverlay.appendChild(group);annotationLinks.set(linkKey(link.src,link.dst,link.type),{group,halo,stroke});
      linkGroup.add(line);
      linkMeshes.set(linkKey(link.src, link.dst, link.type), line);
    });
  }

  const pulseGeometry = new THREE.SphereGeometry(0.075, 10, 8);
  const pulseMaterials = [0xffe5a5, 0xed6a5a].map(color => new THREE.MeshBasicMaterial({ color, depthTest:false, depthWrite:false, fog:false }));
  const pulses = [];
  function rebuildPulses(frame,seconds=frame.t) {
    pulseGroup.clear();pulses.length=0;
    window.FAR_PAC_TASK_LINKS.getTransfers(frame,seconds).forEach(({link,taskId},index)=>{
      const start=positionCache.get(link.src),end=positionCache.get(link.dst);
      if(!start||!end)return;
      const failed=!Array.isArray(frame.transfers)&&window.FAR_PAC_TASK_LINKS.getMode()==='record'&&!link.available;
      const particle=new THREE.Mesh(pulseGeometry,pulseMaterials[failed?1:0]);
      particle.renderOrder=10;pulseGroup.add(particle);
      pulses.push({particle,start,end,link,taskId,offset:index*.137});
    });
  }
  function updatePulses(now) {
    const seconds=now*.001,events=window.FAR_PAC_TASK_LINKS.getTransfers(currentFrame,seconds);
    pulses.forEach(({particle,start,end,link,taskId,offset})=>{
      const event=events.find(e=>e.taskId===taskId&&linkKey(e.link.src,e.link.dst,e.link.type)===linkKey(link.src,link.dst,link.type));
      particle.visible=!!event;
      if(event)particle.position.lerpVectors(start,end,event.progress===null?(now/900+offset)%1:event.progress);
    });
  }

  function updateLinks(frame,seconds=frame.t) {
    const keys = new Set(frame.links.map(link => linkKey(link.src, link.dst, link.type)));
    for (const [key, mesh] of linkMeshes) {
      if (!keys.has(key)) {
        annotationLinks.get(key)?.group.remove();annotationLinks.delete(key);
        linkGroup.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); linkMeshes.delete(key);
      }
    }
    buildLinks(frame.links.filter(link => !linkMeshes.has(linkKey(link.src, link.dst, link.type))));
    frame.links.forEach((link) => {
      const mesh = linkMeshes.get(linkKey(link.src, link.dst, link.type));
      if (!mesh) return;
      const start = positionCache.get(link.src);
      const end = positionCache.get(link.dst);
      writeLinkEndpoints(mesh, start, end);
      const active = window.FAR_PAC_TASK_LINKS.isActive(frame,link,seconds);
      const failed=!Array.isArray(frame.transfers)&&window.FAR_PAC_TASK_LINKS.getMode()==='record'&&!link.available;
      mesh.userData.taskActive=active;
      mesh.material.color.setHex(failed ? 0xed6a5a : active ? 0x176e78 : 0x4f8391);
      mesh.material.opacity = failed ? .80 : active ? 1 : .76;
      const annotation=annotationLinks.get(linkKey(link.src,link.dst,link.type));
      const color=failed?'#bc4436':linkColors[link.type]||'#285e78';
      annotation.stroke.setAttribute('stroke',color);
      annotation.stroke.setAttribute('stroke-opacity',mesh.material.opacity);
      annotation.stroke.setAttribute('stroke-width',active?'2.8':'1.6');
      annotation.halo.setAttribute('stroke-width',active?'4.6':'3.4');
      for(const segment of [annotation.halo,annotation.stroke])segment.setAttribute('stroke-dasharray',failed?'4 5':active?'10 4':'7 5');
      mesh.renderOrder=5;
      mesh.material.dashSize = active ? 0.38 : 0.22;
      mesh.material.gapSize = active ? 0.08 : 0.14;
    });
  }

  function writeLinkEndpoints(mesh, start, end) {
    const positions = mesh.geometry.attributes.position;
    positions.setXYZ(0,start.x,start.y,start.z); positions.setXYZ(1,end.x,end.y,end.z);
    positions.needsUpdate = true;
    mesh.geometry.attributes.lineDistance.setX(0,0);
    mesh.geometry.attributes.lineDistance.setX(1,start.distanceTo(end));
    mesh.geometry.attributes.lineDistance.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  }
  function motionPhase(now) {
    return Math.min(1, playback.phase + (playback.playing ? Math.max(0,now-playback.startedAt)*playback.speed/1000 : 0));
  }
  function updateNodes(frame, phase) {
    frame.nodes.forEach(node => {
      const target = movementTargets.get(node.id);
      let pos = positionCache.get(node.id);
      if (!pos) { pos = new THREE.Vector3(); positionCache.set(node.id,pos); }
      pos.lerpVectors(target.start,target.end,phase);
      addPresentationMotion(pos,node,frame.t+phase);
      const mesh = nodeMeshes.get(node.id), label = labelSprites.get(node.id);
      mesh.position.copy(pos);
      mesh.scale.setScalar((node.role === "shore" ? 1.12 : node.role==='leo'?1.05:.86) * (selectedNode === node.id ? 1.035 : 1));
      const seconds=(frame.t+phase);
      const rotation=homeRotations.get(node.id);mesh.rotation.copy(rotation);
      if(node.role==='auv'){mesh.rotation.z+=Math.sin(seconds*.63+pos.x)*.018;}
      if(node.role==='uav'){mesh.rotation.z+=Math.sin(seconds*.8+pos.x)*.025;}
      if(node.role==='usv'){
        mesh.rotation.x+=Math.sin(seconds*1.3+pos.x)*.025;
        mesh.rotation.z+=Math.sin(seconds*.9+pos.z)*.018;
      }
      if(markers.has(node.id)){
        const ring=markers.get(node.id);ring.position.set(pos.x,node.role==='auv'?environment.groundHeight(pos.x,pos.z)+.10:.065,pos.z);
        const size=selectedNode===node.id?1.35:1;ring.scale.setScalar(size+Math.sin(seconds*1.8)*.035);
      }
      if(wakes.has(node.id)){
        const wake=wakes.get(node.id);wake.position.set(pos.x,.08,pos.z);wake.rotation.y=mesh.rotation.y;
        wake.material.opacity=.22+.09*Math.sin(seconds*1.7);
      }
      label.position.copy(pos).add(new THREE.Vector3(0,mesh.userData.labelHeight || 1,0));
      label.visible = labelsVisible && !tour && cameraMode==='overview' && !document.querySelector('#app').classList.contains('cinematic');
    });
  }
  function updateMovingLinks() {
    for (const link of currentFrame.links) {
      const mesh=linkMeshes.get(linkKey(link.src,link.dst,link.type));
      if (mesh) writeLinkEndpoints(mesh,positionCache.get(link.src),positionCache.get(link.dst));
    }
  }
  function update(frame, selection, clock = playback) {
    currentFrame = frame; selectedNode = selection; playback = clock;
    if (!nodeMeshes.size) buildNodes(frame.nodes);
    const nextNodes=new Map((clock.nextFrame || frame).nodes.map(node=>[node.id,node]));
    for (const node of frame.nodes) {
      const next=nextNodes.get(node.id) || node;
      const start=worldPosition(node), end=worldPosition(next);
      // LEO x wraps from 1 to 0. Do not interpolate a reverse sweep across the scene.
      if (node.role === "leo" && next.position[0]-node.position[0]<-.5) end.copy(start);
      movementTargets.set(node.id,{start,end});
    }
    const phase=motionPhase(performance.now());
    updateNodes(frame,phase);
    updateLinks(frame,frame.t+phase);rebuildPulses(frame,frame.t+phase);
    trafficTick=Math.floor(frame.t+phase)+'|'+window.FAR_PAC_TASK_LINKS.getMode();
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerStart = null;
  renderer.domElement.addEventListener("pointerdown", event => {
    pointerStart = {x:event.clientX, y:event.clientY, id:event.pointerId};
  });
  renderer.domElement.addEventListener("pointercancel", () => { pointerStart = null; });
  renderer.domElement.addEventListener("pointerup", event => {
    const start = pointerStart; pointerStart = null;
    if (!start || event.button !== 0 || start.id !== event.pointerId || Math.hypot(start.x-event.clientX, start.y-event.clientY) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects([...nodeMeshes.values()], true);
    if (hits.length) onSelect(hits[0].object.userData.nodeId);
  });

  function resize() {
    const width=container.clientWidth,height=container.clientHeight;
    renderer.setSize(width,height,false);camera.aspect=width/Math.max(1,height);camera.updateProjectionMatrix();
  }
  window.addEventListener('resize',resize);
  const observer=new ResizeObserver(resize);observer.observe(container);

  function setCameraMode(mode){
    cameraMode=['overview','ship','underwater','coast'].includes(mode)?mode:'overview';
    tour=false;manualOrbit=false;lastShot='';document.querySelector('#camera-tour').setAttribute('aria-pressed','false');
    controls.enableDamping=false;controls.update();controls.enableDamping=true;
    applyCamera(0,true);
    return cameraMode;
  }
  function resetCamera(){setCameraMode('overview');}
  function setTour(enabled){tour=enabled;manualOrbit=false;tourStart=currentFrame?currentFrame.t+motionPhase(performance.now()):0;lastShot='';document.querySelector('#camera-tour').setAttribute('aria-pressed',String(tour));return tour;}
  function applyCamera(seconds,instant=false){
    const elapsed=((seconds-tourStart)%22+22)%22;
    let shot=tour?(elapsed<12?'overview':elapsed<17?'ship':'underwater'):cameraMode;
    const changed=shot!==lastShot;
    if(shot==='overview'&&!tour&&!instant&&lastShot==='overview'){lastShot=shot;controls.enabled=true;return;}
    const ship=positionCache.get('usv_0')||new THREE.Vector3(-9,0,-1);
    const auv=positionCache.get('auv_2')||new THREE.Vector3(0,-2.65,6);
    let eye,target;
    const frameAspect=camera.aspect;
    if(shot==='overview'){
      const angle=tour?Math.sin(elapsed*.09)*.14:0;
      const distance=frameAspect<1.2?1.25:1;
      eye=cameraHome.clone().applyAxisAngle(new THREE.Vector3(0,1,0),angle).multiplyScalar(distance);target=homeTarget.clone();
    }else if(shot==='ship'){
      target=ship.clone().add(new THREE.Vector3(-.8,.4,-1));eye=ship.clone().add(new THREE.Vector3(6,4.2,8));
    }else if(shot==='coast'){
      target=environment.stationPosition.clone().add(new THREE.Vector3(0,1,0));eye=target.clone().add(new THREE.Vector3(9,6,12));
    }else{
      target=auv.clone();eye=auv.clone().add(new THREE.Vector3(1.7,1.25,-8.6));
    }
    // Cinematic cuts mirror the reference; manual orbit stays available in each
    // preset and suspends tracking until another preset is chosen.
    const alpha=1;
    camera.position.lerp(eye,alpha);controls.target.lerp(target,alpha);camera.zoom=1;camera.updateProjectionMatrix();
    controls.update();lastShot=shot;
    document.querySelector('#camera-shot-name').textContent={overview:'Coastal overview',ship:'Surface close-up',underwater:'Underwater view',coast:'Shore station'}[shot];
    controls.enabled=true;
  }
  controls.addEventListener('start',()=>{tour=false;manualOrbit=true;cameraMode='overview';lastShot='overview';document.querySelector('#camera-tour').setAttribute('aria-pressed','false');});
  function toggleLabels() {
    labelsVisible = !labelsVisible;
    labelGroup.visible = labelsVisible;
    return labelsVisible;
  }
  function setLayout(mode) {
    layoutMode = mode === "original" ? "original" : "presentation";
    if (currentFrame) update(currentFrame, selectedNode);
    resetCamera();
    return layoutMode;
  }
  const styleControl=document.querySelector('#scene-style');
  let sceneStyle=styleControl?.value==='sunset'?'sunset':'daylight';
  function setSceneStyle(){
    sceneStyle=styleControl.value==='sunset'?'sunset':'daylight';
    environment.setMood(sceneStyle);
    const sunset=sceneStyle==='sunset';
    surfaceFog.color.setHex(sunset?0xc4977c:0xb6d6dc);
    keyLight.color.setHex(sunset?0xffc18a:0xfff1d8);
    keyLight.position.set(sunset?-40:-25,sunset?16:45,sunset?-30:20);
    ambient.color.setHex(sunset?0xe4ced2:0xd9edfa);
    document.querySelector('#scene-panel').dataset.mood=sceneStyle;
  }
  if(styleControl){styleControl.addEventListener('change',setSceneStyle);setSceneStyle();}
  let trafficTick='';
  function animate(now) {
    if (!visible || failed) return;
    try {
      controls.update();

      if (currentFrame) {
        const phase = motionPhase(now);
        const simulationTime = (currentFrame.t + phase) * 1000;
        updateNodes(currentFrame,phase);updateMovingLinks();
        const trafficNow=Math.floor(simulationTime*.001)+'|'+window.FAR_PAC_TASK_LINKS.getMode();
        if(trafficNow!==trafficTick){updateLinks(currentFrame,simulationTime*.001);rebuildPulses(currentFrame,simulationTime*.001);trafficTick=trafficNow;}
        updatePulses(simulationTime);
        applyCamera(simulationTime*.001);
        const groundClearance=environment.groundHeight(camera.position.x,camera.position.z)+.35;
        if(camera.position.y<groundClearance)camera.position.y=groundClearance;
        const submerged=camera.position.y<-.15;
        scene.fog=submerged?underwaterFog:surfaceFog;
        scene.background.copy(submerged?underwaterFog.color:surfaceFog.color);
        environment.update(simulationTime*.001,submerged);
        keyLight.intensity=submerged?1.35:sceneStyle==='sunset'?2.1:2.4;ambient.intensity=submerged?1.75:sceneStyle==='sunset'?1.2:1.65;
        for (const model of nodeMeshes.values()) {
          for (const part of model.userData.animations || []) part.object.rotation[part.axis] = simulationTime * .001 * part.speed;
        }
      }
      updateAnnotations();
      renderer.render(scene, camera);
      for (const listener of frameListeners) listener();
      animationId = requestAnimationFrame(animate);
    } catch (error) { fail(error); }
  }
  function setVisible(next) {
    if (next && failed) throw new Error("3D rendering has stopped. Reload the page to continue.");
    visible = next;
    annotations.hidden=!next;
    controls.enabled = next;
    cancelAnimationFrame(animationId);
    if (next) { resize(); animate(performance.now()); }
  }
  function fail(error) {
    failed = true;
    setVisible(false);
    onError(error);
  }
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fail(new Error('The 3D graphics context was lost. Reload the page and try again.'));
  });
  // All scene geometry and shading work offline.
  container.appendChild(renderer.domElement);
  return { update, setVisible, resetCamera, toggleLabels, setLayout, setCameraMode, setTour, onRendered(listener){ frameListeners.add(listener); return () => frameListeners.delete(listener); }, getState(){ return {scene,camera,positionCache,layoutMode,cameraMode,tour,environment,renderer}; }, dispose() {
    frameListeners.clear();
    setVisible(false); styleControl?.removeEventListener('change',setSceneStyle); observer.disconnect(); window.removeEventListener('resize', resize);
    controls.dispose();
    const geometries = new Set(), materials = new Set(), textures = new Set();
    scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      for (const material of [object.material].flat().filter(Boolean)) {
        materials.add(material); if (material.map) textures.add(material.map);
      }
    });
    geometries.add(pulseGeometry); pulseMaterials.forEach(material => materials.add(material));
    geometries.forEach(value => value.dispose()); materials.forEach(value => value.dispose());
    textures.forEach(value => value.dispose()); annotations.remove(); renderer.dispose(); renderer.domElement.remove();
  } };
}
