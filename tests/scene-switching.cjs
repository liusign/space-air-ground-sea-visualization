const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch({executablePath:process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const results = [], errors = [];
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    async function ready(name) {
      await page.waitForFunction(name=>window.FAR_PAC_SCENE===name&&window.FAR_PAC_ACTIVE_VIEW&&document.querySelector('#scene-fallback').hidden,name);
      assert.equal(await page.inputValue('#scenario-select'),name);
      const snapshot = await page.evaluate(()=>{
        const s=FAR_PAC_ACTIVE_VIEW.getState();
        return {nodes:s.positionCache.size, canvases:document.querySelectorAll('#scene-container canvas').length, data:FAR_PAC_REPLAY};
      });
      assert.equal(snapshot.nodes,{small:6,medium:10,large:14}[name]);
      assert.equal(snapshot.canvases,1);
      assert.deepEqual(snapshot.data,JSON.parse(fs.readFileSync(path.join(root,'scenes',name,'replay.json'),'utf8')));
      assert.equal(await page.locator('.brand-block').isVisible(),false);
      assert.equal(await page.locator('#runtime-error').isVisible(),false);
    }
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);
    await ready('large');
    for(const name of ['small','medium','large','small']) {
      await Promise.all([page.waitForEvent('load'),page.selectOption('#scenario-select',name)]);
      await ready(name);
      assert.ok(Number(await page.inputValue('#timeline'))<10,'switch restarts timeline');
      assert.equal(await page.getAttribute('#play-toggle','aria-label'),'Pause replay');
      await page.click('#play-toggle');
      await page.locator('#timeline').evaluate(e=>{e.value=75;e.dispatchEvent(new Event('input'));});
      await page.selectOption('#speed-select','4');
      await page.click('#play-toggle');
      await page.waitForTimeout(900);
      assert.ok(Number(await page.inputValue('#timeline'))>75);
      await page.click('#play-toggle');
      await page.waitForTimeout(100);
      const frame=await page.inputValue('#timeline');
      await page.waitForTimeout(300);
      assert.equal(await page.inputValue('#timeline'),frame);
      await page.click('#enable-3d');
      assert.equal(await page.locator('#scene-fallback').isVisible(),true);
      assert.equal(await page.locator('#scenario-select').isVisible(),true);
      await page.click('#enable-3d');
      await ready(name);
      for(const shot of ['ship','underwater','coast','overview']) {
        await page.click('#camera-'+shot);
        assert.equal(await page.evaluate(()=>FAR_PAC_ACTIVE_VIEW.getState().cameraMode),shot);
      }
      await page.selectOption('#scene-style','sunset');
      assert.equal(await page.evaluate(()=>FAR_PAC_ACTIVE_VIEW.getState().environment.uniforms.mood.value),1);
      await page.selectOption('#scene-style','daylight');
      for(const width of [1100,1440]) {
        await page.setViewportSize({width,height:900});
        const boxes=await Promise.all(['#scenario-select','#toggle-labels'].map(s=>page.locator(s).boundingBox()));
        assert.ok(boxes.every(b=>b&&b.x>=0&&b.x+b.width<=width),'header fits viewport');
      }
      if(process.env.PREVIEW_DIR) {
        await page.waitForTimeout(250);
        await page.screenshot({path:path.join(process.env.PREVIEW_DIR,`integrated-${name}.png`)});
      }
      results.push({scene:name,nodes:{small:6,medium:10,large:14}[name],status:'PASS'});
    }
    await page.reload(); await ready('small');
    await page.goBack(); await ready('large');
    await page.goForward(); await ready('small');
    await page.goto(pathToFileURL(path.join(root,'index.html')).href+'?scene=invalid');
    await ready('large');
    // Switching remains available from the fallback view.
    await page.click('#enable-3d');
    await Promise.all([page.waitForEvent('load'),page.selectOption('#scenario-select','medium')]);
    await ready('medium');
    assert.deepEqual(errors,[]);
    const report={status:'PASS',results,browserErrors:errors,checks:['offline WebGL','exact scene data','single renderer','scene reset and autoplay','play/pause/speed/scrub','2D/3D','four cameras','daylight/sunset','header at 1100 and 1440 pixels','refresh','back/forward','invalid parameter fallback','switch from 2D']};
    fs.writeFileSync(path.join(root,'browser-verification.json'),JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
