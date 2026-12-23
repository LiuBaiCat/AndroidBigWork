import assert from 'node:assert/strict'

export async function tasteApi(url){
  const suffix=crypto.randomUUID().replaceAll('-','').slice(0,6)
  const call=(path,token,body,method)=>fetch(url+'/api/'+path,{
    method:body===undefined?(method||'GET'):'POST',
    headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  })
  const register=async name=>{
    const r=await call('auth/register',null,{username:name,password:crypto.randomUUID()})
    assert.equal(r.status,200,'注册画像测试账号失败')
    return r.json()
  }
  const demoResponse=await call('demo-data')
  assert.equal(demoResponse.status,200,'后端演示目录应可公开读取')
  const demo=await demoResponse.json()
  assert.equal(demo.temporary,true,'演示数据必须明确标注临时')
  assert.ok(demo.notice.includes('临时演示假数据'))
  assert.equal(demo.dishes.length,12,'后端返回 12 道写死演示菜品')
  assert.equal(demo.dishes.find(d=>d.id==='chicken').price,13)
  assert.ok(demo.venues.west.hours.length>=1,'后端返回写死演示营业时段')
  assert.ok(demo.venues.west.demoPhoto.startsWith('data:image/svg+xml;base64,'),'后端返回临时门牌占位图')
  assert.equal((await call('profile')).status,401,'未登录不能读取画像')
  assert.equal((await call('history')).status,401,'未登录不能读取历史')
  const a=await register('画像甲'+suffix),b=await register('画像乙'+suffix),c=await register('画像丙'+suffix)
  let res=await call('profile',a.token)
  assert.equal(res.status,200)
  let data=await res.json()
  assert.equal(data.profile,null,'没有记录时画像为空')
  assert.equal(data.stats.sampleCount,0)

  const now=Date.now()
  const initial=[
    {id:'chicken',at:now-86400000},
    {id:'fish',at:now-3*86400000},
    {id:'egg',at:now-40*86400000}
  ]
  res=await call('history/sync',a.token,{items:initial})
  assert.equal(res.status,200,'同步有效用餐记录')
  data=await res.json()
  assert.equal(data.items.length,3)
  assert.equal(data.stats.sampleCount,3)
  assert.equal(data.stats.sufficient,true)
  assert.equal(data.profile.source,'auto')
  assert.equal(data.profile.enabled,true)
  assert.equal(data.profile.budget,15,'按加权价格归到可接受预算档')
  assert.equal(data.profile.mins,5,'典型步行归到 5 分钟档')
  assert.equal(data.profile.taste,'咸香','两次咸香记录权重更高')
  assert.deepEqual(data.profile.avoid,[])
  assert.equal(data.profile.sampleCount,3)

  const dup=await call('history/sync',a.token,{items:initial})
  assert.equal((await dup.json()).stats.sampleCount,3,'重复同步不重复计数')

  let other=await (await call('profile',b.token)).json()
  assert.equal(other.profile,null,'不同账号画像隔离')
  assert.equal((await (await call('history',b.token)).json()).length,0)

  for(const bad of [
    {items:[{id:'不存在菜',at:now}]},
    {items:[{id:'chicken',at:now-731*86400000}]},
    {items:[{id:'chicken',at:now+10*60000}]},
    {items:Array.from({length:101},()=>({id:'egg',at:now}))}
  ])assert.equal((await call('history/sync',a.token,bad)).status,400,'无效历史参数应拒绝')

  res=await call('profile',a.token,{profile:{enabled:false,budget:20,mins:10,taste:'香辣',avoid:['鸡蛋','辣椒']}})
  assert.equal(res.status,200,'保存手动画像')
  data=await res.json()
  assert.equal(data.profile.source,'custom')
  assert.equal(data.profile.enabled,false)
  assert.equal(data.profile.budget,20)
  assert.equal(data.profile.mins,10)
  assert.equal(data.profile.taste,'香辣')
  assert.deepEqual(data.profile.avoid,['鸡蛋','辣椒'])

  await call('history/sync',a.token,{items:[{id:'beef',at:now-2*86400000}]})
  data=await (await call('profile',a.token)).json()
  assert.equal(data.profile.source,'custom','新增历史不覆盖用户手动画像')
  assert.equal(data.profile.taste,'香辣')
  assert.equal(data.profile.enabled,false)

  res=await call('profile/derive',a.token,{})
  data=await res.json()
  assert.equal(data.profile.source,'auto','重新归纳会覆盖手动值')
  assert.equal(data.profile.enabled,true)
  assert.equal(data.profile.budget,15)
  assert.equal(data.profile.mins,5)
  assert.equal(data.profile.taste,'咸香')
  assert.equal(data.stats.sampleCount,4)

  for(const bad of [
    {profile:{enabled:true,budget:7,mins:10,taste:'香辣',avoid:[]}},
    {profile:{enabled:'yes',budget:15,mins:10,taste:'香辣',avoid:[]}},
    {profile:{enabled:true,budget:15,mins:10,taste:'香辣',avoid:['辣椒','辣椒']}},
    {profile:{enabled:true,budget:15,mins:10,taste:'未知',avoid:[]}}
  ])assert.equal((await call('profile',a.token,bad)).status,400,'非法画像值应拒绝')

  other=await (await call('profile',c.token)).json()
  await call('history/sync',c.token,{items:[{id:'chicken',at:now-86400000}]})
  other=await (await call('profile',c.token)).json()
  assert.equal(other.profile,null,'一条记录样本不足')
  assert.equal(other.stats.sampleCount,1)
  data=await (await call('profile/derive',c.token,{})).json()
  assert.equal(data.profile,null,'样本不足时重新归纳返回空画像')
  await call('history/sync',c.token,{items:[{id:'egg',at:now-2*86400000}]})
  data=await (await call('profile',c.token)).json()
  assert.equal(data.profile.source,'auto')
  assert.equal(data.profile.sampleCount,2)
  assert.equal(data.profile.taste,'不限','两种口味权重持平显示均衡')
  assert.equal(data.profile.budget,12)
  console.log('口味画像接口：历史同步、去重、账号隔离、自动归纳、手动校准、重新归纳与样本不足通过')
}
