import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

export async function mineUi(browser,url){
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN'})
  const guestContext=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN'})
  const memberContext=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN'})
  const page=await context.newPage()
  page.setDefaultTimeout(8000)
  const click=act=>page.locator('[data-act="'+act+'"]:visible').first().click()
  const enterMine=async p=>{await p.goto(url);await clickOn(p,'guest');await clickOn(p,'tab:mine')}
  const clickOn=(p,act)=>p.locator('[data-act="'+act+'"]:visible').first().click()
  try{
    await page.goto(url)
    await click('welcomeLogin')
    await page.fill('#authForm [name=username]',process.env.ADMIN_USERNAME)
    await page.fill('#authForm [name=password]',process.env.ADMIN_PASSWORD)
    await page.click('#authForm [type=submit]')
    await page.waitForSelector('[data-act="tab:mine"]')
    await click('tab:mine')
    await page.waitForSelector('.mineReviewDesk [data-act="moderation"]')

    assert.deepEqual(await page.locator('.mineRecord').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),
      ['最近吃过','收藏店铺','收藏菜品','我的食评'],'餐饮记录各自分区')
    for(const action of ['alerts','annualReport','menuImport','merchant','moderation','roomReports','licenses']){
      assert.equal(await page.locator('[data-act="'+action+'"]').count(),1,'我的页保留'+action+'入口')
    }
    assert.equal(await page.locator('.mineReviewDesk [data-act]').count(),2,'审核操作归入专属工作台')
    assert.equal(await page.locator('.mineReviewLabel').innerText(),'审核专用')
    assert.ok((await page.locator('.mineReviewDesk').innerText()).includes('内容审核'))
    assert.ok((await page.locator('.mineReviewDesk').innerText()).includes('约饭举报'))
    for(const heading of ['我的口味画像','年度报告','拍照录菜单','上传照片','收藏店铺','收藏菜品','最近吃过','我的食评','商家中心','内容审核','约饭举报','关于与开源许可']){
      assert.ok((await page.locator('main').innerText()).includes(heading),'我的页显示'+heading)
    }
    assert.equal(await page.locator('header #alertBell[aria-label^="提醒中心"]').count(),1)
    assert.equal(await page.locator('header [data-act=upload],.mineServices [data-act=upload]').count(),2)
    assert.equal(await page.locator('.mineStart').count(),1)
    assert.deepEqual(await page.locator('.mineStat b').allTextContents(),['0','0','0','0'])
    for(const [width,height] of [[320,780],[390,844],[430,880]]){
      await page.setViewportSize({width,height})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.body.scrollWidth<=innerWidth+1),true,width+'px 无横向溢出')
      assert.equal(await page.locator('.mineService b').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height<=20)),true,width+'px 常用服务标签保持单行')
    }
    await page.setViewportSize({width:390,height:844})
    await click('mineSection:shops')
    assert.equal(await page.locator('#mine-shops').evaluate(node=>document.activeElement===node),true,'收藏数量入口滚动至收藏区')
    assert.equal(await page.locator('#mine-shops[open] p').isVisible(),true)
    await click('mineSection:account')
    assert.ok((await page.locator('#mine-account').innerText()).includes(process.env.ADMIN_USERNAME))
    await click('mineSection:taste')
    assert.equal(await page.locator('#mine-taste').evaluate(node=>document.activeElement===node),true,'口味画像入口滚动到画像卡片')
    for(const action of ['alerts','annualReport','menuImport','upload','merchant','moderation','roomReports','licenses']){
      await click(action)
      await page.waitForSelector('dialog[open]')
      assert.ok((await page.locator('dialog[open]').innerText()).trim().length>0,action+'入口打开对应内容')
      if(['merchant','moderation','roomReports'].includes(action))
        await page.waitForFunction(()=>{const text=document.querySelector('dialog .manage')?.innerText;return !!text&&!text.includes('正在加载…')})
      await page.keyboard.press('Escape')
      await page.waitForFunction(()=>!document.querySelector('dialog')?.open)
    }

    const guest=await guestContext.newPage()
    await enterMine(guest)
    assert.equal(await guest.locator('.mineReviewDesk').count(),0,'游客不显示审核工作台')
    assert.equal(await guest.locator('[data-act="merchant"]').count(),0,'游客不显示商家管理入口')
    assert.equal(await guest.locator('[data-act="login"]').count(),1,'游客可前往登录')
    assert.equal(await guest.evaluate(()=>fetch('/api/merchant').then(r=>r.status)),401,'游客不能读取商家管理数据')

    const member=await memberContext.newPage()
    await enterMine(member)
    await clickOn(member,'login')
    await clickOn(member,'switchAuth')
    await member.fill('#authForm [name=username]','橙子同学'+randomUUID().slice(0,4))
    await member.fill('#authForm [name=password]',randomUUID()+'aA')
    await member.click('#authForm [type=submit]')
    await member.waitForFunction(()=>!document.querySelector('dialog')?.open)
    await member.waitForSelector('[data-act="merchant"]')
    assert.equal(await member.locator('.mineReviewDesk').count(),0,'普通用户不显示审核工作台')
    assert.equal(await member.locator('[data-act="moderation"], [data-act="roomReports"]').count(),0,'普通用户看不到审核与举报入口')
    assert.equal(await member.locator('[data-act="merchant"]').count(),1,'已登录用户可进入商家中心申请认领')
    assert.equal(await member.locator('[data-act="licenses"]').count(),1,'许可入口对所有角色可用')
    const permissionResults=await member.evaluate(async()=>{
      const headers={Authorization:'Bearer '+localStorage.getItem('meal.auth.v2')}
      return Promise.all(['/api/merchant','/api/moderation','/api/room-reports'].map(async path=>(await fetch(path,{headers})).status))
    })
    assert.deepEqual(permissionResults,[200,403,403],'普通用户仅可访问商家自助入口，审核与举报队列由服务端拒绝')
    await guest.screenshot({path:'.test-shots/mine-guest-light.png'})
    await member.waitForSelector('#toast.show',{state:'hidden'})
    await member.evaluate(()=>window.scrollTo(0,0))
    await member.screenshot({path:'.test-shots/mine-member-empty.png'})
    await member.locator('.minePick').click()
    await member.waitForSelector('.homePickCard.active')
    const status=await member.evaluate(async()=>{
      const items=['chicken','fish','salad','egg'].map((id,i)=>({id,at:Date.now()-(i+1)*21600000}))
      return (await fetch('/api/history/sync',{method:'POST',headers:{Authorization:'Bearer '+localStorage.getItem('meal.auth.v2'),'Content-Type':'application/json'},body:JSON.stringify({items})})).status
    })
    assert.equal(status,200)
    await member.reload()
    await clickOn(member,'tab:mine')
    await member.waitForSelector('.mineMeal',{timeout:8000})
    assert.equal(await member.locator('.mineMeal:visible').count(),3)
    assert.equal(await member.locator('#mine-history img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())).then(()=>images.every(img=>img.naturalWidth>0))),true)
    assert.equal(await member.locator('[data-act="mineSection:history"] b').innerText(),'4')
    await member.screenshot({path:'.test-shots/mine-member-light.png'})
    for(const width of [320,430]){
      await member.setViewportSize({width,height:844})
      assert.ok(await member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await member.screenshot({path:'.test-shots/mine-member-'+width+'.png'})
    }
    await member.setViewportSize({width:390,height:844})
    await member.locator('.mineRecent summary').click()
    assert.equal(await member.locator('.mineMeal:visible').count(),4)
    await member.locator('.mineRecent summary').click()
    assert.equal(await member.locator('.mineMeal:visible').count(),3)
    await member.locator('.mineMeal').first().click()
    await member.waitForSelector('dialog[open]')
    await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'})})
    await page.emulateMedia({colorScheme:'light'})
    await page.screenshot({path:'.test-shots/mine-moderator-light.png'})
    await page.emulateMedia({colorScheme:'dark'})
    await page.screenshot({path:'.test-shots/mine-moderator-dark.png'})
    await page.emulateMedia({colorScheme:'light'})
    const feed=page.locator('[data-act="tab:feed"]')
    await feed.click()
    assert.equal(await page.locator('.feedAux [data-act="tab:group"]').count(),1,'动态底部保留前往饭搭子的入口')
    assert.equal(await page.locator('.feedStreamHead button').count(),1,'写评价旁边不放邀请操作')
    console.log('我的页 UI：分区、统计导航、320/390/430 宽度、深色模式、访客/普通用户/审核员入口与权限显示通过')
  }finally{
    await Promise.all([context.close(),guestContext.close(),memberContext.close()])
  }
}
