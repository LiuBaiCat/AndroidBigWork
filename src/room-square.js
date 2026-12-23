export const ROOM_SQUARE_TAGS=Object.freeze(['清淡','咸香','香辣','预算友好','快速解决','轻松聚餐','尝鲜探索','食堂拼饭','课后小聚'])
export const ROOM_SQUARE_AREAS=Object.freeze(['一食堂','二食堂','杏坛广场','校车站','图书馆','东门','后街'])
export const ROOM_SQUARE_PERIODS=Object.freeze([
  {id:'morning',label:'早间 00:00–10:30'},
  {id:'lunch',label:'午间 10:30–14:30'},
  {id:'afternoon',label:'下午 14:30–17:30'},
  {id:'evening',label:'晚间 17:30–24:00'}
])
export const ROOM_REPORT_REASONS=Object.freeze([
  {code:'fake',label:'虚假或误导性约饭信息'},
  {code:'harassment',label:'骚扰或不当内容'},
  {code:'spam',label:'广告或重复刷屏'},
  {code:'offsite',label:'诱导站外联系或安全风险'},
  {code:'other',label:'其他违反社区秩序'}
])
export const ROOM_APPLICATION_LIMIT=3
export const ROOM_PUBLISH_LIMIT=2
export const ROOM_TAG_LIMIT=4
export const ROOM_SQUARE_BUDGETS=Object.freeze([8,10,12,15,20,30])
export const ROOM_SQUARE_MINS=Object.freeze([5,8,10,15])
export const ROOM_SQUARE_TASTES=Object.freeze(['不限','咸香','清淡','香辣'])
export const ROOM_SQUARE_AVOID=Object.freeze(['辣椒','鸡蛋','牛肉','猪肉','鸡肉','鱼肉','虾','面食'])

const listingPattern=/^[a-f0-9-]{36}$/
export const validRoomListingId=value=>listingPattern.test(String(value||''))
export const reportReasonLabel=code=>ROOM_REPORT_REASONS.find(item=>item.code===code)?.label||'其他违反社区秩序'
export const periodLabel=id=>ROOM_SQUARE_PERIODS.find(item=>item.id===id)?.label||'时段待确认'
export function roomBudgetText(min,max){
  const low=Number(min),high=Number(max)
  if(!Number.isFinite(low)||!Number.isFinite(high)||low<=0||high<=0)return '预算待确认'
  return low===high?'人均约 ¥'+low:'人均 ¥'+Math.min(low,high)+'–¥'+Math.max(low,high)
}
export function roomSlotsText(memberCount){
  const count=Math.max(0,Number(memberCount)||0)
  const left=Math.max(0,5-count)
  return left?('余 '+left+' 位 · '+count+'/5 人'):'已满 '+count+'/5 人'
}
export function publicMatchReasons(item,{signedIn=false,prefs=null,tasteProfile=null,now=Date.now()}={}){
  if(!signedIn||!prefs)return []
  const reasons=[]
  const budget=Number(prefs.budget),low=Number(item?.budgetMin),high=Number(item?.budgetMax)
  if(Number.isFinite(budget)&&Number.isFinite(low)&&Number.isFinite(high)&&budget>=Math.min(low,high)&&budget<=Math.max(low,high))reasons.push('预算接近')
  const tags=Array.isArray(item?.tags)?item.tags:[]
  const tastes=[]
  if(tasteProfile?.enabled&&tasteProfile.taste&&tasteProfile.taste!=='不限')tastes.push(tasteProfile.taste)
  if(prefs.taste&&prefs.taste!=='不限'&&!tastes.includes(prefs.taste))tastes.push(prefs.taste)
  if(tastes.some(taste=>tags.includes(taste)))reasons.push('口味合拍')
  const wait=Number(item?.meetAt)-Number(now)
  if(Number.isFinite(wait)&&wait>0&&wait<=3*60*60*1000)reasons.push('时间合适')
  return reasons
}
export function rankPublicRooms(items,{signedIn=false,prefs=null,tasteProfile=null,now=Date.now()}={}){
  const rows=(Array.isArray(items)?items:[]).filter(item=>item&&validRoomListingId(item.id)).map(item=>({...item,reasons:publicMatchReasons(item,{signedIn,prefs,tasteProfile,now})}))
  const base=(a,b)=>Number(a.meetAt)-Number(b.meetAt)||Number(b.publishedAt)-Number(a.publishedAt)||String(a.id).localeCompare(String(b.id))
  if(!signedIn||!prefs)return rows.sort(base)
  return rows.sort((a,b)=>b.reasons.length-a.reasons.length||base(a,b))
}
export function applicationCanWithdraw(row){return row?.status==='pending'}
export function applicationCanEnter(row){return row?.status==='approved'&&row.roomActive===true&&/^[A-HJ-NP-Z2-9]{6}$/.test(String(row.roomCode||''))}
export function listingCanManage(status){return ['active','full','withdrawn'].includes(status)}

