const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--use-angle=d3d11','--ignore-gpu-blocklist']});
 try {
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const output=process.env.PREVIEW_DIR||path.resolve(__dirname,'../../../screenshot-checks');fs.mkdirSync(output,{recursive:true});
  const state=()=>page.evaluate(()=>{const s=FAR_PAC_ACTIVE_VIEW.getState();return {size:s.renderer.getSize(new FAR_PAC_3D.THREE.Vector2()).toArray(),ratio:s.renderer.getPixelRatio(),camera:s.camera.position.toArray(),timeline:document.querySelector('#timeline').value,playing:document.querySelector('#play-toggle').getAttribute('aria-label')};});
  const results=[];
  for(const name of ['small','medium','large']){
   await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href+'?scene='+name);
   await page.waitForFunction(()=>window.FAR_PAC_ACTIVE_VIEW&&document.querySelector('#scene-fallback').hidden);
   await page.click('#play-toggle');
   await page.locator('#timeline').evaluate(e=>{e.value=75;e.dispatchEvent(new Event('input'));});
   await page.waitForTimeout(100);
   const before=await state();
   const [download]=await Promise.all([page.waitForEvent('download'),page.click('#capture-jpg')]);
   assert.ok(download.suggestedFilename().startsWith(name+'_slot-076_3840x'));
   await download.saveAs(path.join(output,name+'-4k.jpg'));
   assert.equal(await download.failure(),null);
   await page.waitForFunction(()=>!document.querySelector('#capture-jpg').disabled);
   assert.deepEqual(await state(),before,'capture preserves paused renderer and playback');
   const bytes=fs.readFileSync(path.join(output,name+'-4k.jpg'));assert.equal(bytes.readUInt16BE(0),0xffd8);
   results.push({scene:name,file:download.suggestedFilename(),bytes:bytes.length});
  }
  // Hidden labels and a sunset camera also export; playback remains running.
  await page.click('#toggle-labels');await page.selectOption('#scene-style','sunset');
  await page.click('#play-toggle');
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#capture-jpg')]);
  await download.saveAs(path.join(output,'large-sunset-no-labels-4k.jpg'));
  assert.equal(await page.getAttribute('#play-toggle','aria-label'),'Pause replay');
  await page.click('#play-toggle');await page.click('#enable-3d');await page.click('#capture-jpg');
  assert.match(await page.locator('#capture-notice').textContent(),/3D view/);
  assert.equal(await page.locator('#capture-jpg').isEnabled(),true);
  await page.click('#enable-3d');
  await page.waitForFunction(()=>document.querySelector('#scene-fallback').hidden&&!document.querySelector('#toggle-labels').hidden);
  for(const width of [1100,1440]){
   await page.setViewportSize({width,height:900});
   const b=await page.locator('#capture-jpg').boundingBox(),c=await page.locator('#clock-label').boundingBox(),last=await page.locator('#toggle-labels').boundingBox();
   assert(b.x+b.width<=c.x,'button left of clock');assert(last.x+last.width<=width,'all toolbar buttons fit');
  }
  await page.screenshot({path:path.join(output,'screenshot-button.png')});
  assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',results,errors,checks:['three scene JPG downloads','4K filename and JPEG signature','paused renderer restored','playing state preserved','sunset and hidden labels','2D guidance','toolbar fit']}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
