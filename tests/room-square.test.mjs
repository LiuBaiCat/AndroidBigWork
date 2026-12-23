import test from 'node:test'
import assert from 'node:assert/strict'
import {ROOM_SQUARE_AREAS,ROOM_SQUARE_TAGS,ROOM_REPORT_REASONS,ROOM_APPLICATION_LIMIT,ROOM_PUBLISH_LIMIT,ROOM_TAG_LIMIT,validRoomListingId,roomBudgetText,roomSlotsText,publicMatchReasons,rankPublicRooms,applicationCanEnter,applicationCanWithdraw,listingCanManage} from '../src/room-square.js'

const id=n=>String(n).padStart(8,'0')+'-0000-4000-8000-'+String(n).padStart(12,'0')
const card=(n,patch={})=>({id:id(n),hostName:'同学'+n,meetAt:1_800_000_000_000+n*60_000,meetPoint:'东门',area:'东门',period:'evening',periodLabel:'晚间',memberCount:1,slotsLeft:4,budgetMin:12,budgetMax:15,tags:['清淡'],publishedAt:100+n,...patch})

test('二期常量与受控白名单保持固定边界',()=>{
  assert.equal(ROOM_APPLICATION_LIMIT,3)
  assert.equal(ROOM_PUBLISH_LIMIT,2)
  assert.equal(ROOM_TAG_LIMIT,4)
  assert.deepEqual([...ROOM_SQUARE_AREAS],['一食堂','二食堂','杏坛广场','校车站','图书馆','东门','后街'])
  assert.deepEqual([...ROOM_SQUARE_TAGS],['清淡','咸香','香辣','预算友好','快速解决','轻松聚餐','尝鲜探索','食堂拼饭','课后小聚'])
  assert.deepEqual(ROOM_REPORT_REASONS.map(item=>item.code),['fake','harassment','spam','offsite','other'])
  assert.equal(validRoomListingId(id(1)),true)
  assert.equal(validRoomListingId('ABC234'),false,'房间码不能充当公开房卡标识')
})

test('游客与画像不足时稳定按时间基础规则排序且不编造合拍理由',()=>{
  const items=[card(3,{meetAt:1_800_000_000_000+180_000}),card(1,{meetAt:1_800_000_000_000+60_000}),card(2,{meetAt:1_800_000_000_000+120_000})]
  const visitor=rankPublicRooms([...items].reverse(),{signedIn:false,now:1_800_000_000_000})
  assert.deepEqual(visitor.map(item=>item.id),[id(1),id(2),id(3)])
  assert.ok(visitor.every(item=>item.reasons.length===0),'游客卡片不显示个性化合拍提示')
  const noTaste=rankPublicRooms(items,{signedIn:true,prefs:{budget:8,taste:'香辣'},tasteProfile:{enabled:false},now:1_800_000_000_000})
  assert.ok(noTaste.every(item=>!item.reasons.includes('口味合拍')),'口味画像未启用且当前口味不匹配时不编造口味合拍')
  assert.deepEqual(noTaste.map(item=>item.id),[id(1),id(2),id(3)])
})

test('登录用户按预算、长期口味与临场时间生成可解释提示并据此排序',()=>{
  const now=1_800_000_000_000
  const items=[
    card(1,{meetAt:now+8*60*60*1000,budgetMin:20,budgetMax:30,tags:['香辣']}),
    card(2,{meetAt:now+2*60*60*1000,budgetMin:12,budgetMax:15,tags:['清淡']}),
    card(3,{meetAt:now+30*60*1000,budgetMin:12,budgetMax:20,tags:['香辣']})
  ]
  assert.deepEqual(publicMatchReasons(items[2],{signedIn:true,prefs:{budget:15,taste:'不限'},tasteProfile:{enabled:true,taste:'香辣'},now:now}),['预算接近','口味合拍','时间合适'])
  assert.deepEqual(publicMatchReasons(items[0],{signedIn:true,prefs:{budget:15,taste:'清淡'},tasteProfile:{enabled:false,taste:'不限'},now:now}),[])
  const ranked=rankPublicRooms(items,{signedIn:true,prefs:{budget:15,taste:'清淡'},tasteProfile:{enabled:true,taste:'香辣'},now:now})
  assert.deepEqual(ranked.map(item=>item.id),[id(3),id(2),id(1)],'提示更多的房间优先，同理由数量按约定时间稳定排序')
  assert.deepEqual(ranked[0].reasons,['预算接近','口味合拍','时间合适'])
  assert.equal(Number.isFinite(ranked[0].score),false,'只给可解释理由，不暴露虚构合拍分')
})

test('预算、余位、申请与主办状态文案遵守结构和权限边界',()=>{
  assert.equal(roomBudgetText(15,15),'人均约 ¥15')
  assert.equal(roomBudgetText(20,12),'人均 ¥12–¥20')
  assert.equal(roomBudgetText(0,0),'预算待确认')
  assert.equal(roomSlotsText(1),'余 4 位 · 1/5 人')
  assert.equal(roomSlotsText(5),'已满 5/5 人')
  assert.equal(applicationCanWithdraw({status:'pending'}),true)
  assert.equal(applicationCanWithdraw({status:'approved'}),false)
  assert.equal(applicationCanEnter({status:'approved',roomActive:true,roomCode:'ABC234'}),true)
  assert.equal(applicationCanEnter({status:'approved',roomActive:false,roomCode:'ABC234'}),false)
  assert.equal(applicationCanEnter({status:'pending',roomActive:true,roomCode:'ABC234'}),false)
  assert.equal(applicationCanEnter({status:'approved',roomActive:true,roomCode:''}),false)
  assert.equal(listingCanManage('active'),true);assert.equal(listingCanManage('full'),true);assert.equal(listingCanManage('withdrawn'),true)
  assert.equal(listingCanManage('blocked'),false);assert.equal(listingCanManage('closed'),false)
})

