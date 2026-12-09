const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--use-angle=d3d11','--ignore-gpu-blocklist']});
 const output=path.resolve(process.env.PREVIEW_DIR||'english-checks');fs.mkdirSync(output,{recursive:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  async function audit(){
   const issues=await page.evaluate(()=>{
    const cjk=/[\u4e00-\u9fff]/;
    const issues=[];
    if(cjk.test(document.body.innerText))issues.push('Chinese visible text');
    for(const el of document.querySelectorAll('[title],[aria-label],option')){
     for(const s of [el.getAttribute('title'),el.getAttribute('aria-label'),el.tagName==='OPTION'?el.textContent:''])if(cjk.test(s||''))issues.push(s);
    }
    return issues;
   });assert.deepEqual(issues,[]);
  }
  for(const name of ['small','medium','large']){
   await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href+'?scene='+name);
   await page.waitForFunction(()=>window.FAR_PAC_ACTIVE_VIEW&&document.querySelector('#scene-fallback').hidden);
   assert.equal(await page.getAttribute('html','lang'),'en');
   assert.equal(await page.locator('#capture-jpg').textContent(),'Screenshot');
   assert.equal(await page.locator('#record-video').textContent(),'Record');
   await page.click('#play-toggle');
   // Dynamic descriptions cover every recorded slot, including idle and relay activity.
   assert.equal(await page.evaluate(()=>FAR_PAC_REPLAY.steps.every(f=>!/[\u4e00-\u9fff]/.test(FAR_PAC_TASK_LINKS.describe(f)))),true);
   await page.locator('#timeline').evaluate(e=>{e.value=75;e.dispatchEvent(new Event('input'));});
   await audit();
   await page.click('#expand-scene');
   await audit();
   await page.click('#enable-3d');
   await page.locator('#fn-auv_0').click();
   assert.match(await page.locator('#inspector-title').textContent(),/AUV 0/);
   await audit();
   await page.click('#enable-3d');await page.waitForFunction(()=>document.querySelector('#scene-fallback').hidden);
   await page.click('#expand-scene');
   await page.keyboard.press('h');await page.keyboard.press('h');
   for(const width of [1100,1440,1920]){
    await page.setViewportSize({width,height:900});
    const overflow=await page.evaluate(()=>[...document.querySelectorAll('.topbar button,.topbar select,#coastal-camera-controls button,#coastal-camera-controls select')].filter(el=>el.getClientRects().length).filter(el=>{const r=el.getBoundingClientRect();return r.x<0||r.right>innerWidth+1;}).map(el=>el.id));
    assert.deepEqual(overflow,[],`controls fit at ${width}`);
   }
   await page.setViewportSize({width:1440,height:900});
   await page.waitForTimeout(200);
   await page.screenshot({path:path.join(output,`english-${name}.png`)});
  }
  assert.deepEqual(errors,[]);
  const report={status:'PASS',scenarios:['small','medium','large'],checks:['English visible text','English tooltips and accessibility labels','English descriptions for all slots','sidebar and node inspector','toolbar fits 1100/1440/1920','no browser errors']};
  fs.writeFileSync(path.resolve(__dirname,'../english-verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
