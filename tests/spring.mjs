import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {merchant} from './merchant.mjs'
import {admin} from './signin.mjs'
import {roomsApi} from './rooms-api.mjs'
import {roomsUi} from './rooms-ui.mjs'
import {roomSquareApi} from './room-square-api.mjs'
import {roomSquareUi} from './room-square-ui.mjs'
import {tasteApi} from './taste-api.mjs'
import {tasteUi} from './taste-ui.mjs'
import {leaderboardApi} from './leaderboard-api.mjs'
import {leaderboardUi} from './leaderboard-ui.mjs'
import {comboApi} from './combo-api.mjs'
import {comboUi} from './combo-ui.mjs'
import {menuImportApi} from './menu-import-api.mjs'
import {menuImportUi} from './menu-import-ui.mjs'
import {alertsApi} from './alerts-api.mjs'
import {alertsUi} from './alerts-ui.mjs'
import {annualReportApi} from './annual-report-api.mjs'
import {annualReportUi} from './annual-report-ui.mjs'
const javaArgs=process.env.MEAL_TEST_CLASSPATH?['-cp',process.env.MEAL_TEST_CLASSPATH,'cn.scujj.Meal']:['-jar','spring-backend/target/meal-0.4.0.jar']
const java=spawn(process.env.JAVA_HOME+'/bin/java.exe',javaArgs,{stdio:'ignore'})
let browser,web
try{
 for(let i=0;i<60;i++){
  if(java.exitCode!==null)throw Error('Java 启动失败')
  try{if((await fetch('http://127.0.0.1:'+process.env.MEAL_PORT+'/api/venues')).ok)break}catch{}
  await sleep(250)
 }
 let catalog=[]
 for(let i=0;i<80;i++){
  catalog=(await (await fetch('http://127.0.0.1:'+process.env.MEAL_PORT+'/api/venues')).json()).venues.filter(v=>v.catalogued)
  if(catalog.length===61)break
  await sleep(100)
 }
 assert.equal(catalog.length,61,'校园手绘资料应以稳定编号写入 MySQL')
 assert.ok(catalog.every(v=>v.planOnly&&!v.gcj02&&!v.campusPoint&&v.code&&v.section),'校园导览资料不能伪造局部位置或菜单')
 if(process.env.MEAL_TEST_ONLY==='rooms'){
  await roomsApi('http://127.0.0.1:'+process.env.MEAL_PORT)
  console.log('定向测试：房间 API 通过')
 }else if(process.env.MEAL_TEST_ONLY==='rooms-ui'){
  web=spawn(process.execPath,['scripts/preview.mjs'],{env:{...process.env,PORT:'0',SITE_DIR:'.test-dist'}})
  const url=String((await once(web.stdout,'data'))[0]).trim()
  browser=await chromium.launch({channel:'chrome'})
  await roomsUi(browser,url)
  console.log('定向测试：房间 UI 通过')
 }else if(process.env.MEAL_TEST_ONLY==='room-square-api'){
  await roomsApi('http://127.0.0.1:'+process.env.MEAL_PORT)
  await roomSquareApi('http://127.0.0.1:'+process.env.MEAL_PORT)
  console.log('定向测试：公开约饭广场 API 与一期房间回归通过')
 }else if(process.env.MEAL_TEST_ONLY==='room-square-ui'){
  web=spawn(process.execPath,['scripts/preview.mjs'],{env:{...process.env,PORT:'0',SITE_DIR:'.test-dist'}})
  const url=String((await once(web.stdout,'data'))[0]).trim()
  browser=await chromium.launch({channel:'chrome'})
  await roomSquareUi(browser,url)
  console.log('定向测试：公开约饭广场 UI 通过')
 }else if(process.env.MEAL_TEST_ONLY==='alerts-api'){
  await alertsApi('http://127.0.0.1:'+process.env.MEAL_PORT)
  console.log('定向测试：提醒 API 通过')
 }else{
   for(const file of ['discover-smoke','amap-smoke','community']){
     const proc=spawn(process.execPath,['tests/'+file+'.mjs'],{stdio:'inherit'})
     assert.equal((await once(proc,'exit'))[0],0,file)
   }
   await roomsApi('http://127.0.0.1:'+process.env.MEAL_PORT)
   await roomSquareApi('http://127.0.0.1:'+process.env.MEAL_PORT)
   await tasteApi('http://127.0.0.1:'+process.env.MEAL_PORT)
   await leaderboardApi('http://127.0.0.1:'+process.env.MEAL_PORT)
   await comboApi('http://127.0.0.1:'+process.env.MEAL_PORT)
   await menuImportApi('http://127.0.0.1:'+process.env.MEAL_PORT)
   await alertsApi('http://127.0.0.1:'+process.env.MEAL_PORT)
   await annualReportApi('http://127.0.0.1:'+process.env.MEAL_PORT)
   web=spawn(process.execPath,['scripts/preview.mjs'],{env:{...process.env,PORT:'0',SITE_DIR:'.test-dist'}})
   const url=String((await once(web.stdout,'data'))[0]).trim()
   const post=(path,data)=>fetch(url+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
   assert.equal((await post('venues',{})).status,401)
   assert.equal((await post('reviews',{})).status,401)
   assert.equal((await fetch(url+'/api/photos?kind=menu&place=west&source=student',{method:'POST',headers:{'Content-Type':'image/jpeg'},body:'x'})).status,401)
   browser=await chromium.launch({channel:'chrome'})
   await leaderboardUi(browser,url)
   await comboUi(browser,url)
   await menuImportUi(browser,url)
   await alertsUi(browser,url)
   await annualReportUi(browser,url)
   const p=await browser.newPage({viewport:{width:320,height:590}})
   p.setDefaultTimeout(5500)
   const click=a=>p.locator('[data-act="'+a+'"]:visible').first().click()
   await p.goto(url);await click('guest')
   await click('tab:mine');await click('login')
   await p.screenshot({path:'.test-shots/login04.png'})
   const credentials={username:'小食客',password:crypto.randomUUID()}
   const fill=async()=>{
    await p.fill('[name=username]',credentials.username)
    await p.fill('[name=password]',credentials.password)
    await p.click('#authForm [type=submit]')
   }
   await click('switchAuth');await fill();await p.waitForSelector('[data-act=logout]')
   assert.equal((await post('auth/register',credentials)).status,409)
   const ordinary=await post('auth/login',credentials)
   assert.equal(ordinary.status,200)
   const headers={Authorization:'Bearer '+(await ordinary.json()).token}
   assert.equal((await fetch(url+'/api/moderation',{headers})).status,403)
   assert.equal((await fetch(url+'/api/auth/logout',{headers,method:'POST'})).status,200)
   assert.equal((await fetch(url+'/api/auth/me',{headers})).status,401)
   console.log('普通用户审核权限与退出失效验证通过')
   await click('tab:home');await click('dish:egg');await click('review:egg');await p.fill('textarea','只给自己看');await click('post:egg')
   await p.getByText(/只给自己看/).waitFor()
   await p.reload();await click('tab:mine');await p.getByText('只给自己看').waitFor()
   await click('logout');await p.waitForSelector('[data-act=login]')
   assert.equal(await p.getByText('只给自己看').count(),0)
   await click('login');await fill();await p.getByText('只给自己看').waitFor()
   const moderate=await admin(url)
   await click('tab:map');await click('plan:overview');await click('addVenue')
   await p.selectOption('#venueForm [name=kind]','校内店铺')
   for(const [name,value] of Object.entries({name:'测试食堂',mins:'3',location:'测试位置'}))await p.fill('#venueForm [name='+name+']',value)
   await p.locator('.localPickerMap [data-zone=canteen]').click()
   await p.click('#venueForm [type=submit]');await p.waitForSelector('#venueForm',{state:'hidden'})
   const item=(await moderate()).find(row=>row.category==='venue')
   assert.ok(item)
   await moderate('/'+item.id+'/approve','POST')
   assert.ok((await (await fetch(url+'/api/venues')).json()).venues.some(v=>v.id===item.id))
   await p.reload()
   await p.locator('nav [data-act="tab:map"]').waitFor({state:'visible',timeout:10000})
   await click('tab:map')
   await p.locator('input[type=search]').fill('测试食堂')
   await p.locator('[data-act="place:'+item.id+'"]').first().waitFor({timeout:10000})
   await p.locator('[data-act="place:'+item.id+'"]').first().click()
   await p.locator('dialog [data-act="correct:'+item.id+'"]').click()
   await p.locator('#venueForm').waitFor()
   assert.equal(await p.locator('#venueForm [name=x]').inputValue(),'0.3000')
   assert.equal(await p.locator('#venueForm [name=y]').inputValue(),'0.4200')
   assert.equal(await p.locator('.localPickerMap [data-zone=canteen]').getAttribute('class'),'selected')
   await click('close');await click('close')
   await p.locator('input[type=search]').fill('')
   await merchant(browser,url,p,item,credentials)
   await roomsUi(browser,url)
   await roomSquareUi(browser,url)
   await tasteUi(browser,url)
   console.log('游客、中文注册、重名、登录恢复、食评隔离、商家投稿、审核、跨设备房间、校园排行榜和隐藏搭配通过')
 }
}finally{
 await browser?.close();web?.kill()
 if(java.exitCode===null){java.kill();await once(java,'exit')}
}





