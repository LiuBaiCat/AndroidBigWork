export const SHANGHAI_OFFSET_MS=8*60*60*1000
export const REPORT_TIMEZONE='Asia/Shanghai'
export const ANNUAL_MIN_SAMPLE=3
export const STAGE_MIN_SAMPLE=3
export const LOCAL_HISTORY_LIMIT=100
export const TASTES=Object.freeze(['咸香','清淡','香辣'])
export const INGREDIENT_TAGS=Object.freeze(['鸡肉','鸡蛋','牛肉','猪肉','鱼肉','虾','面食','辣椒','米饭','玉米','胡萝卜','土豆'])
const TASTE_SET=new Set(TASTES)
const INGREDIENT_SET=new Set(INGREDIENT_TAGS)
const ID_PATTERN=/^[A-Za-z0-9_-]{1,48}$/
const PRICE_NOTICE='仅按当前收录的演示菜价或菜品价格累计，用于课程展示，不是实际支付金额，也不是真实账单。'

const round1=value=>Math.round(value*10)/10
const round2=value=>Math.round(value*100)/100
const text=value=>String(value??'').trim()
const count=value=>Number.isFinite(Number(value))&&Number(value)>0?Math.round(Number(value)):0
const sortText=(a,b)=>a<b?-1:a>b?1:0

export function shanghaiYear(ms=Date.now()){
  const value=Number(ms)
  return Number.isFinite(value)?new Date(value+SHANGHAI_OFFSET_MS).getUTCFullYear():NaN
}
export function shanghaiMonth(ms){
  const value=Number(ms)
  return Number.isFinite(value)?new Date(value+SHANGHAI_OFFSET_MS).getUTCMonth()+1:NaN
}
export function annualBounds(year){
  const y=Number(year)
  if(!Number.isInteger(y)||y<2000||y>9998)throw Error('年度范围无效')
  return {
    start:Date.UTC(y,0,1)-SHANGHAI_OFFSET_MS,
    end:Date.UTC(y+1,0,1)-SHANGHAI_OFFSET_MS
  }
}
export function currentReportYear(now=Date.now()){return shanghaiYear(now)}
export function validReportYear(year,now=Date.now()){
  const y=Number(year),current=shanghaiYear(now)
  return Number.isInteger(y)&&y>=2000&&y<=current
}

export function normalizeAnnualRecords(rows,{year,now=Date.now()}={}){
  const nowMs=Number(now),y=Number(year)
  const {start,end}=annualBounds(y)
  if(!Number.isFinite(nowMs))throw Error('统计时间无效')
  const seen=new Set(),out=[]
  for(const row of Array.isArray(rows)?rows:[]){
    const id=text(row?.id),at=Number(row?.at)
    if(!ID_PATTERN.test(id)||id.startsWith('archived-')||!Number.isFinite(at)||at<start||at>=end||at>nowMs)continue
    const key=id+':'+at
    if(seen.has(key))continue
    seen.add(key);out.push({id,at})
  }
  return out.sort((a,b)=>b.at-a.at)
}

function placeLabel(place,placeId){
  if(!place||typeof place!=='object')return placeId
  const shop=text(place.shop),name=text(place.name),hall=text(place.hall)
  if(shop&&hall)return hall+' · '+shop
  return shop||name||placeId
}

export function normalizeDishMap(dishes){
  const map=new Map()
  const rows=dishes instanceof Map?[...dishes.values()]:(Array.isArray(dishes)?dishes:Object.values(dishes||{}))
  for(const item of rows){
    const id=text(item?.id)
    if(!ID_PATTERN.test(id)||id.startsWith('archived-'))continue
    const placeId=typeof item.place==='string'?text(item.place):text(item.place?.id)
    const tags=[...(Array.isArray(item.tags)?item.tags:[]),...(item.category?[item.category]:[])]
      .map(text).filter(Boolean)
    const price=Number(item.price)
    map.set(id,{
      id,
      name:text(item.name)||id,
      place:placeId||'unknown',
      placeName:(placeId&&placeLabel(item.place,placeId))||'地点未知',
      taste:TASTE_SET.has(item.taste)?item.taste:null,
      tags:[...new Set(tags)],
      price:Number.isFinite(price)&&price>0?price:null
    })
  }
  return map
}

