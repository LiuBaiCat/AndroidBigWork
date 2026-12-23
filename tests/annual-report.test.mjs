import test from 'node:test'
import assert from 'node:assert/strict'
import {
  annualBounds,annualReportErrorMessage,buildAnnualReport,buildLocalAnnualReport,
  currentReportYear,normalizeAnnualReport,normalizeAnnualRecords,shanghaiMonth,shanghaiYear
} from '../src/annual-report.js'

const dishes=[
  {id:'chicken',name:'罗勒鸡肉饭',price:13,taste:'咸香',tags:['鸡肉','鸡蛋','米饭'],place:{id:'west',name:'一食堂',shop:'家常饭',hall:'一食堂'}},
  {id:'egg',name:'家常蛋炒饭',price:9,taste:'清淡',tags:['鸡蛋','米饭'],place:{id:'west',name:'一食堂',shop:'家常饭',hall:'一食堂'}},
  {id:'fish',name:'香煎鱼排饭',price:15,taste:'咸香',tags:['鱼肉','米饭'],place:{id:'west',name:'一食堂',shop:'家常饭',hall:'一食堂'}},
  {id:'beef',name:'香辣牛肉面',price:14,taste:'香辣',tags:['牛肉','辣椒','面食'],place:{id:'east',name:'二食堂',shop:'面食档',hall:'二食堂'}},
  {id:'tofu',name:'香辣鲜虾饭',price:10,taste:'香辣',tags:['虾','辣椒','米饭'],place:{id:'east',name:'二食堂',shop:'面食档',hall:'二食堂'}},
  {id:'soup',name:'鲜虾溏心蛋面',price:12,taste:'清淡',tags:['虾','鸡蛋','面食'],place:{id:'east',name:'二食堂',shop:'面食档',hall:'二食堂'}},
  {id:'cake',name:'香辣土豆角',price:6,taste:'香辣',tags:['辣椒','土豆'],place:{id:'cart',name:'晚风小摊'}}
]
const at=iso=>Date.parse(iso)
const now=at('2027-01-02T00:00:00+08:00')

test('自然年按北京时间过滤，覆盖跨年与月份边界并去除重复记录',()=>{
  assert.equal(shanghaiYear(at('2026-01-01T00:00:00+08:00')),2026)
  assert.equal(shanghaiMonth(at('2026-02-01T00:00:00+08:00')),2)
  const {start,end}=annualBounds(2026)
  assert.equal(start,at('2026-01-01T00:00:00+08:00'))
  assert.equal(end,at('2027-01-01T00:00:00+08:00'))
  const rows=[
    {id:'chicken',at:at('2025-12-31T23:59:59+08:00')},
    {id:'chicken',at:at('2026-01-01T00:00:00+08:00')},
    {id:'chicken',at:at('2026-01-01T00:00:00+08:00')},
    {id:'egg',at:at('2026-01-31T23:59:59+08:00')},
    {id:'beef',at:at('2026-02-01T00:00:00+08:00')},
    {id:'beef',at:at('2027-01-01T00:00:00+08:00')}
  ]
  assert.equal(normalizeAnnualRecords(rows,{year:2026,now}).length,3)
  const report=buildAnnualReport({records:rows,dishes,year:2026,now})
  assert.equal(report.totalMeals,3)
  assert.equal(report.uniqueDishes,3)
  assert.equal(report.uniquePlaces,2)
  assert.equal(report.monthly[0].count,2)
  assert.equal(report.monthly[1].count,1)
  assert.equal(report.monthly[11].count,0)
  assert.equal(report.completeYear,true)
  assert.equal(report.scope,'account')
})

test('极少样本只汇总已记录次数，不包装成稳定口味偏好',()=>{
  const report=buildAnnualReport({records:[{id:'chicken',at:at('2026-03-01T12:00:00+08:00')}],dishes,year:2026,now})
  assert.equal(report.sampleSufficient,false)
  assert.equal(report.preference.sufficient,false)
  assert.equal(report.preference.dominantTaste,null)
  assert.ok(report.preference.notice.includes('样本不足'))
  assert.equal(report.preference.stage.direction,'insufficient')
  assert.ok(report.preference.stage.message.includes('暂不判断偏好变化'))
  assert.equal(report.topDishes.length,1)
})

