import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanRoomCode,validRoomCode,roomCodeFromLink,roomInviteLink,roomQrSvg,roomStorageKey,
  ROOM_MEET_POINTS,validRoomMeetPoint,validRoomMeetAt,roomLocalDateTimeValue,roomMeetAtFromLocal,
  roomTimeText,roomInviteText,nextRoomDish,roomVoteSummary,roomDecisionText,ROOM_PHRASES,validRoomContact
} from '../src/rooms.js'

test('房间码去空格转大写，仅保留允许字符和 6 位',()=>{
  assert.equal(cleanRoomCode(' ab c2-3o9 '),'ABC239')
  assert.equal(cleanRoomCode('abc2347'),'ABC234')
  assert.equal(cleanRoomCode('ai0o1l'),'AL')
  assert.equal(cleanRoomCode(null),'')
  assert.equal(validRoomCode('ABC234'),true)
  assert.equal(validRoomCode('ABC23'),false)
  assert.equal(validRoomCode('ABC01I'),false)
})

test('邀请链接生成和解析只接受完整 6 位码',()=>{
  assert.equal(roomInviteLink('http://10.0.0.2:4173/','ABC234'),'http://10.0.0.2:4173/?room=ABC234')
  assert.equal(roomCodeFromLink('http://10.0.0.2:4173/?room=abc234'),'ABC234')
  assert.equal(roomCodeFromLink('http://10.0.0.2:4173/?room=abc'),'')
  assert.equal(roomCodeFromLink('not a link'),'')
})

test('邀请二维码生成内联 SVG 且不包含脚本',()=>{
  const svg=roomQrSvg('http://10.0.0.2:4173/?room=ABC234')
  assert.match(svg,/^<svg /)
  assert.match(svg,/viewBox="0 0 \d+ \d+"/)
  assert.match(svg,/role="img"/)
  assert.ok(svg.includes('饭搭子邀请二维码'))
  assert.ok(!svg.includes('<script'))
})

test('每个账号使用独立的本机房间记录键',()=>{
  assert.equal(roomStorageKey(1),'meal.room.v1.1')
  assert.notEqual(roomStorageKey(1),roomStorageKey(2))
})

test('约饭集合点仅接受固定七处白名单',()=>{
  assert.deepEqual(ROOM_MEET_POINTS,['一食堂门口','二食堂门口','杏坛广场','校车站','图书馆南侧','东门','后街入口'])
  assert.equal(new Set(ROOM_MEET_POINTS).size,7)
  for(const point of ROOM_MEET_POINTS)assert.equal(validRoomMeetPoint(point),true)
  assert.equal(validRoomMeetPoint('宿舍楼下'),false)
  assert.equal(validRoomMeetPoint(''),false)
})

test('约定时间必须晚于当前且最多提前 24 小时',()=>{
  const now=1_800_000_000_000, hour=3600000
  assert.equal(validRoomMeetAt(now+hour,now),true)
  assert.equal(validRoomMeetAt(now,now),false)
  assert.equal(validRoomMeetAt(now-1,now),false)
  assert.equal(validRoomMeetAt(now+24*hour,now),true)
  assert.equal(validRoomMeetAt(now+24*hour+1,now),false)
  assert.equal(validRoomMeetAt('未知',now),false)
})

test('自定义时间控件与时间戳可双向校验',()=>{
  const noon=new Date(2027,0,2,12,30,0,0).getTime()
  assert.equal(roomLocalDateTimeValue(noon),'2027-01-02T12:30')
  assert.equal(roomMeetAtFromLocal(roomLocalDateTimeValue(noon)),noon)
  assert.equal(roomMeetAtFromLocal('2027-02-31T12:30'),0)
  assert.equal(roomMeetAtFromLocal('上午'),0)
  assert.equal(roomLocalDateTimeValue('bad'),'')
})

test('约饭时间文案区分今天明天并生成完整邀请文案',()=>{
  const now=new Date(2027,0,2,10,0).getTime()
  const sameDay=new Date(2027,0,2,12,5).getTime()
  const tomorrow=new Date(2027,0,3,9,0).getTime()
  assert.equal(roomTimeText(sameDay,now),'今天 12:05')
  assert.equal(roomTimeText(tomorrow,now),'明天 09:00')
  const text=roomInviteText({code:'ABC234',meetAt:sameDay,meetPoint:'校车站'},'http://192.168.1.2:4173/',now)
  assert.ok(text.includes('今天 12:05'))
  assert.ok(text.includes('校车站'))
  assert.ok(text.includes('ABC234'))
  assert.ok(text.includes('http://192.168.1.2:4173/?room=ABC234'))
})

test('同地点换菜按已换列表跳过，全部换完返回空',()=>{
  const options=[{id:'chicken'},{id:'egg'},{id:'fish'}]
  assert.equal(nextRoomDish(options,[]).id,'chicken')
  assert.equal(nextRoomDish(options,['chicken']).id,'egg')
  assert.equal(nextRoomDish(options,['chicken','egg']).id,'fish')
  assert.equal(nextRoomDish(options,['chicken','egg','fish']),null)
  assert.equal(nextRoomDish(null,[]),null)
})

test('候选投票汇总只统计指定地点的合法三档票',()=>{
  const members=[{votes:{west:'想去',east:'都行'}},{votes:{west:'想去'}},{votes:{west:'不想去'}},{votes:{west:'随便'}}]
  assert.deepEqual(roomVoteSummary(members,'west'),{'想去':2,'都行':0,'不想去':1,total:3})
  assert.deepEqual(roomVoteSummary(members,'east'),{'想去':0,'都行':1,'不想去':0,total:1})
  assert.deepEqual(roomVoteSummary(null,'west'),{'想去':0,'都行':0,'不想去':0,total:0})
})

test('拍板结果文案包含时间、集合点、地点与每人菜品',()=>{
  const now=new Date(2027,0,2,10,0).getTime()
  const meetAt=new Date(2027,0,2,12,30).getTime()
  const text=roomDecisionText({
    meetAt,meetPoint:'杏坛广场',
    decision:{placeName:'一食堂 · 家常饭',picks:[{username:'小林',dishName:'罗勒鸡肉饭'},{username:'小陈',dishName:'家常蛋炒饭'}]}
  },now)
  assert.ok(text.includes('今天 12:30'))
  assert.ok(text.includes('杏坛广场'))
  assert.ok(text.includes('一食堂 · 家常饭'))
  assert.ok(text.includes('小林：罗勒鸡肉饭'))
  assert.ok(text.includes('小陈：家常蛋炒饭'))
  assert.equal(roomDecisionText({meetAt,meetPoint:'杏坛广场',decision:null},now),'')
})
test('预设短语和联系方式格式保持固定白名单',()=>{
  assert.deepEqual(ROOM_PHRASES,['我到了','在集合点等你','晚 5 分钟','改到 12:30','今天不去了'])
  assert.equal(validRoomContact('wechat','wx_abc-12'),true)
  assert.equal(validRoomContact('wechat','abc'),false)
  assert.equal(validRoomContact('wechat','abc 123'),false)
  assert.equal(validRoomContact('wechat','13800138000'),true,'纯数字满足微信号格式，但类型不是手机号')
  assert.equal(validRoomContact('qq','12345'),true)
  assert.equal(validRoomContact('qq','123456789012'),true)
  assert.equal(validRoomContact('qq','1234'),false)
  assert.equal(validRoomContact('qq','1234567890123'),false)
  assert.equal(validRoomContact('qq','12345a'),false)
  assert.equal(validRoomContact('phone','13800138000'),false,'手机号类型被拒绝')
})