function fallbackDish(id){
  return {id,name:'菜品已下架或暂未同步',place:'unknown',placeName:'地点未知',taste:null,tags:[],price:null}
}

function tasteSummary(records,dishMap,minimum,requireTotal){
  const counts=Object.fromEntries(TASTES.map(name=>[name,0]))
  let classifiedMeals=0
  for(const row of records){
    const taste=dishMap.get(row.id)?.taste
    if(taste&&TASTE_SET.has(taste)){counts[taste]++;classifiedMeals++}
  }
  const distribution=TASTES.map(name=>({name,count:counts[name],share:classifiedMeals?round1(counts[name]/classifiedMeals*100):0}))
  const max=Math.max(0,...TASTES.map(name=>counts[name]))
  const topTastes=max>0?TASTES.filter(name=>counts[name]===max):[]
  const sufficient=(!requireTotal||records.length>=minimum)&&classifiedMeals>=minimum
  return {
    totalMeals:records.length,
    classifiedMeals,
    minimumSample:minimum,
    sufficient,
    distribution,
    topTastes,
    dominantTaste:sufficient&&topTastes.length===1?topTastes[0]:null
  }
}

function topEntries(countMap,meta,kind){
  if(!countMap.size)return []
  const max=Math.max(...countMap.values())
  return [...countMap.entries()]
    .filter(([,value])=>value===max)
    .map(([id,value])=>{
      const info=meta.get(id)||{id,name:id}
      if(kind==='place')return {id,name:info.name||id,count:value}
      return {
        id,
        name:info.name||id,
        count:value,
        place:info.place||'',
        placeName:info.placeName||'',
        taste:info.taste||'',
        price:info.price||0
      }
    })
    .sort((a,b)=>sortText(a.id,b.id))
}

function buildStage(records,dishMap){
  const first=records.filter(row=>shanghaiMonth(row.at)<=6)
  const second=records.filter(row=>shanghaiMonth(row.at)>6)
  const firstSummary=tasteSummary(first,dishMap,STAGE_MIN_SAMPLE,true)
  const secondSummary=tasteSummary(second,dishMap,STAGE_MIN_SAMPLE,true)
  const cleanStage=summary=>({
    totalMeals:summary.totalMeals,
    classifiedMeals:summary.classifiedMeals,
    minimumSample:STAGE_MIN_SAMPLE,
    sufficient:summary.sufficient,
    distribution:summary.distribution,
    topTastes:summary.topTastes,
    dominantTaste:summary.dominantTaste
  })
  const left=cleanStage(firstSummary),right=cleanStage(secondSummary)
  let direction,message
  if(!left.sufficient||!right.sufficient){
    direction='insufficient'
    message=`阶段样本不足，暂不判断偏好变化（1–6 月可识别 ${left.classifiedMeals} 次，7–12 月可识别 ${right.classifiedMeals} 次；每个阶段至少需要 ${STAGE_MIN_SAMPLE} 次记录且 ${STAGE_MIN_SAMPLE} 次可识别口味）。`
  }else if(left.topTastes.length!==1||right.topTastes.length!==1){
    direction='tie'
    message='至少一个阶段出现并列口味，当前记录不足以判断单一偏好变化。'
  }else if(left.dominantTaste===right.dominantTaste){
    direction='same'
    message=`两个阶段都以${left.dominantTaste}为主，当前记录未显示明显口味变化。`
  }else{
    direction='shift'
    message=`前半年以${left.dominantTaste}为主，后半年以${right.dominantTaste}为主；仅反映已记录菜品的口味标签，不代表真实消费或营养结论。`
  }
  return {
    label:'1–6 月 / 7–12 月',
    minimumPerStage:STAGE_MIN_SAMPLE,
    sufficient:direction!=='insufficient'&&direction!=='tie',
    direction,
    message,
    first:left,
    second:right
  }
}

