import assert from 'node:assert/strict'

export async function leaderboardUi(browser,url){
  const suffix=crypto.randomUUID().replaceAll('-','').slice(0,6)
  const call=(path,token,body)=>{
    const init={method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})}}
    if(body!==undefined)init.body=JSON.stringify(body)
    return fetch(url+'/api/'+path,init)
  }
  const register=async name=>{
    const password=crypto.randomUUID()
    const r=await call('auth/register',null,{username:name,password})
    assert.equal(r.status,200,'创建榜单 UI 测试账号失败')
    return {...(await r.json()),password}
  }
  const a=await register('榜UI甲'+suffix),b=await register('榜UI乙'+suffix),c=await register('榜UI丙'+suffix)
  for(const account of [a,b]){
    assert.equal((await call('favorites',account.token,{dish:'fish',favorited:true})).status,200)
    assert.equal((await call('reviews',account.token,{id:'fish',rating:account===a?5:4,text:'榜单 UI 样本'})).status,200)
  }
  assert.equal((await call('signals',a.token,{dish:'fish',kind:'queue',minutes:8})).status,200)
  assert.equal((await call('signals',b.token,{dish:'fish',kind:'soldout'})).status,200)
  assert.equal((await call('reviews',a.token,{id:'tofu',rating:5,text:'待积累样本'})).status,200)
  assert.equal((await call('favorites',b.token,{dish:'tofu',favorited:true})).status,200)
  assert.equal((await call('signals',a.token,{dish:'tofu',kind:'queue',minutes:10})).status,200)

  const weekPattern=/\/api\/leaderboard\?period=week$/
  const empty={
    period:'week',label:'近 7 天',days:7,
    threshold:{samples:4,contributors:2},
    method:'综合分 = 食评评分合计 + 收藏 × 2 + 现场反馈 × 0.5',
    sufficient:false,
    notice:'最近 7 天还没有榜单样本。写食评、收藏菜品或反馈排队与售罄后，这里会自动更新。',
    summary:{totalSamples:0,totalContributors:0,totalFavorites:0,totalReviews:0,totalSignals:0,qualifiedDishes:0},
    items:[],pending:[]
  }
  const errors=[]
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true})
  const page=await context.newPage();page.setDefaultTimeout(9000)
  page.on('pageerror',e=>errors.push(e.message))
  const click=act=>page.locator('[data-act="'+act+'"]:visible').first().click()
  const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.body.scrollWidth<=innerWidth+1)
  const settle=async()=>{
    // 离屏的延迟加载图片可能尚未发起请求，只等待本次截图可见的图片。
    await page.waitForFunction(()=>Array.from(document.images).every(img=>{
      const box=img.getBoundingClientRect()
      return !box.width||!box.height||box.bottom<=0||box.top>=innerHeight||
        box.left>=innerWidth||box.right<=0||(img.complete&&img.naturalWidth>0)
    }))
  }
  try{
    await page.goto(url);await click('guest');await click('tab:feed')
    await page.waitForSelector('.leaderItem')
    const board=await page.locator('.leaderBoard').innerText()
    assert.ok(board.includes('校园排行榜'))
    await page.locator('.leaderMore summary').click()
    const expandedBoard=await page.locator('.leaderBoard').innerText()
    assert.ok(expandedBoard.includes('综合分 = 食评评分合计 + 收藏 × 2 + 现场反馈 × 0.5'))
    assert.ok(expandedBoard.includes('每道菜至少 4 条样本且 2 人参与'))
    assert.ok(board.includes('罗勒鸡肉饭'))
    assert.ok(board.includes('香煎鱼排饭'))
    assert.equal(await page.locator('.leaderItem').count(),2,'两道达门槛菜品上榜')
    assert.ok((await page.locator('.leaderStats').innerText()).includes('条样本'))
    await page.waitForSelector('.leaderPending')
    const pending=await page.locator('.leaderPending').innerText()
    assert.ok(pending.includes('还在积累样本'))
    assert.ok(pending.includes('香辣鲜虾饭'))
    assert.ok(pending.includes('3/4 条样本'))
    assert.ok(pending.includes('2/2 人参与'))
    await page.locator('.leaderMore summary').click()
    await settle()
    await page.screenshot({path:'.test-shots/v08-leaderboard-browser.png'})

    await click('leaderPeriod:month')
    await page.waitForFunction(()=>document.querySelector('.leaderPeriods .selected')?.innerText.includes('30'))
    await page.waitForSelector('.leaderItem')
    await page.waitForFunction(()=>document.querySelector('.leaderPeriods .selected')?.innerText.includes('30'))
    assert.ok((await page.locator('.leaderBoard').innerText()).includes('近 30 天'))
    await settle()
    await page.screenshot({path:'.test-shots/v08-leaderboard-month.png'})

    await page.locator('.leaderItem').first().click()
    await page.waitForSelector('dialog[open]')
    assert.ok((await page.locator('dialog').innerText()).includes('罗勒鸡肉饭'))
    await click('close')

    await page.route(weekPattern,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(empty)}))
    await click('leaderPeriod:week')
    await page.waitForSelector('.leaderEmpty')
    const emptyText=await page.locator('.leaderEmpty').innerText()
    assert.ok(emptyText.includes('本期样本还不够'))
    assert.ok(emptyText.includes('写食评、收藏菜品'))
    assert.equal(await page.locator('.leaderEmpty [data-act="tab:home"]').count(),1)
    await page.screenshot({path:'.test-shots/v08-leaderboard-empty.png'})
    await page.unroute(weekPattern)

    await click('leaderPeriod:month')
    await page.waitForSelector('.leaderItem')
    await page.route(weekPattern,route=>route.abort())
    await click('leaderPeriod:week')
    await page.waitForSelector('.leaderError')
    assert.ok((await page.locator('.leaderError').innerText()).includes('榜单暂时不可用'))
    await page.unroute(weekPattern)
    await click('leaderRetry')
    await page.waitForSelector('.leaderItem')

    for(const width of [320,390,430]){
      await page.setViewportSize({width,height:780})
      await page.evaluate(()=>window.scrollTo(0,0))
      assert.equal(await overflow(),true,'榜单页 '+width+' px 无横向滚动')
    }
    await page.setViewportSize({width:320,height:780})
    await page.emulateMedia({colorScheme:'dark'})
    await page.waitForFunction(()=>!document.querySelector('#toast').classList.contains('show'))
    await settle()
    assert.equal(await overflow(),true,'榜单页 320 px 深色无横向滚动')
    await page.screenshot({path:'.test-shots/v08-leaderboard-dark.png'})
    await page.emulateMedia({colorScheme:'light'})
    await page.setViewportSize({width:390,height:844})

    const getLeaderboard=async()=>await (await fetch(url+'/api/leaderboard?period=week')).json()
    const favoriteCount=(data,dish)=>[...(data.items||[]),...(data.pending||[])].find(x=>x.dish===dish)?.favorites||0
    const before=favoriteCount(await getLeaderboard(),'salad')
    const context2=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true})
    const page2=await context2.newPage();page2.setDefaultTimeout(9000)
    page2.on('pageerror',e=>errors.push(e.message))
    try{
      await page2.goto(url);await page2.locator('[data-act="welcomeLogin"]:visible').click()
      await page2.fill('[name=username]',c.username);await page2.fill('[name=password]',c.password)
      await page2.click('#authForm [type=submit]')
      await page2.waitForSelector('[data-act="tab:feed"]')
      await page2.locator('nav [data-act="tab:feed"]:visible').click()
      await page2.waitForSelector('.feedCard')
      await page2.locator('.feedCard [data-act="dish:salad"]').first().click()
      await page2.waitForSelector('dialog[open]')
      await page2.locator('dialog [data-act="fav:salad"]').click()
      await page2.waitForFunction(()=>document.querySelector('dialog [data-act="fav:salad"]')?.getAttribute('aria-pressed')==='true')
      let after=before
      for(let i=0;i<30&&after<=before;i++){
        await new Promise(r=>setTimeout(r,150))
        after=favoriteCount(await getLeaderboard(),'salad')
      }
      assert.ok(after>before,'界面收藏后应同步到后端排行榜样本')
    }finally{await context2.close()}

    assert.deepEqual(errors,[])
    console.log('校园排行榜 UI：周期切换、上榜与待积累、空态/重试、收藏同步、320/390/430与深色通过')
  }finally{await context.close()}
}
