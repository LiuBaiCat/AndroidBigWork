import assert from 'node:assert/strict'

export async function alertsApi(url){
  const base=url.replace(/\/$/,'')
  const suffix=crypto.randomUUID().replaceAll('-','').slice(0,8)
  const call=(path,token,body,method)=>{
    const init={method:method||(body===undefined?'GET':'POST'),headers:{}}
    if(token)init.headers.Authorization='Bearer '+token
    if(body!==undefined){init.headers['Content-Type']='application/json';init.body=JSON.stringify(body)}
    return fetch(base+'/api/'+path,init)
  }
  const register=async name=>{
    const password=crypto.randomUUID()
    const response=await call('auth/register',null,{username:name,password})
    assert.equal(response.status,200,'注册提醒接口测试账号失败')
    return {...await response.json(),password}
  }

  assert.equal((await call('subscriptions')).status,401,'未登录不能查询订阅')
  assert.equal((await call('notifications')).status,401,'未登录不能查询提醒')
  assert.equal((await call('subscriptions',null,{targetType:'place',targetId:'cart',subscribed:true})).status,401,'未登录不能保存订阅')
  assert.equal((await call('subscriptions/place/cart',null,undefined,'DELETE')).status,401,'未登录不能取消订阅')
  assert.equal((await call('notifications/read',null,{})).status,401,'未登录不能标为已读')
  assert.equal((await call('subscriptions/demo-change',null,{place:'cart',state:'open'})).status,401,'未登录不能触发演示状态')

  const a=await register('提醒甲'+suffix),b=await register('提醒乙'+suffix),c=await register('提醒丙'+suffix)

  const invalid=[
    ['非法类型',{targetType:'merchant',targetId:'cart',subscribed:true}],
    ['非法对象',{targetType:'place',targetId:'../cart',subscribed:true}],
    ['不存在地点',{targetType:'place',targetId:'missing-place',subscribed:true}],
    ['不存在菜品',{targetType:'dish',targetId:'missing-dish',subscribed:true}],
    ['非法开关',{targetType:'place',targetId:'cart',subscribed:'yes'}]
  ]
  for(const [label,payload] of invalid)assert.equal((await call('subscriptions',a.token,payload)).status,400,label+' 应返回 400')
  assert.equal((await call('subscriptions/demo-change',c.token,{place:'missing-place',state:'open'})).status,400,'演示触发必须校验地点')
  assert.equal((await call('subscriptions/demo-change',c.token,{place:'cart',state:'busy'})).status,400,'演示触发必须校验状态')

  // 先固定为收摊，避免依赖前序测试数据，并保证后面的首次恢复营业是真实状态变化。
  let response=await call('subscriptions/demo-change',c.token,{place:'cart',state:'closed'})
  assert.equal(response.status,200)
  let changed=await response.json()
  assert.equal(changed.demo,true)
  assert.equal(changed.temporary,true)
  assert.ok(changed.notice.includes('临时演示')&&changed.notice.includes('不是系统锁屏推送'))

  // 幂等保存：同一目标重复保存不新增行。
  for(let i=0;i<2;i++){
    response=await call('subscriptions',a.token,{targetType:'place',targetId:'cart',subscribed:true})
    assert.equal(response.status,200)
    const body=await response.json()
    assert.equal(body.subscribed,true)
    assert.equal(body.total,1)
  }
  response=await call('subscriptions',a.token,{targetType:'place',targetId:'cart',subscribed:true})
  assert.equal((await response.json()).total,1,'重复关注同一地点保持幂等')
  response=await call('subscriptions',a.token,{targetType:'dish',targetId:'wrap',subscribed:true})
  assert.equal(response.status,200)
  const dishSubscription=await response.json()
  assert.equal(dishSubscription.place,'cart','菜品订阅解析所属地点')
  assert.equal(dishSubscription.total,2)
  response=await call('subscriptions',a.token,{targetType:'dish',targetId:'wrap',subscribed:true})
  assert.equal((await response.json()).total,2,'重复菜品关注保持幂等')

  response=await call('subscriptions',b.token,{targetType:'place',targetId:'cart',subscribed:true})
  assert.equal(response.status,200)
  assert.equal((await response.json()).total,1)

  // 同一账号重新登录获得新会话，订阅可以恢复。
  const secondLogin=await call('auth/login',null,{username:a.username,password:a.password})
  assert.equal(secondLogin.status,200)
  const aSession=await secondLogin.json()
  response=await call('subscriptions',aSession.token)
  assert.equal(response.status,200)
  const persisted=await response.json()
  assert.equal(persisted.total,2,'新会话可恢复已有订阅')
  assert.deepEqual(new Set(persisted.items.map(row=>row.targetType+':'+row.targetId)),new Set(['place:cart','dish:wrap']))
  assert.equal((await (await call('subscriptions',b.token)).json()).total,1,'不同账号订阅相互隔离')
  assert.equal((await (await call('subscriptions',c.token)).json()).total,0,'未关注账号没有订阅')

  // 演示状态变化：同一用户即使同时关注地点与菜品，也只收到一条提醒。
  response=await call('subscriptions/demo-change',c.token,{place:'cart',state:'open'})
  assert.equal(response.status,200)
  const opened=await response.json()
  assert.equal(opened.changed,true)
  assert.equal(opened.demo,true)
  assert.equal(opened.temporary,true)
  assert.equal(opened.notified,2,'A 与 B 各收到一条，同时关注地点和菜品不重复提醒')
  assert.ok(opened.notice.includes('临时演示')&&opened.notice.includes('模拟营业变化'))

  const notesA=await (await call('notifications',a.token)).json()
  const notesB=await (await call('notifications',b.token)).json()
  const notesC=await (await call('notifications',c.token)).json()
  assert.equal(notesA.items.length,1,'同一用户地点与菜品双关注去重为一条')
  assert.equal(notesA.unreadCount,1)
  assert.equal(notesB.items.length,1)
  assert.equal(notesC.items.length,0,'未关注账号不收到提醒')
  assert.equal(notesA.channel,'应用内前台提醒')
  assert.equal(notesA.mode,'in-app-foreground')
  assert.ok(notesA.notice.includes('不是系统锁屏推送'))
  assert.ok(notesA.items[0].reason.includes('晚风小摊'),'提醒原因包含店铺或摊位名称')
  assert.ok(notesA.items[0].reason.includes('临时演示/模拟营业变化'))
  assert.equal(notesA.items[0].demo,true)
  assert.ok(notesA.items[0].created>0)
  assert.equal(notesA.items[0].place,'cart')

  response=await call('subscriptions/demo-change',c.token,{place:'cart',state:'open'})
  const repeated=await response.json()
  assert.equal(repeated.changed,false,'重复同状态不生成新事件')
  assert.equal(repeated.notified,0)
  assert.equal((await (await call('notifications',a.token)).json()).items.length,1,'重复状态不重复提醒')

  // 单条已读与账号隔离。
  const noteA=notesA.items[0]
  response=await call('notifications/read',a.token,{id:noteA.id})
  assert.equal(response.status,200)
  assert.equal((await response.json()).unreadCount,0)
  assert.equal((await call('notifications/read',a.token,{id:noteA.id})).status,200,'重复已读保持幂等')
  assert.equal((await call('notifications/read',b.token,{id:noteA.id})).status,404,'不能读取其他账号提醒')
  assert.equal((await (await call('notifications',b.token)).json()).unreadCount,1,'A 已读不影响 B')

  // 取消关注：DELETE 与 POST subscribed=false 都幂等，且取消后新变化不再提醒 A。
  response=await call('subscriptions/place/cart',a.token,undefined,'DELETE')
  assert.equal(response.status,200)
  assert.equal((await response.json()).subscribed,false)
  assert.equal((await (await call('subscriptions/place/cart',a.token,undefined,'DELETE')).json()).changed,false,'重复取消保持幂等')
  response=await call('subscriptions',a.token,{targetType:'dish',targetId:'wrap',subscribed:false})
  assert.equal(response.status,200)
  assert.equal((await response.json()).total,0)
  assert.equal((await (await call('notifications',a.token)).json()).items.length,1,'取消关注不会伪造历史提醒')

  response=await call('subscriptions/demo-change',c.token,{place:'cart',state:'closed'})
  const closed=await response.json()
  assert.equal(closed.changed,true)
  assert.equal(closed.notified,1,'只有仍关注 cart 的 B 收到结束营业提醒')
  assert.equal((await (await call('notifications',a.token)).json()).items.length,1,'取消后不再触发新提醒')
  const bAfterCancel=await (await call('notifications',b.token)).json()
  assert.equal(bAfterCancel.items.length,2)
  assert.equal(bAfterCancel.unreadCount,2)

  // 取消后重新关注，可以接收下一次真实状态变化事件。
  assert.equal((await call('subscriptions',a.token,{targetType:'place',targetId:'cart',subscribed:true})).status,200)
  response=await call('subscriptions/demo-change',c.token,{place:'cart',state:'open'})
  assert.equal((await response.json()).notified,2)
  assert.equal((await (await call('notifications',a.token)).json()).items.length,2,'重新关注后接收新事件但不补发历史重复')

  // 全部已读只影响当前账号。
  response=await call('notifications/read',b.token,{})
  assert.equal(response.status,200)
  assert.equal((await response.json()).unreadCount,0)
  assert.equal((await (await call('notifications',a.token)).json()).unreadCount,1,'B 全部已读不影响 A')

  // 现有摊位现场反馈也进入同一状态事件链路，并明确标注为临时演示。
  response=await call('signals',c.token,{dish:'cart',kind:'stall-closed'})
  assert.equal(response.status,200)
  const signal=await response.json()
  assert.equal(signal.temporary,true)
  assert.equal(signal.subscriptionAlert.changed,true)
  assert.equal(signal.subscriptionAlert.notified,2)
  const aAfterSignal=await (await call('notifications',a.token)).json()
  assert.equal(aAfterSignal.items.length,3)
  assert.equal(aAfterSignal.items[0].state,'closed')
  assert.ok(aAfterSignal.items[0].reason.includes('用户现场反馈'))
  assert.ok(aAfterSignal.items[0].reason.includes('临时演示/模拟营业变化'))
  response=await call('signals',c.token,{dish:'cart',kind:'stall-closed'})
  const repeatedSignal=await response.json()
  assert.equal(repeatedSignal.subscriptionAlert.changed,false,'同状态现场反馈不重复生成提醒')
  assert.equal((await (await call('notifications',a.token)).json()).items.length,3)

  // 饭搭子 2.0：约定前 10 分钟生成应用内提醒，成员隔离、一次去重、离房与结束房间不再触发。
  const rh=await register('约饭提醒主'+suffix),rg=await register('约饭提醒友'+suffix),ro=await register('约饭提醒客'+suffix)
  const prefs={budget:15,mins:10,taste:'不限',avoid:[],open:false,skip:false}
  const roomMeetAt=Date.now()+10*60*1000
  response=await call('rooms',rh.token,{prefs,meetAt:roomMeetAt,meetPoint:'杏坛广场'})
  assert.equal(response.status,200,'约饭提醒测试房间创建成功')
  const reminderRoom=await response.json(),reminderCode=reminderRoom.code
  response=await call('rooms/'+reminderCode+'/join',rg.token,{prefs})
  assert.equal(response.status,200)
  const firstRoomAlerts=await (await call('notifications',rh.token)).json()
  assert.equal(firstRoomAlerts.items.filter(row=>row.targetId===reminderCode&&row.state==='room-update'&&row.reason.includes('加入')).length,1)
  const firstRoomNotes=firstRoomAlerts.items.filter(row=>row.targetType==='room'&&row.targetId===reminderCode&&row.state==='upcoming')
  assert.equal(firstRoomNotes.length,1,'约定前 10 分钟生成一条房间提醒')
  assert.equal(firstRoomNotes[0].place,'room:'+reminderCode,'房间提醒使用独立去重空间')
  assert.equal(firstRoomNotes[0].eventId,roomMeetAt,'同一约定时间作为提醒事件编号')
  assert.equal(firstRoomNotes[0].state,'upcoming')
  assert.equal(firstRoomNotes[0].demo,false,'真实约饭房间提醒不冒充演示营业变化')
  assert.ok(firstRoomNotes[0].reason.includes('应用内提醒'))
  assert.ok(firstRoomNotes[0].reason.includes('约 10 分钟'))
  assert.ok(firstRoomNotes[0].reason.includes('杏坛广场'))
  assert.ok(firstRoomNotes[0].reason.includes('不是系统锁屏推送'))
  const repeatedRoomAlerts=await (await call('notifications',rh.token)).json()
  assert.equal(repeatedRoomAlerts.items.filter(row=>row.targetType==='room'&&row.targetId===reminderCode&&row.state==='upcoming').length,1,'重复刷新不重复生成房间提醒')
  const guestRoomAlerts=await (await call('notifications',rg.token)).json()
  assert.equal(guestRoomAlerts.items.filter(row=>row.targetType==='room'&&row.targetId===reminderCode&&row.state==='upcoming').length,1,'房间成员各自收到提醒')
  const outsiderRoomAlerts=await (await call('notifications',ro.token)).json()
  assert.equal(outsiderRoomAlerts.items.length,0,'非房间成员不收到房间提醒')

  // 尚未进入提前 10 分钟窗口不提醒；房主改约到窗口内后再生成。
  const laterAt=Date.now()+2*60*60*1000
  response=await call('rooms',rh.token,{prefs,meetAt:laterAt,meetPoint:'图书馆南侧'})
  const laterRoom=await response.json(),laterCode=laterRoom.code
  await call('rooms/'+laterCode+'/join',rg.token,{prefs})
  const beforeWindow=await (await call('notifications',rh.token)).json()
  assert.equal(beforeWindow.items.filter(row=>row.targetId===laterCode&&row.state==='upcoming').length,0,'提前超过 10 分钟不生成到点提醒')
  const movedAt=Date.now()+10*60*1000
  response=await call('rooms/'+laterCode+'/plan',rh.token,{meetAt:movedAt,meetPoint:'东门'})
  assert.equal(response.status,200)
  const afterMove=await (await call('notifications',rh.token)).json()
  const movedNotes=afterMove.items.filter(row=>row.targetType==='room'&&row.targetId===laterCode&&row.state==='upcoming')
  assert.equal(movedNotes.length,1,'房主改约到 10 分钟内后生成新事件提醒')
  assert.equal(movedNotes[0].eventId,movedAt)
  assert.ok(movedNotes[0].reason.includes('东门'))

  // 离房成员、已结束房间不再产生新的到点提醒。
  const leaveRoom=await (await call('rooms',rg.token,{prefs,meetAt:Date.now()+10*60*1000,meetPoint:'校车站'})).json()
  await call('rooms/'+leaveRoom.code+'/join',rh.token,{prefs})
  await call('rooms/'+leaveRoom.code+'/leave',rh.token,{})
  const hostLeftCheck=await (await call('notifications',rg.token)).json()
  assert.equal(hostLeftCheck.items.filter(row=>row.targetId===leaveRoom.code&&row.state==='upcoming').length,1,'仍留在房间的成员收到提醒')
  const leftGuestCheck=await (await call('notifications',rh.token)).json()
  assert.equal(leftGuestCheck.items.filter(row=>row.targetId===leaveRoom.code).length,0,'已离房成员不再收到该房间提醒')
  const closingRoom=await (await call('rooms',ro.token,{prefs,meetAt:Date.now()+10*60*1000,meetPoint:'后街入口'})).json()
  await call('rooms/'+closingRoom.code+'/leave',ro.token,{})
  const afterClose=await (await call('notifications',ro.token)).json()
  assert.equal(afterClose.items.filter(row=>row.targetId===closingRoom.code).length,0,'已结束房间不再生成到点提醒')
  console.log('提醒 API：未登录拦截、幂等订阅、跨会话恢复、账号隔离、去重、取消后不触发、已读隔离、现场反馈与饭搭子到点提醒通过')
}


