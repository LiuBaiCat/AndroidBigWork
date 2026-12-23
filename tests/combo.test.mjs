import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pairings,defaults} from '../src/meals.js'

const time=new Date(2026,11,17,12).getTime()
const defs=[
 {id:'night-market',dishIds:['wrap','cake']},
 {id:'egg-cake',dishIds:['egg','cake']},
 {id:'shrimp-crunch',dishIds:['tofu','cake']},
 {id:'egg-corn',dishIds:['egg','corn']},
 {id:'green-protein',dishIds:['corn','wrap']},
 {id:'warm-noodle',dishIds:['soup','wrap']},
 {id:'hearty-pork',dishIds:['pork','cake']},
 {id:'classic-rice',dishIds:['chicken','egg']},
 {id:'beef-shrimp',dishIds:['beef','tofu']},
 {id:'avocado-chicken',dishIds:['salad','wrap']},
 {id:'fish-corn',dishIds:['fish','corn']}
]

test('隐藏搭配按整组预算计算合计价格，并区分同窗口与跨窗口',()=>{
  const list=pairings(defs,defaults,[],null,time)
  assert.deepEqual(list.map(x=>x.id),['egg-cake','night-market'])
  const cross=list.find(x=>x.id==='egg-cake'),same=list.find(x=>x.id==='night-market')
  assert.equal(cross.totalPrice,15)
  assert.equal(cross.crossWindow,true)
  assert.deepEqual(cross.dishes.map(x=>x.id),['egg','cake'])
  assert.equal(same.totalPrice,14)
  assert.equal(same.crossWindow,false)
  assert.deepEqual(pairings(defs,{...defaults,budget:14},[],null,time).map(x=>x.id),['night-market'])
})

test('隐藏搭配严格遵守口味、忌口、步行、营业与售罄筛选',()=>{
  const noChili=pairings(defs,{...defaults,budget:30,avoid:['辣椒']},[],null,time)
  assert.ok(noChili.length>0)
  assert.ok(noChili.every(x=>!x.ingredients.includes('辣椒')))
  assert.ok(!noChili.some(x=>x.dishIds.includes('cake')))
  assert.deepEqual(pairings(defs,{...defaults,budget:15,avoid:['鸡肉']},[],null,time).map(x=>x.id),['egg-cake'])
  assert.deepEqual(pairings(defs,{...defaults,budget:16,taste:'香辣'},[],null,time).map(x=>x.id),['shrimp-crunch'])
  assert.deepEqual(pairings(defs,{...defaults,budget:20,mins:5},[],null,time).map(x=>x.id),['egg-corn'])
  const open=pairings(defs,{...defaults,budget:30,open:true},[],null,time)
  assert.ok(open.length>0&&open.every(x=>x.allOpen&&x.statuses.every(s=>s==='营业时段')))
  assert.ok(!open.some(x=>x.dishIds.includes('wrap')||x.dishIds.includes('cake')),'待确认摊位不进入只看营业结果')
  const sold=[{dish:'wrap',kind:'soldout',reports:2,expires:time+60000}]
  assert.ok(pairings(defs,{...defaults,budget:30},[],null,time,{signals:sold}).every(x=>!x.dishIds.includes('wrap')))
  assert.ok(pairings(defs,{...defaults,budget:20},[],null,time,{signals:[{...sold[0],reports:1}]}).some(x=>x.dishIds.includes('wrap')))
  assert.ok(pairings(defs,{...defaults,budget:20},[],null,time).some(x=>x.dishIds.includes('wrap')),'售罄过期反馈不影响搭配')
})

test('隐藏搭配去重、处理近七天与空数据',()=>{
  const dup=pairings([...defs,{id:'duplicate',dishIds:['cake','wrap']}],defaults,[],null,time)
  assert.equal(dup.filter(x=>x.dishIds.includes('wrap')&&x.dishIds.includes('cake')).length,1)
  const recent=pairings(defs,{...defaults,budget:20,skip:true},[{id:'egg',at:time}],null,time)
  assert.ok(!recent.some(x=>x.dishIds.includes('egg')))
  assert.equal(pairings([],defaults,[],null,time).length,0)
  assert.equal(pairings([{id:'bad',dishIds:['missing','cake']}],defaults,[],null,time).length,0)
  assert.equal(pairings(defs,{...defaults,budget:5},[],null,time).length,0)
})

test('长期口味画像只调整搭配排序，不改变符合筛选的范围',()=>{
  const base=pairings(defs,{...defaults,budget:20},[],null,time,{})
  const favorite=pairings(defs,{...defaults,budget:20},[],null,time,{favs:['soup']})
  assert.deepEqual(favorite.map(x=>x.id).sort(),base.map(x=>x.id).sort())
  assert.ok(favorite.findIndex(x=>x.id==='warm-noodle')<base.findIndex(x=>x.id==='warm-noodle'))
  const soft=pairings(defs,{...defaults,budget:20},[],null,time,{tasteProfile:{enabled:true,taste:'香辣',budget:30,mins:15,avoid:['鸡蛋']}})
  assert.deepEqual(soft.map(x=>x.id).sort(),base.map(x=>x.id).sort(),'画像不能突破当次预算或忌口筛选')
})
