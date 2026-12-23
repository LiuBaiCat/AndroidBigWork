import {test} from 'node:test'
import assert from 'node:assert/strict'
import {select,together,defaults,status,places} from '../src/meals.js'
const time=new Date(2026,11,17,12).getTime()
const cart=places.find(p=>p.id==='cart')
test('营业优先，收藏和好评影响排序，不能突破忌口及预算',()=>{
 const profile={favs:['egg','salad'],reviews:[{id:'fish',rating:5}]}
 const list=select(defaults,[],null,time,profile)
 assert.equal(list[0].id,'fish')
 assert.equal(list[1].id,'egg')
 assert.ok(!list.some(m=>m.id==='salad'))
 assert.ok(!select({...defaults,avoid:['鸡蛋']},[],null,time,profile).some(m=>m.id==='egg'))
 assert.equal(select(defaults,[],null,time+3*3600000)[0].place.id,'cafe')
})
test('预算、口味、步行和忌口同时生效',()=>{
 const matches=select({...defaults,budget:12,mins:5,avoid:['鸡蛋'],taste:'清淡'})
 assert.deepEqual(matches.map(m=>m.id),['corn'])
 assert.equal(select({...defaults,budget:8,mins:5}).length,0)
})
test('只看营业时段，结束时刻不属于午市',()=>{
 assert.equal(status(places[0],null,time),'营业时段')
 assert.equal(status(places[0],null,time+2*3600000),'休息时段')
 assert.ok(select({...defaults,open:true},[],null,time).every(m=>m.place!==cart))
})
test('收摊排除，30 分钟后回到待确认',()=>{
 const r={state:'已收摊',at:time}
 assert.ok(select(defaults,[],r,time).every(m=>m.place!==cart))
 assert.equal(status(cart,r,time+1799999),'已收摊')
 assert.equal(status(cart,r,time+1800000),'待确认')
})
test('两名同学确认售罄后退出推荐，单人或过期反馈不影响推荐',()=>{
 const signals=[{dish:'egg',kind:'soldout',reports:2,expires:time+60000}]
 assert.ok(!select(defaults,[],null,time,{signals}).some(m=>m.id==='egg'))
 assert.ok(select(defaults,[],null,time,{signals:[{...signals[0],reports:1}]}).some(m=>m.id==='egg'))
 assert.ok(select(defaults,[],null,time,{signals:[{...signals[0],expires:time-1}]}).some(m=>m.id==='egg'))
 assert.deepEqual(together([{...defaults},{...defaults}],null,time,signals)[0].picks.map(m=>m.id),['chicken','chicken'])
})
test('最近七天去重和边界',()=>{
 const p={...defaults,skip:true},h=[{id:'chicken',at:time}]
 assert.equal(select(p,h,null,time).some(m=>m.id==='chicken'),false)
 assert.equal(select(p,h,null,time+7*86400000).some(m=>m.id==='chicken'),true)
})
test('饭搭子为每个人匹配，拒绝无共同地点的组合',()=>{
 const group=[{...defaults,taste:'清淡'},{...defaults,taste:'咸香'}]
 assert.deepEqual(together(group)[0].picks.map(m=>m.taste),['清淡','咸香'])
 assert.equal(together([{...defaults,mins:5,taste:'香辣'},defaults]).length,0)
})
test('长期口味画像只调整排序，不突破原始筛选，关闭后失效',()=>{
 const base=select(defaults,[],null,time)
 const profile={enabled:true,taste:'香辣',budget:15,mins:10,avoid:[]}
 const boosted=select(defaults,[],null,time,{tasteProfile:profile})
 assert.ok(boosted.findIndex(m=>m.id==='beef')<base.findIndex(m=>m.id==='beef'))
 assert.ok(boosted.findIndex(m=>m.id==='beef')<boosted.findIndex(m=>m.id==='fish'))
 assert.deepEqual(select({...defaults,taste:'清淡'},[],null,time,{tasteProfile:profile}).map(m=>m.id),
   select({...defaults,taste:'清淡'},[],null,time).map(m=>m.id),'软偏好不突破当次口味筛选')
 assert.deepEqual(select(defaults,[],null,time,{tasteProfile:{...profile,enabled:false}}),base,'关闭画像后排序复原')
 const avoided=select(defaults,[],null,time,{tasteProfile:{...profile,avoid:['鸡肉']}})
 assert.ok(avoided.findIndex(m=>m.id==='chicken')>boosted.findIndex(m=>m.id==='chicken'),'长期少推荐食材降低排序')
})

