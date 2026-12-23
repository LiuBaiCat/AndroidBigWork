import {validRoomCode} from './rooms.js'
export const GUEST_STORAGE_KEY='meal.guest.alerts.v1'
export const CHANNEL_NOTICE='当前仅提供应用内或前台刷新可见提醒，不是系统锁屏推送或后台实时推送。'
export const DEMO_NOTICE='营业变化由临时演示/模拟营业变化与用户现场反馈触发，不代表真实营业时段通知。'

export const subscriptionKey=(type,id)=>type+':'+id
export const validTarget=(type,id)=>type==='room'?validRoomCode(String(id||'')):['place','dish'].includes(type)&&typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id)

export function normalizeSubscriptions(rows,resolvePlace){
  const seen=new Set(),out=[]
  for(const row of Array.isArray(rows)?rows:[]){
    const targetType=String(row?.targetType||''),targetId=String(row?.targetId||'')
    if(!validTarget(targetType,targetId))continue
    const key=subscriptionKey(targetType,targetId)
    if(seen.has(key))continue
    const place=targetType==='place'?targetId:targetType==='room'?'room:'+targetId:String(row.place||resolvePlace?.(targetType,targetId)||'')
    if(!place)continue
    const created=Number(row.created)
    seen.add(key)
    out.push({targetType,targetId,place,created:Number.isFinite(created)?created:0,local:!!row.local})
  }
  return out
}

export function normalizeNotifications(rows){
  const seen=new Set(),out=[]
  for(const row of Array.isArray(rows)?rows:[]){
    const id=Number(row?.id),eventId=Number(row?.eventId),created=Number(row?.created)
    const place=String(row?.place||''),targetType=String(row?.targetType||''),targetId=String(row?.targetId||'')
    if(!Number.isFinite(id)||id<=0||!place)continue
    const identity=targetType&&targetId?targetType+':'+targetId:place
    const key=Number.isFinite(eventId)&&eventId>0?'event:'+identity+':'+eventId+':'+place:'id:'+id
    if(seen.has(key))continue
    seen.add(key)
    const readAt=row.readAt==null?null:Number(row.readAt)
    out.push({...row,id,eventId:Number.isFinite(eventId)?eventId:0,created:Number.isFinite(created)?created:0,read:!!row.read||Number.isFinite(readAt),readAt:Number.isFinite(readAt)?readAt:null})
  }
  return out
}

export function notificationSummary(rows){
  const items=Array.isArray(rows)?rows:[]
  return {total:items.length,unread:items.filter(row=>!row.read&&row.readAt==null).length,latest:items.reduce((max,row)=>Math.max(max,Number(row.created)||0),0)}
}

export function demoStateLabel(state){return state==='open'?'模拟恢复营业':'模拟结束营业'}
export function demoNextState(state){return state==='open'?'closed':'open'}

export function alertErrorMessage(error){
  if(error&&/[\u4e00-\u9fff]/.test(error.message||''))return error.message
  return error?.status===401?'登录已过期，请重新登录':'提醒服务暂时不可用，请检查网络后重试'
}

