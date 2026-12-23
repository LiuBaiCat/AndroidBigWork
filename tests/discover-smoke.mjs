import {register,admin} from './signin.mjs'
import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'meal-map-')),port=0
const server=spawn(process.execPath,['scripts/preview.mjs'],{env:{...process.env,MEAL_DATA:dir,PORT:String(port),SITE_DIR:'.test-dist'}})
let browser
try{
 const url=String((await once(server.stdout,'data'))[0]).trim()
 browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage({viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4000)
 await page.goto(url);await page.locator('[data-act="guest"]').click();await page.locator('nav [data-act="tab:map"]').click()
 const cards=page.locator('#places .foodRow')
 assert.equal(await cards.count(),61)
 await cards.first().click()
 assert.match(await page.locator('dialog').innerText(),/一食堂一楼.*A01/)
 await page.locator('[data-act="close"]').click()
 const visited=new Set()
 for(const [key,count] of [['canteen',22],['backstreet',39]]){
   await page.locator('.mapSources [data-act="plan:'+key+'"]').click()
   const before=visited.size
   for(const zone of await page.locator('.strip button').all()){
     await zone.click()
     for(const id of await page.locator('#campus .foodRow').evaluateAll(items=>items.map(item=>item.dataset.act))){
       assert.ok(!visited.has(id),id)
       visited.add(id)
     }
   }
   assert.equal(visited.size-before,count)
 }
 await page.locator('.mapSources [data-act="plan:overview"]').click()
 assert.deepEqual(new Set(await cards.evaluateAll(items=>items.map(item=>item.dataset.act))),visited)
 await page.locator('input[type=search]').fill('瑞幸')
 assert.equal(await cards.count(),1)
 await cards.first().click()
 assert.match(await page.locator('dialog').innerText(),/校内后街.*B46/)
 await page.locator('[data-act="close"]').click()
 await page.locator('input[type=search]').fill('香辣牛肉面');assert.equal(await page.locator('#places .row').count(),1)
 await page.locator('#places .row').click();assert.ok((await page.locator('dialog').innerText()).includes('二食堂'))
 await page.locator('[data-act="floor:east:1"]').click();assert.ok((await page.locator('dialog').innerText()).includes('02 号'))
 await page.locator('[data-act="window:east1"]').click();assert.ok((await page.locator('dialog').innerText()).includes('演示商家'))
 await page.locator('[data-act="close"]').click();await page.locator('[data-act="close"]:visible').click()
 await page.locator('input[type=search]').fill('')
 assert.equal(await cards.count(),61)
 await page.locator('[data-act="addVenue"]').first().click();await register(page);await page.locator('form#venueForm').waitFor()
 assert.equal(await page.locator('input[name=x]').inputValue(),'')
 assert.equal(await page.locator('input[name=y]').inputValue(),'')
 assert.ok((await page.locator('dialog').innerText()).includes('选择最接近的区域'))
 await page.selectOption('#venueForm [name=kind]','校内店铺')
 await page.fill('#venueForm [name=name]','待审测试店')
 await page.fill('#venueForm [name=location]','后街入口东侧')
 await page.click('#venueForm [type=submit]')
 assert.ok((await page.locator('#venueError').textContent()).includes('请选择校园区域'))
 await page.locator('.localPickerMap [data-zone="canteen"]').click()
 assert.equal(await page.locator('input[name=x]').inputValue(),'0.3000')
 assert.equal(await page.locator('input[name=y]').inputValue(),'0.4200')
 assert.deepEqual(errors,[])
 console.log('地图渲染、菜名搜索、食堂楼层、点位详情、添加商家界面通过')
}finally{
 await browser?.close();server.kill();if(server.exitCode===null)await once(server,'exit');rmSync(dir,{recursive:true,force:true})
}