function scopeDetails(scope,year,now){
  if(scope==='account'){
    const {start}=annualBounds(year)
    const completeYear=start>=now-730*86400000
    return {
      scope,
      scopeLabel:'账号云端同步记录',
      completeYear,
      retentionDays:730,
      retentionLimit:null,
      notice:completeYear
        ?`统计当前账号在 ${year} 自然年（北京时间）已同步保存的全部用餐记录；服务端保留最近 730 天，可覆盖当前自然年。切换账号不会读取其他账号记录。`
        :`服务端仅保留最近 730 天，${year} 年更早的记录可能已清理，因此本报告不代表完整全年。`
    }
  }
  const offline=scope==='offline-local'
  return {
    scope:offline?'offline-local':'guest-local',
    scopeLabel:offline?'离线预览本机记录':'游客本机记录',
    completeYear:false,
    retentionDays:null,
    retentionLimit:LOCAL_HISTORY_LIMIT,
    notice:`仅统计当前设备本地保存的最近 ${LOCAL_HISTORY_LIMIT} 条${offline?'离线':'游客'}用餐记录中的 ${year} 年条目；超出本机上限、清除数据或其他设备记录不会出现，不视为完整全年。`
  }
}

export function buildAnnualReport({records=[],dishes=[],year,now=Date.now(),scope='account'}={}){
  const nowMs=Number(now),y=Number(year)
  if(!Number.isFinite(nowMs))throw Error('统计时间无效')
  if(!validReportYear(y,nowMs))throw Error('年度范围无效')
  const rows=normalizeAnnualRecords(records,{year:y,now:nowMs})
  const dishMap=normalizeDishMap(dishes)
  const dishCounts=new Map(),placeCounts=new Map(),placeMeta=new Map(),dishMeta=new Map()
  const monthly=Array.from({length:12},(_,index)=>({month:index+1,label:(index+1)+' 月',count:0,share:0}))
  const ingredientCounts=new Map()
  let unmatchedMeals=0,ingredientClassifiedMeals=0,referenceCost=0,pricedMeals=0

  for(const row of rows){
    const raw=dishMap.get(row.id)
    if(!raw)unmatchedMeals++
    const dish=raw||fallbackDish(row.id)
    dishCounts.set(row.id,(dishCounts.get(row.id)||0)+1)
    dishMeta.set(row.id,{name:dish.name,place:dish.place,placeName:dish.placeName,taste:dish.taste||'',price:dish.price||0})
    if(dish.place&&dish.place!=='unknown'){
      placeCounts.set(dish.place,(placeCounts.get(dish.place)||0)+1)
      placeMeta.set(dish.place,{name:dish.placeName})
    }
    monthly[shanghaiMonth(row.at)-1].count++
    if(dish.tags.length){
      let matched=false
      for(const tag of new Set(dish.tags))if(INGREDIENT_SET.has(tag)){
        ingredientCounts.set(tag,(ingredientCounts.get(tag)||0)+1);matched=true
      }
      if(matched)ingredientClassifiedMeals++
    }
    if(Number.isFinite(dish.price)&&dish.price>0){referenceCost+=dish.price;pricedMeals++}
  }

  const totalMeals=rows.length
  for(const item of monthly)item.share=totalMeals?round1(item.count/totalMeals*100):0
  const overallTaste=tasteSummary(rows,dishMap,ANNUAL_MIN_SAMPLE,true)
  const ingredientDistribution=[...ingredientCounts.entries()]
    .map(([name,value])=>({name,count:value}))
    .sort((a,b)=>b.count-a.count||sortText(a.name,b.name))
  const stage=buildStage(rows,dishMap)
  const prefSufficient=overallTaste.sufficient
  let preferenceNotice=''
  if(!rows.length)preferenceNotice='暂无用餐记录，暂不能归纳口味偏好。'
  else if(!prefSufficient)preferenceNotice=`样本不足：当前记录 ${totalMeals} 次，其中可识别口味 ${overallTaste.classifiedMeals} 次；至少需要 ${ANNUAL_MIN_SAMPLE} 次记录且 ${ANNUAL_MIN_SAMPLE} 次可识别口味，才判断稳定口味倾向。`
  else if(overallTaste.topTastes.length>1)preferenceNotice=`可识别口味中 ${overallTaste.topTastes.join('、')} 次数并列最多，暂不判定单一主口味。`
  else preferenceNotice=`当前记录中“${overallTaste.dominantTaste}”次数最多；仅反映已记录菜品的口味标签，不代表营养或健康结论。`

  const scopeInfo=scopeDetails(scope,y,nowMs)
  return {
    year:y,
    generatedAt:nowMs,
    timezone:REPORT_TIMEZONE,
    ...scopeInfo,
    hasData:totalMeals>0,
    totalMeals,
    uniqueDishes:dishCounts.size,
    uniquePlaces:placeCounts.size,
    unmatchedMeals,
    topDishes:topEntries(dishCounts,dishMeta,'dish'),
    topPlaces:topEntries(placeCounts,placeMeta,'place'),
    monthly,
    tasteDistribution:overallTaste.distribution,
    tasteClassifiedMeals:overallTaste.classifiedMeals,
    tasteUnclassifiedMeals:totalMeals-overallTaste.classifiedMeals,
    ingredientDistribution,
    ingredientClassifiedMeals,
    ingredientUnclassifiedMeals:totalMeals-ingredientClassifiedMeals,
    preference:{
      sampleCount:totalMeals,
      classifiedMeals:overallTaste.classifiedMeals,
      minimumSample:ANNUAL_MIN_SAMPLE,
      sufficient:prefSufficient,
      topTastes:overallTaste.topTastes,
      dominantTaste:overallTaste.dominantTaste,
      notice:preferenceNotice,
      stage
    },
    sampleSufficient:prefSufficient,
    estimatedReferenceCost:round2(referenceCost),
    pricedMeals,
    unpricedMeals:totalMeals-pricedMeals,
    priceNotice:PRICE_NOTICE
  }
}

