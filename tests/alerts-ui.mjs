import assert from 'node:assert/strict'

export async function alertsUi(browser,url){
  const suffix=crypto.randomUUID().replaceAll('-','').slice(0,6)
  const password='提醒测试Pass123!'
  const names={a:'提醒甲'+suffix,b:'提醒乙'+suffix}
  const errorsA=[],errorsB=[]

  // 让 UI 首次触发一定是“收摊 -> 恢复营业”的真实状态变化。
  const triggerName='提醒触发'+suffix
  const reg=await fetch(url+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:triggerName,password})})
  assert.equal(reg.status,200,'创建提醒触发账号失败')
  const trigger=await reg.json()
  const fixed=await fetch(url+'/api/subscriptions/demo-change',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+trigger.token},body:JSON.stringify({place:'cart',state:'closed'})})
  assert.equal(fixed.status,200,'初始化摊位演示状态失败')

  const contextA=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true})
  const contextB=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true})
  const pageA=await contextA.newPage(),pageB=await contextB.newPage()
  pageA.setDefaultTimeout(10000);pageB.setDefaultTimeout(10000)
  pageA.on('pageerror',e=>errorsA.push(e.message))
  pageB.on('pageerror',e=>errorsB.push(e.message))
  const click=(page,act)=>page.locator('[data-act="'+act+'"]:visible').first().click()
  const openCart=async page=>{
    await click(page,'tab:map')
    const search=page.locator('input[type=search]')
    await search.waitFor()
    await search.fill('晚风小摊')
    await page.locator('[data-act="place:cart"]:visible').first().waitFor()
    await page.locator('[data-act="place:cart"]:visible').first().click()
    await page.locator('dialog[open] .merchantTitle').waitFor()
  }
  const overflow=page=>page.evaluate(()=>{
    const dialog=document.querySelector('dialog')
    return document.documentElement.scrollWidth<=innerWidth+1&&document.body.scrollWidth<=innerWidth+1&&(!dialog||dialog.scrollWidth<=dialog.clientWidth+1)
  })
  try{
    // 在线游客：关注先登录，提醒中心不伪装成可接收提醒。
    await pageA.goto(url)
    await click(pageA,'guest')
    await pageA.locator('#alertBell').click()
    await pageA.waitForSelector('dialog[open]')
    let dialogText=await pageA.locator('dialog').innerText()
    assert.ok(dialogText.includes('登录后查看提醒中心'))
    assert.ok(dialogText.includes('游客不会保存账号关注'))
    assert.ok(dialogText.includes('仅应用内前台提醒，不是系统锁屏推送'))
    await click(pageA,'close')

    await openCart(pageA)
    const merchantText=await pageA.locator('dialog').innerText()
    assert.ok(merchantText.includes('临时演示 / 模拟营业变化反馈'),'摊位页明确标注临时演示状态')
    await click(pageA,'alertToggle:place:cart')
    await pageA.waitForSelector('#authForm')
    await click(pageA,'switchAuth')
    await pageA.fill('[name=username]',names.a)
    await pageA.fill('[name=password]',password)
    await pageA.click('#authForm [type=submit]')
    await pageA.waitForFunction(()=>!document.querySelector('dialog')?.open)
    await openCart(pageA)
    const placeButton=pageA.locator('[data-act="alertToggle:place:cart"]')
    await placeButton.waitFor()
    assert.equal(await placeButton.getAttribute('aria-pressed'),'true','登录后自动完成关注的商家')
    assert.ok((await placeButton.innerText()).includes('已关注'))

    await pageA.locator('dialog [data-act="dish:wrap"]:visible').first().click()
    const dishButton=pageA.locator('dialog [data-act="alertToggle:dish:wrap"]')
    await dishButton.waitFor()
    assert.equal(await dishButton.getAttribute('aria-pressed'),'false')
    await dishButton.click()
    await pageA.waitForFunction(()=>document.querySelector('dialog [data-act="alertToggle:dish:wrap"]')?.getAttribute('aria-pressed')==='true')
    assert.ok((await pageA.locator('dialog [data-act="alertToggle:dish:wrap"]').innerText()).includes('已关注'))
    await click(pageA,'close')
    await click(pageA,'close')

    await pageA.locator('#alertBell').click()
    await pageA.waitForSelector('dialog[open] .alertHero')
    await pageA.waitForFunction(()=>document.querySelectorAll('.alertSubRow').length===2)
    let alertsText=await pageA.locator('dialog').innerText()
    assert.ok(alertsText.includes('提醒中心'))
    assert.ok(alertsText.includes('仅应用内前台提醒，不是系统锁屏推送'))
    assert.ok(alertsText.includes('临时演示 / 模拟营业变化'))
    assert.ok(alertsText.includes('晚风小摊'))
    assert.ok(alertsText.includes('街角炸鸡柳'))

    // 会话 B：账号隔离，初始无 A 的订阅与提醒。
    await pageB.goto(url)
    await click(pageB,'guest');await click(pageB,'tab:mine');await click(pageB,'login');await click(pageB,'switchAuth')
    await pageB.fill('[name=username]',names.b);await pageB.fill('[name=password]',password);await pageB.click('#authForm [type=submit]')
    await pageB.waitForSelector('[data-act="logout"]')
    await pageB.locator('#alertBell').click()
    await pageB.waitForSelector('dialog[open] .alertEmpty')
    let emptyText=await pageB.locator('dialog').innerText()
    assert.ok(emptyText.includes('暂无提醒'))
    assert.ok(emptyText.includes('还没有关注'))
    assert.equal(await pageB.locator('.alertSubRow').count(),0,'不同账号不共享订阅')
    await pageB.screenshot({path:'.test-shots/v11-browser-alerts-empty.png'})
    await click(pageB,'close')

    await openCart(pageB)
    await click(pageB,'alertToggle:place:cart')
    await pageB.waitForFunction(()=>document.querySelector('dialog [data-act="alertToggle:place:cart"]')?.getAttribute('aria-pressed')==='true')
    await click(pageB,'close')
    await pageB.locator('#alertBell').click()
    await pageB.waitForSelector('[data-act="alertDemo:cart:open"]')
    await click(pageB,'alertDemo:cart:open')
    await pageB.waitForSelector('.alertNote')
    assert.equal(await pageB.locator('.alertNote').count(),1,'B 触发演示状态后收到一条提醒')
    assert.ok((await pageB.locator('.alertNote').innerText()).includes('临时演示 / 模拟营业变化'))

    // A 前台刷新后看到提醒：地点 + 菜品双关注仍去重为一条。
    await Promise.all([pageA.waitForResponse(response=>response.url().includes('/api/notifications')&&response.ok()),pageA.locator('[data-act="alertRefresh"]').click()])
    await pageA.waitForSelector('.alertNote')
    assert.equal(await pageA.locator('.alertNote').count(),1,'同一用户地点与菜品双关注只显示一条')
    const noteA=await pageA.locator('.alertNote').innerText()
    assert.ok(noteA.includes('晚风小摊'))
    assert.ok(noteA.includes('恢复营业'))
    assert.ok(noteA.includes('临时演示 / 模拟营业变化'))
    assert.ok(noteA.includes('仅应用内前台可见'))
    assert.match(noteA,/\d{2}:\d{2}/,'提醒包含时间')
    assert.equal(await pageA.locator('.alertNote .alertReadState').innerText(),'未读')
    assert.equal(await pageA.locator('#alertBadge').innerText(),'1','头部显示未读角标')
    await pageA.screenshot({path:'.test-shots/v11-browser-alerts.png'})

    // 前台刷新保留滚动位置，避免提醒中心把用户拉回顶部。
    await pageA.evaluate(()=>{document.querySelector('dialog').scrollTop=120})
    const scrollBefore=await pageA.evaluate(()=>document.querySelector('dialog').scrollTop)
    await Promise.all([pageA.waitForResponse(response=>response.url().includes('/api/notifications')&&response.ok()),pageA.locator('[data-act="alertRefresh"]').click()])
    const scrollAfter=await pageA.evaluate(()=>document.querySelector('dialog').scrollTop)
    assert.ok(Math.abs(scrollAfter-scrollBefore)<=3,'提醒中心刷新保持滚动位置')

    // 单条已读只影响 A，B 仍为未读。
    await pageA.locator('.alertNote [data-act^="alertRead:"]').click()
    await pageA.waitForFunction(()=>document.querySelector('.alertNote .alertReadState')?.textContent==='已读')
    assert.equal(await pageA.locator('#alertBadge').count(),0,'已读后未读角标消失')
    assert.equal(await pageB.locator('.alertNote .alertReadState').innerText(),'未读','A 已读不影响 B')

    // 单条取消关注，再取消同地点的菜品关注，随后 B 再触发状态变化，A 不再新增。
    await pageA.locator('[data-act="alertUnsub:place:cart"]').first().click()
    await pageA.waitForFunction(()=>document.querySelectorAll('.alertSubRow').length===1)
    await pageA.locator('[data-act="alertUnsub:dish:wrap"]').first().click()
    await pageA.waitForFunction(()=>document.querySelectorAll('.alertSubRow').length===0)
    assert.ok((await pageA.locator('.alertNote').innerText()).includes('已取消关注'))

    await click(pageB,'alertDemo:cart:closed')
    await pageB.waitForFunction(()=>document.querySelectorAll('.alertNote').length===2)
    await Promise.all([pageA.waitForResponse(response=>response.url().includes('/api/notifications')&&response.ok()),pageA.locator('[data-act="alertRefresh"]').click()])
    await pageA.waitForTimeout(250)
    assert.equal(await pageA.locator('.alertNote').count(),1,'取消关注后再次状态变化不新增提醒')

    // B 全部已读及按钮状态。
    await click(pageB,'alertReadAll')
    await pageB.waitForFunction(()=>document.querySelectorAll('.alertNote.unread').length===0)
    assert.equal(await pageB.locator('.alertNote').count(),2)
    assert.ok((await pageB.locator('.alertNote').allInnerTexts()).every(text=>text.includes('已读')))
    assert.equal(await pageB.locator('[data-act="alertReadAll"]').isDisabled(),true,'全部已读后按钮禁用')
    assert.equal(await pageB.locator('#alertBadge').count(),0)

    // A 提醒读取错误与重试恢复。
    await pageA.route('**/api/notifications',route=>route.abort())
    await pageA.locator('[data-act="alertRefresh"]').click()
    await pageA.waitForSelector('.alertError')
    assert.ok((await pageA.locator('.alertError').innerText()).includes('提醒读取失败'))
    assert.ok((await pageA.locator('.alertError').innerText()).includes('重试'))
    await pageA.unroute('**/api/notifications')
    await Promise.all([pageA.waitForResponse(response=>response.url().includes('/api/notifications')&&response.ok()),pageA.locator('[data-act="alertRetry"]').click()])
    await pageA.waitForFunction(()=>!document.querySelector('.alertError'))
    await pageA.waitForSelector('.alertNote')

    // 显式加载态（挂起请求时可见），再放行恢复到内容态。
    let release
    const gate=new Promise(resolve=>{release=resolve})
    const slow=async route=>{await gate;await route.continue()}
    await pageA.route('**/api/notifications',slow)
    await pageA.locator('[data-act="alertRefresh"]').click()
    await pageA.waitForSelector('.alertLoading')
    assert.ok((await pageA.locator('.alertLoading').innerText()).includes('正在读取提醒'))
    release()
    await pageA.waitForFunction(()=>!document.querySelector('.alertLoading'))
    await pageA.unroute('**/api/notifications',slow)

    // 窄屏、深色与 125% 字号不横向溢出。
    for(const width of [320,390,430]){
      await pageA.setViewportSize({width,height:800})
      await pageA.waitForTimeout(80)
      assert.equal(await overflow(pageA),true,width+' px 提醒中心不横向溢出')
      if(width===320)await pageA.screenshot({path:'.test-shots/v11-browser-alerts-320.png'})
    }
    await pageA.setViewportSize({width:320,height:800})
    await pageA.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'})
    await pageA.addStyleTag({content:':root{font-size:125%}'})
    await pageA.waitForTimeout(100)
    assert.equal(await overflow(pageA),true,'320 px 深色 125% 字号不横向溢出')
    await pageA.screenshot({path:'.test-shots/v11-browser-alerts-dark.png'})
    assert.deepEqual(errorsA,[])
    assert.deepEqual(errorsB,[])
    console.log('提醒 UI：游客登录拦截、商家与菜品关注、双会话隔离、去重、未读/已读、单条取消、全部已读、错误重试、加载态与窄屏深色通过')
  }finally{
    await contextA.close();await contextB.close()
  }
}