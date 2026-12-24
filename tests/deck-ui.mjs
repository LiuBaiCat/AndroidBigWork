import assert from 'node:assert/strict'

export async function deckUi(browser,url){
  const page=await browser.newPage({viewport:{width:320,height:710},hasTouch:true})
  page.setDefaultTimeout(6500)
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  try{
    await page.clock.setFixedTime(new Date(2026,11,17,12))
    await page.goto(url,{waitUntil:'networkidle'})
    await page.click('[data-act=guest]')
    assert.equal(await page.locator('.comboBoard,.wheel').count(),0)
    for(const width of [320,390,430]){
      await page.setViewportSize({width,height:780})
      const seen=new Set()
      for(let i=0;i<3;i++){
        const card=page.locator('.homePickCard.active')
        const id=await card.getAttribute('data-dish')
        seen.add(id)
        for(const selector of ['.homePickArt','.homePickName']){
          await card.locator(selector).click()
          await page.locator('dialog[open] [data-act="review:'+id+'"]').waitFor()
          await page.click('dialog [data-act=close]')
        }
        await page.click('[data-act=recommendNext]')
      }
      assert.equal(seen.size,3)
    }
    const click=action=>page.locator('[data-act="'+action+'"]:visible').first().click()
    const id=()=>page.locator('.homePickCard.active').getAttribute('data-dish')
    const ids=[]
    for(let i=0;i<10;i++){
      if(i<3)ids.push(await id())
      assert.equal(await id(),ids[i%3])
      await click('recommendNext')
    }
    const session=await page.context().newCDPSession(page)
    for(const [type,x] of [['touchStart',280],['touchMove',140],['touchEnd',0]]){
      await session.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:200}]:[]})
    }
    await page.locator('.homePickCard.active[data-dish="'+ids[2]+'"]').waitFor()
    await click('chooseMood')
    await click('dailyMood:想清爽点')
    await click('filter')
    await click('periodShortcut')
    await click('close')
    assert.equal(await page.locator('[data-act=dailyPeriod]').count(),0)
    await click('filter')
    for(const action of ['periodShortcut','budget:8','mins:10','apply'])await click(action)
    await click('dailyPeriod')
    assert.equal(await page.locator('[data-act=dailyPeriod]').getAttribute('aria-pressed'),'true')
    assert.equal(await page.locator('.homePickCard').count(),2)
    await click('chooseTaste')
    await click('dailyTaste:香辣')
    assert.equal(await page.locator('.homePickCard').count(),1)
    assert.equal(await page.locator('.homeDeckActions').count(),0)
    await click('filter')
    assert.equal(await page.locator('[data-act="taste:香辣"].on').count(),1)
    await click('mins:5')
    await click('apply')
    await page.locator('.homeNoPick').waitFor()
    await page.click('.homeNoPick [data-act=filter]')
    await click('reset')
    await click('apply')
    assert.equal(await page.locator('.homePickCard').count(),3)
    assert.deepEqual(errors,[])
    console.log('三卡图片和标题在三种宽度下逐张打开正确详情')
  }finally{await page.close()}
}
