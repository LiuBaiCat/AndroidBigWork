import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true})
  await page.goto(pathToFileURL(resolve('.test-dist/index.html')).href+'?offline=1')
  await page.locator('[data-act=guest]').click()
  await page.locator('nav [data-act="tab:map"]').click()
  await page.locator('[data-act=addVenue]').first().click()
  await page.locator('.localPickerMap [data-zone=canteen]').click()
  assert.equal(await page.locator('input[name=x]').inputValue(),'0.3000')
  assert.equal(await page.locator('input[name=y]').inputValue(),'0.4200')
  assert.equal(await page.locator('iframe').count(),0)
  console.log('校园局部地图、地点目录和位置选择通过')
}finally{await browser.close()}

