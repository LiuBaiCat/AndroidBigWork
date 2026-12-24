import {register,admin} from './signin.mjs'
import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const dir=mkdtempSync(join(tmpdir(),'meal-browser-'))
const server=spawn(process.execPath,['scripts/preview.mjs'],{env:{...process.env,MEAL_DATA:dir,PORT:'0',SITE_DIR:'.test-dist'}})

let browser
try{
 const url=String((await once(server.stdout,'data'))[0]).trim()
 browser=await chromium.launch({channel:'chrome',headless:true})
 const page=()=>browser.newPage({viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true})
 const writer=await page(),viewer=await page()
 const errors=[]
 const click=(p,a)=>p.locator('[data-act="'+a+'"]:visible').first().click()
 for(const p of [writer,viewer]){
   p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5500)
   await p.clock.setFixedTime(new Date(2026,11,17,12));await p.goto(url);await click(p,'guest')
 }
 const shot=async(p,name)=>{await p.waitForTimeout(350);await p.screenshot({path:'.test-shots/'+name+'.png'})}
 await click(writer,'dish:chicken');await click(writer,'upload:west:chicken');await register(writer)
 await click(writer,'source:merchant');await click(writer,'submitPhoto')
 assert.equal(await writer.locator('#choosePhoto').getAttribute('aria-invalid'),'true')
 await writer.locator('#picker').setInputFiles('src/images/chicken.webp')
 await writer.waitForSelector('#choosePhoto img',{timeout:15000})
 assert.notEqual(await writer.locator('#choosePhoto').getAttribute('aria-invalid'),'true')
 await writer.fill('#caption','午市实拍测试 <b>')
 await writer.route('**/api/photos?*',r=>r.abort(),{times:1})
 await click(writer,'submitPhoto');await writer.getByText(/已保留草稿/).waitFor();await shot(writer,'retry')
 await click(writer,'close');await click(writer,'upload:west:chicken');await writer.waitForSelector('#choosePhoto img',{timeout:15000})
 assert.equal(await writer.locator('#caption').inputValue(),'午市实拍测试 <b>')
 await click(writer,'submitPhoto');await writer.waitForSelector('#choosePhoto',{state:'detached'})
 const moderate=await admin(url),pending=async()=> (await moderate()).map(row=>({...JSON.parse(row.payload),id:row.id}));const [entry]=await pending();assert.equal(entry.source,'merchant');assert.equal(entry.dish,'chicken')
 await click(viewer,'dish:chicken');assert.equal(await viewer.locator('.gallery img').count(),0)
 await moderate('/'+entry.id+'/approve','POST')
 await viewer.reload({waitUntil:'networkidle'});await click(viewer,'dish:chicken')
 await viewer.waitForSelector('.gallery img');await shot(viewer,'gallery')
 await click(viewer,'photo:'+entry.id);assert.ok((await viewer.locator('dialog').innerText()).includes('<b>'))
 await click(viewer,'close');await click(viewer,'close')
 for (const kind of ['menu','window']){
   await click(viewer,'upload');if(kind==='menu')await register(viewer);await click(viewer,'kind:'+kind)
   assert.ok(await viewer.locator('#place option[value="campus-canteen-1"]').count(),'照片投稿应可关联已入库校内店铺')
   await viewer.locator('#place').selectOption('east')
   await viewer.locator('#picker').setInputFiles('src/images/egg.webp');await viewer.waitForSelector('#choosePhoto img',{timeout:15000})
   await click(viewer,'submitPhoto');await viewer.waitForSelector('dialog',{state:'hidden'})
 }
 assert.equal((await pending()).length,2);assert.ok((await pending()).every(x=>x.place==='east'&&!x.dish&&x.source==='student'))
 await click(viewer,'tab:feed')
 const post=viewer.locator('[data-post-id="'+entry.id+'"]')
 await post.waitFor()
 await click(viewer,'postLike:'+entry.id)
 await viewer.waitForFunction(id=>document.querySelector('[data-post-id="'+id+'"] [data-act^="postLike:"]')?.getAttribute('aria-pressed')==='true',entry.id)
 await click(viewer,'postComment:'+entry.id)
 await viewer.fill('#postCommentText','双账号动态评论测试')
 await click(viewer,'postCommentSubmit:'+entry.id)
 await viewer.getByText('双账号动态评论测试').waitFor()
 assert.equal(await post.locator('[data-act^="postLike:"]').getAttribute('aria-pressed'),'true')
 assert.ok((await post.locator('.commentsBtn').innerText()).includes('1'))
 assert.deepEqual(errors,[]);console.log('两会话投稿、失败重试、审核、按时间动态交互与评论通过')
}finally{
 await browser?.close();server.kill();if(server.exitCode===null)await once(server,'exit');rmSync(dir,{recursive:true,force:true})
}