export function createAlerts({origin,auth,request,resolvePlace,storage}){
  const localStore=storage??(()=>{try{return globalThis.localStorage}catch{return null}})()
  let owner='',subscriptions=[],notifications=[],unreadCount=0,status='idle',error='',notice=CHANNEL_NOTICE+' '+DEMO_NOTICE,channel='应用内前台提醒'
  let seq=0
  const pending=new Set()

  const snapshot=()=>({status,error,subscriptions:[...subscriptions],notifications:[...notifications],unreadCount,notice,channel,offlineGuest:!origin&&!auth.signedIn,onlineGuest:!!origin&&!auth.signedIn})
  const has=(type,id)=>subscriptions.some(row=>row.targetType===type&&row.targetId===id)
  const keyBusy=key=>pending.has(key)
  function readGuest(){
    try{return JSON.parse(localStore?.getItem(GUEST_STORAGE_KEY)||'[]')}catch{return []}
  }
  function saveGuest(){
    try{localStore?.setItem(GUEST_STORAGE_KEY,JSON.stringify(subscriptions))}catch{}
  }
  function loadGuest(){
    subscriptions=normalizeSubscriptions(readGuest(),resolvePlace)
    notifications=[];unreadCount=0;error='';status='guest'
  }
  function clearAccount(){
    owner='';subscriptions=[];notifications=[];unreadCount=0;error='';status='idle';seq++
  }
  async function refresh(options={}){
    if(!origin){loadGuest();return snapshot()}
    if(!auth.signedIn){clearAccount();status='guest-online';return snapshot()}
    const user=auth.user,ownerId=String(user.id)
    if(owner!==ownerId){owner=ownerId;subscriptions=[];notifications=[];unreadCount=0;notice=CHANNEL_NOTICE+' '+DEMO_NOTICE}
    const current=++seq
    if(options.force||status==='idle'||status==='error')status='loading'
    error=''
    try{
      const [subs,alerts]=await Promise.all([request(origin+'/api/subscriptions'),request(origin+'/api/notifications')])
      if(current!==seq||auth.user!==user)return snapshot()
      subscriptions=normalizeSubscriptions(subs?.items,resolvePlace)
      notifications=normalizeNotifications(alerts?.items)
      unreadCount=Math.max(0,Number(alerts?.unreadCount??notificationSummary(notifications).unread))
      if(Array.isArray(alerts?.items)&&notifications.length!==alerts.items.length)notifications=normalizeNotifications(alerts.items)
      channel=alerts?.channel||'应用内前台提醒'
      notice=[alerts?.notice,subs?.notice].filter(Boolean).join(' ')||CHANNEL_NOTICE+' '+DEMO_NOTICE
      status='ready'
    }catch(err){
      if(current!==seq||auth.user!==user)return snapshot()
      error=alertErrorMessage(err)
      status=notifications.length?'stale-error':'error'
    }
    return snapshot()
  }
  async function toggle(targetType,targetId,subscribed){
    if(!validTarget(targetType,targetId))throw Error('关注对象无效')
    const key=subscriptionKey(targetType,targetId)
    if(pending.has(key))return snapshot()
    pending.add(key)
    try{
      const current=has(targetType,targetId),desired=typeof subscribed==='boolean'?subscribed:!current
      if(!origin){
        if(desired){
          const place=targetType==='place'?targetId:targetType==='room'?'room:'+targetId:String(resolvePlace?.(targetType,targetId)||'')
          if(!place)throw Error('暂时无法确定该菜品所属商家')
          subscriptions=[{targetType,targetId,place,created:Date.now(),local:true},...subscriptions.filter(row=>row.targetType!==targetType||row.targetId!==targetId)]
        }else subscriptions=subscriptions.filter(row=>row.targetType!==targetType||row.targetId!==targetId)
        saveGuest();status='guest';error=''
        return {subscribed:desired,local:true}
      }
      if(!auth.signedIn)throw Error('请先登录后再关注')
      const user=auth.user
      const result=await request(origin+'/api/subscriptions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({targetType,targetId,subscribed:desired})})
      if(user!==auth.user)return {subscribed:desired}
      if(result?.subscribed){
        const row={targetType,targetId,place:result.place||(targetType==='place'?targetId:resolvePlace?.(targetType,targetId)||''),created:Number(result.created)||Date.now(),local:false}
        subscriptions=[row,...subscriptions.filter(item=>item.targetType!==targetType||item.targetId!==targetId)]
      }else subscriptions=subscriptions.filter(item=>item.targetType!==targetType||item.targetId!==targetId)
      error=''
      return result
    }finally{pending.delete(key)}
  }
  async function markRead(id){
    if(!origin||!auth.signedIn)return snapshot()
    const numeric=Number(id)
    if(!Number.isFinite(numeric)||numeric<=0)throw Error('提醒编号无效')
    const user=auth.user
    const result=await request(origin+'/api/notifications/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:numeric})})
    if(user!==auth.user)return snapshot()
    const now=Date.now()
    notifications=notifications.map(row=>String(row.id)===String(numeric)?{...row,read:true,readAt:Number(row.readAt)||now}:row)
    unreadCount=Math.max(0,Number(result?.unreadCount??notificationSummary(notifications).unread))
    return snapshot()
  }
  async function markAllRead(){
    if(!origin||!auth.signedIn)return snapshot()
    const user=auth.user
    const result=await request(origin+'/api/notifications/read',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
    if(user!==auth.user)return snapshot()
    const now=Date.now()
    notifications=notifications.map(row=>({...row,read:true,readAt:Number(row.readAt)||now}))
    unreadCount=Math.max(0,Number(result?.unreadCount??0))
    return snapshot()
  }
  async function triggerDemo(place,state){
    if(!origin||!auth.signedIn)throw Error('请先登录后使用临时演示触发')
    const result=await request(origin+'/api/subscriptions/demo-change',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({place,state})})
    await refresh()
    return result
  }
  function reset(){
    clearAccount();notifications=[];subscriptions=[];unreadCount=0
    if(!origin)loadGuest()
  }
  return {snapshot,has,keyBusy,isOfflineGuest:()=>!origin&&!auth.signedIn,isOnlineGuest:()=>!!origin&&!auth.signedIn,refresh,toggle,markRead,markAllRead,triggerDemo,reset}
}