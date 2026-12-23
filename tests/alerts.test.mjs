import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeSubscriptions,normalizeNotifications,notificationSummary,validTarget,subscriptionKey,demoStateLabel,demoNextState,alertErrorMessage} from '../src/alerts.js'

test('订阅规则接受 place/dish/room 合法目标，并按账号目标键去重',()=>{
  assert.equal(validTarget('place','cart'),true)
  assert.equal(validTarget('dish','wrap'),true)
  assert.equal(validTarget('room','ABC234'),true)
  assert.equal(validTarget('room','ABC01I'),false)
  assert.equal(validTarget('merchant','cart'),false)
  assert.equal(validTarget('place','../cart'),false)
  assert.equal(subscriptionKey('dish','wrap'),'dish:wrap')
  const rows=normalizeSubscriptions([
    {targetType:'place',targetId:'cart',place:'cart',created:10},
    {targetType:'place',targetId:'cart',place:'cart',created:20},
    {targetType:'dish',targetId:'wrap',created:30},
    {targetType:'dish',targetId:'bad target',place:'cart',created:40},
    {targetType:'place',targetId:'cafe',place:'cafe',created:50},
    {targetType:'room',targetId:'ABC234',created:60}
  ],(type,id)=>type==='dish'&&id==='wrap'?'cart':'')
  assert.equal(rows.length,4)
  assert.deepEqual(rows.map(row=>subscriptionKey(row.targetType,row.targetId)),['place:cart','dish:wrap','place:cafe','room:ABC234'])
  assert.equal(rows[1].place,'cart','菜品关注自动归属到对应地点')
  assert.equal(rows[3].place,'room:ABC234','房间提醒使用独立地点前缀')
})

test('提醒规则按目标、事件与独立去重空间去重，未读计数排除已读和 readAt',()=>{
  const rows=normalizeNotifications([
    {id:1,targetType:'place',targetId:'cart',eventId:9,place:'cart',created:100,read:false,readAt:null},
    {id:2,targetType:'place',targetId:'cart',eventId:9,place:'cart',created:101,read:false,readAt:null},
    {id:3,targetType:'place',targetId:'cart',eventId:10,place:'cart',created:102,read:true,readAt:103},
    {id:4,targetType:'place',targetId:'cafe',eventId:11,place:'cafe',created:104,readAt:105},
    {id:5,targetType:'room',targetId:'ABC234',eventId:11,place:'room:ABC234',created:106,read:false,readAt:null},
    {id:6,targetType:'room',targetId:'ABC234',eventId:11,place:'room:ABC234',created:107,read:false,readAt:106},
    {id:7,targetType:'room',targetId:'ABC234',eventId:12,place:'room:ABC234',created:108,read:false,readAt:null}
  ])
  assert.equal(rows.length,5,'同目标同事件只保留一条，房间与地点的事件互不冲突')
  assert.deepEqual(notificationSummary(rows),{total:5,unread:3,latest:108})
})

test('临时演示状态标签与错误恢复提示保持明确',()=>{
  assert.equal(demoStateLabel('open'),'模拟恢复营业')
  assert.equal(demoStateLabel('closed'),'模拟结束营业')
  assert.equal(demoNextState('open'),'closed')
  assert.equal(demoNextState('closed'),'open')
  assert.match(alertErrorMessage(Error('提醒服务不可用')),/提醒服务不可用/)
  assert.match(alertErrorMessage({status:401,message:'Unauthorized'}),/登录已过期/)
  assert.match(alertErrorMessage(new TypeError('fetch failed')),/检查网络后重试/)
})