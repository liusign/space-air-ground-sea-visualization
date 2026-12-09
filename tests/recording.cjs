const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--use-angle=d3d11','--ignore-gpu-blocklist']});
 const output=path.resolve(process.env.PREVIEW_DIR||'recording-checks');fs.mkdirSync(output,{recursive:true});
 try {
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),errors=[],results=[];
  page.on('pageerror',e=>errors.push(e.message));
  for(const name of ['small','medium','large']){
   await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href+'?scene='+name);
   await page.waitForFunction(()=>window.FAR_PAC_ACTIVE_VIEW&&document.querySelector('#scene-fallback').hidden);
   await page.selectOption('#speed-select','4');
   const before=await page.evaluate(()=>{const r=FAR_PAC_ACTIVE_VIEW.getState().renderer;return {size:r.getSize(new FAR_PAC_3D.THREE.Vector2()).toArray(),ratio:r.getPixelRatio()};});
   await page.click('#record-video');
   await page.waitForFunction(()=>document.querySelector('#record-video').textContent.startsWith('Stop'));
   assert.equal(await page.inputValue('#speed-select'),'1');
   assert.ok(await page.locator('#scenario-select').isDisabled());
   const geometry=await page.evaluate(()=>{const s=FAR_PAC_ACTIVE_VIEW.getState();return {width:s.renderer.domElement.width,height:s.renderer.domElement.height,aspect:s.camera.aspect,labels:[...document.querySelectorAll('.scene-node-label')].filter(n=>!n.hidden).length};});
   assert.equal(geometry.width,3640);assert.equal(geometry.height,2048);
   assert.ok(Math.abs(geometry.aspect-3640/2048)<1e-9);assert.equal(geometry.labels,{small:6,medium:10,large:14}[name]);
   if(name==='small'){
    await page.setViewportSize({width:1100,height:800});
    assert.equal(await page.evaluate(()=>FAR_PAC_ACTIVE_VIEW.getState().renderer.domElement.width),3640);
    const b=await page.locator('#record-video').boundingBox();assert.ok(b.x>=0&&b.x+b.width<=1100);
    await page.setViewportSize({width:1440,height:900});
   }
   const full=process.env.FULL_RECORDING==='1'&&name==='medium';
   const downloadPromise=page.waitForEvent('download',{timeout:full?210000:30000});
   if(full){
    const progress=setInterval(()=>console.log('Full recording: waiting for automatic finish'),30000);
    try{await downloadPromise;}finally{clearInterval(progress);}
   }else{
    await page.waitForTimeout(6000);
    await page.click('#record-video');
   }
   const download=await downloadPromise;
   assert.match(download.suggestedFilename(),new RegExp('^'+name+'_3640x2048_\\d+s_.*\\.(mp4|webm)$'));
   const saved=path.join(output,download.suggestedFilename());await download.saveAs(saved);
   await page.waitForFunction(()=>document.querySelector('#record-video').textContent==='Record');
   assert.equal(await page.locator('#scenario-select').isDisabled(),false);
   assert.equal(await page.inputValue('#speed-select'),'4');
   assert.equal(await page.getAttribute('#play-toggle','aria-label'),'Play replay');
   assert.deepEqual(await page.evaluate(()=>{const r=FAR_PAC_ACTIVE_VIEW.getState().renderer;return {size:r.getSize(new FAR_PAC_3D.THREE.Vector2()).toArray(),ratio:r.getPixelRatio()};}),before);
   if(full)assert.equal(await page.inputValue('#timeline'),'149');
   results.push({scene:name,full,file:saved,bytes:fs.statSync(saved).size});console.log(JSON.stringify(results.at(-1)));
  }
  // Check recovery from a rejected 2D start, then another successful recording.
  await page.click('#enable-3d');await page.click('#record-video');
  assert.match(await page.locator('#capture-notice').textContent(),/3D view/);
  await page.click('#enable-3d');await page.waitForFunction(()=>document.querySelector('#scene-fallback').hidden);
  await page.click('#record-video');await page.waitForTimeout(1500);
  const [again]=await Promise.all([page.waitForEvent('download'),page.click('#record-video')]);
  assert.equal(await again.failure(),null);
  assert.deepEqual(errors,[]);
  const report={status:'PASS',results,errors,checks:['native 3640x2048 rendering','all scene downloads','1x reset','fixed projection across resize','node labels','controls restored','early stop','repeat recording','2D guidance']};
  fs.writeFileSync(path.join(output,'recording-verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
