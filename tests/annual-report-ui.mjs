import assert from 'node:assert/strict'

export async function annualReportUi(browser,url){
  const suffix=crypto.randomUUID().replaceAll('-','').slice(0,6)
  const password='年度UI测试Pass123!'
  const shanghaiYear=ms=>new Date(ms+8*60*60*1000).getUTCFullYear()
  const year=shanghaiYear(Date.now())
  const at=(month,day,hour=12)=>Date.parse(`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}T${String(hour).padStart(2,'0')}:00:00+08:00`)
  const call=async(path,token,body)=>{
    const r=await fetch(url+'/api/'+path,{
      method:body===undefined?'GET':'POST',
      headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},
      ...(body===undefined?{}:{body:JSON.stringify(body)})
    })
    return r
  }
  const register=async name=>{
    const r=await call('auth/register',null,{username:name,password})
    assert.equal(r.status,200,'创建年度报告 UI 测试账号失败')
    return r.json()
  }
  const sync=async(user,items)=>{
    const r=await call('history/sync',user.token,{items})
    assert.equal(r.status,200,'写入年度报告 UI 测试记录')
  }
  const nameA='年度看甲'+suffix,nameB='年度看乙'+suffix,nameT='年度看并'+suffix
  const userA=await register(nameA),userB=await register(nameB),userT=await register(nameT)
  await sync(userA,[
    {id:'chicken',at:at(1,10)},
    {id:'chicken',at:at(2,10)},
    {id:'fish',at:at(3,10)},
    {id:'beef',at:at(4,10)},
    {id:'egg',at:at(7,2)},
    {id:'soup',at:at(7,20)},
    {id:'egg',at:at(8,5)},
    {id:'soup',at:at(9,6)},
    {id:'egg',at:at(10,7)},
    {id:'egg',at:at(11,8)}
  ])
  await sync(userT,[
    {id:'chicken',at:at(1,3)},
    {id:'chicken',at:at(1,4)},
    {id:'beef',at:at(1,5)},
    {id:'beef',at:at(1,6)}
  ])

  const contexts=[]
  const newContext=async(width=390,height=844)=>{
    const context=await browser.newContext({viewport:{width,height},locale:'zh-CN',isMobile:true,hasTouch:true})
    contexts.push(context)
    const page=await context.newPage()
    page.setDefaultTimeout(12000)
    return {context,page}
  }
  const click=(page,act)=>page.locator('[data-act="'+act+'"]:visible').first().click()
  const fillLogin=async(page,name)=>{
    await page.fill('[name=username]',name)
    await page.fill('[name=password]',password)
    await page.click('#authForm [type=submit]')
  }
  const loginFresh=async(page,name)=>{
    await page.goto(url)
    await page.locator('[data-act="welcomeLogin"]:visible').click()
    await fillLogin(page,name)
    await page.waitForSelector('[data-act="tab:mine"]')
    await click(page,'tab:mine')
  }
  const loginAfterLogout=async(page,name)=>{
    await page.waitForSelector('[data-act="login"]')
    await click(page,'login')
    await fillLogin(page,name)
    await page.waitForSelector('[data-act="logout"]')
  }
  const openReport=async(page,{waitResponse=true}={})=>{
    if(waitResponse){
      await Promise.all([
        page.waitForResponse(response=>response.url().includes('/api/annual-report')&&response.ok()),
        click(page,'annualReport')
      ])
    }else await click(page,'annualReport')
    await page.waitForSelector('dialog[open] .annualReport')
  }
  const issueOverflow=page=>page.evaluate(()=>{
    const dialog=document.querySelector('dialog')
    return document.documentElement.scrollWidth>innerWidth+1||document.body.scrollWidth>innerWidth+1||
      (dialog&&dialog.scrollWidth>dialog.clientWidth+1)
  })

  try{
    // 游客本机边界、空态与本机记录刷新一致。
    const guest=await newContext(390,844)
    const guestErrors=[]
    guest.page.on('pageerror',e=>guestErrors.push(e.message))
    await guest.page.goto(url)
    await click(guest.page,'guest')
    await click(guest.page,'tab:mine')
    await guest.page.locator('.annualEntry').waitFor()
    const guestEntry=await guest.page.locator('.annualEntry').innerText()
    assert.ok(guestEntry.includes('游客本机记录'))
    assert.ok(guestEntry.includes('最多 100 条'))
    await openReport(guest.page,{waitResponse:false})
    await guest.page.waitForSelector('.annualReport[data-scope="guest-local"]')
    let text=await guest.page.locator('dialog').innerText()
    assert.ok(text.includes('游客本机记录 · 非完整全年'))
    assert.ok(text.includes('最近 100 条'))
    assert.ok(text.includes('不视为完整全年'))
    assert.ok(text.includes('暂无已保存的用餐记录'))
    assert.ok(text.includes('不会编造历史'))
    await guest.page.screenshot({path:'.test-shots/v12-browser-report-empty.png'})
    await click(guest.page,'annualGoHome')
    await guest.page.locator('[data-act^="eat:"]:visible').first().click()
    await guest.page.getByText('已记下这顿饭').waitFor()
    await click(guest.page,'close')
    await click(guest.page,'tab:mine')
    await openReport(guest.page,{waitResponse:false})
    await guest.page.waitForSelector('.annualReport[data-scope="guest-local"] .annualOverview')
    text=await guest.page.locator('dialog').innerText()
    assert.ok(text.includes('当前仅 1 次记录，样本不足'),'游客本机一条记录明确提示样本不足')
    assert.ok(text.includes('当前菜价估算'))
    assert.ok(text.includes('不是实际支付金额'))
    await Promise.all([
      guest.page.waitForTimeout(120),
      click(guest.page,'annualRefresh')
    ])
    assert.ok((await guest.page.locator('dialog').innerText()).includes('当前仅 1 次记录，样本不足'),'游客报告刷新一致')
    assert.deepEqual(guestErrors,[])
    await guest.context.close()

    // 登录账号完整报告、账号切换隔离、刷新一致与跨设备一致。
    const main=await newContext(390,844)
    const mainErrors=[]
    main.page.on('pageerror',e=>mainErrors.push(e.message))
    await loginFresh(main.page,nameA)
    assert.ok((await main.page.locator('.annualEntry').innerText()).includes('账号隔离并跨设备统计'))
    await openReport(main.page)
    await main.page.waitForSelector('.annualReport[data-scope="account"] .annualOverview')
    text=await main.page.locator('dialog').innerText()
    assert.ok(text.includes('账号云端同步记录 · 自然年完整口径'))
    assert.ok(text.includes('覆盖当前自然年'))
    assert.ok(text.includes('总用餐次数'))
    const overview=await main.page.locator('.annualOverview').innerText()
    assert.match(overview,/10\s*总用餐次数/)
    assert.match(overview,/5\s*覆盖菜品数/)
    assert.match(overview,/2\s*覆盖店铺\/窗口/)
    const dishSection=await main.page.locator('.annualRankSection[data-kind="dish"]').innerText()
    assert.ok(dishSection.includes('最常吃菜品'))
    assert.ok(dishSection.includes('家常蛋炒饭'))
    assert.ok(dishSection.includes('4 次'))
    const placeSection=await main.page.locator('.annualRankSection[data-kind="place"]').innerText()
    assert.ok(placeSection.includes('最常去窗口'))
    assert.ok(placeSection.includes('一食堂 · 家常饭'))
    assert.ok(placeSection.includes('7 次'))
    assert.equal(await main.page.locator('.annualMonthRow').count(),12,'月度分布包含 1–12 月')
    assert.ok((await main.page.locator('.annualMonthRow[data-month="1"]').innerText()).includes('1 次'))
    assert.ok((await main.page.locator('.annualMonthRow[data-month="7"]').innerText()).includes('2 次'))
    const tasteSection=await main.page.locator('.annualTaste').innerText()
    assert.ok(tasteSection.includes('咸香'))
    assert.ok(tasteSection.includes('清淡'))
    assert.ok(tasteSection.includes('香辣'))
    assert.ok(tasteSection.includes('6 次'))
    const stageSection=await main.page.locator('.annualStage').innerText()
    assert.ok(stageSection.includes('前半年以咸香为主，后半年以清淡为主'))
    assert.ok(stageSection.includes('可比较'))
    const cost=await main.page.locator('.annualCost').innerText()
    assert.ok(cost.includes('¥115'))
    assert.ok(cost.includes('不是实际支付金额'))
    assert.ok(cost.includes('真实账单'))
    await main.page.screenshot({path:'.test-shots/v12-browser-report.png'})

    // 320/390/430、深色与 125% 字号可读且不横向溢出。
    for(const width of [320,390,430]){
      await main.page.setViewportSize({width,height:800})
      await main.page.waitForTimeout(80)
      assert.equal(await issueOverflow(main.page),false,width+' px 年度报告不横向溢出')
      if(width===320)await main.page.screenshot({path:'.test-shots/v12-browser-report-320.png'})
    }
    await main.page.setViewportSize({width:320,height:800})
    await main.page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'})
    await main.page.addStyleTag({content:':root{font-size:125%}'})
    await main.page.waitForTimeout(100)
    assert.equal(await issueOverflow(main.page),false,'320 px 深色 125% 字号不横向溢出')
    const scrolled=await main.page.evaluate(()=>{
      const dialog=document.querySelector('dialog')
      dialog.scrollTop=dialog.scrollHeight
      return {top:dialog.scrollTop,max:dialog.scrollHeight-dialog.clientHeight}
    })
    assert.ok(scrolled.max>0&&scrolled.top>0,'长报告可滚动到底部')
    await main.page.locator('.annualCost').scrollIntoViewIfNeeded()
    await main.page.screenshot({path:'.test-shots/v12-browser-report-dark.png'})
    await main.page.emulateMedia({colorScheme:'light',reducedMotion:'no-preference'})
    await main.page.setViewportSize({width:390,height:844})

    // 账号刷新与重新登录保持一致。
    await Promise.all([
      main.page.waitForResponse(response=>response.url().includes('/api/annual-report')&&response.ok()),
      click(main.page,'annualRefresh')
    ])
    assert.ok((await main.page.locator('.annualOverview').innerText()).includes('10'))
    await click(main.page,'close')
    await click(main.page,'logout')
    await loginAfterLogout(main.page,nameB)
    await openReport(main.page)
    await main.page.waitForSelector('.annualReport[data-scope="account"] .annualEmpty')
    const emptyAccount=await main.page.locator('dialog').innerText()
    assert.ok(emptyAccount.includes(`${year} 年暂无已保存的用餐记录`))
    assert.ok(!emptyAccount.includes('家常蛋炒饭'),'切换账号后不得显示上一账号记录')
    await click(main.page,'close')
    await click(main.page,'logout')
    await loginAfterLogout(main.page,nameA)
    await openReport(main.page)
    await main.page.waitForSelector('.annualOverview')
    assert.ok((await main.page.locator('.annualOverview').innerText()).includes('10'),'切回账号恢复正确报告')
    await click(main.page,'close')
    await main.page.reload()
    await main.page.waitForSelector('[data-act="tab:mine"]')
    await click(main.page,'tab:mine')
    await openReport(main.page)
    await main.page.waitForSelector('.annualOverview')
    assert.ok((await main.page.locator('.annualOverview').innerText()).includes('10'),'刷新页面后报告一致')

    // 另一浏览器会话读取同一账号一致。
    const other=await newContext(430,844)
    const otherErrors=[]
    other.page.on('pageerror',e=>otherErrors.push(e.message))
    await loginFresh(other.page,nameA)
    await openReport(other.page)
    await other.page.waitForSelector('.annualOverview')
    assert.ok((await other.page.locator('.annualOverview').innerText()).includes('10'),'同账号另一设备会话年度报告一致')
    assert.ok((await other.page.locator('[data-kind="dish"]').innerText()).includes('家常蛋炒饭'))

    // 加载态：挂起年度接口时展示明确状态，放行后恢复内容。
    let release
    const gate=new Promise(resolve=>{release=resolve})
    const slow=async route=>{await gate;await route.continue()}
    await other.page.route('**/api/annual-report**',slow)
    await other.page.reload()
    await other.page.waitForSelector('[data-act="tab:mine"]')
    await click(other.page,'tab:mine')
    await click(other.page,'annualReport')
    await other.page.waitForSelector('.annualLoading')
    assert.ok((await other.page.locator('.annualLoading').innerText()).includes('正在整理'))
    assert.ok((await other.page.locator('.annualLoading').innerText()).includes('不编造历史'))
    release()
    await other.page.waitForSelector('.annualOverview')
    await other.page.unroute('**/api/annual-report**',slow)
    await click(other.page,'close')

    // 初始读取失败、错误提示与重试恢复。
    await other.page.reload()
    await other.page.waitForSelector('[data-act="tab:mine"]')
    await click(other.page,'tab:mine')
    await other.page.route('**/api/annual-report**',route=>route.abort())
    await click(other.page,'annualReport')
    await other.page.waitForSelector('.annualError')
    let errorText=await other.page.locator('.annualError').innerText()
    assert.ok(errorText.includes('年度报告读取失败'))
    assert.ok(errorText.includes('重试'))
    await other.page.unroute('**/api/annual-report**')
    await Promise.all([
      other.page.waitForResponse(response=>response.url().includes('/api/annual-report')&&response.ok()),
      click(other.page,'annualRetry')
    ])
    await other.page.waitForSelector('.annualOverview')
    assert.equal(await other.page.locator('.annualError').count(),0)
    assert.deepEqual(otherErrors,[])

    // 并列最多项、口味并列与阶段样本不足在 UI 中明确可见。
    const ties=await newContext(390,844)
    const tieErrors=[]
    ties.page.on('pageerror',e=>tieErrors.push(e.message))
    await loginFresh(ties.page,nameT)
    await openReport(ties.page)
    await ties.page.waitForSelector('.annualOverview')
    assert.equal(await ties.page.locator('[data-kind="dish"] .annualTopItem').count(),2,'并列最多菜品全部展示')
    assert.ok((await ties.page.locator('[data-kind="dish"]').innerText()).includes('并列最常吃菜品'))
    assert.equal(await ties.page.locator('[data-kind="place"] .annualTopItem').count(),2,'并列最多窗口全部展示')
    assert.ok((await ties.page.locator('[data-kind="place"]').innerText()).includes('并列最常去窗口'))
    assert.ok((await ties.page.locator('.annualTaste').innerText()).includes('并列最多'))
    assert.ok((await ties.page.locator('.annualStage').innerText()).includes('暂不判断偏好变化'))
    await ties.page.screenshot({path:'.test-shots/v12-browser-report-ties.png'})
    assert.deepEqual(tieErrors,[])

    assert.deepEqual(mainErrors,[])
    console.log('年度用餐报告 UI：游客本机边界、空态、账号数据、跨会话/跨设备、切换隔离、刷新一致、加载、错误重试、并列、阶段变化、320/390/430、深色与125%字号通过')
  }finally{
    for(const context of contexts){try{await context.close()}catch{}}
  }
}