export function buildLocalAnnualReport({records,dishes,year,now=Date.now(),offline=false}={}){
  return buildAnnualReport({records,dishes,year,now,scope:offline?'offline-local':'guest-local'})
}

function normalizeStage(stage){
  const side=value=>({
    totalMeals:count(value?.totalMeals),
    classifiedMeals:count(value?.classifiedMeals),
    minimumSample:count(value?.minimumSample)||STAGE_MIN_SAMPLE,
    sufficient:!!value?.sufficient,
    distribution:TASTES.map(name=>({name,count:count(value?.distribution?.find?.(item=>item.name===name)?.count),share:Number(value?.distribution?.find?.(item=>item.name===name)?.share)||0})),
    topTastes:Array.isArray(value?.topTastes)?value.topTastes.filter(name=>TASTE_SET.has(name)):[],
    dominantTaste:TASTE_SET.has(value?.dominantTaste)?value.dominantTaste:null
  })
  return {
    label:text(stage?.label)||'1–6 月 / 7–12 月',
    minimumPerStage:count(stage?.minimumPerStage)||STAGE_MIN_SAMPLE,
    sufficient:!!stage?.sufficient,
    direction:text(stage?.direction)||'insufficient',
    message:text(stage?.message)||'阶段样本不足，暂不判断偏好变化。',
    first:side(stage?.first),
    second:side(stage?.second)
  }
}

