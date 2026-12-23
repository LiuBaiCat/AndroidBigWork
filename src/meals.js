// 演示点位只用于校园局部导览，禁止作为实际导航目标。坐标是 0 到 1 的相对位置。
export const places = [
  {id:'west',demo:true,hall:'一食堂',floor:1,number:'06',shop:'家常饭',localPoint:[.30,.42],name:'一食堂',kind:'食堂窗口',location:'一楼 · 06 号窗口',hours:[[630,840],[990,1200]],mins:4},
  {id:'east',demo:true,hall:'二食堂',floor:2,number:'08',shop:'面食档',localPoint:[.48,.78],name:'二食堂',kind:'食堂窗口',location:'二楼 · 08 号窗口',hours:[[660,810],[1020,1230]],mins:7},
  {id:'cafe',demo:true,localPoint:[.35,.25],name:'青柚轻食',kind:'校内店铺',location:'图书馆南侧',hours:[[450,1290]],mins:5},
  {id:'stove',demo:true,localPoint:[.88,.62],name:'东门小馆',kind:'校外商家',location:'东门外 · 右侧街角',hours:[[600,1320]],mins:10},
  {id:'cart',demo:true,localPoint:[.90,.78],name:'晚风小摊',kind:'流动摊位',location:'东门外 · 路口',hours:[[1020,1380]],mins:9},
  {id:'west2',demo:true,hall:'一食堂',floor:2,number:'03',shop:'手工水饺',localPoint:[.30,.42],name:'一食堂',kind:'食堂窗口',location:'二楼 · 03 号窗口',hours:[[630,840],[990,1200]],mins:4},
  {id:'east1',demo:true,hall:'二食堂',floor:1,number:'02',shop:'蒸点铺',localPoint:[.48,.78],name:'二食堂',kind:'食堂窗口',location:'一楼 · 02 号窗口',hours:[[420,660]],mins:7}
]
export const meals = [
  ['chicken','罗勒鸡肉饭','west',13,'咸香','鸡肉 鸡蛋 米饭'],
  ['egg','家常蛋炒饭','west',9,'清淡','鸡蛋 米饭'],
  ['fish','香煎鱼排饭','west',15,'咸香','鱼肉 米饭'],
  ['beef','香辣牛肉面','east',14,'香辣','牛肉 辣椒 面食'],
  ['tofu','香辣鲜虾饭','east',10,'香辣','虾 辣椒 米饭'],
  ['soup','鲜虾溏心蛋面','east',12,'清淡','虾 鸡蛋 面食'],
  ['salad','牛油果能量碗','cafe',16,'清淡','鸡蛋 玉米'],
  ['corn','玉米时蔬沙拉','cafe',11,'清淡','玉米 胡萝卜'],
  ['pork','招牌烤排骨','stove',15,'咸香','猪肉 鸡蛋 米饭'],
  ['spicy','香辣拌面','stove',12,'香辣','辣椒 面食'],
  ['wrap','街角炸鸡柳','cart',8,'咸香','鸡肉 面食'],
  ['cake','香辣土豆角','cart',6,'香辣','辣椒 土豆']
].map(([id,name,pid,price,taste,tags])=>({id,name,place:places.find(p=>p.id===pid),price,taste,tags:tags.split(' ')}))

