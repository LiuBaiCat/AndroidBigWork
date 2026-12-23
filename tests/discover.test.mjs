import {test} from 'node:test'
import assert from 'node:assert/strict'
import {results,position,building} from '../src/directory.js'
import {places} from '../src/meals.js'
test('校园食堂作为单一地图入口，楼层窗口可展开，演示点只使用局部位置',()=>{
 const all=results({q:'',kind:'',price:0,mins:0,open:false,real:false})
 const west=all.find(x=>x.name==='一食堂')
 assert.equal(west.members.length,2)
 assert.deepEqual(building(west.members[0]).map(x=>x.floor),[1,2])
 assert.equal(places.filter(p=>p.demo).every(p=>p.gcj02===undefined),true)
 assert.deepEqual(position(west.members[0]),west.members[0].localPoint)
})
test('通过菜名搜索和营业/类型/共建筛选地点',()=>{
 assert.ok(results({q:'牛肉面',kind:'',price:0,mins:0,open:false,real:false}).some(x=>x.name==='二食堂'))
 assert.ok(!results({q:'',kind:'店铺',price:0,mins:0,open:false,real:false}).some(x=>x.name==='一食堂'))
 assert.deepEqual(results({q:'',kind:'',price:0,mins:0,open:false,real:true}),[])
 assert.deepEqual(results({q:'',kind:'',price:0,mins:0,open:false,real:false}).filter(g=>g.members.some(p=>!p.demo)),[])
})

test('营业筛选可按指定约定时间计算，普通调用仍默认当前时间',()=>{
  const filters={q:'',kind:'',price:0,mins:0,open:true,real:false}
  const lunch=new Date(2026,11,17,12,0).getTime()
  const night=new Date(2026,11,17,23,30).getTime()
  const atLunch=results(filters,null,lunch)
  const atNight=results(filters,null,night)
  assert.ok(atLunch.some(g=>g.name==='一食堂'))
  assert.ok(!atNight.some(g=>g.name==='一食堂'))
})