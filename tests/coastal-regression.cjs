const path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page.waitForFunction(()=>window.FAR_PAC_ACTIVE_VIEW&&document.querySelector('#scene-fallback').hidden);
  await page.waitForTimeout(500);
  if(await page.getAttribute('#play-toggle','aria-label')==='Pause replay')await page.click('#play-toggle');
  assert.equal(await page.locator('#app').evaluate(el=>el.classList.contains('expanded')),true,'default expanded scene');
  const geometry=await page.evaluate(()=>{
   const view=FAR_PAC_ACTIVE_VIEW,steps=FAR_PAC_REPLAY.steps,{THREE}=FAR_PAC_3D,eps=1e-5;
   const assert=(ok,text)=>{if(!ok)throw Error(text);};
   const state=view.getState(),world=state.scene.children.find(x=>x.isGroup&&x.children[0]?.isGroup),devices=world.children[1],links=world.children[0];
   assert(devices.children.length===steps[0].nodes.length,'device count matches replay');
   for(const model of devices.children){assert(model.children.some(x=>x.isMesh),'real solid mesh');model.traverse(o=>{assert(!o.isSprite,'device must not be billboard');if(o.geometry)assert(o.geometry.attributes.position.array.every(Number.isFinite),'finite geometry');});}
   let station=state.environment.stationPosition.clone(),first,last;
   function seek(i,phase=0){view.update(steps[i],null,{playing:false,phase,startedAt:performance.now(),speed:1,nextFrame:steps[Math.min(i+1,149)]});return new Map([...state.positionCache].map(([id,p])=>[id,p.clone()]));}
   let maxExtent=0;
   for(let i=0;i<steps.length;i++){
    const positions=seek(i);state.scene.updateMatrixWorld(true);state.camera.updateMatrixWorld(true);
    if(i===30)first=positions;if(i===70)last=positions;
    assert(positions.get('shore_0').distanceTo(station)<eps,'shore moved off the coast');
    for(const [id,p] of positions){assert(p.toArray().every(Number.isFinite),'finite position');if(id.startsWith('auv'))assert(p.y>state.environment.groundHeight(p.x,p.z)+.4&&p.y<-.5,'AUV clear of seabed and underwater');
     const projected=p.clone().project(state.camera);maxExtent=Math.max(maxExtent,Math.abs(projected.x),Math.abs(projected.y));assert(Math.abs(projected.x)<.97&&Math.abs(projected.y)<.95,'node clipped '+id+' at '+i);
    }
    assert(links.children.length===steps[i].links.length,'link count');
    for(let j=0;j<steps[i].links.length;j++){
     const record=steps[i].links[j],a=links.children[j].geometry.attributes.position;
     assert(new THREE.Vector3(a.getX(0),a.getY(0),a.getZ(0)).distanceTo(positions.get(record.src))<eps,'source detached');
     assert(new THREE.Vector3(a.getX(1),a.getY(1),a.getZ(1)).distanceTo(positions.get(record.dst))<eps,'destination detached');
    }
   }
   for(const id of steps[0].nodes.filter(n=>n.role!=='shore').map(n=>n.id))assert(first.get(id).distanceTo(last.get(id))>1e-4,'mobile node stopped '+id);
   for(const id of ['shore_0'])assert(first.get(id).distanceTo(last.get(id))<eps,'static node moved '+id);
   view.setLayout('original');
   const p30=seek(30),p31=seek(31),half=seek(30,.5);
   for(const [id,p] of p30)assert(half.get(id).distanceTo(p.clone().lerp(p31.get(id),.5))<eps,'half-frame interpolation');
   view.setLayout('presentation');
   const wrap=steps.findIndex((f,i)=>i<149&&steps[i+1].nodes.find(n=>n.role==='leo').position[0]-f.nodes.find(n=>n.role==='leo').position[0]<-.5);
   assert(seek(wrap).get('leo_0').distanceTo(seek(wrap,.5).get('leo_0'))<eps,'LEO boundary wrap');
   view.setLayout('original');seek(0);assert(state.positionCache.get('shore_0').distanceTo(station)<eps,'original layout shore on land');
   for(const p of state.positionCache.values())assert(p.toArray().every(Number.isFinite),'original layout finite');
   view.setLayout('presentation');seek(0);
   return {frames:steps.length,devices:devices.children.length,maxExtent};
  });console.log('PASS: offline WebGL, geometry, 150 frames, all replay devices / 1 fixed shore in presentation mode, coast anchoring, seabed clearance, projection, links, interpolation, LEO wrap',geometry);
  // Exercise actual UI playback, pause, speed, scrub and 2D/3D switching.
  await page.locator('#timeline').evaluate(e=>{e.value=30;e.dispatchEvent(new Event('input'));});
  await page.selectOption('#speed-select','4');await page.click('#play-toggle');
  await page.waitForTimeout(950);assert.ok(Number(await page.inputValue('#timeline'))>30,'timeline advances');
  await page.click('#play-toggle');
  const snapshot=()=>page.evaluate(()=>{const s=FAR_PAC_ACTIVE_VIEW.getState();return {nodes:[...s.positionCache].map(([id,p])=>[id,p.toArray()]),wave:s.environment.uniforms.time.value,camera:s.camera.position.toArray()};});
  await page.waitForTimeout(300);const frozen=await snapshot();await page.waitForTimeout(500);assert.deepEqual(await snapshot(),frozen,'paused ocean and movement');
  const frame=await page.inputValue('#timeline');await page.click('#enable-3d');assert.equal(await page.locator('#scene-fallback').isVisible(),true);await page.click('#enable-3d');assert.equal(await page.inputValue('#timeline'),frame);
  await page.waitForTimeout(250);assert.deepEqual((await snapshot()).nodes,frozen.nodes,'view switches preserve fractional positions');
  for(const shot of ['ship','underwater','coast','overview']){
   await page.click('#camera-'+shot);
   await page.waitForFunction(shot=>{const s=FAR_PAC_ACTIVE_VIEW.getState();return s.cameraMode===shot&&s.environment.uniforms.underwater.value===(shot==='underwater'?1:0);},shot);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const value=await page.evaluate(()=>{const s=FAR_PAC_ACTIVE_VIEW.getState();return {mode:s.cameraMode,y:s.camera.position.y,under:s.environment.uniforms.underwater.value};});
   assert.equal(value.mode,shot);if(shot==='underwater'){assert.ok(value.y<0);assert.equal(value.under,1);}else assert.ok(value.y>0);
  }
  // Pick a real mesh center through the browser pointer event path.
  const click=await page.evaluate(()=>{const s=FAR_PAC_ACTIVE_VIEW.getState(),p=s.positionCache.get('shore_0').clone();p.y+=1;p.project(s.camera);const r=s.renderer.domElement.getBoundingClientRect();return {x:r.x+(p.x+1)*r.width/2,y:r.y+(1-p.y)*r.height/2};});
  await page.mouse.click(click.x,click.y);await page.waitForTimeout(200);assert.equal(await page.locator('#inspector-title').innerText(),'SHORE 0');
  await page.locator('#timeline').evaluate(e=>{e.value=30;e.dispatchEvent(new Event('input'));});
  await page.click('#camera-tour');assert.equal(await page.getAttribute('#camera-tour','aria-pressed'),'true');
  await page.click('#play-toggle');await page.waitForTimeout(200);const pausedTour=await snapshot();await page.waitForTimeout(350);assert.deepEqual(await snapshot(),pausedTour,'paused tour stays frozen');
  await page.click('#camera-overview');assert.equal(await page.getAttribute('#camera-tour','aria-pressed'),'false');
  await page.click('#camera-clean');assert.ok(await page.locator('#app').evaluate(e=>e.classList.contains('cinematic')));await page.keyboard.press('Escape');assert.ok(!await page.locator('#app').evaluate(e=>e.classList.contains('cinematic')));
  // Force context loss: 2D fallback remains usable and retry makes a fresh renderer.
  await page.evaluate(()=>FAR_PAC_ACTIVE_VIEW.getState().renderer.forceContextLoss());await page.waitForTimeout(300);assert.equal(await page.locator('#scene-fallback').isVisible(),true);
  await page.click('#enable-3d');await page.waitForFunction(()=>document.querySelector('#scene-fallback').hidden);await page.waitForTimeout(300);
  // Check at a narrower desktop size with the sidebar visible.
  await page.setViewportSize({width:1100,height:800});await page.click('#camera-overview');await page.waitForTimeout(200);
  assert.equal(await page.locator('#runtime-error').isVisible(),false);
  assert.deepEqual(errors,[],'browser/shader errors');
  console.log('PASS: actual playback/pause/speed/scrub, shared 2D/3D phase, picking, all camera presets, tour pause, clean mode/Escape, context loss/retry, resize; zero JS/shader errors.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