export const defaults = {budget:15,mins:10,taste:'不限',avoid:[],skip:false,open:false}
export function clock(m) { return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0') }
export const hours = p=>!p.hours?.length?'营业时间待补充':p.hours.map(([a,b])=>clock(a)+'–'+clock(b)).join(' / ')
export function status(p,report,now=Date.now()) {
  if(p.mode==='closed')return '暂停营业'
  if(p.mode==='open'&&(p.kind!=='流动摊位'||(p.at&&now-p.at<1800000)))return '营业时段'
  if(p.id==='cart') return report && now>=report.at && now-report.at<30*60000 ? report.state : '待确认'
  if(p.kind==='流动摊位')return p.at && now-p.at<1800000?'已出摊':'待确认'
  if(!p.hours?.length)return '待确认'
  const t=new Date(now), m=t.getHours()*60+t.getMinutes()
  return p.hours.some(([a,b])=>m>=a&&m<b)?'营业时段':'休息时段'
}
const WEEK=7*86400000
const isOpenStatus=s=>s==='营业时段'||s==='已出摊'
function recentIds(history,now){
  return new Set((Array.isArray(history)?history:[]).filter(x=>Number.isFinite(x?.at)&&now-x.at<WEEK).map(x=>x.id))
}
function allowedDish(m,prefs,recent){
  return (!m.managed||!prefs.avoid.length)&&m.price<=prefs.budget&&m.place.mins<=prefs.mins&&
    !m.tags.some(t=>prefs.avoid.includes(t))&&!(prefs.skip&&recent.has(m.id))&&
    (prefs.taste==='不限'||prefs.taste===m.taste)
}
function confirmedSoldOut(m,profile,now){
  return (profile.signals||[]).some(s=>s.dish===m.id&&s.kind==='soldout'&&s.reports>=2&&s.expires>now)
}
function dishScore(m,current,recent,profile){
  const taste=profile.tasteProfile
  const tasteBoost=(taste?.enabled
    ? (taste.taste&&taste.taste!=='不限'&&taste.taste===m.taste?6:0)+
      (m.price<=taste.budget?2:0)+(m.place.mins<=taste.mins?2:0)-
      ((taste.avoid||[]).some(tag=>m.tags?.includes(tag))?8:0)
    : 0)
  const rating=profile.reviews?.find(r=>r.id===m.id)?.rating??3
  const availability={'营业时段':20,'已出摊':20,'待确认':-12,'休息时段':-30}
  return (availability[current]??0)-m.place.mins+(rating-3)*3+tasteBoost+
    (profile.favs?.includes(m.id)?5:0)-(recent.has(m.id)?15:0)
}
export function select(prefs,history=[],report=null,now=Date.now(),profile={}){
  const p={...defaults,...prefs,avoid:[...(prefs?.avoid||[])]}
  const recent=recentIds(history,now),current=m=>status(m.place,report,now),safe=profile||{}
  return meals.filter(m=>allowedDish(m,p,recent)&&!confirmedSoldOut(m,safe,now)&&
    (!m.managed||isOpenStatus(current(m)))&&!['已收摊','暂停营业'].includes(current(m))&&
    (!p.open||isOpenStatus(current(m))))
    .sort((a,b)=>dishScore(b,current(b),recent,safe)-dishScore(a,current(a),recent,safe))
}
// 隐藏搭配只调整展示顺序，任何预算、口味、忌口、步行、营业和售罄条件都不会被口味画像突破。
export function pairings(definitions,prefs,history=[],report=null,now=Date.now(),profile={}){
  const p={...defaults,...prefs,avoid:[...(prefs?.avoid||[])]}
  const recent=recentIds(history,now),safe=profile||{},seen=new Set(),out=[]
  for(const [order,def] of (Array.isArray(definitions)?definitions:[]).entries()){
    if(!def||typeof def.id!=='string'||!Array.isArray(def.dishIds))continue
    const ids=[...new Set(def.dishIds.filter(id=>typeof id==='string'))]
    if(ids.length<2||ids.length>4)continue
    const key=[...ids].sort().join('|')
    if(seen.has(key))continue
    const dishes=ids.map(id=>meals.find(m=>m.id===id))
    if(dishes.some(m=>!m))continue
    const statuses=dishes.map(m=>status(m.place,report,now))
    if(dishes.some(m=>!allowedDish(m,p,recent))||dishes.some(m=>confirmedSoldOut(m,safe,now)))continue
    if(statuses.some(s=>['已收摊','暂停营业'].includes(s)))continue
    if(p.open&&!statuses.every(isOpenStatus))continue
    const prices=dishes.reduce((sum,m)=>sum+Number(m.price||0),0)
    if(prices>p.budget+1e-9)continue
    seen.add(key)
    const places=[...new Set(dishes.map(m=>m.place))]
    const crossWindow=places.length>1,allOpen=statuses.every(isOpenStatus)
    const base=dishes.reduce((sum,m,i)=>sum+dishScore(m,statuses[i],recent,safe),0)/dishes.length
    const availability=(allOpen?8:0)-statuses.filter(s=>s==='待确认').length*3-statuses.filter(s=>s==='休息时段').length*12
    out.push({
      ...def,dishes,places,ingredients:[...new Set(dishes.flatMap(m=>m.tags||[]))],
      totalPrice:Math.round(prices*100)/100,crossWindow,allOpen,statuses,
      maxMins:Math.max(...places.map(place=>Number(place.mins)||0)),
      score:base+availability+(crossWindow?1.5:0),order
    })
  }
  return out.sort((a,b)=>b.score-a.score||a.order-b.order||a.id.localeCompare(b.id))
}
// Choose one venue with at least one compliant dish for each participant.
export function together(group,report,now=Date.now(),signals=[]) {
  const lists=group.map(p=>select(p,[],report,now,{signals}))
  return places.map(place=>({place,picks:lists.map(list=>list.find(m=>m.place===place))}))
    .filter(option=>option.picks.every(Boolean))
    .sort((a,b)=>{
      const rank=p=>['营业时段','已出摊'].includes(status(p,report,now))?0:1
      return rank(a.place)-rank(b.place)||a.place.mins-b.place.mins
    })
}

