import assert from 'node:assert/strict'

export async function comboApi(url){
  const res=await fetch(url+'/api/combos')
  assert.equal(res.status,200,'隐藏搭配目录应公开可读')
  const data=await res.json()
  assert.equal(data.temporary,true)
  assert.ok(data.notice.includes('临时演示搭配'))
  assert.ok(data.rule.includes('不突破当前预算'))
  assert.ok(Array.isArray(data.items)&&data.items.length===11,'默认应返回 11 组演示搭配')
  const demo=await (await fetch(url+'/api/demo-data')).json()
  const dishes=new Map(demo.dishes.map(d=>[d.id,d]))
  const ids=new Set(),pairs=new Set()
  let cross=0,same=0
  for(const item of data.items){
    assert.ok(item.id&&!ids.has(item.id),'搭配编号不能重复')
    ids.add(item.id)
    assert.equal(item.demo,true)
    assert.ok(item.title&&item.reason&&item.tip&&item.serving)
    assert.ok(Array.isArray(item.dishIds)&&item.dishIds.length>=2)
    assert.ok(Array.isArray(item.tags)&&item.tags.length>0)
    const unique=[...new Set(item.dishIds)]
    assert.equal(unique.length,item.dishIds.length,'同组菜不能重复')
    const pair=[...item.dishIds].sort().join('|')
    assert.ok(!pairs.has(pair),'不能返回相同菜品组合')
    pairs.add(pair)
    const rows=item.dishIds.map(id=>{const d=dishes.get(id);assert.ok(d,'搭配引用了有效演示菜');return d})
    const total=rows.reduce((sum,d)=>sum+d.price,0)
    assert.equal(item.totalPrice,total,'后端合计价格应与当前演示菜单一致')
    assert.equal(item.dishCount,rows.length)
    const expectedCross=new Set(rows.map(d=>d.place)).size>1
    assert.equal(item.crossWindow,expectedCross)
    assert.deepEqual(item.imageDishIds,item.dishIds.slice(0,2),'搭配图片应引用组内菜品')
    expectedCross?cross++:same++
  }
  assert.ok(cross>0&&same>0,'应同时包含跨窗口与同窗口搭配')
  const night=data.items.find(x=>x.id==='night-market')
  assert.equal(night.totalPrice,14);assert.equal(night.crossWindow,false)
  const light=data.items.find(x=>x.id==='egg-cake')
  assert.equal(light.totalPrice,15);assert.equal(light.crossWindow,true)
  console.log('隐藏搭配接口：临时标识、合价、图片引用、去重与同跨窗口规则通过')
}