test('并列最多菜品、窗口和口味全部保留且顺序稳定',()=>{
  const records=[
    {id:'chicken',at:at('2026-02-01T12:00:00+08:00')},
    {id:'egg',at:at('2026-02-02T12:00:00+08:00')},
    {id:'beef',at:at('2026-02-03T12:00:00+08:00')},
    {id:'tofu',at:at('2026-02-04T12:00:00+08:00')}
  ]
  const tied=buildAnnualReport({records,dishes,year:2026,now})
  assert.deepEqual(tied.topDishes.map(item=>item.id),['beef','chicken','egg','tofu'])
  assert.ok(tied.topDishes.every(item=>item.count===1))
  assert.deepEqual(tied.topPlaces.map(item=>item.id),['east','west'])
  assert.ok(tied.topPlaces.every(item=>item.count===2))

  const tasteTie=buildAnnualReport({records:[
    {id:'chicken',at:at('2026-03-01T12:00:00+08:00')},
    {id:'fish',at:at('2026-03-02T12:00:00+08:00')},
    {id:'egg',at:at('2026-03-03T12:00:00+08:00')},
    {id:'soup',at:at('2026-03-04T12:00:00+08:00')}
  ],dishes,year:2026,now})
  assert.deepEqual(tasteTie.preference.topTastes,['咸香','清淡'])
  assert.equal(tasteTie.preference.dominantTaste,null)
  assert.ok(tasteTie.preference.notice.includes('并列'))
})

test('上半年前半年与后半年满足门槛时识别口味阶段变化',()=>{
  const records=[
    {id:'beef',at:at('2026-02-01T12:00:00+08:00')},
    {id:'tofu',at:at('2026-03-01T12:00:00+08:00')},
    {id:'beef',at:at('2026-04-01T12:00:00+08:00')},
    {id:'egg',at:at('2026-07-01T12:00:00+08:00')},
    {id:'soup',at:at('2026-08-01T12:00:00+08:00')},
    {id:'egg',at:at('2026-09-01T12:00:00+08:00')}
  ]
  const report=buildAnnualReport({records,dishes,year:2026,now})
  const stage=report.preference.stage
  assert.equal(stage.sufficient,true)
  assert.equal(stage.first.dominantTaste,'香辣')
  assert.equal(stage.second.dominantTaste,'清淡')
  assert.equal(stage.direction,'shift')
  assert.ok(stage.message.includes('香辣'))
  assert.ok(stage.message.includes('清淡'))
})

test('口味与食材标签分布、演示菜价估算和提示来自可靠字段',()=>{
  const report=buildAnnualReport({records:[
    {id:'chicken',at:at('2026-05-01T12:00:00+08:00')},
    {id:'chicken',at:at('2026-05-02T12:00:00+08:00')},
    {id:'cake',at:at('2026-05-03T12:00:00+08:00')}
  ],dishes,year:2026,now})
  assert.equal(report.tasteClassifiedMeals,3)
  assert.equal(report.tasteUnclassifiedMeals,0)
  assert.equal(report.tasteDistribution.find(item=>item.name==='咸香').count,2)
  assert.equal(report.tasteDistribution.find(item=>item.name==='香辣').count,1)
  assert.equal(report.ingredientClassifiedMeals,3)
  const ingredient=name=>report.ingredientDistribution.find(item=>item.name===name)?.count||0
  assert.equal(ingredient('鸡肉'),2)
  assert.equal(ingredient('鸡蛋'),2)
  assert.equal(ingredient('辣椒'),1)
  assert.equal(ingredient('土豆'),1)
  assert.equal(report.estimatedReferenceCost,32)
  assert.equal(report.pricedMeals,3)
  assert.ok(report.priceNotice.includes('不是实际支付金额'))
  assert.ok(report.priceNotice.includes('真实账单'))
})

test('游客与离线报告明确本机 100 条上限且不冒充完整全年',()=>{
  const guest=buildLocalAnnualReport({records:[{id:'egg',at:at('2026-04-01T12:00:00+08:00')}],dishes,year:2026,now})
  assert.equal(guest.scope,'guest-local')
  assert.equal(guest.scopeLabel,'游客本机记录')
  assert.equal(guest.completeYear,false)
  assert.equal(guest.retentionLimit,100)
  assert.ok(guest.notice.includes('最近 100 条'))
  assert.ok(guest.notice.includes('不视为完整全年'))
  const offline=buildLocalAnnualReport({records:[],dishes,year:2026,now,offline:true})
  assert.equal(offline.scope,'offline-local')
  assert.equal(offline.scopeLabel,'离线预览本机记录')
  assert.equal(offline.hasData,false)
  assert.ok(offline.notice.includes('离线'))
})

test('服务端报告标准化保证 12 个月、口味项和错误提示稳定',()=>{
  const partial=normalizeAnnualReport({year:2026,totalMeals:2,monthly:[{month:1,count:2}],preference:{stage:{first:{}}}},{year:2026,now})
  assert.equal(partial.monthly.length,12)
  assert.equal(partial.monthly[0].count,2)
  assert.equal(partial.tasteDistribution.length,3)
  assert.equal(partial.sampleSufficient,false)
  assert.equal(partial.preference.stage.first.minimumSample,3)
  assert.equal(currentReportYear(at('2026-12-31T23:59:59+08:00')),2026)
  assert.match(annualReportErrorMessage({status:401,message:'Unauthorized'}),/登录已过期/)
  assert.match(annualReportErrorMessage(new TypeError('fetch failed')),/检查网络后重试/)
  assert.match(annualReportErrorMessage(Error('报告规则异常')),/报告规则异常/)
})