export function normalizeAnnualReport(data,{year,now=Date.now()}={}){
  const totalMeals=count(data?.totalMeals)
  const monthly=Array.from({length:12},(_,index)=>{
    const item=(Array.isArray(data?.monthly)?data.monthly:[]).find(row=>Number(row?.month)===index+1)||{}
    return {month:index+1,label:(index+1)+' 月',count:count(item.count),share:Number(item.share)||0}
  })
  const tastes=TASTES.map(name=>{
    const item=(Array.isArray(data?.tasteDistribution)?data.tasteDistribution:[]).find(row=>row?.name===name)||{}
    return {name,count:count(item.count),share:Number(item.share)||0}
  })
  const pref=data?.preference||{}
  return {
    ...data,
    year:Number(data?.year)||Number(year)||currentReportYear(now),
    generatedAt:Number(data?.generatedAt)||now,
    timezone:text(data?.timezone)||REPORT_TIMEZONE,
    scope:text(data?.scope)||'account',
    scopeLabel:text(data?.scopeLabel)||'账号云端同步记录',
    completeYear:!!data?.completeYear,
    retentionDays:data?.retentionDays==null?null:count(data.retentionDays),
    retentionLimit:data?.retentionLimit==null?null:count(data.retentionLimit),
    notice:text(data?.notice)||'年度报告仅统计已保存的用餐记录。',
    hasData:totalMeals>0,
    totalMeals,
    uniqueDishes:count(data?.uniqueDishes),
    uniquePlaces:count(data?.uniquePlaces),
    unmatchedMeals:count(data?.unmatchedMeals),
    topDishes:Array.isArray(data?.topDishes)?data.topDishes.map(item=>({...item,count:count(item.count),price:Number(item.price)||0})):[],
    topPlaces:Array.isArray(data?.topPlaces)?data.topPlaces.map(item=>({...item,count:count(item.count)})):[],
    monthly,
    tasteDistribution:tastes,
    tasteClassifiedMeals:count(data?.tasteClassifiedMeals),
    tasteUnclassifiedMeals:count(data?.tasteUnclassifiedMeals),
    ingredientDistribution:Array.isArray(data?.ingredientDistribution)?data.ingredientDistribution.map(item=>({name:text(item.name),count:count(item.count)})).filter(item=>item.name):[],
    ingredientClassifiedMeals:count(data?.ingredientClassifiedMeals),
    ingredientUnclassifiedMeals:count(data?.ingredientUnclassifiedMeals),
    preference:{
      sampleCount:count(pref.sampleCount)||totalMeals,
      classifiedMeals:count(pref.classifiedMeals),
      minimumSample:count(pref.minimumSample)||ANNUAL_MIN_SAMPLE,
      sufficient:!!pref.sufficient,
      topTastes:Array.isArray(pref.topTastes)?pref.topTastes.filter(name=>TASTE_SET.has(name)):[],
      dominantTaste:TASTE_SET.has(pref.dominantTaste)?pref.dominantTaste:null,
      notice:text(pref.notice)||'样本不足或暂不能归纳口味偏好。',
      stage:normalizeStage(pref.stage)
    },
    sampleSufficient:!!data?.sampleSufficient&&totalMeals>=ANNUAL_MIN_SAMPLE,
    estimatedReferenceCost:round2(Number(data?.estimatedReferenceCost)||0),
    pricedMeals:count(data?.pricedMeals),
    unpricedMeals:count(data?.unpricedMeals),
    priceNotice:text(data?.priceNotice)||PRICE_NOTICE
  }
}

export function annualReportErrorMessage(error){
  if(Number(error?.status)===401)return '登录已过期，请重新登录后查看年度报告。'
  if(error instanceof TypeError||/fetch|network|abort/i.test(text(error?.message)))return '年度报告读取失败，请检查网络后重试。'
  const message=text(error?.message)
  return /[一-龥]/.test(message)?message:'年度报告暂时不可用，请稍后重试。'
}
