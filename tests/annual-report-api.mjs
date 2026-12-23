import assert from 'node:assert/strict'

export async function annualReportApi(url){
  const suffix=crypto.randomUUID().replaceAll('-','').slice(0,6)
  const password='年度报告Pass123!'
  const shanghaiYear=ms=>new Date(ms+8*60*60*1000).getUTCFullYear()
  const currentYear=shanghaiYear(Date.now())
  const call=(path,token,body,method)=>fetch(url+'/api/'+path,{
    method:body===undefined?(method||'GET'):'POST',
    headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  })
  const register=async name=>{
    const r=await call('auth/register',null,{username:name,password})
    assert.equal(r.status,200,'创建年度报告测试账号失败')
    return r.json()
  }
  const report=(token,year)=>call('annual-report?year='+encodeURIComponent(year),token)
  const sync=(token,items)=>call('history/sync',token,{items})

  assert.equal((await call('annual-report')).status,401,'未登录不能读取年度报告')
  const aName='年度甲'+suffix,bName='年度乙'+suffix
  const a=await register(aName),b=await register(bName)
  for(const bad of ['abc','2026.5','1999',String(currentYear+1)])assert.equal((await report(a.token,bad)).status,400,'非法年度应返回 400')

  // 两次各 60 条，合计超过旧 /api/history 的 100 条返回上限；年度报告仍应完整统计。
  const start=Date.parse(currentYear+'-01-01T00:00:00+08:00')
  const ids=['chicken','egg','beef','tofu','soup','cake']
  const bulk=Array.from({length:120},(_,index)=>({id:ids[index%ids.length],at:start+index*60000}))
  for(let offset=0;offset<bulk.length;offset+=60){
    const res=await sync(a.token,bulk.slice(offset,offset+60))
    assert.equal(res.status,200,'分批同步超过 100 条年度记录')
  }
  let res=await report(a.token,currentYear)
  assert.equal(res.status,200)
  let data=await res.json()
  assert.equal(data.scope,'account')
  assert.equal(data.completeYear,true)
  assert.equal(data.totalMeals,120,'年度报告不受旧历史接口 100 条上限影响')
  assert.equal(data.monthly.length,12)
  assert.equal(data.monthly.reduce((sum,item)=>sum+item.count,0),120,'月度合计等于总次数')
  assert.equal(data.monthly[0].count,120,'1 月边界内 120 条全部计入')
  assert.equal(data.tasteDistribution.length,3)
  assert.ok(data.priceNotice.includes('不是实际支付金额'))
  assert.ok(data.priceNotice.includes('真实账单'))
  assert.equal(data.estimatedReferenceCost,Math.round(bulk.reduce((sum,item,index)=>sum+({
    chicken:13,egg:9,beef:14,tofu:10,soup:12,cake:6
  }[ids[index%ids.length]]),0)*100)/100)

  // 同账号重新登录后的另一会话读取一致，另一账号保持空报告。
  const login=await call('auth/login',null,{username:aName,password})
  assert.equal(login.status,200)
  const aAgain=await login.json()
  const again=await (await report(aAgain.token,currentYear)).json()
  assert.deepEqual(
    {totalMeals:again.totalMeals,monthly:again.monthly,topDishes:again.topDishes,topPlaces:again.topPlaces,tasteDistribution:again.tasteDistribution,estimatedReferenceCost:again.estimatedReferenceCost},
    {totalMeals:data.totalMeals,monthly:data.monthly,topDishes:data.topDishes,topPlaces:data.topPlaces,tasteDistribution:data.tasteDistribution,estimatedReferenceCost:data.estimatedReferenceCost},
    '同账号跨会话年度报告一致'
  )
  const empty=await (await report(b.token,currentYear)).json()
  assert.equal(empty.totalMeals,0,'不同账号历史隔离')
  assert.equal(empty.hasData,false)
  assert.ok(empty.monthly.every(item=>item.count===0))

  // 跨年过滤与 1 月 1 日、1 月 31 日、2 月 1 日、12 月 31 日边界。
  const previousYear=currentYear-1
  const boundary=await register('年度界'+suffix)
  const rows=[
    {id:'chicken',at:Date.parse((previousYear-1)+'-12-31T23:59:59+08:00')},
    {id:'chicken',at:Date.parse(previousYear+'-01-01T00:00:00+08:00')},
    {id:'egg',at:Date.parse(previousYear+'-01-31T23:59:59+08:00')},
    {id:'beef',at:Date.parse(previousYear+'-02-01T00:00:00+08:00')},
    {id:'fish',at:Date.parse(previousYear+'-12-31T23:59:59+08:00')},
    {id:'pork',at:Date.parse(currentYear+'-01-01T00:00:00+08:00')}
  ]
  assert.equal((await sync(boundary.token,rows)).status,200,'边界记录均处于允许同步的 730 天内')
  const previous=await (await report(boundary.token,previousYear)).json()
  assert.equal(previous.totalMeals,4,'仅统计目标自然年，跨年记录被排除')
  assert.equal(previous.monthly[0].count,2,'1 月 1 日和 1 月 31 日归入 1 月')
  assert.equal(previous.monthly[1].count,1,'2 月 1 日归入 2 月')
  assert.equal(previous.monthly[11].count,1,'12 月 31 日归入 12 月')
  const current=await (await report(boundary.token,currentYear)).json()
  assert.equal(current.totalMeals,1,'次年开始后的记录不计入上一年度')

  // 并列最多项、阶段变化和极少样本门槛。
  const ties=await register('年度并'+suffix)
  const tieRows=[
    {id:'chicken',at:Date.parse(currentYear+'-01-03T10:00:00+08:00')},
    {id:'chicken',at:Date.parse(currentYear+'-01-04T10:00:00+08:00')},
    {id:'beef',at:Date.parse(currentYear+'-01-05T10:00:00+08:00')},
    {id:'beef',at:Date.parse(currentYear+'-01-06T10:00:00+08:00')}
  ]
  assert.equal((await sync(ties.token,tieRows)).status,200)
  const tied=await (await report(ties.token,currentYear)).json()
  assert.deepEqual(tied.topDishes.map(item=>item.id),['beef','chicken'],'菜品并列保留全部项且排序稳定')
  assert.ok(tied.topDishes.every(item=>item.count===2))
  assert.deepEqual(tied.topPlaces.map(item=>item.id),['east','west'],'窗口并列保留全部项')
  assert.deepEqual(tied.preference.topTastes,['咸香','香辣'])
  assert.equal(tied.preference.dominantTaste,null)
  assert.ok(tied.preference.notice.includes('并列'))
  assert.equal(tied.preference.stage.direction,'insufficient','仅集中在上半年不判断阶段变化')

  const stageAccount=await register('年度阶'+suffix)
  const stageRows=[
    {id:'beef',at:Date.parse(currentYear+'-02-05T10:00:00+08:00')},
    {id:'beef',at:Date.parse(currentYear+'-03-05T10:00:00+08:00')},
    {id:'tofu',at:Date.parse(currentYear+'-04-05T10:00:00+08:00')},
    {id:'egg',at:Date.parse(currentYear+'-07-05T10:00:00+08:00')},
    {id:'egg',at:Date.parse(currentYear+'-08-05T10:00:00+08:00')},
    {id:'soup',at:Date.parse(currentYear+'-09-05T10:00:00+08:00')}
  ].filter(row=>row.at<=Date.now())
  if(stageRows.length===6){
    assert.equal((await sync(stageAccount.token,stageRows)).status,200)
    const stage=(await (await report(stageAccount.token,currentYear)).json()).preference.stage
    assert.equal(stage.first.dominantTaste,'香辣')
    assert.equal(stage.second.dominantTaste,'清淡')
    assert.equal(stage.direction,'shift')
    assert.ok(stage.message.includes('香辣')&&stage.message.includes('清淡'))
  }

  const small=await register('年度少'+suffix)
  assert.equal((await sync(small.token,[{id:'egg',at:Date.parse(currentYear+'-06-01T10:00:00+08:00')}])).status,200)
  const low=await (await report(small.token,currentYear)).json()
  assert.equal(low.totalMeals,1)
  assert.equal(low.sampleSufficient,false)
  assert.equal(low.preference.sufficient,false)
  assert.equal(low.preference.dominantTaste,null)
  assert.ok(low.preference.notice.includes('样本不足'))
  assert.equal(low.preference.stage.direction,'insufficient')
  console.log('年度报告接口：全年直查、超过100条、跨会话一致、账号隔离、跨年与月份边界、并列、阶段变化、样本不足与无效年份通过')
}
