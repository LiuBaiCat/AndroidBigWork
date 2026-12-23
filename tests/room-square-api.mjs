import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'

const HOUR=60*60*1000
const prefs=(patch={})=>({budget:15,mins:10,taste:'不限',avoid:[],open:false,skip:false,...patch})
const future=(ms=90*60*1000)=>Date.now()+ms
const PUBLIC_KEYS=['area','budgetMax','budgetMin','hostName','id','meetAt','meetPoint','memberCount','period','periodLabel','publishedAt','slotsLeft','tags']
const FORBIDDEN=['roomCode','code','members','memberList','prefs','avoid','contact','contacts','events','votes','decision','applications','applicationList','listingIdSecret']
const noCodeKeys=(value,path='root')=>{
  if(Array.isArray(value)){value.forEach((item,index)=>noCodeKeys(item,path+'['+index+']'));return}
  if(!value||typeof value!=='object')return
  for(const [key,item] of Object.entries(value)){
    assert.equal(FORBIDDEN.includes(key),false,'公开或跨权限响应不应出现字段 '+path+'.'+key)
    noCodeKeys(item,path+'.'+key)
  }
}

export async function roomSquareApi(url){
  const suffix=crypto.randomUUID().replaceAll('-','').slice(0,6)
  const password=crypto.randomUUID()
  const call=(path,token,body,method)=>fetch(url+'/api/'+path,{
    method:method||(body===undefined?'GET':'POST'),
    headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  })
  const register=async name=>{
    const response=await call('auth/register',null,{username:name,password})
    assert.equal(response.status,200,'注册测试账号失败：'+name)
    const data=await response.json()
    return {token:data.token,id:data.id,username:name}
  }
  const createRoom=async(user,{meetAt=future(),meetPoint='一食堂门口',...pref}={})=>{
    const response=await call('rooms',user.token,{prefs:prefs(pref),meetAt,meetPoint})
    assert.equal(response.status,200,'创建测试房间失败')
    return response.json()
  }
  const publish=async(user,code,tags)=>call('rooms/'+code+'/listing',user.token,{tags})
  const square=async query=>{
    const qs=new URLSearchParams(query||{}).toString()
    const response=await call('room-square'+(qs?'?'+qs:''))
    assert.equal(response.status,200,'公开广场应可访问')
    return response.json()
  }
  const notifications=async user=>{
    const response=await call('notifications',user.token)
    assert.equal(response.status,200)
    return response.json()
  }
  const activities=async user=>{
    const response=await call('my-room-activities',user.token)
    assert.equal(response.status,200)
    return response.json()
  }
  const findSquare=async id=>(await square()).items.find(item=>item.id===id)

  // 1. 默认私密、主动发布、受控标签、游客浏览、公开脱敏、筛选排序与房主上限。
  const hostA=await register('广主甲'+suffix),hostB=await register('广主乙'+suffix)
  const guest=await register('游客'+suffix),observer=await register('旁观'+suffix)
  const roomA=await createRoom(hostA,{meetPoint:'一食堂门口',budget:15,taste:'清淡'})
  assert.equal(roomA.listing,null,'新建房间默认私密且没有公开房卡')
  assert.equal((await call('rooms/'+roomA.code+'/listing',null,{tags:['清淡']})).status,401,'未登录不能发布公开招募')
  assert.equal((await publish(hostB,roomA.code,['清淡'])).status,403,'非房主不能发布他人的房间')
  assert.equal((await publish(hostA,roomA.code,[])).status,400,'公开招募至少选择一个受控标签')
  assert.equal((await publish(hostA,roomA.code,['自由文本公帖'])).status,400,'白名单外标签被拒绝')
  assert.equal((await publish(hostA,roomA.code,['清淡','香辣','预算友好','轻松聚餐','尝鲜探索'])).status,400,'标签数量上限生效')
  let baseSquare=await square()
  assert.ok(!baseSquare.items.some(item=>item.meetAt===roomA.meetAt),'未发布房间不能出现在广场')
  const publishedA=await publish(hostA,roomA.code,['清淡','快速解决'])
  assert.equal(publishedA.status,200,'房主可以主动发布公开房卡')
  const listingA=(await publishedA.json()).listing
  assert.match(listingA.id,/^[a-f0-9-]{36}$/,'公开房卡使用独立 UUID')
  assert.equal(listingA.id.includes(roomA.code),false,'公开标识不包含房间码')
  assert.equal(listingA.status,'active')
  const roomAView=await (await call('rooms/'+roomA.code,hostA.token)).json()
  assert.equal(roomAView.listing.id,listingA.id,'房间内显示同一公开房卡状态')
  const publicA=await findSquare(listingA.id)
  assert.ok(publicA,'房主发布后游客可在广场看到房卡')
  assert.deepEqual(Object.keys(publicA).sort(),[...PUBLIC_KEYS].sort(),'公开房卡只返回结构化摘要字段')
  noCodeKeys(baseSquare)
  assert.equal(JSON.stringify(baseSquare).includes('"roomCode"'),false,'公开广场响应不含房间码字段')
  assert.equal(publicA.area,'一食堂');assert.equal(publicA.meetPoint,'一食堂门口');assert.equal(publicA.hostName,hostA.username)
  assert.equal(publicA.memberCount,1);assert.equal(publicA.slotsLeft,4);assert.equal(publicA.budgetMin,15);assert.equal(publicA.budgetMax,15)
  assert.deepEqual(publicA.tags,['清淡','快速解决']);assert.ok(['morning','lunch','afternoon','evening'].includes(publicA.period))

  const roomB=await createRoom(hostB,{meetAt:future(2*HOUR),meetPoint:'东门',budget:20,taste:'香辣'})
  const publishedB=await publish(hostB,roomB.code,['香辣','轻松聚餐'])
  assert.equal(publishedB.status,200)
  const listingB=(await publishedB.json()).listing
  const publicB=await findSquare(listingB.id)
  assert.equal(publicB.area,'东门');assert.equal(publicB.budgetMin,20)
  assert.ok((await square({area:'东门'})).items.some(item=>item.id===listingB.id),'区域筛选命中')
  assert.ok(!(await square({area:'东门'})).items.some(item=>item.id===listingA.id),'区域筛选排除其他区域')
  assert.ok((await square({tag:'香辣'})).items.some(item=>item.id===listingB.id),'结构化标签筛选命中')
  assert.ok(!(await square({tag:'香辣'})).items.some(item=>item.id===listingA.id))
  assert.ok((await square({period:publicB.period})).items.some(item=>item.id===listingB.id),'时段筛选命中')
  assert.equal((await call('room-square?area=火星')).status,400,'非法区域筛选被拒绝')
  assert.equal((await call('room-square?tag=自由文本')).status,400,'非法标签筛选被拒绝')
  assert.equal((await call('room-square?period=midnight')).status,400,'非法时段筛选被拒绝')
  const ordered=(await square()).items.map(item=>item.meetAt)
  assert.deepEqual(ordered,[...ordered].sort((a,b)=>a-b),'公开广场基础排序按约定时间稳定升序')

  const roomA2=await createRoom(hostA,{meetAt:future(4*HOUR),meetPoint:'二食堂门口'})
  const roomA3=await createRoom(hostA,{meetAt:future(5*HOUR),meetPoint:'杏坛广场'})
  assert.equal((await publish(hostA,roomA2.code,['预算友好'])).status,200,'房主第二个公开房间可发布')
  assert.equal((await publish(hostA,roomA3.code,['尝鲜探索'])).status,409,'同一房主最多同时公开招募 2 个房间')
  assert.equal((await call('rooms/'+roomA2.code+'/listing/withdraw',hostA.token,{})).status,200,'房主可撤回公开招募')
  assert.equal(await findSquare((await (await call('rooms/'+roomA2.code,hostA.token)).json()).listing.id),undefined,'撤回后房卡立即从广场消失')
  assert.equal((await publish(hostA,roomA3.code,['尝鲜探索'])).status,200,'撤回释放公开名额后可发布第三个房间')

  // 2. 申请、房主审批/婉拒、保密边界、移除、计划与结束提醒。
  assert.equal((await call('room-listings/'+listingA.id+'/apply',null,{prefs:prefs()})).status,401,'游客申请必须登录')
  assert.equal((await call('my-room-activities',null)).status,401,'游客不能查看我的约饭')
  assert.equal((await call('room-reports',guest.token)).status,403,'普通用户不能查看举报队列')
  const directMember=await register('直加'+suffix)
  const joinedDirect=await call('rooms/'+roomA.code+'/join',directMember.token,{prefs:prefs({budget:10,mins:8,taste:'咸香'})})
  assert.equal(joinedDirect.status,200,'一期私密房间码直接加入继续可用')
  const applicant1=await register('申一'+suffix),applicant2=await register('申二'+suffix)
  assert.equal((await call('room-listings/'+listingA.id+'/apply',applicant1.token,{prefs:prefs({budget:7})})).status,400,'申请偏好仍受控校验')
  const applied1=await call('room-listings/'+listingA.id+'/apply',applicant1.token,{prefs:prefs({budget:12,taste:'清淡',avoid:['辣椒']})})
  assert.equal(applied1.status,200,'登录用户可提交受控申请')
  const application1=(await applied1.json()).application
  assert.equal(application1.status,'pending');assert.equal(application1.roomCode,undefined,'待审申请响应不返回房间码')
  assert.equal((await call('room-listings/'+listingA.id+'/apply',applicant1.token,{prefs:prefs()})).status,409,'每人每房间只能有一份有效待审申请')
  assert.equal((await call('rooms/'+roomA.code,applicant1.token)).status,403,'待审用户不能读取房间详情')
  let hostNotices=(await notifications(hostA)).items
  const newApplicantNotice=hostNotices.find(item=>item.targetType==='square'&&item.state==='application'&&item.reason.includes(applicant1.username))
  assert.ok(newApplicantNotice,'房主收到新申请应用内提醒')
  assert.ok(!JSON.stringify(newApplicantNotice).includes(roomA.code),'申请提醒不泄漏房间码')
  assert.ok(!/预算|忌口|辣椒|清淡/.test(newApplicantNotice.reason),'申请提醒不含偏好明细')

  const hostAppsResponse=await call('rooms/'+roomA.code+'/applications',hostA.token)
  assert.equal(hostAppsResponse.status,200)
  const hostApps=await hostAppsResponse.json()
  const listedApplication=hostApps.items.find(item=>item.id===application1.id)
  assert.equal(listedApplication.username,applicant1.username);assert.equal(listedApplication.prefs.budget,12);assert.deepEqual(listedApplication.prefs.avoid,['辣椒'])
  assert.equal((await call('rooms/'+roomA.code+'/applications',directMember.token)).status,403,'普通成员不能查看申请列表')
  assert.equal((await call('rooms/'+roomA.code+'/applications',applicant1.token)).status,403,'申请人不能查看申请列表')

  assert.equal((await call('rooms/'+roomA.code+'/applications/'+application1.id+'/approve',directMember.token,{})).status,403,'非房主不能审批')
  assert.equal((await call('rooms/'+roomA.code+'/applications/'+application1.id+'/reject',hostA.token,{})).status,200,'房主可以婉拒申请')
  assert.equal((await call('rooms/'+roomA.code+'/applications/'+application1.id+'/reject',hostA.token,{})).status,409,'已处理申请不能重复审批')
  assert.equal((await call('rooms/'+roomA.code,applicant1.token)).status,403,'被婉拒用户不能读取房间')
  assert.equal((await call('room-listings/'+listingA.id+'/apply',applicant1.token,{prefs:prefs()})).status,409,'被婉拒后不能绕过重复申请')
  let applicant1Acts=await activities(applicant1)
  assert.equal(applicant1Acts.applications.find(item=>item.id===application1.id).status,'rejected')
  assert.equal(applicant1Acts.applications.find(item=>item.id===application1.id).roomCode,undefined)
  assert.ok((await notifications(applicant1)).items.some(item=>item.targetType==='square'&&item.state==='rejected'),'申请人收到婉拒应用内提醒')

  const applied2=await call('room-listings/'+listingA.id+'/apply',applicant2.token,{prefs:prefs({budget:20,mins:10,taste:'咸香'})})
  assert.equal(applied2.status,200);const application2=(await applied2.json()).application
  const approved2=await call('rooms/'+roomA.code+'/applications/'+application2.id+'/approve',hostA.token,{})
  assert.equal(approved2.status,200,'房主通过申请')
  const approvedBody=await approved2.json();assert.equal(approvedBody.status,'approved');assert.equal(approvedBody.full,false)
  const roomAGuest=await call('rooms/'+roomA.code,applicant2.token)
  assert.equal(roomAGuest.status,200,'只有通过后才正式成为成员并可读取房间')
  let roomAData=await roomAGuest.json()
  assert.ok(roomAData.members.some(member=>member.id===applicant2.id));assert.equal(roomAData.events.at(-1).type,'join');assert.equal(roomAData.events.at(-1).text,applicant2.username+' 加入了房间')
  assert.equal((await call('rooms/'+roomA.code+'/vote',applicant2.token,{place:'west',vote:'想去'})).status,200,'通过后可进入一期投票链路')
  let applicant2Acts=await activities(applicant2)
  const approvedAct=applicant2Acts.applications.find(item=>item.id===application2.id)
  assert.equal(approvedAct.status,'approved');assert.equal(approvedAct.roomActive,true);assert.equal(approvedAct.roomCode,roomA.code,'仅有效成员在本人“我的约饭”中看到房间码')
  assert.ok((await notifications(applicant2)).items.some(item=>item.targetType==='square'&&item.state==='approved'),'申请人收到通过应用内提醒')

  assert.equal((await call('rooms/'+roomA.code+'/members/'+hostA.id+'/remove',hostA.token,{})).status,400,'房主不能移出自己')
  assert.equal((await call('rooms/'+roomA.code+'/members/'+directMember.id+'/remove',observer.token,{})).status,403,'非房主不能移出成员')
  const removedDirect=await call('rooms/'+roomA.code+'/members/'+directMember.id+'/remove',hostA.token,{})
  assert.equal(removedDirect.status,200,'房主可在拍板前移出普通成员')
  assert.equal((await call('rooms/'+roomA.code,directMember.token)).status,403,'被移出成员立即不能读取房间')
  assert.equal((await call('rooms/'+roomA.code+'/join',directMember.token,{prefs:prefs()})).status,403,'被移出成员不能凭已知房间码重新直接加入')
  roomAData=await (await call('rooms/'+roomA.code,hostA.token)).json()
  assert.equal(roomAData.members.length,2);assert.equal(roomAData.events.at(-1).type,'remove');assert.ok(roomAData.events.at(-1).text.includes(directMember.username))
  assert.equal(Object.hasOwn(roomAData,'removedMembers'),false,'房间成员视图不暴露内部禁止再加入名单')
  assert.ok((await notifications(directMember)).items.some(item=>item.state==='removed'&&item.reason.includes('移出')),'被移出成员收到应用内提醒')

  const nextMeetAt=Math.ceil((Date.now()+3*HOUR)/60000)*60000
  const planned=await call('rooms/'+roomA.code+'/plan',hostA.token,{meetAt:nextMeetAt,meetPoint:'东门'})
  assert.equal(planned.status,200);const plannedRoom=await planned.json();assert.equal(plannedRoom.listing.area,'东门')
  const publicAAfterPlan=await findSquare(listingA.id)
  assert.equal(publicAAfterPlan.meetAt,nextMeetAt);assert.equal(publicAAfterPlan.meetPoint,'东门');assert.equal(publicAAfterPlan.area,'东门')
  assert.equal(publicAAfterPlan.budgetMin,15);assert.equal(publicAAfterPlan.budgetMax,20,'公开预算范围随当前成员偏好实时更新')
  const memberPlanNotice=(await notifications(applicant2)).items.find(item=>item.targetType==='room'&&item.state==='plan')
  assert.ok(memberPlanNotice,'房间时间/集合点变化提醒其他成员')
  assert.equal(memberPlanNotice.targetId,roomA.code);assert.ok(!/预算|忌口|辣椒|微信号|QQ/.test(memberPlanNotice.reason))
  assert.ok(!(await notifications(hostA)).items.some(item=>item.targetType==='room'&&item.state==='plan'),'房主不提醒自己的计划修改')
  assert.ok(!(await notifications(directMember)).items.some(item=>item.state==='plan'),'已移出成员不再收到房间计划提醒')

  const endedA=await call('rooms/'+roomA.code+'/leave',hostA.token,{})
  assert.equal(endedA.status,200)
  assert.equal(await findSquare(listingA.id),undefined,'房主结束房间后公开卡片立即下架')
  const endedNotice=(await notifications(applicant2)).items.find(item=>item.targetType==='room'&&item.state==='ended')
  assert.ok(endedNotice,'房主结束房间提醒其余成员');assert.ok(!/预算|忌口|微信号|QQ/.test(endedNotice.reason))
  applicant2Acts=await activities(applicant2)
  assert.equal(applicant2Acts.applications.find(item=>item.id===application2.id).status,'closed')
  assert.equal(applicant2Acts.applications.find(item=>item.id===application2.id).roomActive,false)
  assert.equal(applicant2Acts.applications.find(item=>item.id===application2.id).roomCode,undefined)
  const hostedA=applicant2Acts.hosted.length===0?(await activities(hostA)).hosted.find(item=>item.id===listingA.id):null
  assert.equal(hostedA.status,'closed','房主历史保留已结束公开房卡')

  // 3. 撤回与重提、每账号最多 3 份待处理申请、停止招募自动结束待审。
  const limitHost1=await register('限主一'+suffix),limitHost2=await register('限主二'+suffix),limiter=await register('限申'+suffix)
  const limitRooms=[],limitListings=[]
  for(let i=0;i<4;i++){
    const owner=i<2?limitHost1:limitHost2
    const room=await createRoom(owner,{meetAt:future((2+i)*HOUR),meetPoint:i%2?'校车站':'图书馆南侧'})
    const pub=await publish(owner,room.code,[i%2?'课后小聚':'预算友好'])
    assert.equal(pub.status,200)
    limitRooms.push(room);limitListings.push((await pub.json()).listing)
  }
  const appliedIds=[]
  for(let i=0;i<3;i++){
    const response=await call('room-listings/'+limitListings[i].id+'/apply',limiter.token,{prefs:prefs({budget:[12,15,20][i]})})
    assert.equal(response.status,200,'前三份待处理申请允许')
    appliedIds.push((await response.json()).application.id)
  }
  assert.equal((await call('room-listings/'+limitListings[3].id+'/apply',limiter.token,{prefs:prefs()})).status,409,'第 4 份待处理申请触发每账号上限')
  assert.equal((await call('room-applications/'+appliedIds[1]+'/withdraw',observer.token,{})).status,403,'不能撤回他人申请')
  assert.equal((await call('room-applications/'+appliedIds[1]+'/withdraw',limiter.token,{})).status,200,'申请人可撤回待处理申请')
  assert.equal((await call('rooms/'+limitRooms[1].code,limiter.token)).status,403,'撤回后仍不能读取房间')
  assert.equal((await call('room-listings/'+limitListings[1].id+'/apply',limiter.token,{prefs:prefs({budget:20})})).status,200,'撤回后可在限额内重新提交')
  assert.ok((await notifications(limitHost1)).items.some(item=>item.state==='application'&&item.reason.includes(limiter.username)),'重提后房主再次收到新申请提醒')
  const stop=await call('rooms/'+limitRooms[1].code+'/listing/withdraw',limitHost1.token,{})
  assert.equal(stop.status,200,'房主停止招募并撤回公开')
  assert.equal(await findSquare(limitListings[1].id),undefined)
  let limiterActs=await activities(limiter)
  const stoppedAct=limiterActs.applications.find(item=>item.id===appliedIds[1])
  assert.equal(stoppedAct.status,'closed');assert.equal(stoppedAct.resolution,'withdrawn');assert.equal(stoppedAct.roomCode,undefined)
  assert.ok((await notifications(limiter)).items.some(item=>item.state==='unpublished'&&item.reason.includes('停止招募')),'停止招募向待审申请人给出最终状态提醒')
  const republished=await publish(limitHost1,limitRooms[1].code,['预算友好','清淡'])
  assert.equal(republished.status,200,'未被管理员下架的房主撤回后可重新发布')
  assert.equal((await republished.json()).listing.id,limitListings[1].id,'重新发布沿用同一公开房卡标识')
  assert.equal(stoppedAct.status,'closed','重新发布不会复活已结束的历史申请')

  // 4. 两人并发争最后一个余位、满员自动下架、退出恢复余位、移出与拍板。
  const fillHost=await register('满主'+suffix),fillMembers=[await register('满甲'+suffix),await register('满乙'+suffix),await register('满丙'+suffix)]
  const fillRoom=await createRoom(fillHost,{meetAt:future(6*HOUR),meetPoint:'二食堂门口',budget:15})
  for(const member of fillMembers)assert.equal((await call('rooms/'+fillRoom.code+'/join',member.token,{prefs:prefs({budget:15,taste:'香辣'})})).status,200)
  const fillPub=await publish(fillHost,fillRoom.code,['香辣','轻松聚餐'])
  assert.equal(fillPub.status,200);const fillListing=(await fillPub.json()).listing
  assert.equal((await findSquare(fillListing.id)).slotsLeft,1,'4 人房间公开显示 1 个余位')
  const racers=[await register('竞一'+suffix),await register('竞二'+suffix)]
  const raceApps=[]
  for(const user of racers){
    const response=await call('room-listings/'+fillListing.id+'/apply',user.token,{prefs:prefs({budget:15,taste:'香辣'})})
    assert.equal(response.status,200);raceApps.push((await response.json()).application.id)
  }
  const raceResponses=await Promise.all(raceApps.map(id=>call('rooms/'+fillRoom.code+'/applications/'+id+'/approve',fillHost.token,{})))
  assert.deepEqual(raceResponses.map(r=>r.status).sort((a,b)=>a-b),[200,409],'并发争最后余位只能一人成功，另一人得到明确冲突')
  const winnerIndex=raceResponses.findIndex(r=>r.status===200),loserIndex=1-winnerIndex
  const winner=racers[winnerIndex],loser=racers[loserIndex],loserAppId=raceApps[loserIndex]
  assert.equal((await call('rooms/'+fillRoom.code,winner.token)).status,200)
  assert.equal((await call('rooms/'+fillRoom.code,loser.token)).status,403,'争位失败者不能进入房间')
  assert.equal(await findSquare(fillListing.id),undefined,'满员后公开房卡立即从广场消失')
  const loserAct=(await activities(loser)).applications.find(item=>item.id===loserAppId)
  assert.equal(loserAct.status,'full');assert.equal(loserAct.roomCode,undefined)
  assert.ok((await notifications(loser)).items.some(item=>item.state==='full'&&item.reason.includes('满员')),'满员后待审申请人收到最终状态提醒')
  assert.equal((await (await call('rooms/'+fillRoom.code+'/applications',fillHost.token)).json()).pendingCount,0)

  const leaving=fillMembers[0]
  assert.equal((await call('rooms/'+fillRoom.code+'/leave',leaving.token,{})).status,200)
  const reopened=await findSquare(fillListing.id)
  assert.ok(reopened,'普通成员退出后仍有招募意愿且未满员时房卡恢复可见')
  assert.equal(reopened.memberCount,4);assert.equal(reopened.slotsLeft,1)
  const removedMember=fillMembers[1]
  assert.equal((await call('rooms/'+fillRoom.code+'/members/'+removedMember.id+'/remove',fillHost.token,{})).status,200)
  assert.equal((await findSquare(fillListing.id)).slotsLeft,2)
  assert.equal((await call('rooms/'+fillRoom.code,removedMember.token)).status,403)
  const extraApplicant=await register('补位'+suffix)
  const extraApply=await call('room-listings/'+fillListing.id+'/apply',extraApplicant.token,{prefs:prefs({budget:15,taste:'香辣'})})
  assert.equal(extraApply.status,200);const extraAppId=(await extraApply.json()).application.id
  assert.equal((await call('rooms/'+fillRoom.code+'/applications/'+extraAppId+'/approve',fillHost.token,{})).status,200)
  assert.equal((await call('rooms/'+fillRoom.code+'/members/'+extraApplicant.id+'/remove',fillHost.token,{})).status,200)
  const beforeBlockedRejoin=await (await call('rooms/'+fillRoom.code,fillHost.token)).json()
  assert.equal((await call('rooms/'+fillRoom.code+'/join',extraApplicant.token,{prefs:prefs({budget:15,taste:'香辣'})})).status,403,'审批入房后被移出者再次凭房间码 join 必须拒绝')
  const afterBlockedRejoin=await (await call('rooms/'+fillRoom.code,fillHost.token)).json()
  assert.equal(afterBlockedRejoin.members.length,beforeBlockedRejoin.members.length,'被移出者重试 join 不改变成员人数')
  assert.ok(!afterBlockedRejoin.members.some(member=>member.id===extraApplicant.id))
  assert.equal(Object.hasOwn(afterBlockedRejoin,'removedMembers'),false,'移出名单只保存在后端房间 payload，不随房间响应下发')
  const extraAct=(await activities(extraApplicant)).applications.find(item=>item.id===extraAppId)
  assert.equal(extraAct.status,'removed');assert.equal(extraAct.roomCode,undefined)
  assert.ok((await notifications(extraApplicant)).items.some(item=>item.state==='removed'))

  const pendingBeforeDecide=await register('待拍'+suffix)
  const pendingDecideRes=await call('room-listings/'+fillListing.id+'/apply',pendingBeforeDecide.token,{prefs:prefs({budget:15,taste:'香辣'})})
  assert.equal(pendingDecideRes.status,200);const pendingDecideId=(await pendingDecideRes.json()).application.id
  const beforeDecision=await (await call('rooms/'+fillRoom.code,fillHost.token)).json()
  const picks=beforeDecision.members.map(member=>({userId:member.id,dish:'chicken'}))
  assert.equal((await call('rooms/'+fillRoom.code+'/decide',fillHost.token,{place:'west',picks})).status,200,'房主可以使用一期拍板链路')
  assert.equal(await findSquare(fillListing.id),undefined,'拍板后公开房卡自动下架')
  const pendingDecideAct=(await activities(pendingBeforeDecide)).applications.find(item=>item.id===pendingDecideId)
  assert.equal(pendingDecideAct.status,'closed');assert.equal(pendingDecideAct.resolution,'decided');assert.equal(pendingDecideAct.roomCode,undefined)
  assert.equal((await call('rooms/'+fillRoom.code+'/members/'+fillMembers[2].id+'/remove',fillHost.token,{})).status,409,'已拍板后不允许移出成员')
  assert.equal((await call('rooms/'+fillRoom.code,fillMembers[2].token)).status,200,'拍板后成员仍可查看结果卡')

  // 5. 房间过期：未处理申请与公开卡自动结束；历史保留在“我的约饭”。
  const expiryHost=await register('期主'+suffix),expiryApproved=await register('期过'+suffix),expiryPending=await register('期待'+suffix)
  const expiryRoom=await createRoom(expiryHost,{meetAt:future(7*HOUR),meetPoint:'后街入口'})
  const expiryPub=await publish(expiryHost,expiryRoom.code,['食堂拼饭'])
  assert.equal(expiryPub.status,200);const expiryListing=(await expiryPub.json()).listing
  const expApplyA=await call('room-listings/'+expiryListing.id+'/apply',expiryApproved.token,{prefs:prefs()})
  assert.equal(expApplyA.status,200);const expAppA=(await expApplyA.json()).application.id
  assert.equal((await call('rooms/'+expiryRoom.code+'/applications/'+expAppA+'/approve',expiryHost.token,{})).status,200)
  const expApplyP=await call('room-listings/'+expiryListing.id+'/apply',expiryPending.token,{prefs:prefs()})
  assert.equal(expApplyP.status,200);const expAppP=(await expApplyP.json()).application.id
  if(process.env.DB_URL&&process.env.DB_PASSWORD){
    const match=/jdbc:mysql:\/\/([^:/?]+):(\d+)\/([^?]+)/.exec(process.env.DB_URL)
    assert.ok(match,'测试应连接临时 MySQL 库以验证过期状态')
    const sql=query=>{
      const result=spawnSync(process.platform==='win32'?'mysql.exe':'mysql',[
        '--no-defaults','-umeal','-h',match[1],'-P',match[2],'--batch','--skip-column-names',match[3],'-e',query
      ],{env:{...process.env,MYSQL_PWD:process.env.DB_PASSWORD},encoding:'utf8'})
      assert.equal(result.status,0,'临时库 SQL 执行失败：'+(result.stderr||''))
      return result.stdout.trim()
    }
    sql("UPDATE rooms SET expires=1 WHERE code='"+expiryRoom.code+"'")
    assert.equal(await findSquare(expiryListing.id),undefined,'过期房间立即从广场过滤')
    const expPendingAct=(await activities(expiryPending)).applications.find(item=>item.id===expAppP)
    assert.equal(expPendingAct.status,'expired');assert.equal(expPendingAct.roomCode,undefined)
    assert.ok((await notifications(expiryPending)).items.some(item=>item.state==='expired'&&item.reason.includes('过期')),'过期后待审申请人收到最终状态提醒')
    const expApprovedAct=(await activities(expiryApproved)).applications.find(item=>item.id===expAppA)
    assert.equal(expApprovedAct.roomActive,false);assert.equal(expApprovedAct.roomCode,undefined)
    const expHostAct=(await activities(expiryHost)).hosted.find(item=>item.id===expiryListing.id)
    assert.equal(expHostAct.status,'expired','房主历史显示公开房间已过期')
    await notifications(expiryHost)
    assert.equal(sql("SELECT status FROM room_listings WHERE id='"+expiryListing.id+"'"),'expired','房间删除后公开卡历史行仍保留过期状态')
  }

  // 5.5 公开申请与房间码直邀交错：先直邀成为成员后再点通过，不得重复追加成员。
  const edgeHost=await register('交主'+suffix),edgeApplicant=await register('交申'+suffix)
  const edgeRoom=await createRoom(edgeHost,{meetAt:future(8*HOUR),meetPoint:'后街入口',budget:15})
  const edgePub=await publish(edgeHost,edgeRoom.code,['轻松聚餐'])
  assert.equal(edgePub.status,200);const edgeListing=(await edgePub.json()).listing
  const edgeApply=await call('room-listings/'+edgeListing.id+'/apply',edgeApplicant.token,{prefs:prefs({budget:12,taste:'清淡'})})
  assert.equal(edgeApply.status,200);const edgeAppId=(await edgeApply.json()).application.id
  assert.equal((await call('rooms/'+edgeRoom.code+'/join',edgeApplicant.token,{prefs:prefs({budget:12,taste:'清淡'})})).status,200,'申请人可在申请待审期间通过私密房间码直接加入')
  let edgeRoomData=await (await call('rooms/'+edgeRoom.code,edgeHost.token)).json()
  assert.equal(edgeRoomData.members.length,2);assert.equal(new Set(edgeRoomData.members.map(member=>member.id)).size,2,'直邀后成员 uid 仍唯一')
  let edgeAct=(await activities(edgeApplicant)).applications.find(item=>item.id===edgeAppId)
  assert.equal(edgeAct.status,'approved');assert.equal(edgeAct.resolution,'direct_join');assert.equal(edgeAct.roomActive,true)
  const idempotentApprove=await call('rooms/'+edgeRoom.code+'/applications/'+edgeAppId+'/approve',edgeHost.token,{})
  assert.equal(idempotentApprove.status,200,'已是成员时再次点击通过返回幂等成功')
  assert.equal((await idempotentApprove.json()).alreadyMember,true)
  edgeRoomData=await (await call('rooms/'+edgeRoom.code,edgeHost.token)).json()
  assert.equal(edgeRoomData.members.length,2,'幂等审批不重复追加成员')
  assert.equal(new Set(edgeRoomData.members.map(member=>member.id)).size,2,'审批后成员 uid 仍唯一')
  const edgeCard=await findSquare(edgeListing.id)
  assert.equal(edgeCard.memberCount,edgeRoomData.members.length,'公开房卡人数与真实成员数一致')
  assert.equal(edgeCard.budgetMin,12);assert.equal(edgeCard.budgetMax,15)

  // 6. 举报、重复限制、管理员驳回/下架、下架后禁止重新发布。
  const reportHost=await register('报主'+suffix),reporter1=await register('举一'+suffix),reporter2=await register('举二'+suffix),reportApplicant=await register('报申'+suffix)
  const reportRoom=await createRoom(reportHost,{meetAt:future(8*HOUR),meetPoint:'杏坛广场'})
  const reportPub=await publish(reportHost,reportRoom.code,['尝鲜探索'])
  assert.equal(reportPub.status,200);const reportListing=(await reportPub.json()).listing
  const repApply=await call('room-listings/'+reportListing.id+'/apply',reportApplicant.token,{prefs:prefs()})
  assert.equal(repApply.status,200);const repAppId=(await repApply.json()).application.id
  assert.equal((await call('room-listings/'+reportListing.id+'/report',null,{reasonCode:'fake'})).status,401,'游客不能举报')
  assert.equal((await call('room-listings/'+reportListing.id+'/report',reporter1.token,{reasonCode:'自由辱骂'})).status,400,'举报理由必须来自受控白名单')
  assert.equal((await call('room-listings/'+reportListing.id+'/report',reporter1.token,{reasonCode:'fake'})).status,200,'登录用户可举报公开房卡')
  assert.equal((await call('room-listings/'+reportListing.id+'/report',reporter1.token,{reasonCode:'spam'})).status,409,'同一用户不能重复刷举报')
  assert.equal((await call('room-listings/'+reportListing.id+'/report',reporter2.token,{reasonCode:'spam'})).status,200)
  assert.equal((await call('room-reports',hostA.token)).status,403,'普通账号不能查看管理员举报队列')
  const adminLogin=await call('auth/login',null,{username:process.env.ADMIN_USERNAME,password:process.env.ADMIN_PASSWORD})
  assert.equal(adminLogin.status,200,'测试环境管理员可登录')
  const adminToken=(await adminLogin.json()).token
  const reportsRes=await call('room-reports',adminToken)
  assert.equal(reportsRes.status,200);const reportsBody=await reportsRes.json()
  const reportRows=reportsBody.items.filter(item=>item.listingId===reportListing.id)
  assert.equal(reportRows.length,2);assert.equal(reportRows[0].listing.roomCode,undefined,'管理员列表也不暴露房间码')
  assert.equal(reportRows[0].reportCount,2)
  const dismissTarget=reportRows.find(item=>item.reasonCode==='fake'),takeDownTarget=reportRows.find(item=>item.reasonCode==='spam')
  assert.equal((await call('room-reports/'+dismissTarget.id+'/dismiss',hostA.token,{})).status,403,'非管理员不能处置举报')
  assert.equal((await call('room-reports/'+dismissTarget.id+'/dismiss',adminToken,{})).status,200,'管理员可驳回单条举报')
  assert.ok(await findSquare(reportListing.id),'驳回举报后房卡仍可公开')
  assert.equal((await call('room-reports/'+takeDownTarget.id+'/take-down',adminToken,{})).status,200,'管理员可下架公开房卡')
  assert.equal(await findSquare(reportListing.id),undefined,'下架后广场立即不可见')
  assert.equal((await publish(reportHost,reportRoom.code,['尝鲜探索'])).status,403,'被管理员下架后房主不能立即重新发布同一房间')
  const cloneBlockedRoom=await createRoom(reportHost,{meetAt:future(9*HOUR),meetPoint:'杏坛广场'})
  assert.equal((await publish(reportHost,cloneBlockedRoom.code,['尝鲜探索'])).status,403,'被下架后不能换新房间立即重发相同区域与标签的内容')
  const blockedApp=(await activities(reportApplicant)).applications.find(item=>item.id===repAppId)
  assert.equal(blockedApp.status,'closed');assert.equal(blockedApp.resolution,'blocked');assert.equal(blockedApp.roomCode,undefined)
  assert.ok((await notifications(reportApplicant)).items.some(item=>item.state==='unpublished'&&item.reason.includes('下架')),'下架后未处理申请人收到最终状态提醒')
  assert.ok((await notifications(reportHost)).items.some(item=>item.targetType==='square'&&item.state==='unpublished'&&item.reason.includes('管理员下架')),'房主收到应用内下架提醒')
  const blockedHostCard=(await activities(reportHost)).hosted.find(item=>item.id===reportListing.id)
  assert.equal(blockedHostCard.status,'blocked')
  assert.equal((await call('room-reports/'+takeDownTarget.id+'/take-down',adminToken,{})).status,409,'已处理举报不能重复处置')
  const afterReports=(await (await call('room-reports',adminToken)).json()).items.filter(item=>item.listingId===reportListing.id)
  assert.ok(afterReports.every(item=>item.status!=='pending'),'管理员下架后同一房卡其他待处理举报一并结案')

  // 7. 公开列表游标分页：默认 20、最大 50、跨页稳定无重复，筛选后仍可连续翻页。
  const pagedListings=[]
  for(let hi=0;hi<13;hi++){
    const owner=await register('页主'+hi+'_'+suffix)
    for(let k=0;k<2;k++){
      const idx=hi*2+k
      const room=await createRoom(owner,{meetAt:future(4*HOUR+idx*60_000),meetPoint:'东门'})
      const res=await publish(owner,room.code,['课后小聚'])
      assert.equal(res.status,200,'分页样本发布成功')
      pagedListings.push((await res.json()).listing.id)
    }
  }
  const firstDefault=await call('room-square?tag=课后小聚&area=东门')
  assert.equal(firstDefault.status,200)
  const pageDefault=await firstDefault.json()
  assert.equal(pageDefault.limit,20);assert.equal(pageDefault.items.length,20);assert.equal(pageDefault.hasMore,true);assert.ok(pageDefault.nextCursor,'默认第一页应返回游标')
  const allPaged=[],seenPaged=new Set();let cursor=pageDefault.nextCursor,pageCount=1
  for(const item of pageDefault.items){allPaged.push(item);seenPaged.add(item.id)}
  while(cursor){
    const res=await call('room-square?tag='+encodeURIComponent('课后小聚')+'&area='+encodeURIComponent('东门')+'&limit=7&cursor='+encodeURIComponent(cursor))
    assert.equal(res.status,200,'分页后续页可读取')
    const page=await res.json();assert.ok(page.items.length<=7);pageCount++
    for(const item of page.items){assert.equal(seenPaged.has(item.id),false,'跨页不得重复房卡');seenPaged.add(item.id);allPaged.push(item)}
    const times=page.items.map(item=>item.meetAt);assert.deepEqual(times,[...times].sort((a,b)=>a-b),'单页内保持约定时间升序')
    if(page.hasMore)assert.ok(page.nextCursor,'hasMore=true 时必须有 nextCursor');else assert.equal(page.nextCursor,null,'到底时 nextCursor 为空')
    cursor=page.hasMore?page.nextCursor:null
  }
  assert.equal(allPaged.length,26,'从默认第一页续读游标应取回全部 26 张符合筛选的房卡')
  assert.equal(new Set(allPaged.map(item=>item.id)).size,26,'跨页总数与唯一数一致')
  assert.deepEqual(allPaged.map(item=>item.meetAt),[...allPaged].sort((a,b)=>a-b).map(item=>item.meetAt),'跨页整体保持约定时间稳定排序')
  assert.equal(pageCount,2,'默认 20 条后的第二页取回剩余 6 条并到底')
  const smallSeen=new Set(),smallIds=[];let smallCursor=null,smallPages=0
  do{
    const res=await call('room-square?limit=7&tag='+encodeURIComponent('课后小聚')+'&area='+encodeURIComponent('东门')+(smallCursor?'&cursor='+encodeURIComponent(smallCursor):''))
    assert.equal(res.status,200);const page=await res.json();smallPages++
    for(const item of page.items){assert.equal(smallSeen.has(item.id),false,'小页大小跨页不得重复');smallSeen.add(item.id);smallIds.push(item.id)}
    smallCursor=page.hasMore?page.nextCursor:null
  }while(smallCursor)
  assert.equal(smallIds.length,26);assert.equal(smallPages,4,'limit=7 时以多页游标遍历 26 条并在末页到底')
  const maxPage=await call('room-square?limit=50&tag='+encodeURIComponent('课后小聚')+'&area='+encodeURIComponent('东门'))
  const maxBody=await maxPage.json();assert.equal(maxBody.limit,50);assert.equal(maxBody.items.length,26);assert.equal(maxBody.hasMore,false);assert.equal(maxBody.nextCursor,null)
  assert.equal((await call('room-square?limit=0')).status,400,'limit 过低被拒绝')
  assert.equal((await call('room-square?limit=51')).status,400,'limit 超过 50 被拒绝')
  assert.equal((await call('room-square?cursor=not-a-cursor')).status,400,'非法游标被拒绝')
  assert.equal((await call('room-square?tag='+encodeURIComponent('课后小聚')+'&area='+encodeURIComponent('东门'))).status,200)

  console.log('公开约饭广场 API：默认私密、公开脱敏与筛选、受控申请审批、并发争位、退出恢复、移出、自动下架、提醒、过期与举报处置通过')
}

