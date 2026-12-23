import {createElement,House,MapPinned,UsersRound,UserRound,Camera,Navigation,RotateCw,MapPin,SlidersHorizontal,ArrowRight,Shuffle,ChevronRight,Check,Clock3,Footprints,X,Plus,Minus,Heart,Leaf,History,Newspaper,Utensils,Sparkles,ChefHat,CircleAlert,ScanText,Bell,BellRing,CalendarDays,ChartColumn,Trophy,Info,Megaphone,Flag,UserPlus,UserMinus,DoorOpen,ClipboardList} from 'lucide'
import {meals,places,defaults,select,pairings,status,hours,together} from './meals.js'
import {campuses} from './campus-data.js'
import {management} from './manage.js'
import {label,sync} from './directory.js'
import {discover} from './discover.js'
import {school} from './map.js'
import {examples} from './food.js'
import {community,origin,refreshPhotos,cover,request} from './photos.js'
import {menuImport} from './menu-import.js'
import {crowdSignals,crowdFor,refreshCrowd} from './crowd.js'
import {createAlerts,demoStateLabel,subscriptionKey,alertErrorMessage} from './alerts.js'
import {buildLocalAnnualReport,normalizeAnnualReport,currentReportYear,annualReportErrorMessage} from './annual-report.js'
import {clearSession,auth,signIn,signOut,verify} from './auth.js'
import lucideLicense from '../node_modules/lucide/LICENSE'
import {cleanRoomCode,validRoomCode,roomCodeFromLink,roomInviteLink,roomQrSvg,roomStorageKey,ROOM_MEET_POINTS,ROOM_QUICK_MINUTES,ROOM_VOTES,ROOM_PHRASES,validRoomMeetPoint,validRoomMeetAt,roomLocalDateTimeValue,roomMeetAtFromLocal,roomTimeText,roomInviteText,nextRoomDish,roomVoteSummary,roomDecisionText,validRoomContact} from './rooms.js'
import {ROOM_SQUARE_TAGS,ROOM_SQUARE_AREAS,ROOM_SQUARE_PERIODS,ROOM_REPORT_REASONS,ROOM_APPLICATION_LIMIT,ROOM_PUBLISH_LIMIT,ROOM_TAG_LIMIT,ROOM_SQUARE_BUDGETS,ROOM_SQUARE_MINS,ROOM_SQUARE_TASTES,ROOM_SQUARE_AVOID,validRoomListingId,reportReasonLabel,periodLabel,roomBudgetText,roomSlotsText,rankPublicRooms,applicationCanEnter,applicationCanWithdraw,listingCanManage} from './room-square.js'

const el=s=>document.querySelector(s)
const main=el('main'), dialog=el('dialog'), nav=el('nav')
const icon=i=>createElement(i).outerHTML
const btn=(act,content,cls='',attrs='')=>`<button type="button" class="${cls}" data-act="${act}" ${attrs}>${content}</button>`
const close=()=>btn('close',icon(X),'round','aria-label="关闭"')
const heading=t=>`<div class="line"><h2>${t}</h2>${close()}</div>`
const html=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const initial={prefs:{...defaults},history:[],report:null,favs:[],reviews:[]}
let state=initial
places.push(...campuses)
// 演示菜单换版后，历史记录仍应显示当时那道菜，不能把旧食评算给新菜。
const previous={chicken:'照烧鸡腿饭',egg:'番茄滑蛋饭',beef:'红烧牛肉面',tofu:'麻婆豆腐饭',soup:'菌菇鸡汤面',pork:'招牌卤肉饭',wrap:'街角烤冷面',cake:'香辣土豆饼'}
try{
  state=JSON.parse(localStorage.getItem('meals.v2'))||JSON.parse(localStorage.getItem('meals.v1'))||initial
  if(!state.menuVersion){
    const archive=id=>previous[id]?'archived-'+id:id
    state.favs=state.favs.map(archive)
    for(const item of [...state.reviews,...state.history])item.id=archive(item.id)
    state.menuVersion=2
  }
}catch{}
let screen='home',index=0,cleanup,toastTimer,group=[{...defaults},{...defaults}],draft
let restoring=!!origin, restoreError=false
state.shops??=[]
let solo=true,drawn='',rotation=0,wheelFrame=0
let pendingRoom=roomCodeFromLink(location.href),roomMode='local',room=null,roomBusy=false,roomError='',roomJoinCode=pendingRoom,roomRefreshing=false,roomEditing=false
let roomPlanMode='',roomDraftMeetAt=0,roomDraftMeetPoint=ROOM_MEET_POINTS[0],roomDialogError=''
let roomPreview=null,roomPreviewCode='',roomPreviewError='',roomCandidate='',roomAteBusy=false
let roomContactType='wechat',roomContactValue='',roomContactShared=false,roomContactError=''
let roomReminderKey=''
let squareItems=[],squareMeta={areas:[...ROOM_SQUARE_AREAS],tags:[...ROOM_SQUARE_TAGS],periods:[...ROOM_SQUARE_PERIODS]},squareStatus='idle',squareError='',squareFilter={area:'',tag:'',period:''},squareSeq=0,squareLoading=false,squareNextCursor=null,squareHasMore=false,squareLoadingMore=false,squareMoreError='',squarePageCount=0
let myMeals=null,myMealsStatus='idle',myMealsError='',myMealsSeq=0,myMealsLoading=false
let roomApps=[],roomAppsListing=null,roomAppsCode='',roomAppsStatus='idle',roomAppsError='',roomAppsSeq=0,roomAppsCheckedAt=0,roomAppsSig=''
let sqApplyListing=null,sqApplyPrefs=null,sqApplyError='',sqApplyBusy=false
let sqReportListing=null,sqReportReason='',sqReportError='',sqReportBusy=false
let roomListingTags=[],roomListingError='',roomListingBusy=false,roomKickTarget=null,roomKickError='',roomKickBusy=false,squareActionBusy=''
const shopButton=p=>btn('shopFav:'+p.id,icon(Heart)+(state.shops.includes(p.id)?'已收藏':'收藏店铺'),'link '+(state.shops.includes(p.id)?'liked':''),'aria-pressed="'+state.shops.includes(p.id)+'"')
let entered=(()=>{try{return localStorage.getItem('meal.entered.v1')==='yes'||!!localStorage.getItem('meal.auth.v2')}catch{return false}})()
const tabs=[['home','首页',House],['map','寻味',MapPinned],['group','吃什么',Utensils],['feed','动态',Newspaper],['mine','我的',UserRound]]
const tastes=['不限','咸香','清淡','香辣']
const avoidOptions=['辣椒','鸡蛋','牛肉','猪肉','鸡肉','鱼肉','虾','面食']
let tasteProfile=null,tasteStats={sampleCount:0,sufficient:false,lastAt:0},tasteStatus='idle',tasteBusy=false,tasteError='',tasteEditing=false,tasteDraft=null,profileDirty=false,historyOwnerId=''
let leaderPeriod='week',leaderData=null,leaderStatus='idle',leaderError='',leaderSeq=0,leaderDirty=false
let annualYear=0,annualData=null,annualStatus='idle',annualError='',annualSeq=0,annualOwnerId=''
let comboData=null,comboStatus='idle',comboError='',comboSeq=0,comboBrowse='all'
const comboBrowseModes=[['all','全部'],['cross','跨窗口'],['same','同窗口']]
const choices=()=>select(state.prefs,state.history,state.report,Date.now(),{...state,signals:crowdSignals(),tasteProfile})
const meal=id=>{
  if(!id.startsWith('archived-'))return meals.find(m=>m.id===id)||{id,archived:true,name:'菜品已下架或暂未同步'}
  return {id,name:previous[id.slice(9)],archived:true}
}
function say(t){
  const toast=el('#toast')
  if(dialog.open)dialog.append(toast)
  else document.body.append(toast)
  toast.textContent=t;toast.className='show'
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.className='',2300)
}
const localReviews=state.reviews
let guestHistory=state.history
async function syncReviews(){
  if(!auth.signedIn)return
  const owner=auth.user
  try{const rows=await request(origin+'/api/reviews');if(owner===auth.user&&Array.isArray(rows))state.reviews=rows}catch{say('食评同步失败')}
}
function cleanHistory(rows,known=false){
  const seen=new Set(),out=[]
  for(const row of Array.isArray(rows)?rows:[]){
    const id=String(row?.id||''),at=Number(row?.at)
    if(!/^[A-Za-z0-9_-]{1,48}$/.test(id)||id.startsWith('archived-')||!Number.isFinite(at)||at<=0)continue
    if(known&&!meals.some(m=>m.id===id))continue
    const key=id+':'+at
    if(seen.has(key))continue
    seen.add(key);out.push({id,at})
  }
  return out.sort((a,b)=>b.at-a.at).slice(0,100)
}
function resetTaste(){
  tasteProfile=null;tasteStats={sampleCount:0,sufficient:false,lastAt:0};tasteStatus='idle'
  tasteBusy=false;tasteError='';tasteEditing=false;tasteDraft=null;profileDirty=false;historyOwnerId=''
}
function applyTaste(data){
  tasteProfile=data?.profile||null
  tasteStats=data?.stats||{sampleCount:0,sufficient:false,lastAt:0}
  tasteStatus='ready';tasteError=''
}
async function syncHistory(extra=null){
  if(!origin||!auth.signedIn)return
  const owner=auth.user,ownerId=String(owner.id)
  if(tasteStatus==='idle')tasteStatus='loading'
  let claimed=''
  try{claimed=localStorage.getItem('meal.history.owner.v1')||''}catch{}
  const allowGuest=!claimed||claimed===ownerId
  const now=Date.now()
  const guest=allowGuest?cleanHistory(guestHistory,true):[]
  const outgoing=cleanHistory([...guest,...(Array.isArray(extra)?extra:[])],true)
    .filter(row=>row.at>=now-729*86400000&&row.at<=now+300000)
  try{
    const data=await request(origin+'/api/history/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:outgoing})})
    if(owner!==auth.user)return
    const existing=historyOwnerId===ownerId?state.history:[]
    const server=cleanHistory(data.items)
    state.history=cleanHistory([...existing,...guest,...server,...(Array.isArray(extra)?extra:[])])
    historyOwnerId=ownerId
    if(!claimed){try{localStorage.setItem('meal.history.owner.v1',ownerId)}catch{}}
    applyTaste(data);save()
    if(dialog.open)profileDirty=true
    else if(['home','mine','group'].includes(screen))render()
  }catch(err){
    if(owner!==auth.user)return
    tasteStatus='error';tasteError=err.message||'口味画像同步失败'
    if(!dialog.open&&screen==='mine')render()
  }
}
async function loadTaste(){
  if(!origin||!auth.signedIn||tasteBusy)return
  const owner=auth.user
  try{
    const data=await request(origin+'/api/profile')
    if(owner!==auth.user)return
    applyTaste(data)
    if(!dialog.open&&screen==='mine')render()
  }catch(err){
    if(owner!==auth.user||tasteProfile)return
    tasteStatus='error';tasteError=err.message||'口味画像读取失败'
    if(!dialog.open&&screen==='mine')render()
  }
}
function save(t){
  try{localStorage.setItem('meals.v2',JSON.stringify({...state,reviews:localReviews,history:guestHistory}));if(t)say(t)}
  catch{say('本机存储不可用，本次更改仅在当前页面保留')}
}
function sheet(content,full=false){
  const toast=el('#toast')
  if(toast.parentElement===dialog)document.body.append(toast)
  dialog.className=full?'fullSheet':''
  dialog.innerHTML=content
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
}
const badge=p=>`<span class="badge" data-pid="${p.id}">${status(p,state.report)}</span>`
const emptyArt='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#7b3924"/><path d="M140 140h120q-12 58-60 58t-60-58" fill="#ffd8b0"/><path d="M184 125q-16-14 0-31m28 31q-16-14 0-31" stroke="#ffd8b0" stroke-width="6" fill="none"/></svg>')
const picture=(m,cls='',thumb=false)=>`<img class="${cls}" src="${cover(m,thumb)||examples[m.id]||emptyArt}" data-img="${m.id}" alt="${html(m.name).replaceAll('"','&quot;')}${cover(m)?'实拍':'示例图'}" ${thumb&&cover(m)?'loading="lazy"':''}>`
document.addEventListener('error',e=>{
  const id=e.target.dataset?.img
  if(id){
    delete e.target.dataset.img
    e.target.src=examples[id]||emptyArt
    e.target.alt=meal(id).name+'示例图'
    const label=e.target.closest('.detail')?.nextElementSibling
    if(label)label.textContent='实拍加载失败，暂用示例图'
  }
},true)
const thumb=m=>picture(m,'thumb',true)
const row=(m,note)=>m.archived?btn('archive:'+m.id,icon(History)+'<div class="grow"><b>'+m.name+'</b><small>历史菜品 · '+(note||'已下架')+'</small></div>'+icon(ChevronRight),'row'):btn('dish:'+m.id,thumb(m)+`<div class="grow"><b>${m.name}</b><small>${note||m.place.name+' · '+m.taste}</small></div><strong>¥${m.price}</strong>${icon(ChevronRight)}`,'row')
const favorite=m=>btn('fav:'+m.id,icon(Heart),'round '+(state.favs.includes(m.id)?'liked':''),'aria-label="收藏菜品" aria-pressed="'+state.favs.includes(m.id)+'"')
function hero(m){
  const p=m.place
  return `<article class="hero">
    ${btn('dish:'+m.id,picture(m),'art','aria-label="查看菜品详情"')}
    <div class="over line">${badge(p)}${favorite(m)}</div>
    <div class="legend">
      ${btn('dish:'+m.id,`<h2>${m.name}</h2><strong class="price"><em>¥</em>${m.price}</strong>`,'line wide')}
      ${btn('locate:'+p.id,icon(MapPin)+p.name+' · '+p.location+icon(ChevronRight),'location')}
    </div></article>
    <div class="reasons">${icon(Footprints)}步行约 ${p.mins} 分钟<i></i>${m.taste}<i></i>${state.favs.includes(m.id)?'已收藏':state.reviews.find(r=>r.id===m.id)?.rating>=4?'你给过好评':tasteProfile?.enabled&&tasteProfile.taste!=='不限'&&tasteProfile.taste===m.taste?'符合长期口味画像':'符合预算'}</div>
    <div class="actions">${btn('next',icon(Shuffle)+'换一个','secondary')}${btn('eat:'+m.id,'就吃这个'+icon(ArrowRight),'primary')}</div>`
}
function placeShort(p){
  if(!p)return '校园'
  if(p.hall)return p.hall+(p.floor?(' '+p.floor+' 楼'):'')+(p.shop?' · '+p.shop:'')
  return p.shop||p.name||'校园'
}
function comboCollage(combo,large=false){
  const cls='comboCollage'+(large?' large':'')
  return '<div class="'+cls+'" aria-hidden="true">'+combo.dishes.slice(0,3).map((m,i)=>picture(m,'comboCollageImg c'+i,true)).join('')+'<span class="comboCount">'+combo.dishes.length+' 道</span></div>'
}
function comboKindTag(combo){
  return '<span class="comboKind '+(combo.crossWindow?'cross':'same')+'">'+(combo.crossWindow?'跨窗口':'同窗口')+'</span>'
}
function comboCard(combo){
  const price=fmtPrice(combo.totalPrice)
  const stops=combo.places.map(placeShort).join(' + ')
  const tags=(combo.tags||[]).slice(0,2).map(t=>'<span class="comboTag">'+html(t)+'</span>').join('')
  return btn('combo:'+combo.id,
    comboCollage(combo)+
    '<span class="comboCopy"><span class="comboTop"><b>'+html(combo.title)+'</b><strong class="comboPrice"><em>¥</em>'+price+'</strong></span>'+
    '<span class="comboBadges">'+comboKindTag(combo)+tags+'</span>'+
    '<small class="comboStops">'+combo.dishes.length+' 道 · '+html(stops)+'</small>'+
    '<small class="comboReason">'+html(combo.reason||'按当前条件组合出的搭配。')+'</small></span>'+
    icon(ChevronRight),'comboCard')
}
function listCombos(){
  if(comboStatus!=='ready'||!comboData||!Array.isArray(comboData.items))return []
  return pairings(comboData.items,state.prefs,state.history,state.report,Date.now(),{...state,signals:crowdSignals(),tasteProfile})
}
function comboNotice(){
  return comboData?.notice?'<p class="comboNotice">'+icon(CircleAlert)+'<span>'+html(comboData.notice)+'</span></p>':''
}
function comboBoardCard(){
  const temp=comboStatus==='ready'&&comboData?.temporary
  const head='<div class="line comboHead"><div><h2>隐藏搭配</h2><small>跨窗口组合 · 按整组预算筛选</small></div><span class="metaPill">'+(temp?'临时演示':'搭配灵感')+'</span></div>'
  if(!origin)return '<section class="comboBoard comboOffline" aria-label="隐藏搭配">'+head+'<p>连接校园演示服务后，可按当前条件查看隐藏搭配与合计价格。</p></section>'
  if(comboStatus==='error'&&!comboData)
    return '<section class="comboBoard" aria-label="隐藏搭配">'+head+'<div class="comboError" role="alert"><b>'+html(comboError||'搭配暂时不可用')+'</b><small>网络恢复后可重新读取，不影响浏览和选餐。</small></div>'+btn('comboRetry',icon(RotateCw)+'重新读取搭配','primary wide')+'</section>'
  if(comboStatus!=='ready'||!comboData)
    return '<section class="comboBoard" aria-label="隐藏搭配" aria-busy="true">'+head+'<div class="comboSkeleton" role="status"><b>正在整理适合你的隐藏搭配…</b><small>按整组预算、口味、步行和营业状态筛选</small></div></section>'
  const all=listCombos(),top=all.slice(0,2)
  const stale=comboError?'<small class="comboStale" role="alert">刷新失败，显示上次结果。'+btn('comboRetry','重试','link')+'</small>':''
  if(!all.length)
    return '<section class="comboBoard" aria-label="隐藏搭配">'+head+'<div class="comboEmpty" role="status"><span class="comboEmptyIcon">'+icon(ChefHat)+'</span><b>当前条件下没有合适搭配</b><small>搭配会同时遵守整组预算、口味、步行、忌口、营业状态和售罄反馈。可以放宽条件再看看组合。</small><div class="actions">'+btn('filter','修改筛选','primary')+'</div></div>'+comboNotice()+stale+'</section>'
  return '<section class="comboBoard" aria-label="隐藏搭配">'+head+'<div class="comboList">'+top.map(comboCard).join('')+'</div>'+btn('comboAll','查看全部 '+all.length+' 组搭配','secondary wide')+comboNotice()+stale+'</section>'
}
function comboAllSheet(){
  rootSheet=comboAllSheet;parentSheet=null
  const all=listCombos()
  const filtered=comboBrowse==='cross'?all.filter(x=>x.crossWindow):comboBrowse==='same'?all.filter(x=>!x.crossWindow):all
  const count=key=>key==='cross'?all.filter(x=>x.crossWindow).length:key==='same'?all.filter(x=>!x.crossWindow).length:all.length
  const segments='<div class="segments comboBrowse" role="group" aria-label="搭配窗口范围">'+comboBrowseModes.map(([key,text])=>btn('comboMode:'+key,text+' '+count(key),key===comboBrowse?'selected':'','aria-pressed="'+(key===comboBrowse)+'"')).join('')+'</div>'
  let body
  if(!all.length)body='<div class="comboEmpty" role="status"><span class="comboEmptyIcon">'+icon(ChefHat)+'</span><b>当前筛选下没有可组合的搭配</b><small>搭配不会突破预算、口味、步行、忌口、营业和售罄条件，请先调整筛选。</small><div class="actions">'+btn('close','返回首页','secondary')+'</div></div>'
  else if(!filtered.length)body='<div class="comboEmpty" role="status"><span class="comboEmptyIcon">'+icon(ChefHat)+'</span><b>当前条件下没有'+(comboBrowse==='cross'?'跨窗口':'同窗口')+'搭配</b><small>可以查看全部搭配，或回首页调整预算、口味、忌口和步行范围。</small><div class="actions">'+btn('comboMode:all','查看全部 '+all.length+' 组','secondary')+'</div></div>'
  else body='<div class="comboList comboAllList">'+filtered.map(comboCard).join('')+'</div>'
  sheet(heading('隐藏搭配')+'<p>按当前整组预算、口味、步行、忌口、营业状态和售罄反馈实时筛选。点开任意一组查看搭配图片、合计价格和吃法。</p>'+segments+body+comboNotice())
}
function comboDetail(id,previous=null){
  const combo=listCombos().find(x=>x.id===id)
  if(!combo){say('这组搭配已不符合当前条件，请返回重新选择');return}
  rootSheet=()=>comboDetail(id,previous);parentSheet=previous
  const price=fmtPrice(combo.totalPrice)
  const tags=(combo.tags||[]).map(t=>'<span class="comboTag">'+html(t)+'</span>').join('')
  const places=combo.places.map(p=>html(placeShort(p))+' · '+html(p.location||'位置待补充')).join('<br>')
  const dishes=combo.dishes.map(m=>btn('dish:'+m.id,
    picture(m,'comboDishThumb',true)+
    '<span class="grow"><b>'+html(m.name)+'</b><small>'+html(placeShort(m.place))+(m.place?.location?' · '+html(m.place.location):'')+'</small><small>'+html(m.taste)+' · '+html((m.tags||[]).join('、'))+'</small></span>'+
    '<strong>¥'+fmtPrice(m.price)+'</strong>'+icon(ChevronRight),'comboDishRow')).join('')
  const ingredients=combo.ingredients.length?combo.ingredients.join('、'):'待补充'
  sheet(heading('隐藏搭配 · '+html(combo.title))+
    comboCollage(combo,true)+
    '<div class="comboDetailSummary"><div><small>整组合计</small><strong class="comboDetailPrice"><em>¥</em>'+price+'</strong></div><div class="comboDetailMeta">'+comboKindTag(combo)+tags+'<small>'+html(combo.serving||'1 人份')+'</small></div></div>'+
    '<p class="comboDetailReason">'+html(combo.reason||'按当前条件组合出的搭配。')+'</p>'+
    '<div class="comboStopsDetail"><b>搭配窗口</b><small>'+places+'</small></div>'+
    '<section class="comboRecipe"><h3>搭配吃法</h3><p>'+html(combo.tip||'按自己的口味分先后享用。')+'</p></section>'+
    '<h3 class="comboDishTitle">这组里的 '+combo.dishes.length+' 道菜</h3><div class="comboDishList">'+dishes+'</div>'+
    '<p class="comboIngredient">样例食材 '+html(ingredients)+'。仅用于当前筛选，过敏原请向窗口核实。</p>'+
    (comboData?.temporary?'<p class="comboTempNote">'+icon(CircleAlert)+'<span>'+html(comboData.notice||'临时演示搭配，不代表真实菜单、营养建议或过敏原依据。')+'</span></p>':'')+
    '<div class="actions comboDetailActions">'+btn('eatCombo:'+combo.id,icon(Check)+'就吃这组','primary')+'</div>',true)
}
async function loadCombos(){
  if(!origin){comboStatus='offline';comboError='';return}
  const seq=++comboSeq,missing=!comboData||!Array.isArray(comboData.items)
  if(missing){comboStatus='loading';comboError='';if(screen==='home'&&!dialog.open)render()}
  else comboError=''
  try{
    const data=await request(origin+'/api/combos')
    if(seq!==comboSeq)return
    if(!data||!Array.isArray(data.items))throw Error('搭配数据格式无效')
    comboData=data;comboStatus='ready';comboError=''
  }catch(err){
    if(seq!==comboSeq)return
    comboError=err.status?(err.message||'搭配读取失败'):'搭配暂时不可用，请检查网络'
    if(missing)comboStatus='error'
  }finally{
    if(seq===comboSeq&&!dialog.open&&screen==='home')render()
  }
}
function home(){
  const prefs=state.prefs,list=choices()
  if(index>=list.length)index=0
  const summary=[prefs.budget+' 元内','步行 '+prefs.mins+' 分钟内',prefs.taste==='不限'?'口味不限':prefs.taste,prefs.avoid.length?'忌口 '+prefs.avoid.length+' 项':'',prefs.open?'营业中':'',prefs.skip?'七天去重':'',tasteProfile?.enabled?'画像加权':''].filter(Boolean).join(' · ')
  return `<div class="line"><h1>今天吃什么<span>？</span></h1>${btn('filter',icon(SlidersHorizontal)+'筛选','filter')}</div>
    ${btn('filter',summary.split(' · ').map(t=>'<span>'+t+'</span>').join(''),'chips')}
    ${list.length?hero(list[index]):`<section class="blank">${icon(Leaf)}<h2>暂时没有合适的菜</h2><p>试试提高预算或增加步行时间，已设置的忌口会保留。</p>${btn('filter','修改条件','primary')}</section>`}
    ${comboBoardCard()}
    ${list.length>1?`<div class="line below"><h3>也可以试试</h3><small>还有 ${list.length-1} 道</small></div>
      <div class="grid">${list.slice(index+1).concat(list.slice(0,index)).map(m=>btn('dish:'+m.id,picture(m,'',true)+`<span class="line"><b>${m.name}</b><strong>¥${m.price}</strong></span><small>${m.place.name} · 步行 ${m.place.mins} 分钟</small>`,'tile')).join('')}</div>`:''}`
}
const options=(key,items,val,unit='')=>`<div class="options">${items.map(x=>btn(key+':'+x,x+unit,'chip '+((Array.isArray(val)?val.includes(x):x===val)?'on':''))).join('')}</div>`
function filters(){
  const y=dialog.open?dialog.scrollTop:0
  sheet(`${heading(roomEditing?'我的饭搭子偏好':'选餐偏好')}
    <h4>单人预算</h4>${options('budget',[8,10,12,15,20,30],draft.budget,' 元')}
    <h4>最多步行</h4>${options('mins',[5,8,10,15],draft.mins,' 分钟')}
    <h4>今天想吃</h4>${options('taste',tastes,draft.taste)}
    <h4>不吃这些 · 多选</h4>${options('avoid',avoidOptions,draft.avoid)}
    <small>按样例食材筛选，过敏原请向窗口核实。</small>
    ${btn('open',icon(Clock3)+'只看当前营业时段或已出摊'+(draft.open?icon(Check):''),'toggle '+(draft.open?'on':''))}
    ${btn('skip',icon(History)+'排除近七天吃过的菜'+(draft.skip?icon(Check):''),'toggle '+(draft.skip?'on':''))}
    <div class="actions">${btn('reset','恢复默认','secondary')}${btn('apply',roomEditing?'保存偏好':'查看 '+select(draft,state.history,state.report).length+' 道菜','primary')}</div>`)
  dialog.scrollTop=y
}
function tasteFilters(){
  const y=dialog.open?dialog.scrollTop:0
  const p=tasteDraft
  sheet(`${heading('调整口味画像')}
    <p>画像是长期软偏好，只影响推荐顺序。每次选餐的预算、口味和忌口仍以筛选条件为准。</p>
    <h4>常选预算</h4>${options('tasteBudget',[8,10,12,15,20,30],p.budget,' 元')}
    <h4>常接受步行</h4>${options('tasteMins',[5,8,10,15],p.mins,' 分钟')}
    <h4>长期口味</h4>${options('tasteTaste',tastes,p.taste)}
    <h4>长期少推荐 · 多选</h4>${options('tasteAvoid',avoidOptions,p.avoid)}
    ${btn('tasteEnabled',icon(Check)+'在推荐中使用口味画像'+(p.enabled?icon(Check):''),'toggle '+(p.enabled?'on':''))}
    <div class="actions">${btn('close','取消','secondary')}${btn('tasteSave','保存画像','primary')}</div>`)
  dialog.scrollTop=y
}
function detail(m,previous=null){
  if(m.archived){say('菜品已下架');return}
  rootSheet=()=>detail(m,previous)
  parentSheet=previous
  const p=m.place
  const signals=crowdFor(m.id),line=signals.find(s=>s.kind==='queue'),sold=signals.find(s=>s.kind==='soldout')
  const crowdStatus=[line?'排队约 '+line.value+' 分钟 · '+line.reports+' 人反馈':'',sold?'售罄 '+sold.reports+' 人反馈'+(sold.reports>=2?' · 暂停推荐':' · 等待更多确认'):''].filter(Boolean).join('　｜　')
  sheet(`${heading(html(m.name)+' · ¥'+m.price)}
  <div class="detail">${picture(m)}</div><small>${cover(m)?'共建实拍':m.managed?'暂无实拍，欢迎上传':'示例图 · 非窗口实拍'}</small><div class="line detailMetaLine"><p>${html([m.taste,...m.tags].filter(Boolean).join(' · '))}</p><div class="detailTools">${alertButton('dish',m.id)}${favorite(m)}</div></div>
  ${btn('shop:'+p.id,icon(MapPin)+html(label(p))+' · '+html(p.location)+icon(ChevronRight),'location')}
  <p>${badge(p)} ${hours(p)}</p>
  <section class="crowdBox"><b>现场反馈</b><small>${crowdStatus||'最近 30 分钟暂无反馈'}</small>${origin?'<div class="crowdActions">'+btn('signal:queue:'+m.id+':5','约 5 分钟','chip')+btn('signal:queue:'+m.id+':15','约 15 分钟','chip')+btn('signal:soldout:'+m.id,'已售罄','chip')+'</div>':'<small>连接服务后可同步排队和售罄反馈</small>'}</section>
  <div class="actions">${btn('review:'+m.id,'写食评','secondary')}${btn('eat:'+m.id,'就吃这个','primary')}</div>
  ${photos.gallery(p,m)}
  <h4>我的食评 · ${auth.signedIn?"仅本人可见":"仅保存在本机"}</h4>
  ${state.reviews.filter(r=>r.id===m.id).map(r=>`<p>${'★'.repeat(r.rating)}　${html(r.text)}</p>`).join('')||'<small>还没写过这道菜的食评</small>'}`,true)
}
function decision(){
  const modes='<div class="segments">'+['一个人','饭搭子'].map((t,i)=>btn('mode:'+i,t,solo===!i?'selected':'','aria-pressed="'+(solo===!i)+'"')).join('')+'</div>'
  if(!solo)return modes+groupPage()
  const list=choices(),picked=list.find(m=>m.id===drawn)
  const p=state.prefs
  const note=[p.budget+' 元内',p.mins+' 分钟内',p.taste==='不限'?'口味不限':p.taste,p.avoid.length?'忌口 '+p.avoid.length+' 项':''].filter(Boolean).join(' · ')
  const top='<div class="line"><h1>吃什么<span>？</span></h1>'+btn('filter',icon(SlidersHorizontal)+'筛选','filter')+'</div>'+modes+btn('filter',note,'location wide')
  if(!list.length)return top+'<section class="blank"><h2>没有符合条件的菜</h2><p>试试调整预算、步行时间或去重条件。</p>'+btn('filter','修改条件','primary')+'</section>'
  const start=Math.max(0,list.findIndex(m=>m.id===drawn)-3)
  const pool=list.slice(start).concat(list.slice(0,start)).slice(0,8)
  const step=360/pool.length
  const wedges=pool.map((m,i)=>{
    const a=(i-.5)*step*Math.PI/180,b=a+step*Math.PI/180
    const fill=['#ffdfb6','#fff4de','#f9c5aa','#ffeed1','#fdd1ab','#fff5e5','#ffd7c8','#ffebcc'][i]
    const segment=pool.length===1?'<circle r="145" fill="'+fill+'"/>':'<path d="M0 0 L'+145*Math.sin(a)+' '+(-145*Math.cos(a))+' A145 145 0 0 1 '+145*Math.sin(b)+' '+(-145*Math.cos(b))+' Z" fill="'+fill+'" stroke="white" stroke-width="2"/>'
    return segment+'<text transform="rotate('+i*step+') translate(0 -99) rotate(90)" text-anchor="middle" y="4" fill="#71371b" font-size="12" font-weight="650">'+html(Array.from(m.name).slice(0,7).join(''))+'</text>'
  }).join('')
  rotation=-Math.max(0,pool.indexOf(picked))*step
  return top+'<div class="roulette"><div class="rouletteClip"><svg aria-hidden="true" viewBox="-150 -150 300 300"><g class="rouletteWheel" transform="rotate('+rotation+')">'+wedges+'</g></svg></div>'+btn('spin','转一转','hub')+'</div><small class="odds">符合条件 '+list.length+' 道 · '+(list.length>8?'从全部候选中随机抽取':'按当前偏好抽取')+'</small><section aria-live="polite" class="winner">'+(picked?row(picked)+btn('eat:'+picked.id,'就吃这个 '+icon(ArrowRight),'primary'):btn('spin',icon(Shuffle)+'随机选一道','primary'))+'</section>'
}
function spin(){
  const list=choices()
  if(!list.length)return render()
  const candidates=list.length>1?list.filter(m=>m.id!==drawn):list
  drawn=candidates[Math.floor(Math.random()*candidates.length)].id
  render()
  const wheel=el('.roulette .rouletteWheel')
  if(wheelFrame){cancelAnimationFrame(wheelFrame);wheelFrame=0}
  if(wheel&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const start=rotation-720,end=rotation,started=performance.now(),curve=(t,a,b)=>3*(1-t)*(1-t)*t*a+3*(1-t)*t*t*b+t*t*t
    const ease=x=>{let lo=0,hi=1,t=x;for(let i=0;i<18;i++){t=(lo+hi)/2;if(curve(t,.16,.2)<x)lo=t;else hi=t}return curve(t,.72,1)}
    const tick=now=>{
      const t=Math.min(1,(now-started)/1100),angle=start+(end-start)*ease(t)
      wheel.setAttribute('transform','rotate('+angle.toFixed(4)+')')
      wheelFrame=t<1?requestAnimationFrame(tick):0
    }
    wheelFrame=requestAnimationFrame(tick)
  }
}
function rememberRoom(code,uid=auth.user?.id){
  if(!uid)return
  try{
    const key=roomStorageKey(uid)
    if(code)localStorage.setItem(key,code)
    else localStorage.removeItem(key)
  }catch{}
}
function savedRoom(uid){
  if(!uid)return ''
  try{
    const code=cleanRoomCode(localStorage.getItem(roomStorageKey(uid))||'')
    return validRoomCode(code)?code:''
  }catch{return ''}
}
function clearInviteQuery(){
  try{
    const url=new URL(location.href)
    if(!url.searchParams.has('room'))return
    url.searchParams.delete('room')
    history.replaceState(null,'',url.pathname+url.search+url.hash)
  }catch{}
}
function invitePreviewNote(code,className='inviteNote'){
  const info=roomPreviewCode===code?roomPreview:null
  const detail=info
    ?`${roomTimeText(info.meetAt)} · ${info.meetPoint} · ${info.memberCount}/5 人 · 房主 ${info.hostName}${info.full?' · 已满':''}${info.closed?' · 已结束':''}`
    :roomPreviewError||'正在读取约饭时间、集合点与人数…'
  return `<div class="${className}" role="status">${icon(UsersRound)}<div><b>收到饭搭子邀请 ${html(code)}</b><small>${html(detail)}</small></div></div>`
}
async function loadRoomPreview(code=pendingRoom){
  const clean=cleanRoomCode(code)
  if(!origin||!validRoomCode(clean))return
  roomPreviewCode=clean;roomPreview=null;roomPreviewError=''
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(clean)+'/preview')
    if(roomPreviewCode!==clean)return
    roomPreview=data
  }catch(err){
    if(roomPreviewCode!==clean)return
    roomPreviewError=err.message||'未能读取约饭信息'
  }
  if(!dialog.open&&(!entered||screen==='group'))render()
}
function maybeRefreshRoomReminder(info){
  if(!info||info.closed||!origin||!auth.signedIn)return
  const at=Number(info.meetAt),now=Date.now()
  if(!Number.isFinite(at)||now<at-10*60000||now>=at)return
  const key=String(info.code)+':'+at
  if(roomReminderKey===key)return
  roomReminderKey=key
  refreshAlerts()
}
function acceptRoom(data){
  room=data;roomMode='online';solo=false;pendingRoom='';roomJoinCode='';roomError='';roomPreview=null;roomPreviewCode='';roomPreviewError='';roomCandidate='';roomAteBusy=false;roomContactType='wechat';roomContactValue='';roomContactShared=false;roomContactError='';roomReminderKey=''
  roomApps=[];roomAppsListing=null;roomAppsCode='';roomAppsStatus='idle';roomAppsError='';roomAppsSeq++;roomAppsCheckedAt=0;roomAppsSig=''
  maybeRefreshRoomReminder(data)
  rememberRoom(data.code);clearInviteQuery()
  if(data.host===auth.user?.id&&data.listing)loadRoomApplications(data.code,true)
}
function roomPlanSheet(preserve=false){
  const y=preserve&&dialog.open?dialog.scrollTop:0,editing=roomPlanMode==='edit',now=Date.now()
  const minAt=Math.ceil((now+1)/60000)*60000,maxAt=Math.floor((now+24*3600000)/60000)*60000
  const quick=ROOM_QUICK_MINUTES.map(mins=>{
    const candidate=now+mins*60000,on=Math.abs(Number(roomDraftMeetAt)-candidate)<90000
    const label=mins<60?mins+' 分钟后':(mins/60)+' 小时后'
    return btn('roomTime:'+mins,label,'chip '+(on?'on':''),'aria-pressed="'+on+'"')
  }).join('')
  sheet(`${heading(editing?'修改约饭时间与集合点':'创建约饭房间')}
    <p>约定一次校园约饭：最多提前 24 小时，集合点仅限校园常用位置。</p>
    <h4>约定时间</h4>
    <div class="roomQuickTimes">${quick}</div>
    <label for="roomMeetCustom">自定义时间</label>
    <input id="roomMeetCustom" type="datetime-local" min="${roomLocalDateTimeValue(minAt)}" max="${roomLocalDateTimeValue(maxAt)}" value="${roomLocalDateTimeValue(roomDraftMeetAt||now+3600000)}" aria-describedby="roomMeetPreview">
    <small id="roomMeetPreview">${html(roomDraftMeetAt?roomTimeText(roomDraftMeetAt):'请选择有效时间')} · 最多提前 24 小时</small>
    <h4>集合点</h4>
    <div class="roomPointGrid" role="group" aria-label="选择集合点">${ROOM_MEET_POINTS.map(point=>btn('roomPoint:'+point,html(point),'chip '+(roomDraftMeetPoint===point?'on':''),'aria-pressed="'+(roomDraftMeetPoint===point)+'"')).join('')}</div>
    ${roomDialogError?`<p class="roomError" role="alert">${html(roomDialogError)}</p>`:''}
    <div class="actions">${btn('close','取消','secondary')}${btn('roomPlanSubmit',roomBusy?(editing?'正在保存…':'正在创建…'):(editing?'保存约定':'创建并邀请同学'),'primary',roomBusy?'disabled':'')}</div>
    <small>${editing?'保存后房间成员会看到新的约定时间和集合点。':'创建后会生成 6 位房间码、二维码与可复制邀请文案。'}</small>`)
  if(preserve&&dialog.open)dialog.scrollTop=y
  const input=el('#roomMeetCustom')
  if(input)input.oninput=()=>{
    const at=roomMeetAtFromLocal(input.value)
    roomDraftMeetAt=at;roomDialogError=''
    const preview=el('#roomMeetPreview')
    if(preview)preview.textContent=at?roomTimeText(at)+' · 最多提前 24 小时':'请输入有效时间'
    for(const chip of dialog.querySelectorAll('[data-act^="roomTime:"]')){chip.classList.remove('on');chip.setAttribute('aria-pressed','false')}
  }
}
function openRoomPlan(mode='create'){
  if(!origin){roomError='未连接共建服务，暂时无法创建房间';render();return}
  if(!auth.signedIn){login(()=>openRoomPlan(mode));return}
  if(mode==='edit'&&(!room||room.host!==auth.user?.id)){say('只有房主可以修改约定');return}
  roomPlanMode=mode;roomDialogError=''
  const now=Date.now(),current=Number(room?.meetAt)
  roomDraftMeetAt=mode==='edit'&&current>now&&current<=now+24*3600000?current:now+60*60000
  roomDraftMeetPoint=mode==='edit'&&validRoomMeetPoint(room?.meetPoint)?room.meetPoint:ROOM_MEET_POINTS[0]
  roomPlanSheet()
}
function createRoom(){openRoomPlan('create')}
async function submitRoomPlan(){
  if(roomBusy)return
  if(!origin||!auth.signedIn)return
  const now=Date.now(),editing=roomPlanMode==='edit',code=room?.code||''
  if(!validRoomMeetAt(roomDraftMeetAt,now)){roomDialogError='约定时间必须在当前时间之后，且最多提前 24 小时';roomPlanSheet(true);return}
  if(!validRoomMeetPoint(roomDraftMeetPoint)){roomDialogError='请选择白名单中的集合点';roomPlanSheet(true);return}
  roomBusy=true;roomDialogError='';roomPlanSheet(true)
  try{
    const body={meetAt:roomDraftMeetAt,meetPoint:roomDraftMeetPoint}
    if(editing){
      const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      if(!auth.signedIn||!room||room.code!==code)return
      room=data;roomError=''
    }else{
      const data=await request(origin+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs:state.prefs,...body})})
      if(!auth.signedIn)return
      acceptRoom(data);screen='group'
    }
    roomBusy=false;roomPlanMode='';roomDialogError='';roomContactError='';roomReminderKey='';dialog.close();render();say(editing?'约定时间和集合点已更新':'房间已创建，可复制邀请文案');maybeRefreshRoomReminder(room)
    if(editing)Promise.allSettled([loadRoomSquare(true),loadMyMeals(true),refreshAlerts()])
  }catch(err){
    roomBusy=false;roomDialogError=err.message||(editing?'修改约定失败':'创建房间失败');roomPlanSheet(true)
  }
}async function roomAction(action,body,successText,onSuccess=null){
  if(!room||!origin||!auth.signedIn||roomBusy)return false
  const code=room.code,owner=auth.user.id
  roomBusy=true;roomError=''
  if(screen==='group'&&!solo&&roomMode==='online'&&!dialog.open)render()
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})})
    if(!auth.signedIn||!room||room.code!==code||auth.user?.id!==owner)return false
    room=data;roomError='';onSuccess?.(data)
    if(successText)say(successText)
    if(['plan','decide'].includes(action))Promise.allSettled([loadRoomSquare(true),loadMyMeals(true),refreshAlerts()])
    if(room?.host===owner&&room?.listing)loadRoomApplications(code,true)
    return true
  }catch(err){
    if([404,410].includes(err.status)){room=null;roomCandidate='';rememberRoom('')}
    roomError=err.message||'房间同步失败，请重试';say(roomError)
    return false
  }finally{
    roomBusy=false
    if(auth.signedIn&&screen==='group'&&!solo&&roomMode==='online'&&!dialog.open)render()
  }
}
function voteRoom(place,vote){
  if(!ROOM_VOTES.includes(vote)||room?.decision)return
  roomAction('vote',{place,vote},'已记录投票：'+vote,()=>{roomCandidate=place})
}
function swapRoomDish(place,dish){
  if(!place||!dish||room?.decision)return
  roomAction('swap',{place,dish},'已换一道，仍然只在这个地点内选择')
}
function decideRoom(place){
  if(!room||room.decision||room.host!==auth.user?.id||roomBusy)return
  const at=Number(room.meetAt)||Date.now(),signals=crowdSignals()
  const picks=room.members.map(member=>{
    const dish=roomDishChoice(member,place,at,signals).dish
    return dish?{userId:member.id,dish:dish.id}:null
  })
  if(picks.some(pick=>!pick)){say('有人暂时没有可选菜，不能拍板');return}
  roomAction('decide',{place,picks},'已拍板，结果已同步给所有成员')
}
async function markRoomAte(){
  if(!room?.decision||!origin||!auth.signedIn||roomAteBusy)return
  const owner=auth.user,decision=room.decision
  const pick=decision.picks.find(item=>item.userId===owner.id)
  if(!pick){say('拍板结果中没有你的菜品');return}
  const at=Number(decision.decidedAt)||Date.now()
  if(state.history.some(item=>item.id===pick.dish&&Number(item.at)===at)){say('这份拍板菜品已记入你的用餐记录');return}
  roomAteBusy=true;if(screen==='group'&&!solo&&roomMode==='online'&&!dialog.open)render()
  try{
    const data=await request(origin+'/api/history/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:pick.dish,at}]})})
    if(owner!==auth.user)return
    state.history=cleanHistory([...cleanHistory(data.items),{id:pick.dish,at}])
    applyTaste(data);save();say('已记入我的用餐记录')
  }catch(err){
    if(owner===auth.user)say(err.message||'记录用餐失败，请重试')
  }finally{
    roomAteBusy=false
    if(auth.signedIn&&screen==='group'&&!solo&&roomMode==='online'&&!dialog.open)render()
  }
}function contactTypeLabel(type){return type==='qq'?'QQ 号':'微信号'}
function contactSheet(preserve=false){
  const y=preserve&&dialog.open?dialog.scrollTop:0,type=roomContactType==='qq'?'qq':'wechat'
  const limit=type==='qq'?12:20,value=html(roomContactValue).replaceAll('"','&quot;')
  sheet(`${heading('交换联系方式')}
    <p>仅支持微信号或 QQ 号，不支持手机号。只有双方都开启交换时才会显示对方明文。</p>
    <h4>联系方式类型</h4>
    <div class="segments" role="group" aria-label="联系方式类型">${[['wechat','微信号'],['qq','QQ 号']].map(([key,label])=>btn('contactType:'+key,label,type===key?'selected':'','aria-pressed="'+(type===key)+'"')).join('')}</div>
    <label for="roomContactValue">${contactTypeLabel(type)}</label>
    <input id="roomContactValue" name="contactValue" type="text" value="${value}" maxlength="${limit}" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="${type==='qq'?'numeric':'text'}" placeholder="${type==='qq'?'5–12 位数字':'6–20 位字母、数字、下划线或减号'}">
    <small>${type==='qq'?'QQ 号：5–12 位数字':'微信号：6–20 位字母、数字、下划线或减号'}</small>
    ${btn('contactShared',icon(Check)+'允许与房间成员双向交换'+(roomContactShared?icon(Check):''),'toggle '+(roomContactShared?'on':''),'aria-pressed="'+roomContactShared+'"')}
    ${roomContactError?`<p class="roomError" role="alert">${html(roomContactError)}</p>`:''}
    <div class="actions">${btn('close','取消','secondary')}${btn('contactSave',roomBusy?'正在保存…':'保存联系方式','primary',roomBusy?'disabled':'')}</div>
    <small>联系方式仅房间成员可见，房间结束即删除。你可以随时清空或关闭交换。</small>`)
  if(preserve&&dialog.open)dialog.scrollTop=y
  const input=el('#roomContactValue')
  if(input)input.oninput=()=>{roomContactValue=input.value;roomContactError=''}
}
function captureContactInput(){const input=el('#roomContactValue');if(input)roomContactValue=input.value}
function openContactEditor(){
  if(!room||room.closed)return
  const mine=room.members.find(member=>member.id===auth.user?.id),contact=mine?.contact||{}
  roomContactType=contact.type==='qq'?'qq':'wechat'
  roomContactValue=contact.filled?contact.value:''
  roomContactShared=!!contact.shared;roomContactError=''
  contactSheet()
}
async function submitContact(){
  if(roomBusy||!room||!origin||!auth.signedIn)return
  captureContactInput()
  const type=roomContactType==='qq'?'qq':'wechat',value=roomContactValue.trim()
  if(!value)roomContactError='请填写微信号或 QQ 号'
  else if(type==='wechat'&&!validRoomContact(type,value))roomContactError='微信号应为 6 到 20 位字母、数字、下划线或减号'
  else if(type==='qq'&&!validRoomContact(type,value))roomContactError='QQ 号应为 5 到 12 位数字'
  else roomContactError=''
  if(roomContactError){contactSheet(true);return}
  roomContactValue=value
  const code=room.code,owner=auth.user.id
  roomBusy=true;contactSheet(true)
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,value,shared:roomContactShared})})
    if(!auth.signedIn||!room||room.code!==code||auth.user?.id!==owner)return
    room=data;roomError='';roomBusy=false;dialog.close();render();say('联系方式已保存')
  }catch(err){
    if(owner!==auth.user)return
    roomBusy=false
    if([403,404,410].includes(err.status)){room=null;rememberRoom('');dialog.close();render();say(err.message||'房间已结束');return}
    roomContactError=err.message||'保存联系方式失败，请重试';contactSheet(true)
  }
}
function toggleRoomContact(){
  if(!room)return
  const mine=room.members.find(member=>member.id===auth.user?.id)
  if(!mine?.contact?.filled){openContactEditor();return}
  roomAction('contact',{shared:!mine.contact.shared},mine.contact.shared?'已关闭交换意愿':'已开启交换意愿')
}
function clearRoomContact(){roomAction('contact',{clear:true},'已清除联系方式')}
function sayRoom(phrase){
  if(!ROOM_PHRASES.includes(phrase)||room?.closed)return
  roomAction('say',{phrase},'已发送：'+phrase)
}async function joinRoom(raw=roomJoinCode||pendingRoom){
  const code=cleanRoomCode(raw)
  if(!validRoomCode(code)){
    roomError='请输入完整的 6 位房间码'
    if(!auth.signedIn)say(roomError)
    else if(screen==='group'&&!solo&&roomMode==='online')render()
    return
  }
  if(!origin){roomError='未连接共建服务，暂时无法加入房间';if(screen==='group'&&!solo&&roomMode==='online')render();return}
  roomJoinCode=code
  if(!auth.signedIn){pendingRoom=code;login(()=>joinRoom(code));return}
  if(roomBusy)return
  roomBusy=true;roomError='';roomEditing=false;render()
  let done=false
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs:state.prefs})})
    if(!auth.signedIn)return
    acceptRoom(data);screen='group';done=true;say('已加入房间 '+data.code)
    Promise.allSettled([loadRoomSquare(true),loadMyMeals(true),refreshAlerts()])
  }catch(err){
    if(err.status===404||err.status===410){rememberRoom('');pendingRoom='';clearInviteQuery()}
    roomError=err.message||'加入房间失败';say(roomError)
  }finally{roomBusy=false;if(auth.signedIn&&screen==='group'&&!solo&&roomMode==='online')render(done)}
}
async function updateRoomPrefs(prefs){
  if(!room||!origin||!auth.signedIn)return
  const code=room.code
  roomBusy=true;roomError=''
  if(screen==='group'&&!solo&&roomMode==='online'&&!dialog.open)render()
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/prefs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs})})
    if(!room||room.code!==code||!auth.signedIn)return
    room=data;roomError=''
  }catch(err){
    if(err.status===404||err.status===410){room=null;rememberRoom('')}
    roomError=err.message||'偏好同步失败，请重试';say(roomError)
  }finally{
    roomBusy=false
    if(room?.listing)loadRoomApplications(code,true)
    if(origin&&auth.signedIn)Promise.allSettled([loadRoomSquare(true),loadMyMeals(true)])
    if(auth.signedIn&&screen==='group'&&!solo&&roomMode==='online'&&!dialog.open)render()
  }
}
async function leaveRoom(){
  if(!room||!origin||!auth.signedIn||roomBusy)return
  const code=room.code
  roomBusy=true;roomError='';render()
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/leave',{method:'POST'})
    if(!auth.signedIn)return
    rememberRoom('')
    roomCandidate='';roomReminderKey=''
    if(data.closed){room=data;say('房间已结束')}
    else{room=null;say('已退出房间')}
  }catch(err){
    if(err.status===404||err.status===409||err.status===410){room=null;rememberRoom('');say('房间已结束')}
    else{roomError=err.message||'退出失败，请重试';say(roomError)}
  }finally{
    roomBusy=false
    if(origin&&auth.signedIn)Promise.allSettled([loadRoomSquare(true),loadMyMeals(true),refreshAlerts()])
    if(auth.signedIn&&screen==='group'&&!solo&&roomMode==='online')render()
  }
}
async function reconnectRoom(code,open=false){
  if(!origin||!auth.signedIn||roomRefreshing||roomBusy||!validRoomCode(code))return
  roomRefreshing=true
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code))
    if(!auth.signedIn)return
    if(!data.members.some(m=>m.id===auth.user.id)||data.closed){rememberRoom('');return}
    room=data;roomMode='online';solo=false;roomJoinCode='';roomError=''
    roomApps=[];roomAppsListing=null;roomAppsCode='';roomAppsStatus='idle';roomAppsError='';roomAppsSeq++;roomAppsCheckedAt=0;roomAppsSig=''
    if(data.host===auth.user.id&&data.listing)loadRoomApplications(data.code,true)
    if(open){screen='group';render(true)}
    else if(screen==='group'&&!dialog.open)render()
  }catch(err){
    if([403,404,410].includes(err.status))rememberRoom('')
  }finally{roomRefreshing=false}
}
async function pollRoom(){
  if(roomRefreshing||roomBusy||!origin||!auth.signedIn||!room||room.closed||document.hidden||dialog.open||screen!=='group'||solo||roomMode!=='online')return
  const code=room.code
  roomRefreshing=true
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code))
    if(!room||room.code!==code||screen!=='group'||solo||roomMode!=='online'||dialog.open)return
    if(!data.members.some(m=>m.id===auth.user.id)){
      room=null;rememberRoom('');roomError='你已不在这个房间中';render();return
    }
    const changed=data.revision!==room.revision||data.closed!==room.closed||data.listing?.status!==room.listing?.status
    room=data
    maybeRefreshRoomReminder(data)
    if(data.closed){rememberRoom('');roomError=''}
    else if(roomError.startsWith('连接'))roomError=''
    if(changed){
      render()
      if(data.host===auth.user.id&&data.listing)loadRoomApplications(code,true)
    }
    else{
      const sync=el('#roomSync')
      if(sync){sync.textContent=data.closed?'房间已结束':'所有人偏好自动同步';sync.dataset.state='ok'}
      if(data.host===auth.user.id&&data.listing&&['active','full'].includes(data.listing.status))loadRoomApplications(code,false,true)
    }
  }catch(err){
    if(err.status===403||err.status===404||err.status===410){
      room=null;rememberRoom('');roomError=err.message||'房间已结束'
      if(screen==='group'&&!solo&&roomMode==='online'&&!dialog.open)render()
    }else if(room&&!document.hidden){
      const sync=el('#roomSync')
      if(sync){sync.textContent='连接暂时中断，正在自动重试';sync.dataset.state='gap'}
    }
  }finally{roomRefreshing=false}
}
async function copyValue(value,label){
  let copied=false
  try{
    if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);copied=true}
  }catch{}
  if(!copied){
    try{
      const input=document.createElement('textarea')
      input.value=value;input.readOnly=true;input.style.position='fixed';input.style.opacity='0'
      document.body.append(input);input.select();copied=document.execCommand('copy');input.remove()
    }catch{}
  }
  say(copied?label+'已复制':'复制失败，请长按选择复制')
}
function prefsSummary(p){
  return [
    `${p.budget} 元内`,
    `步行 ${p.mins} 分钟`,
    p.taste==='不限'?'口味不限':`口味${p.taste}`,
    p.avoid?.length?'忌口 '+p.avoid.join('、'):'无忌口',
    p.open?'只看营业':'',
    p.skip?'排除近 7 天':''
  ].filter(Boolean).join(' · ')
}
function squareQuery(cursor='',limit=20){const q=new URLSearchParams();for(const key of ['area','tag','period'])if(squareFilter[key])q.set(key,squareFilter[key]);q.set('limit',String(limit));if(cursor)q.set('cursor',cursor);return '?'+q.toString()}
function resetSquareAndLoad(){squareSeq++;squareItems=[];squareNextCursor=null;squareHasMore=false;squarePageCount=0;squareLoadingMore=false;squareMoreError='';squareStatus='loading';loadRoomSquare(true)}
async function loadRoomSquare(force=false){
  if(!origin)return
  if(!force&&squareStatus==='ready'&&!squareLoading)return
  const seq=++squareSeq,owner=auth.user
  squareLoading=true;squareLoadingMore=false;squareError='';squareMoreError=''
  if(!squareItems.length)squareStatus='loading'
  else if(!dialog.open&&screen==='group'&&roomMode==='square')render()
  try{
    const data=await request(origin+'/api/room-square'+squareQuery('',20))
    if(seq!==squareSeq||owner!==auth.user)return
    squareItems=Array.isArray(data?.items)?data.items:[]
    squareNextCursor=data?.nextCursor||null;squareHasMore=!!data?.hasMore;squarePageCount=1
    if(data?.filters){
      squareMeta={areas:Array.isArray(data.filters.areas)?data.filters.areas:[...ROOM_SQUARE_AREAS],tags:Array.isArray(data.filters.tags)?data.filters.tags:[...ROOM_SQUARE_TAGS],periods:Array.isArray(data.filters.periods)?data.filters.periods:[...ROOM_SQUARE_PERIODS]}
    }
    squareStatus='ready'
  }catch(err){
    if(seq!==squareSeq||owner!==auth.user)return
    squareError=err.message||'公开约饭广场暂时不可用，请稍后重试'
    squareStatus=squareItems.length?'stale-error':'error'
  }finally{
    if(seq===squareSeq){squareLoading=false;if(!dialog.open&&screen==='group'&&roomMode==='square')render()}
  }
}
async function loadMoreRoomSquare(){
  if(!origin||!squareHasMore||!squareNextCursor||squareLoading||squareLoadingMore)return
  const seq=++squareSeq,owner=auth.user
  squareLoadingMore=true;squareMoreError=''
  if(!dialog.open&&screen==='group'&&roomMode==='square')render()
  try{
    const data=await request(origin+'/api/room-square'+squareQuery(squareNextCursor,20))
    if(seq!==squareSeq||owner!==auth.user)return
    const seen=new Set(squareItems.map(item=>item.id)),fresh=(Array.isArray(data?.items)?data.items:[]).filter(item=>!seen.has(item.id))
    squareItems=[...squareItems,...fresh];squareNextCursor=data?.nextCursor||null;squareHasMore=!!data?.hasMore;squarePageCount++
    if(data?.filters){
      squareMeta={areas:Array.isArray(data.filters.areas)?data.filters.areas:[...ROOM_SQUARE_AREAS],tags:Array.isArray(data.filters.tags)?data.filters.tags:[...ROOM_SQUARE_TAGS],periods:Array.isArray(data.filters.periods)?data.filters.periods:[...ROOM_SQUARE_PERIODS]}
    }
  }catch(err){
    if(seq!==squareSeq||owner!==auth.user)return
    squareMoreError=err.message||'加载更多失败，请重试'
  }finally{
    if(seq===squareSeq){squareLoadingMore=false;if(!dialog.open&&screen==='group'&&roomMode==='square')render()}
  }
}
function refreshRoomSquareSoft(){return squarePageCount>1||squareLoadingMore?Promise.resolve():loadRoomSquare(true)}
async function loadMyMeals(force=false){
  if(!origin||!auth.signedIn)return
  if(!force&&myMealsStatus==='ready'&&!myMealsLoading)return
  const seq=++myMealsSeq,owner=auth.user
  myMealsLoading=true;myMealsError=''
  if(!myMeals)myMealsStatus='loading'
  if(dialog.open&&rootSheet===myMealsSheet)myMealsSheet(true)
  else if(!dialog.open&&screen==='group'&&['square','online'].includes(roomMode))render()
  try{
    const data=await request(origin+'/api/my-room-activities')
    if(seq!==myMealsSeq||owner!==auth.user)return
    myMeals=data||null;myMealsStatus='ready'
  }catch(err){
    if(seq!==myMealsSeq||owner!==auth.user)return
    myMealsError=err.message||'我的约饭暂时不可用，请稍后重试'
    myMealsStatus=myMeals?'stale-error':'error'
  }finally{
    if(seq===myMealsSeq){
      myMealsLoading=false
      if(dialog.open&&rootSheet===myMealsSheet)myMealsSheet(true)
      else if(!dialog.open&&screen==='group'&&['square','online'].includes(roomMode))render()
    }
  }
}
function squareFilters(){
  const area=squareMeta.areas||ROOM_SQUARE_AREAS,tags=squareMeta.tags||ROOM_SQUARE_TAGS,periods=squareMeta.periods||ROOM_SQUARE_PERIODS
  const options=(all,items,current,label)=>`<option value="">${all}</option>`+items.map(item=>{const value=typeof item==='string'?item:item.id,text=typeof item==='string'?item:label(item);return `<option value="${html(value)}" ${current===value?'selected':''}>${html(text)}</option>`}).join('')
  const active=Object.values(squareFilter).some(Boolean)
  return `<div class="sqFilterGrid" aria-label="筛选公开饭局">
    <label>区域<select id="sqAreaFilter">${options('全部区域',area,squareFilter.area)}</select></label>
    <label>约饭标签<select id="sqTagFilter">${options('全部标签',tags,squareFilter.tag)}</select></label>
    <label>约定时段<select id="sqPeriodFilter">${options('全部时段',periods,squareFilter.period,id=>periodLabel(id))}</select></label>
  </div>${active?`<div class="sqFilterActive"><span>已按条件筛选</span>${btn('sqFilterClear',icon(X)+'清除筛选','chip')}</div>`:''}`
}
function squareMyButton(){
  const count=myMeals?.counts?.pending||0
  const label=auth.signedIn&&count?'我的约饭 · '+count+' 份待处理':'我的约饭'
  return btn('myMeals',icon(ClipboardList)+label,'secondary sqMyBtn')
}
function squareCard(item){
  const mineHost=myMeals?.hosted?.find(row=>row.id===item.id)
  const app=myMeals?.applications?.find(row=>row.listing?.id===item.id)
  let action=''
  if(mineHost)action=btn('myMeals',icon(ClipboardList)+'管理我的饭局','secondary')
  else if(!auth.signedIn)action=btn('sqApply:'+item.id,icon(UserPlus)+'登录后申请','primary')
  else if(!myMeals&&myMealsStatus!=='ready')action=btn('myMeals',icon(ClipboardList)+'查看我的约饭','secondary')
  else if(app?.status==='pending')action=btn('myMeals',icon(Clock3)+'申请待处理','secondary')
  else if(app?.status==='withdrawn')action=btn('sqApply:'+item.id,icon(UserPlus)+'重新申请加入','primary')
  else if(app&&applicationCanEnter(app))action=btn('sqEnterRoom:'+app.roomCode,icon(DoorOpen)+'已加入，进入房间','primary')
  else if(app)action=btn('myMeals',icon(ClipboardList)+html(app.statusText||'查看申请结果'),'secondary')
  else action=btn('sqApply:'+item.id,icon(UserPlus)+'申请加入','primary')
  const reportAction=auth.signedIn&&mineHost?'':(mineHost?'':btn('sqReport:'+item.id,icon(Flag)+'举报','link sqReportBtn'))
  const reasons=(item.reasons||[]).map(reason=>`<span class="sqReason">${icon(Sparkles)}${html(reason)}</span>`).join('')
  return `<article class="sqCard" data-listing-id="${html(item.id)}" aria-label="${html(item.hostName)}发起的公开饭局">
    <div class="sqCardHead"><div class="sqPills"><span class="metaPill">${html(item.area)}</span><span class="metaPill">${html(item.periodLabel||periodLabel(item.period))}</span></div><span class="sqSlots">${html(roomSlotsText(item.memberCount))}</span></div>
    <h3>${html(item.hostName)} 发起的饭局</h3>
    <div class="sqFacts"><span>${icon(Clock3)}${html(roomTimeText(item.meetAt))}</span><span>${icon(MapPin)}${html(item.meetPoint)}</span><span>${icon(Utensils)}${html(roomBudgetText(item.budgetMin,item.budgetMax))}</span></div>
    <div class="sqTags">${(item.tags||[]).map(tag=>`<span>${html(tag)}</span>`).join('')}</div>
    ${reasons?`<div class="sqReasons" aria-label="匹配提示">${reasons}</div>`:''}
    <div class="sqCardFoot">${action}${reportAction}</div>
  </article>`
}
function roomSquareBoard(){
  const head=`<div class="sqBoardHead"><div><span class="sqKicker">${icon(Megaphone)}公开招募</span><h2>公开约饭广场</h2><small>不认识也能先看结构化饭卡，申请经房主同意后加入</small></div>${squareMyButton()}</div>
    <p class="sqBoundary">${icon(Info)}<span>公开房卡不含房间码、成员名单、联系方式或偏好明细。申请与发布需登录，待审和未通过者不能读取房间。</span></p>`
  if(!origin)return `<section class="sqBoard" aria-label="公开约饭广场">${head}<div class="sqEmpty"><b>连接校园演示服务后浏览公开饭局</b><small>电脑服务提供公开房卡、申请审批与我的约饭；离线版继续保留一期同机和私密邀请说明。</small></div></section>`
  const filters=squareFilters()
  let content=''
  if(squareStatus==='loading'&&!squareItems.length)content=`<div class="sqLoading" role="status" aria-busy="true"><span class="alertSkeleton"></span><div><b>正在读取公开约饭…</b><small>只展示仍在招募、未满员、未结束且未过期的饭局。</small></div></div>`
  else if(squareStatus==='error'&&!squareItems.length)content=`<div class="sqError" role="alert">${icon(CircleAlert)}<div class="grow"><b>公开约饭广场读取失败</b><small>${html(squareError||'请检查网络后重试')}</small></div>${btn('sqRetry',icon(RotateCw)+'重试','secondary')}</div>`
  else{
    const ranked=rankPublicRooms(squareItems,{signedIn:auth.signedIn,prefs:state.prefs,tasteProfile,now:Date.now()})
    const stale=squareStatus==='stale-error'?`<div class="sqStale" role="alert"><span>刷新失败，显示上次结果。${html(squareError)}</span>${btn('sqRetry','重试','link')}</div>`:''
    const active=Object.values(squareFilter).some(Boolean)
    const pager=ranked.length?`<div class="sqPager" data-loaded="${ranked.length}" data-has-more="${squareHasMore}"><div><b>已显示 ${ranked.length} 场</b><small>${squareHasMore?'还有更多符合当前条件的饭局':'已显示全部符合当前条件的饭局'}</small></div>${squareHasMore?btn('sqLoadMore',icon(squareLoadingMore?RotateCw:Plus)+(squareLoadingMore?'正在加载更多…':squareMoreError?'重试加载更多':'加载更多饭局'),'secondary',squareLoadingMore?'disabled':''):'<span class="sqEnd">已到底</span>'}</div>${squareMoreError?`<div class="sqError compact" role="alert">${icon(CircleAlert)}<div class="grow"><b>加载更多失败</b><small>${html(squareMoreError)}</small></div>${btn('sqLoadMore',icon(RotateCw)+'重试','secondary')}</div>`:''}`:''
    content=stale+(ranked.length?`<div class="sqList">${ranked.map(squareCard).join('')}</div>${pager}`:`<div class="sqEmpty"><b>${active?'没有符合当前筛选的公开饭局':'暂无可申请的公开饭局'}</b><small>${active?'放宽区域、标签或时段后再看看。':'房主主动发布后会出现在这里；满员、拍板、结束或过期会自动下架。'}</small>${active?btn('sqFilterClear',icon(X)+'清除筛选','secondary'):''}</div>`)
  }
  return `<section class="sqBoard" aria-label="公开约饭广场"><div class="sqHead">${head}</div><div class="sqFilterBox"><div class="line sqFilterTop"><b>筛选饭局</b><div class="sqFilterActions"><small>${squareLoading?'正在更新…':squareLoadingMore?'正在加载更多…':'游客也可按条件浏览'}</small>${btn('sqRefresh',icon(RotateCw)+'刷新','link',squareLoading?'disabled':'')}</div></div>${filters}</div>${content}<small class="sqPrivacyFoot">匹配提示只针对当前已加载且符合条件的结果排序，不代表对全站未加载饭局的排名；游客和画像不足时按约定时间稳定排序，不显示虚构合拍分。</small></section>`
}
function myApplicationCard(app){
  const listing=app.listing||{},canEnter=applicationCanEnter(app),canWithdraw=applicationCanWithdraw(app)
  const action=canWithdraw?btn('sqWithdraw:'+app.id,icon(X)+'撤回申请','chip',squareActionBusy?'disabled':''):canEnter?btn('sqEnterRoom:'+app.roomCode,icon(DoorOpen)+'进入房间','primary sqInlineAction',''):''
  return `<article class="sqMealCard" data-application-id="${app.id}">
    <div class="sqMealTop"><div class="grow"><b>${html(listing.hostName||'房主')} 发起的饭局</b><small>${html(roomTimeText(listing.meetAt))} · ${html(listing.meetPoint||'集合点')}</small></div><span class="sqStatus ${html(app.status)}">${html(app.statusText||'')}</span></div>
    <div class="sqMiniMeta"><span>${html(listing.area||'校园')}</span><span>${html(roomBudgetText(listing.budgetMin,listing.budgetMax))}</span><span>${(listing.tags||[]).slice(0,3).map(tag=>html(tag)).join(' · ')}</span></div>
    ${canEnter?`<div class="sqRoomCodeLine"><small>房间码 · 仅成员可见</small><b>${html(String(app.roomCode).slice(0,3))} ${html(String(app.roomCode).slice(3))}</b></div>`:''}
    ${action?`<div class="sqMealActions">${action}</div>`:''}
  </article>`
}
function hostedMealCard(row){
  const code=validRoomCode(row.roomCode)?row.roomCode:''
  const open=!!row.roomOpen&&!!code
  return `<article class="sqMealCard hosted" data-hosted-listing="${html(row.id)}">
    <div class="sqMealTop"><div class="grow"><b>${html(row.area)} · ${html(row.meetPoint)}</b><small>${html(roomTimeText(row.meetAt))} · ${html(roomSlotsText(row.memberCount))}</small></div><span class="sqStatus ${html(row.status)}">${html(row.statusText||'')}</span></div>
    <div class="sqMiniMeta"><span>${html(roomBudgetText(row.budgetMin,row.budgetMax))}</span><span>${(row.tags||[]).map(tag=>html(tag)).join(' · ')}</span>${row.pendingCount?`<span class="sqPendingHint">${row.pendingCount} 份待处理申请</span>`:''}</div>
    ${open?`<div class="sqMealActions">${btn('sqEnterRoom:'+code,icon(DoorOpen)+'进入房间管理','secondary sqInlineAction')}</div>`:''}
  </article>`
}
function myMealsSheet(keepScroll=false){
  const scrollY=keepScroll&&dialog.open&&rootSheet===myMealsSheet?dialog.scrollTop:0
  rootSheet=myMealsSheet
  let body=''
  if(!origin)body=`<div class="sqEmpty"><b>当前离线</b><small>连接校园演示服务后可查看申请进度、已通过饭局与主办记录。</small></div>`
  else if(!auth.signedIn)body=`<section class="alertGuestGate"><span class="alertGuestIcon">${icon(ClipboardList)}</span><div><b>登录后查看我的约饭</b><p>待处理申请、已通过的饭局、主办记录与历史状态都按账号隔离。</p></div></section>${btn('login',icon(UserRound)+'登录或注册','primary')}`
  else if(myMealsStatus==='loading'&&!myMeals)body=`<div class="sqLoading" role="status" aria-busy="true"><span class="alertSkeleton"></span><div><b>正在整理我的约饭…</b><small>同步申请进度、已通过饭局与主办记录。</small></div></div>`
  else if(myMealsStatus==='error'&&!myMeals)body=`<div class="sqError" role="alert">${icon(CircleAlert)}<div class="grow"><b>我的约饭读取失败</b><small>${html(myMealsError||'请稍后重试')}</small></div>${btn('sqRefreshMy',icon(RotateCw)+'重试','secondary')}</div>`
  else if(!myMeals)body=`<div class="sqEmpty"><b>暂无记录</b><small>申请公开饭局或发布房间后会显示在这里。</small></div>`
  else{
    const apps=Array.isArray(myMeals.applications)?myMeals.applications:[],hosted=Array.isArray(myMeals.hosted)?myMeals.hosted:[]
    const pending=apps.filter(app=>app.status==='pending')
    const approved=apps.filter(app=>app.status==='approved'&&app.roomActive&&applicationCanEnter(app))
    const activeIds=new Set(approved.map(app=>app.id)),history=apps.filter(app=>app.status!=='pending'&&!activeIds.has(app.id))
    const stale=myMealsStatus==='stale-error'?`<div class="sqStale" role="alert"><span>刷新失败，显示上次结果。${html(myMealsError)}</span>${btn('sqRefreshMy','重试','link')}</div>`:''
    const section=(title,note,items,empty)=>`<section class="myMealsSection"><div class="sqSectionHead"><div><h3>${title}</h3><small>${note}</small></div><span class="metaPill">${items.length}</span></div>${items.length?items.join(''):`<div class="sqEmpty compact"><b>${empty}</b></div>`}</section>`
    body=`${stale}<section class="myMealsSummary"><div><small>待处理申请</small><b>${Number(myMeals.counts?.pending||0)}</b></div><div><small>已通过</small><b>${Number(myMeals.counts?.approved||0)}</b></div><div><small>历史记录</small><b>${Number(myMeals.counts?.history||0)}</b></div><div><small>我主办的</small><b>${Number(myMeals.counts?.hosted||0)}</b></div></section>
      ${section('待处理申请','房主处理前可撤回；撤回后在房卡仍公开且未达限额时可重提',pending.map(myApplicationCard),'暂无待处理申请')}
      ${section('已通过的饭局','通过后才显示房间码；进入后沿用一期候选、投票、拍板、联系方式与提醒',approved.map(myApplicationCard),'还没有已通过的饭局')}
      ${section('我主办的饭局','每个账号最多同时公开招募 '+ROOM_PUBLISH_LIMIT+' 个房间；满员、拍板、结束或过期自动下架',hosted.map(hostedMealCard),'还没有主办记录')}
      ${section('历史记录','婉拒、撤回、移出、满员、下架、结束或过期的最终状态保留在此',history.map(myApplicationCard),'暂无历史记录')}
      <small class="sqPrivacyFoot">我的约饭仅在当前登录账号下可见；待审、被婉拒、撤回或被移出的申请不会获得房间码。</small>`
  }
  const title=heading('我的约饭')+`<div class="myMeals"><div class="sqSheetToolbar"><small>账号隔离 · 申请与房间通知仅应用内前台可见</small>${btn('sqRefreshMy',icon(RotateCw)+(myMealsLoading?'刷新中…':'刷新'),'link',myMealsLoading?'disabled':'')}</div>${body}</div>`
  sheet(title,true)
  if(keepScroll)dialog.scrollTop=scrollY
}
function openMyMeals(){
  if(!origin){say('连接校园演示服务后可查看我的约饭');return}
  if(!auth.signedIn){login(()=>openMyMeals());return}
  parentSheet=dialog.open&&rootSheet&&rootSheet!==myMealsSheet?rootSheet:null
  rootSheet=myMealsSheet
  myMealsSheet()
  loadMyMeals(true)
}
function squareApplySheet(keepScroll=false){
  if(!sqApplyListing||!sqApplyPrefs)return
  const scrollY=keepScroll&&dialog.open?dialog.scrollTop:0,item=sqApplyListing,p=sqApplyPrefs
  const chips=(prefix,values,current,label,extra='')=>values.map(value=>{const on=current===value;return btn(prefix+value,label(value),'chip '+(on?'on':''),'aria-pressed="'+on+'" '+extra)}).join('')
  sheet(`${heading('申请加入公开饭局')}
    <section class="sqApplyTarget"><div class="line"><div><small>申请对象</small><h3>${html(item.hostName)} 发起的饭局</h3></div><span class="sqStatus active">${html(roomSlotsText(item.memberCount))}</span></div><p>${html(roomTimeText(item.meetAt))} · ${html(item.meetPoint)} · ${html(roomBudgetText(item.budgetMin,item.budgetMax))}</p><div class="sqTags">${(item.tags||[]).map(tag=>`<span>${html(tag)}</span>`).join('')}</div></section>
    <p class="sqApplyNotice">${icon(Info)}<span>以下预算、口味等申请标签只会提供给房主审批并作为通过后的初始偏好，不显示在公开房卡上。通过前你看不到房间码、成员、动态和联系方式。</span></p>
    <h4>预算上限</h4><div class="options sqApplyOptions" role="group" aria-label="申请预算">${chips('sqApplyBudget:',ROOM_SQUARE_BUDGETS,p.budget,b=>b+' 元内')}</div>
    <h4>口味</h4><div class="options sqApplyOptions" role="group" aria-label="申请口味">${chips('sqApplyTaste:',ROOM_SQUARE_TASTES,p.taste,t=>t)}</div>
    <h4>步行范围</h4><div class="options sqApplyOptions" role="group" aria-label="申请步行范围">${chips('sqApplyMins:',ROOM_SQUARE_MINS,p.mins,m=>m+' 分钟内')}</div>
    <h4>忌口标签</h4><div class="options sqApplyOptions" role="group" aria-label="申请忌口">${ROOM_SQUARE_AVOID.map(a=>{const on=(p.avoid||[]).includes(a);return btn('sqApplyAvoid:'+a,html(a),'chip '+(on?'on':''),'aria-pressed="'+on+'"')}).join('')}</div>
    <small>最多同时保留 ${ROOM_APPLICATION_LIMIT} 份待处理申请；每间房只能有一份有效待审申请，撤回后可重提。</small>
    ${sqApplyError?`<p class="roomError" role="alert">${html(sqApplyError)}</p>`:''}
    <div class="actions"><button type="button" class="secondary" data-act="close">取消</button>${btn('sqApplySubmit',sqApplyBusy?'正在提交…':'提交加入申请','primary',sqApplyBusy?'disabled':'')}</div>`)
  if(keepScroll)dialog.scrollTop=scrollY
}
function openSquareApply(id){
  if(!origin||!auth.signedIn){login(()=>openSquareApply(id));return}
  const item=squareItems.find(row=>row.id===id)
  if(!item){say('该饭局可能已下架，请刷新广场');loadRoomSquare(true);return}
  sqApplyListing=item;sqApplyPrefs={...state.prefs,avoid:[...(state.prefs.avoid||[])]};sqApplyError='';sqApplyBusy=false
  parentSheet=null;squareApplySheet()
}
async function submitSquareApply(){
  if(sqApplyBusy||!sqApplyListing||!sqApplyPrefs||!origin||!auth.signedIn)return
  const owner=auth.user,id=sqApplyListing.id,prefs={...sqApplyPrefs,avoid:[...sqApplyPrefs.avoid]}
  sqApplyBusy=true;sqApplyError='';squareApplySheet(true)
  try{
    await request(origin+'/api/room-listings/'+id+'/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs})})
    if(owner!==auth.user)return
    sqApplyBusy=false;dialog.close();rootSheet=parentSheet=null;say('申请已提交，等待房主处理')
    await Promise.all([loadMyMeals(true),loadRoomSquare(true),refreshAlerts()])
  }catch(err){
    if(owner!==auth.user)return
    sqApplyBusy=false;sqApplyError=err.message||'提交申请失败，请重试';squareApplySheet(true)
  }
}
function squareReportSheet(keepScroll=false){
  if(!sqReportListing)return
  const scrollY=keepScroll&&dialog.open?dialog.scrollTop:0,item=sqReportListing
  sheet(`${heading('举报公开房卡')}
    <section class="sqApplyTarget"><small>被举报房卡</small><h3>${html(item.hostName)} 发起的饭局</h3><p>${html(roomTimeText(item.meetAt))} · ${html(item.meetPoint)} · ${html(item.area)}</p></section>
    <p class="sqApplyNotice">${icon(Flag)}<span>举报只提交给管理员复核，不会公开举报人。管理员可驳回举报或下架公开内容；同一账号对同一房卡只能举报一次。</span></p>
    <h4>受控举报理由</h4><div class="sqReportReasons" role="group" aria-label="举报理由">${ROOM_REPORT_REASONS.map(reason=>btn('sqReportReason:'+reason.code,html(reason.label),'chip '+(sqReportReason===reason.code?'on':''),'aria-pressed="'+(sqReportReason===reason.code)+'"')).join('')}</div>
    ${sqReportError?`<p class="roomError" role="alert">${html(sqReportError)}</p>`:''}
    <div class="actions"><button type="button" class="secondary" data-act="close">取消</button>${btn('sqReportSubmit',sqReportBusy?'正在提交…':'提交举报','primary',sqReportBusy||!sqReportReason?'disabled':'')}</div>
    <small>只处理公开房卡，不提供自由聊天、私信或公开联系方式。</small>`)
  if(keepScroll)dialog.scrollTop=scrollY
}
function openSquareReport(id){
  if(!origin||!auth.signedIn){login(()=>openSquareReport(id));return}
  const item=squareItems.find(row=>row.id===id)
  if(!item){say('该房卡已不在公开广场');loadRoomSquare(true);return}
  sqReportListing=item;sqReportReason='';sqReportError='';sqReportBusy=false;parentSheet=null;squareReportSheet()
}
async function submitSquareReport(){
  if(sqReportBusy||!sqReportListing||!sqReportReason||!auth.signedIn)return
  const owner=auth.user
  sqReportBusy=true;sqReportError='';squareReportSheet(true)
  try{
    const result=await request(origin+'/api/room-listings/'+sqReportListing.id+'/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reasonCode:sqReportReason})})
    if(owner!==auth.user)return
    sqReportBusy=false;dialog.close();rootSheet=parentSheet=null;say(result?.notice||'已提交举报，等待管理员处理')
    await loadRoomSquare(true)
  }catch(err){
    if(owner!==auth.user)return
    sqReportBusy=false;sqReportError=err.message||'提交举报失败，请重试';squareReportSheet(true)
  }
}
async function withdrawSquareApplication(id){
  if(!id||!auth.signedIn||squareActionBusy)return
  const owner=auth.user;squareActionBusy='withdraw:'+id;if(dialog.open&&rootSheet===myMealsSheet)myMealsSheet(true)
  try{
    await request(origin+'/api/room-applications/'+id+'/withdraw',{method:'POST'})
    if(owner!==auth.user)return
    say('申请已撤回；房卡仍公开时可在限额内重新申请')
    await Promise.all([loadMyMeals(true),loadRoomSquare(true),refreshAlerts()])
  }catch(err){if(owner===auth.user)say(err.message||'撤回申请失败，请重试')}
  finally{squareActionBusy='';if(dialog.open&&rootSheet===myMealsSheet)myMealsSheet(true);else if(!dialog.open&&screen==='group')render()}
}
async function enterTrackedRoom(code){
  if(!origin||!auth.signedIn||!validRoomCode(code)||squareActionBusy)return
  const owner=auth.user;squareActionBusy='enter:'+code;if(dialog.open&&rootSheet===myMealsSheet)myMealsSheet(true)
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code))
    if(owner!==auth.user)return
    if(!Array.isArray(data.members)||!data.members.some(member=>member.id===owner.id))throw Error('你不在这个房间中')
    dialog.close();parentSheet=rootSheet=null;acceptRoom(data);screen='group';roomMode='online';solo=false
    render(true)
    if(data.host===owner.id)loadRoomApplications(code,true)
    say(data.closed?'已打开已结束房间':'已进入房间')
    Promise.all([loadRoomSquare(true),loadMyMeals(true),refreshAlerts()]).catch(()=>{})
  }catch(err){if(owner===auth.user)say(err.message||'进入房间失败，请重试')}
  finally{squareActionBusy='';if(!dialog.open&&screen==='group'&&['square','online'].includes(roomMode))render()}
}
function roomRemaining(info){
  const left=Math.max(0,Number(info.expires||0)-Number(info.now??Date.now()))
  if(left<60000)return '即将过期'
  const hours=Math.floor(left/3600000),mins=Math.floor(left%3600000/60000)
  return hours?`剩余约 ${hours} 小时${mins?` ${mins} 分`:''}`:`剩余约 ${Math.max(1,mins)} 分钟`
}
function roomConflictReason(members,now=Date.now()){
  const signals=crowdSignals()
  const empty=members.filter(m=>select(m.prefs,[],state.report,now,{signals}).length===0)
  if(empty.length)return html(empty.map(m=>m.username).join('、'))+' 在约定时间没有可选菜，请适当放宽预算、步行范围或口味。'
  return '每个人都能选到菜，但按约定时间的营业状态，这些菜不在同一个地点。可以试试放宽步行范围或调整口味。'
}
function roomDishChoice(member,placeId,at,signals=crowdSignals()){
  const swapped=Array.isArray(member?.swapped)?member.swapped.map(String):[],used=new Set(swapped)
  const options=select(member.prefs,[],state.report,at,{signals}).filter(m=>m.place.id===placeId)
  const fresh=options.filter(m=>!used.has(m.id))
  return {dish:nextRoomDish(options,swapped)||options[0]||null,options,fresh,used}
}
function roomDecisionCard(info){
  const decision=info.decision
  if(!decision)return ''
  const at=Number(info.meetAt)||Date.now(),mine=auth.user?.id
  const pick=decision.picks.find(item=>item.userId===mine)
  const decidedAt=Number(decision.decidedAt)||0
  const eaten=!!pick&&state.history.some(item=>item.id===pick.dish&&Number(item.at)===decidedAt)
  const rows=decision.picks.map((item,index)=>`<article class="roomDecisionPick${item.userId===mine?' me':''}">
    <span class="roomPickNo" aria-hidden="true">${index+1}</span>
    <div class="grow"><b>${html(item.username)}${item.userId===mine?' · 我':''}</b><small>${html(item.dishName)}</small></div>
  </article>`).join('')
  return `<section class="roomDecisionCard" aria-label="拍板结果">
    <div class="roomDecisionHead"><div><small>拍板结果</small><h2>${html(decision.placeName)}</h2></div><span class="metaPill">已拍板</span></div>
    <div class="roomDecisionMeta">
      <div><small>约定时间</small><b>${html(roomTimeText(at))}</b></div>
      <div><small>集合点</small><b>${html(info.meetPoint)}</b></div>
      <div><small>拍板人</small><b>${html(decision.decidedByName)}</b></div>
    </div>
    <h3 class="roomDecisionTitle">每人的菜</h3>
    <div class="roomDecisionPicks">${rows}</div>
    <div class="roomDecisionActions">
      ${btn('roomCopy:result','复制结果卡','secondary')}
      ${btn('roomCopy:invite','复制邀请文案','secondary')}
      ${btn('roomAte',eaten?'已记入我的记录':roomAteBusy?'正在记录…':'我吃了',eaten?'secondary roomAteDone':'primary',eaten||roomAteBusy?'disabled':'')}
    </div>
    <small>每人手动点“我吃了”才会记入自己的用餐记录；不会自动写入，也不等同于真实消费账单。</small>
  </section>`
}
function roomContactSection(info){
  const mine=info.members.find(member=>member.id===auth.user?.id)
  const items=info.members.map(member=>{
    const isMine=member.id===auth.user?.id,contact=member.contact||{}
    let text='未填写',state='未填写',ready=false
    if(isMine){
      if(contact.filled){text=contactTypeLabel(contact.type)+'：'+contact.value;state=contact.shared?'已开启交换':'未开启交换';ready=!!contact.shared}
      else{text='尚未填写微信号或 QQ 号';state='仅自己可见'}
    }else if(contact.exchanged&&contact.value){
      text=contactTypeLabel(contact.type)+'：'+contact.value;state='已互相交换';ready=true
    }else if(contact.filled){text='已填写、未交换';state='等待双方同意'}
    return `<article class="roomContactItem${isMine?' me':''}">
      <span class="roomAvatar" aria-hidden="true">${html(Array.from(member.username)[0]||'?')}</span>
      <div class="grow"><div class="roomMemberName"><b>${html(member.username)}</b>${isMine?'<span class="metaPill">我</span>':''}</div><small>${html(text)}</small></div>
      <span class="roomContactState${ready?' ready':''}">${html(state)}</span>
    </article>`
  }).join('')
  const filled=!!mine?.contact?.filled
  return `<section class="roomContactPanel" aria-label="联系方式交换">
    <div class="line"><h3>联系方式交换</h3><span class="metaPill">双向同意可见</span></div>
    <p class="roomContactNotice">${icon(Info)}<span>联系方式仅房间成员可见，房间结束即删除。仅支持微信号或 QQ 号，不支持手机号。</span></p>
    <div class="roomContactList">${items}</div>
    <div class="roomContactActions">
      ${btn('contactEdit',filled?'修改我的联系方式':'填写我的联系方式','secondary',roomBusy?'disabled':'')}
      ${filled?btn('contactToggle',mine.contact.shared?'关闭交换意愿':'开启交换意愿','secondary',roomBusy?'disabled':''):''}
      ${filled?btn('contactClear','清除联系方式','secondary roomContactClear',roomBusy?'disabled':''):''}
    </div>
  </section>`
}
function roomActivitySection(info){
  const events=Array.isArray(info.events)?[...info.events].reverse().slice(0,20):[]
  const eventRows=events.map(event=>`<article class="roomEvent">
    <div class="roomEventTop"><b>${html(event.byName||'成员')}</b><time>${html(roomTimeText(event.at))}</time></div>
    <p>${html(event.text||'')}</p>
  </article>`).join('')
  return `<section class="roomActivity" aria-label="房间短语与动态">
    <div class="line"><div><h3>约饭动态</h3><small>只支持预设短语，不提供自由聊天 · 最近 ${events.length}/20 条</small></div></div>
    <div class="roomPhraseRow" role="group" aria-label="发送预设短语">${ROOM_PHRASES.map(phrase=>btn('roomSay:'+phrase,html(phrase),'chip',roomBusy?'disabled':'')).join('')}</div>
    <div class="roomActivityStrip" role="log" aria-live="polite" aria-label="房间动态条">${eventRows||'<div class="roomActivityEmpty">暂无房间动态。发送上方预设短语后，房间成员都会看到。</div>'}</div>
  </section>`
}function roomCandidateCard(info,match,at,signals,selectedId){
  const place=match.place,summary=roomVoteSummary(info.members,place.id),mine=auth.user?.id
  const mineMember=info.members.find(member=>member.id===mine),myVote=String(mineMember?.votes?.[place.id]||'')
  const active=place.id===selectedId,locked=!!info.decision||roomBusy
  const openStatus=status(place,state.report,at),open=openStatus==='营业时段'||openStatus==='已出摊'
  const where=[place.shop&&place.shop!==place.name?place.shop:'',place.location].filter(Boolean).join(' · ')
  return `<article class="roomCandidate${active?' selected':''}">
    ${btn('roomCandidate:'+place.id,`<span class="grow"><b>${html(place.name)}</b><small>${html(where)} · 步行 ${place.mins} 分钟</small></span>`+(active?icon(Check):icon(ChevronRight)),'roomCandidatePick','aria-pressed="'+active+'"')}
    <p class="roomCandidateStatus"><span class="roomStatusDot ${open?'open':'rest'}"></span>按约定时间 ${html(roomTimeText(at))}：${html(openStatus)}</p>
    <div class="roomVoteSummary" aria-label="${html(place.name)} 的票数"><span>想去 ${summary['想去']}</span><span>都行 ${summary['都行']}</span><span>不想去 ${summary['不想去']}</span><b>我的投票：${html(myVote||'未投')}</b></div>
    <div class="roomVoteActions" role="group" aria-label="给${html(place.name)}投票">${ROOM_VOTES.map(vote=>btn('roomVote:'+place.id+':'+vote,vote,'chip '+(myVote===vote?'on':''),'aria-pressed="'+(myVote===vote)+'" '+(locked?'disabled':''))).join('')}</div>
  </article>`
}
function roomTogether(info){
  if(info.members.length<2)return `<section class="roomWaiting"><h3>等待饭搭子加入</h3><p>把房间码或邀请文案发给同学。对方加入后，这里会列出全部共同候选地点，并按每个人的偏好和约定时间计算。</p><small>最多 5 人 · 约定时间最多提前 24 小时</small></section>`
  const at=Number(info.meetAt)||Date.now(),signals=crowdSignals()
  const matches=together(info.members.map(m=>m.prefs),state.report,at,signals)
  if(!matches.length)return `<section class="blank roomConflict"><h3>暂时没有共同地点</h3><p>${roomConflictReason(info.members,at)}</p><small>每位成员都可以点“修改偏好”，调整后会自动重新计算。</small></section>`
  if(info.decision?.place)roomCandidate=info.decision.place
  if(!matches.some(match=>match.place.id===roomCandidate))roomCandidate=matches[0].place.id
  const selected=matches.find(match=>match.place.id===roomCandidate)||matches[0],place=selected.place
  const mine=auth.user?.id,isHost=info.host===mine,decided=!!info.decision
  const picks=info.members.map(member=>({member,...roomDishChoice(member,place.id,at,signals)}))
  const allHaveDish=picks.every(item=>item.dish)
  const rows=picks.map(({member,dish,fresh,used})=>{
    const isMine=member.id===mine
    const canSwap=!decided&&isMine&&dish&&fresh.length>1&&used.size<3&&!roomBusy
    const label=decided?'已拍板':used.size>=3?'已换 3 道':fresh.length<=1?(used.size?'已轮换':'仅一道可选'):'换一道'
    return `<article class="roomPick${isMine?' me':''}">
      <span class="roomAvatar" aria-hidden="true">${html(Array.from(member.username)[0]||'?')}</span>
      <div class="grow"><b>${html(member.username)}${isMine?' · 我':''}</b><small>${dish?html(dish.name)+' · ¥'+dish.price+' · '+html(dish.taste):'当前没有符合条件的一道菜'}</small></div>
      ${isMine?btn('roomSwap:'+place.id+':'+(dish?.id||''),label,'secondary roomSwap',canSwap?'':'disabled'):'<span class="roomSwapHint">本人在自己设备换菜</span>'}
    </article>`
  }).join('')
  const openStatus=status(place,state.report,at)
  return `${roomDecisionCard(info)}
    <section class="roomCandidates" aria-label="全部共同候选地点">
      <div class="line below"><div><h3>共同候选 · ${matches.length} 处</h3><small>全部共同地点均可切换；票数实时同步</small></div><span class="metaPill">全员可见</span></div>
      <div class="roomCandidateList">${matches.map(match=>roomCandidateCard(info,match,at,signals,place.id)).join('')}</div>
    </section>
    <section class="panel roomSelectedPlan" aria-label="当前候选地点和每人的菜">
      <div class="line"><div><small>当前候选</small><h2>${html(place.name)}</h2></div>${btn('locate:'+place.id,icon(MapPin)+'地图','link')}</div>
      <p>${hours(place)} · 按约定时间 ${html(roomTimeText(at))}：${html(openStatus)}</p>
      <h3>每人一道菜</h3>
      <div class="roomPicks">${rows}</div>
      ${isHost&&!decided?`<div class="roomDecideActions">${btn('roomDecide:'+place.id,'拍板这个地点','primary roomDecide',allHaveDish&&!roomBusy?'':'disabled')}<small>拍板后会生成全员可见的结果卡；每人必须手动点“我吃了”才会写入自己的记录。</small></div>`:''}
      ${!isHost&&!decided?'<small class="roomDecideHint">房主可以参考投票和每人的菜，再决定拍板地点。</small>':''}
    </section>`
}function localGroup(){
  const result=together(group,state.report,Date.now(),crowdSignals())[0]
  return `<div class="line below"><h3>一起吃 · ${group.length} 人</h3><div>${btn('less',icon(Minus),'round','aria-label="减少成员"')} ${btn('more',icon(Plus),'round','aria-label="增加成员"')}</div></div>
    ${group.map((p,i)=>`<div class="person"><b>${i+1} 号</b>${btn('person:'+i,p.budget+' 元内 · '+p.taste+' · '+(p.avoid.length?'忌口 '+p.avoid.length:'无忌口')+icon(ChevronRight),'location')}</div>`).join('')}
    ${result?`<section class="panel"><h2>一起去${result.place.name}</h2><p>${hours(result.place)} · ${status(result.place,state.report)}</p>
    ${result.picks.map((m,i)=>row(m,(i+1)+' 号 · '+m.taste)).join('')}
    ${btn('locate:'+result.place.id,'在地图上看','primary')}</section>`:'<section class="blank"><h3>找不到共同地点</h3><p>有人没有符合条件的菜，或合适的菜在不同地点。试试调整预算或口味。</p></section>'}`
}
async function refreshCurrentRoom(code=room?.code){
  if(!origin||!auth.signedIn||!validRoomCode(code))return null
  const owner=auth.user,data=await request(origin+'/api/rooms/'+encodeURIComponent(code))
  if(owner!==auth.user||!room||room.code!==code)return null
  room=data;roomError='';return data
}
async function loadRoomApplications(code=room?.code,force=false,quiet=false){
  if(!origin||!auth.signedIn||!room||room.host!==auth.user?.id||!validRoomCode(code))return
  if(!force&&roomAppsCode===code&&roomAppsStatus==='ready'&&Date.now()-roomAppsCheckedAt<2800)return
  const seq=++roomAppsSeq,owner=auth.user
  let changed=!quiet
  if(roomAppsCode!==code){roomAppsCode=code;roomApps=[];roomAppsListing=null;roomAppsSig='';roomAppsCheckedAt=0;changed=true}
  if(!quiet){roomAppsStatus=roomApps.length?'refreshing':'loading';roomAppsError=''}
  if(!quiet&&!dialog.open&&screen==='group'&&roomMode==='online'&&room?.code===code)render()
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/applications')
    if(seq!==roomAppsSeq||owner!==auth.user||!room||room.code!==code||room.host!==owner.id)return
    const items=Array.isArray(data.items)?data.items:[],listing=data.listing||null,nextSig=JSON.stringify({items,listing})
    changed=changed||nextSig!==roomAppsSig
    roomApps=items;roomAppsListing=listing;roomAppsSig=nextSig;roomAppsStatus='ready';roomAppsError='';roomAppsCheckedAt=Date.now()
  }catch(err){
    if(seq!==roomAppsSeq||owner!==auth.user)return
    if(err.status===404){changed=changed||roomApps.length>0;roomApps=[];roomAppsListing=null;roomAppsSig='';roomAppsStatus='ready';roomAppsCheckedAt=Date.now()}
    else{roomAppsError=err.message||'申请列表读取失败';roomAppsStatus=roomApps.length?'stale-error':'error';changed=true}
  }finally{
    if(seq===roomAppsSeq&&changed&&!dialog.open&&screen==='group'&&roomMode==='online'&&room?.code===code)render()
  }
}
function roomListingSection(info){
  const host=info.host===auth.user?.id,item=info.listing
  if(!host)return item?.status==='active'?`<div class="roomPublicBanner">${icon(Megaphone)}<span>本房间正在公开招募，申请由房主审批；通过前申请人看不到房间内容。</span></div>`:''
  if(info.closed||info.decision)return ''
  if(item?.status==='blocked')return `<section class="roomListingPanel blocked" aria-label="公开招募已下架"><div class="line"><div><h3>公开内容已被管理员下架</h3><small>该房间不能重新发布到公开约饭广场；成员仍可在房间内继续沟通。</small></div>${icon(Flag)}</div></section>`
  if(item&&!['active','full','withdrawn'].includes(item.status))return ''
  const canEdit=!item||item.status==='active'||item.status==='withdrawn'
  const canWithdraw=item&&['active','full'].includes(item.status)
  return `<section class="roomListingPanel" aria-label="公开约饭发布设置">
    <div class="line"><div><h3>公开约饭广场</h3><small>${item?html(item.statusText)+(item.tags?.length?' · '+html(item.tags.join('、')):''):'当前默认私密，仅凭 6 位房间码邀请'}</small></div><span class="metaPill">${item?'已发布':'私密'}</span></div>
    <p>只有你主动发布后才会出现在广场；只公开时间、集合点、余位、预算范围和所选标签，不公开房间码、成员、申请列表、动态或联系方式。</p>
    <div class="roomListingActions">${canEdit?btn('roomListingOpen',item?'修改公开设置':'发布到公开约饭广场','primary',roomBusy?'disabled':''):''}${canWithdraw?btn('roomListingWithdraw','停止招募 / 撤回公开','secondary',roomBusy?'disabled':''):''}</div>
    ${item?.status==='full'?`<small>当前已满员并自动从广场下架；普通成员退出或移出后，余位恢复且仍愿招募时会重新出现。</small>`:''}
    ${item?.status==='withdrawn'?`<small>已停止招募。重新发布前不会出现在广场，也不会恢复已结束的历史申请。</small>`:''}
  </section>`
}
function roomApplicationsSection(info){
  if(info.host!==auth.user?.id||info.closed||info.decision||!info.listing)return ''
  if(['decided','closed','expired'].includes(info.listing.status))return ''
  const pending=roomApps.filter(app=>app.status==='pending'),history=roomApps.filter(app=>app.status!=='pending')
  let body=''
  if(roomAppsStatus==='loading'&&!roomApps.length)body=`<div class="sqLoading compact" role="status"><span class="alertSkeleton"></span><div><b>正在读取加入申请…</b></div></div>`
  else if(roomAppsStatus==='error'&&!roomApps.length)body=`<div class="sqError compact" role="alert">${icon(CircleAlert)}<div class="grow"><b>申请列表读取失败</b><small>${html(roomAppsError)}</small></div>${btn('roomAppsRetry',icon(RotateCw)+'重试','secondary')}</div>`
  else{
    const stale=roomAppsStatus==='stale-error'?`<div class="sqStale" role="alert"><span>刷新失败，显示上次申请。${html(roomAppsError)}</span>${btn('roomAppsRetry','重试','link')}</div>`:''
    const cards=pending.map(app=>{
      const busy=roomBusy||squareActionBusy.startsWith('app:'+app.id+':')||squareActionBusy==='kick'
      return `<article class="roomAppCard" data-app-id="${app.id}"><div class="roomAppTop"><span class="roomAvatar" aria-hidden="true">${html(Array.from(app.username||'?')[0]||'?')}</span><div class="grow"><b>${html(app.username)}</b><small>${html(roomTimeText(app.created))} 申请 · 待处理</small></div><span class="metaPill">待审批</span></div>
        <p class="roomAppTags">${icon(SlidersHorizontal)}<span>${html(prefsSummary(app.prefs||{}))}</span></p>
        <div class="roomAppActions">${btn('roomAppReject:'+app.id,icon(X)+'婉拒','secondary',busy?'disabled':'')}${btn('roomAppApprove:'+app.id,squareActionBusy==='app:'+app.id+':approve'?'正在通过…':'通过并加入', 'primary',busy?'disabled':'')}</div></article>`
    }).join('')
    const past=history.length?`<details class="roomAppHistory"><summary>历史申请 · ${history.length}</summary>${history.map(app=>`<div class="roomAppPast"><span class="grow"><b>${html(app.username)}</b><small>${html(app.statusText)}</small></span><time>${html(roomTimeText(app.updated))}</time></div>`).join('')}</details>`:''
    body=stale+(cards||`<div class="roomAppsEmpty"><b>${pending.length?'':'暂无待处理申请'}</b><small>${roomAppsListing?.status==='active'?'申请人提交后会显示在这里；通过前对方不能读取房间。':'当前公开招募已停止，新的申请不会进入待处理列表。'}</small></div>`)+past
  }
  return `<section class="roomApplications" aria-label="加入申请管理"><div class="line"><div><h3>加入申请</h3><small>仅房主可见 · 通过后才会加入成员并沿用房间玩法</small></div><span class="metaPill">${pending.length} 份待处理</span></div>${body}</section>`
}
function roomListingSheet(keepScroll=false){
  if(!room)return
  const scrollY=keepScroll&&dialog.open?dialog.scrollTop:0,count=roomListingTags.length
  sheet(`${heading(room.listing?'修改公开招募设置':'发布到公开约饭广场')}
    <p class="sqApplyNotice">${icon(Megaphone)}<span>新建房间默认私密。只有你在这里主动发布后，才会出现在公开约饭广场；随时可停止招募或撤回。</span></p>
    <section class="sqApplyTarget"><div class="line"><div><small>将公开的结构化摘要</small><h3>${html(room.meetPoint)} · ${html(roomTimeText(room.meetAt))}</h3></div><span class="metaPill">${room.members.length}/5 人</span></div><p>${html(roomSlotsText(room.members.length))} · 预算范围按当前成员偏好自动汇总 · 不含房间码与偏好明细</p></section>
    <h4>约饭标签 · 已选 ${count}/${ROOM_TAG_LIMIT}</h4>
    <div class="roomListingTagGrid options" role="group" aria-label="选择公开约饭标签">${ROOM_SQUARE_TAGS.map(tag=>{const on=roomListingTags.includes(tag);return btn('roomListingTag:'+tag,html(tag),'chip '+(on?'on':''),'aria-pressed="'+on+'"')}).join('')}</div>
    <small>标签只能从受控白名单选择，至少 1 个、最多 ${ROOM_TAG_LIMIT} 个；不支持自由文本公帖。</small>
    ${roomListingError?`<p class="roomError" role="alert">${html(roomListingError)}</p>`:''}
    <div class="actions"><button type="button" class="secondary" data-act="close">取消</button>${btn('roomListingSubmit',roomListingBusy?'正在保存…':room.listing?'保存并公开招募':'确认发布','primary',roomListingBusy?'disabled':'')}</div>
    <small>每个账号最多同时公开招募 ${ROOM_PUBLISH_LIMIT} 个房间；满员、拍板、结束、过期或被管理员下架后不会继续出现在广场。</small>`)
  if(keepScroll)dialog.scrollTop=scrollY
}
function openRoomListingSheet(){
  if(!room||room.host!==auth.user?.id||roomBusy)return
  roomListingTags=Array.isArray(room.listing?.tags)?[...room.listing.tags]:[]
  roomListingError='';roomListingBusy=false;parentSheet=null;roomListingSheet()
}
async function submitRoomListing(){
  if(roomListingBusy||!room||room.host!==auth.user?.id)return
  if(!roomListingTags.length||roomListingTags.length>ROOM_TAG_LIMIT){roomListingError='请选择 1 到 '+ROOM_TAG_LIMIT+' 个约饭标签';roomListingSheet(true);return}
  const owner=auth.user,code=room.code,tags=[...roomListingTags]
  roomListingBusy=true;roomListingError='';roomListingSheet(true)
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/listing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tags})})
    if(owner!==auth.user||!room||room.code!==code)return
    roomListingBusy=false;room.listing=data.listing;dialog.close();parentSheet=rootSheet=null;render();say('已发布到公开约饭广场')
    refreshCurrentRoom(code).then(()=>{if(!dialog.open&&screen==='group')render()}).catch(()=>{})
    loadRoomApplications(code,true);loadRoomSquare(true);loadMyMeals(true);refreshAlerts()
  }catch(err){
    if(owner!==auth.user)return
    roomListingBusy=false;roomListingError=err.message||'发布失败，请重试';roomListingSheet(true)
  }
}
async function withdrawRoomListing(){
  if(roomBusy||!room||room.host!==auth.user?.id)return
  const owner=auth.user,code=room.code;roomBusy=true;roomError='';render()
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/listing/withdraw',{method:'POST'})
    if(owner!==auth.user||!room||room.code!==code)return
    room.listing=data.listing;say('已停止公开招募并撤回房卡')
    refreshCurrentRoom(code).then(()=>{if(!dialog.open&&screen==='group')render()}).catch(()=>{})
    loadRoomApplications(code,true);loadRoomSquare(true);loadMyMeals(true);refreshAlerts()
  }catch(err){if(owner===auth.user){roomError=err.message||'撤回失败，请重试';say(roomError)}}
  finally{roomBusy=false;if(!dialog.open&&screen==='group'&&roomMode==='online')render()}
}
async function manageRoomApplication(id,action){
  if(!room||room.host!==auth.user?.id||!['approve','reject'].includes(action)||roomBusy||squareActionBusy)return
  const owner=auth.user,code=room.code,key='app:'+id+':'+action
  squareActionBusy=key;render()
  try{
    const data=await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/applications/'+encodeURIComponent(id)+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
    if(owner!==auth.user||!room||room.code!==code)return
    say(action==='approve'?(data?.full?'已通过申请，房间满员并自动从广场下架':'已通过申请，申请人已正式加入房间'):'已婉拒该申请')
  }catch(err){if(owner===auth.user)say(err.message||'处理申请失败，请重试')}
  finally{
    squareActionBusy=''
    if(owner===auth.user&&room?.code===code){
      try{await refreshCurrentRoom(code)}catch{}
      await Promise.allSettled([loadRoomApplications(code,true),loadRoomSquare(true),loadMyMeals(true),refreshAlerts()])
    }
    if(!dialog.open&&screen==='group'&&roomMode==='online')render()
  }
}
function roomKickSheet(keepScroll=false){
  if(!roomKickTarget||!room)return
  const scrollY=keepScroll&&dialog.open?dialog.scrollTop:0
  sheet(`${heading('移出成员？')}<p>确定将 <b>${html(roomKickTarget.username)}</b> 移出房间吗？移出后对方立即无法读取房间，也不能再凭房间码重新加入。</p><p>移出不会替对方删除本机历史；房间若仍公开招募且未满员，空出的余位会恢复。</p>${roomKickError?`<p class="roomError" role="alert">${html(roomKickError)}</p>`:''}<div class="actions"><button type="button" class="secondary" data-act="close">取消</button>${btn('roomKickConfirm',roomKickBusy?'正在移出…':'确认移出','primary',roomKickBusy?'disabled':'')}</div>`)
  if(keepScroll)dialog.scrollTop=scrollY
}
function openRoomKick(uid){
  if(!room||room.host!==auth.user?.id||room.decision||roomBusy)return
  const target=room.members.find(member=>member.id===uid&&uid!==room.host)
  if(!target){say('该成员已不在房间中');return}
  roomKickTarget=target;roomKickError='';roomKickBusy=false;parentSheet=null;roomKickSheet()
}
async function confirmRoomKick(){
  if(roomKickBusy||!roomKickTarget||!room||room.host!==auth.user?.id)return
  const owner=auth.user,code=room.code,target=roomKickTarget;roomKickBusy=true;roomKickError='';roomKickSheet(true)
  try{
    await request(origin+'/api/rooms/'+encodeURIComponent(code)+'/members/'+encodeURIComponent(target.id)+'/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
    if(owner!==auth.user||!room||room.code!==code)return
    roomKickBusy=false;dialog.close();parentSheet=rootSheet=null;roomKickTarget=null;say('已移出 '+target.username)
    await refreshCurrentRoom(code);render()
    Promise.allSettled([loadRoomApplications(code,true),loadRoomSquare(true),loadMyMeals(true),refreshAlerts()])
  }catch(err){if(owner===auth.user){roomKickBusy=false;roomKickError=err.message||'移出失败，请重试';roomKickSheet(true)}}
}
function roomMeetCard(info){
  const now=Date.now(),at=Number(info.meetAt)||now,mine=auth.user?.id,isHost=info.host===mine
  const code=info.code
  return `<section class="roomMeetCard" aria-label="本次约饭信息">
    <div class="roomMeetHead"><div><small>约定时间</small><strong class="roomMeetTime">${html(roomTimeText(at,now))}</strong></div><span class="metaPill">最多提前 24 小时</span></div>
    <div class="roomMeetGrid">
      <div><small>集合点</small><b>${html(info.meetPoint||'待确认')}</b></div>
      <div><small>当前人数</small><b>${info.members.length}/5 人</b></div>
      <div><small>房间码</small><b class="roomMeetCode">${code.slice(0,3)} ${code.slice(3)}</b></div>
    </div>
    <div class="roomMeetActions">${isHost?btn('roomPlanEdit','修改时间/集合点','secondary',roomBusy||info.decision?'disabled':''):''}${btn('roomCopy:invite','复制邀请文案','primary',roomBusy?'disabled':'')}</div>
  </section>`
}
function cloudGroup(){
  if(!origin)return `<section class="blank">${icon(UsersRound)}<h2>连接后一起跨设备选餐</h2><p>当前是离线预览。连接电脑提供的校园演示服务后，就能创建房间、约定时间与集合点，并同步每个人的偏好。</p></section>`
  if(!auth.signedIn)return `<section class="roomHero"><div class="roomIcon">${icon(UsersRound)}</div><h2>登录后创建或加入约饭房间</h2><p>跨设备房间用账号确认每位成员，偏好只同步给同一房间的同学。</p>
    ${pendingRoom?invitePreviewNote(pendingRoom,'inviteBanner'):''}
    <div class="actions">${pendingRoom?btn('roomJoin','登录并加入 '+html(pendingRoom),'primary'):btn('roomCreate','登录并创建房间','primary')}${pendingRoom?btn('roomCreate','先登录，再创建我的房间','secondary wide'):''}</div></section>`
  if(!room){
    const approved=(myMeals?.applications||[]).find(applicationCanEnter)
    const approvedCard=approved?`<section class="panel roomApprovedShortcut" aria-label="已通过的公开饭局"><div class="line"><div><small>已通过的公开饭局</small><h3>${html(approved.listing?.hostName||'房主')} 发起的饭局</h3><small>${html(roomTimeText(approved.listing?.meetAt))} · ${html(approved.listing?.meetPoint||'集合点')}</small></div><span class="metaPill">可进入</span></div>${btn('sqEnterRoom:'+approved.roomCode,icon(DoorOpen)+'进入我的房间','primary')}</section>`:''
    return approvedCard+`<section class="roomHero"><div class="roomIcon">${icon(UsersRound)}</div><h2>各用一台手机，先约好再出发</h2><p>创建房间后约定最多提前 24 小时的时间与校园集合点，再分享 6 位房间码。每位成员设置自己的预算、步行、口味和忌口，最多 5 人。</p>
    ${pendingRoom?invitePreviewNote(pendingRoom,'inviteBanner'):''}</section>
    ${roomError?`<p class="roomError" role="alert">${html(roomError)}</p>`:''}
    <section class="panel roomCreate"><div class="line"><h3>创建约饭房间</h3><span class="metaPill">房主</span></div><p>先选择约定时间和白名单集合点，再使用当前偏好：${html(prefsSummary(state.prefs))}</p>${btn('roomCreate',roomBusy?'正在创建…':'设置约饭计划','primary',roomBusy?'disabled':'')}</section>
    <section class="panel roomJoin"><h3>加入同学的房间</h3><label for="roomCodeInput">6 位房间码</label><div class="roomJoinRow"><input id="roomCodeInput" name="roomCode" type="text" value="${html(roomJoinCode)}" maxlength="6" placeholder="ABC234" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" aria-label="6 位房间码" ${roomBusy?'disabled':''}>${btn('roomJoin','加入','primary',roomBusy?'disabled':'')}</div><small>不区分大小写，不含 I、O、0、1。</small></section>`
  }
  if(room.closed)return `<section class="roomEnded">${icon(Clock3)}<h2>房间 ${html(room.code)} 已结束</h2><p>房主已经结束本次饭搭子，其他成员下一次同步时也会看到结束状态。</p>${btn('roomClear','返回房间入口','primary')}</section>`
  const code=room.code,link=roomInviteLink(origin||location.origin,code),qr=roomQrSvg(link)
  const mine=auth.user?.id
  return roomMeetCard(room)+`<section class="roomCard"><div class="roomTop"><div><small>房间码</small><div class="roomCode" aria-label="房间码 ${code}">${code.slice(0,3)} ${code.slice(3)}</div><small>${room.members.length}/5 人 · 有效至 ${html(new Date(room.expires).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}))} · ${roomRemaining(room)}</small></div>${btn('roomCopy:code','复制房间码','secondary',roomBusy?'disabled':'')}</div>
    <div class="roomInviteGrid"><div class="roomQr" aria-label="房间 ${code} 的邀请二维码">${qr}</div><div class="roomInviteInfo"><b>扫码或转发给同学</b><code class="roomLink">${html(link)}</code>${btn('roomCopy:link','复制邀请链接','secondary',roomBusy?'disabled':'')}</div></div></section>
    ${roomError?`<p class="roomError" role="alert">${html(roomError)}</p>`:''}
    ${roomListingSection(room)}
    ${roomApplicationsSection(room)}
    <section class="roomMembers"><div class="line below"><h3>成员 · ${room.members.length}/5</h3><small>${room.members.length>=5?'已满 5 人':'偏好实时同步'}</small></div>
      ${room.members.map(m=>`<article class="roomMember${m.id===mine?' me':''}"><span class="roomAvatar" aria-hidden="true">${html(Array.from(m.username)[0]||'?')}</span><div class="grow"><div class="roomMemberName"><b>${html(m.username)}</b>${m.id===room.host?'<span class="metaPill">房主</span>':''}${m.id===mine?'<span class="metaPill">我</span>':''}</div><small>${html(prefsSummary(m.prefs))}</small></div>${m.id===mine?btn('roomEdit','修改偏好','link',roomBusy?'disabled':''):room.host===mine&&!room.decision?btn('roomKick:'+m.id,icon(UserMinus)+'移出','link roomKick',roomBusy||squareActionBusy?'disabled':''):''}</article>`).join('')}</section>
    ${roomContactSection(room)}
    ${roomTogether(room)}
    ${roomActivitySection(room)}
    <div class="roomFoot"><small id="roomSync" data-state="${roomError?'gap':'ok'}">${roomBusy?'正在同步偏好…':roomError?'同步遇到问题，请重试':'所有人偏好自动同步'}</small>${btn('roomLeave',room.host===mine?'结束房间':'退出房间','secondary wide roomLeave',roomBusy?'disabled':'')}<small>${room.host===mine?'你是房主。结束房间后，其他成员会看到房间已结束。':'退出只会移除你自己，其他成员仍可继续。'}</small></div>`
}function groupPage(){
  const modes='<div class="segments roomModes three" role="tablist" aria-label="饭搭子视图">'+[['local','同机轮流'],['square','约饭广场'],['online','我的房间']].map(([m,t])=>btn('roomMode:'+m,t,roomMode===m?'selected':'','role="tab" aria-selected="'+(roomMode===m)+'" aria-pressed="'+(roomMode===m)+'"')).join('')+'</div>'
  const current=roomMode==='square'?roomSquareBoard():roomMode==='online'?cloudGroup():localGroup()
  return `<h1>饭搭子</h1><p>同机轮流选、浏览公开约饭广场，或进入自己的房间；三个视图互斥显示。</p>${modes}${current}`
}
function tasteCard(){
  if(!origin)return `<section class="panel tasteCard"><div class="line"><h3>我的口味画像</h3><span class="metaPill">离线</span></div><p>连接账号服务后，会根据最近用餐记录归纳可修改的长期画像。</p></section>`
  if(!auth.signedIn)return `<section class="panel tasteCard"><div class="line"><h3>我的口味画像</h3><span class="metaPill">登录后生成</span></div><p>登录后会用预算、口味、步行和最近用餐记录归纳长期偏好，可随时修改或关闭。</p></section>`
  if(tasteStatus==='loading'&&!tasteProfile)return `<section class="panel tasteCard"><div class="line"><h3>我的口味画像</h3><span class="metaPill">读取中</span></div><p>正在同步用餐记录和长期画像…</p></section>`
  if(tasteStatus==='error')return `<section class="panel tasteCard"><div class="line"><h3>我的口味画像</h3><span class="metaPill">暂不可用</span></div><p class="tasteError" role="alert">${html(tasteError||'画像服务暂不可用')}</p>${btn('tasteRetry',icon(RotateCw)+'重新读取','secondary wide')}</section>`
  const count=Number(tasteStats?.sampleCount||0)
  if(!tasteProfile)return `<section class="panel tasteCard"><div class="line"><h3>我的口味画像</h3><span class="metaPill">待积累</span></div><p>最近有效用餐 ${count} 次。再记录 ${Math.max(0,2-count)} 次“就吃这个”，就能归纳长期口味画像。</p><small>样本不足时不会生成画像，避免一次偶然选择影响推荐。</small></section>`
  const off=!tasteProfile.enabled
  const basis=Math.max(count,Number(tasteProfile.sampleCount||0))
  const tags=[tasteProfile.taste==='不限'?'口味均衡':html(tasteProfile.taste),html(tasteProfile.budget)+' 元内','步行 '+html(tasteProfile.mins)+' 分钟',...(tasteProfile.avoid||[]).map(x=>'少推荐 '+html(x))]
  return `<section class="panel tasteCard${off?' isOff':''}"><div class="line"><h3>我的口味画像</h3><span class="metaPill">${off?'已关闭':'已启用'}</span></div>
    <div class="tasteTags">${tags.map(x=>'<span>'+x+'</span>').join('')}</div>
    <p>${off?'画像已保存，但当前不参与推荐排序。':'画像会轻量调整推荐顺序，不突破当次预算、忌口和筛选。'}</p>
    <small>依据最近 ${basis} 次有效用餐${tasteProfile.source==='custom'?'，已由你手动调整':'，由记录自动归纳'}。</small>
    <div class="tasteActions">${btn('tasteEdit',icon(SlidersHorizontal)+'修改画像','secondary')}${btn('tasteDerive',icon(History)+'重新归纳','secondary')}</div></section>`
}
async function saveTaste(){
  if(tasteBusy||!tasteDraft||!auth.signedIn)return
  if(!origin){tasteError='离线模式不能保存账号画像';tasteFilters();return}
  tasteBusy=true;tasteError='';const owner=auth.user
  try{
    const data=await request(origin+'/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:{enabled:!!tasteDraft.enabled,budget:tasteDraft.budget,mins:tasteDraft.mins,taste:tasteDraft.taste,avoid:[...tasteDraft.avoid]}})})
    if(owner!==auth.user)return
    applyTaste(data);tasteEditing=false;tasteDraft=null;dialog.close();render();say('口味画像已保存')
  }catch(err){
    if(owner!==auth.user)return
    tasteError=err.message||'保存画像失败';say(tasteError);tasteFilters()
  }finally{tasteBusy=false}
}
async function deriveTaste(){
  if(tasteBusy||!origin||!auth.signedIn)return
  tasteBusy=true;tasteError='';const owner=auth.user
  if(!dialog.open&&screen==='mine')render()
  try{
    const data=await request(origin+'/api/profile/derive',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
    if(owner!==auth.user)return
    applyTaste(data)
    say(data.profile?'已根据用餐记录重新归纳':'有效记录不够，至少需要 2 次用餐')
  }catch(err){
    if(owner!==auth.user)return
    tasteError=err.message||'归纳失败，请重试';say(tasteError)
  }finally{
    tasteBusy=false
    if(owner===auth.user&&!dialog.open&&screen==='mine')render()
  }
}
function resetAnnualReport(){
  annualSeq++;annualYear=0;annualData=null;annualStatus='idle';annualError='';annualOwnerId=''
}
function annualMoney(value){
  const n=Number(value)||0
  return n.toFixed(2).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1')
}
function annualReportMessage(error){return annualReportErrorMessage(error)}
function annualScopeNote(data){
  return `<section class="annualScopeNote ${data.completeYear?'complete':'limited'}" role="note">${icon(Info)}<div><b>${html(data.scopeLabel||'记录范围')} · ${data.completeYear?'自然年完整口径':'非完整全年'}</b><p>${html(data.notice||'仅统计已保存的用餐记录。')}</p></div></section>`
}
function annualTopSection(kind,items,data){
  const rows=Array.isArray(items)?items:[]
  if(!rows.length)return ''
  const tied=rows.length>1,sufficient=!!data.sampleSufficient
  const title=kind==='dish'
    ?(sufficient?(tied?'并列最常吃菜品':'最常吃菜品'):'记录中的菜品')
    :(sufficient?(tied?'并列最常去窗口':'最常去窗口'):'记录涉及的窗口')
  const badge=sufficient?(tied?'并列最多':rows[0].count+' 次'):'样本积累中'
  const kicker=kind==='dish'?'按本年度记录次数':'按本年度记录次数'
  const list=rows.map((item,index)=>{
    const sub=kind==='dish'
      ?[item.placeName||'地点未知',item.taste||''].filter(Boolean).join(' · ')
      :'记录次数并列时全部列出'
    return `<article class="annualTopItem"><span class="annualRankNo" aria-label="第 ${index+1} 项">${index+1}</span><div class="grow"><b>${html(item.name||item.id||'未知')}</b><small>${html(sub)}</small></div><strong>${Number(item.count)||0} 次</strong></article>`
  }).join('')
  return `<section class="annualSection annualRankSection" data-kind="${kind}"><div class="annualSectionHead"><div><small>${kicker}</small><h3>${title}</h3></div><span class="metaPill">${badge}</span></div><div class="annualTopList">${list}</div></section>`
}
function annualMonthlySection(data){
  const monthly=Array.isArray(data.monthly)?data.monthly:[]
  const peak=Math.max(0,...monthly.map(item=>Number(item.count)||0))
  const scale=Math.max(1,peak)
  const rows=monthly.map(item=>{
    const value=Number(item.count)||0,width=value?Math.max(5,Math.round(value/scale*100)):0
    return `<div class="annualMonthRow" data-month="${item.month}"><span class="annualMonthLabel">${Number(item.month)||0} 月</span><span class="annualBarTrack" aria-hidden="true"><i style="width:${width}%"></i></span><b>${value} 次</b></div>`
  }).join('')
  const active=monthly.filter(item=>Number(item.count)>0).map(item=>item.month+' 月')
  const summary=active.length?`有记录的月份：${active.join('、')}。每月均标出次数，不依赖颜色判断。`:'本年度尚无月度记录。'
  return `<section class="annualSection annualMonthly"><div class="annualSectionHead"><div><small>1–12 月</small><h3>按月活跃分布</h3></div><span class="metaPill">${data.completeYear?'自然年':'已保存范围'}</span></div><div class="annualMonths">${rows}</div><small>${summary}</small></section>`
}
function annualTasteSection(data){
  const rows=Array.isArray(data.tasteDistribution)?data.tasteDistribution:[]
  const max=Math.max(1,...rows.map(item=>Number(item.count)||0))
  const chart=rows.map(item=>{
    const value=Number(item.count)||0,width=value?Math.max(5,Math.round(value/max*100)):0
    const share=Number(item.share)||0
    return `<div class="annualTasteRow"><span class="annualTasteName">${html(item.name)}</span><span class="annualBarTrack" aria-hidden="true"><i style="width:${width}%"></i></span><b>${value} 次</b><small>${share}%</small></div>`
  }).join('')
  const unclassified=Number(data.tasteUnclassifiedMeals)||0
  const classified=Number(data.tasteClassifiedMeals)||0
  const note=classified
    ?`按 ${classified} 次可识别口味统计${unclassified?`；另有 ${unclassified} 次未标注或无法可靠归类，不计入口味判断。`:''}`
    :'当前菜品没有可可靠识别的口味标签，暂不判断口味分布。'
  const insight=`<p class="annualInsight">${html(data.preference?.notice||'样本不足，暂不能归纳口味偏好。')}</p>`
  return `<section class="annualSection annualTaste"><div class="annualSectionHead"><div><small>可靠菜品口味字段</small><h3>口味分布</h3></div><span class="metaPill">${data.preference?.sufficient?'样本达标':'样本不足'}</span></div><div class="annualTasteRows">${chart}</div><small>${note}</small>${insight}</section>`
}
function annualIngredientSection(data){
  const items=Array.isArray(data.ingredientDistribution)?data.ingredientDistribution:[]
  const classified=Number(data.ingredientClassifiedMeals)||0
  const unclassified=Number(data.ingredientUnclassifiedMeals)||0
  const tags=items.length?`<div class="annualTagCloud">${items.map(item=>`<span>${html(item.name)} <b>${Number(item.count)||0} 次</b></span>`).join('')}</div>`:'<div class="annualEmptyInline"><b>没有可可靠统计的食材标签</b><small>仅使用菜品明确提供的标签，不从菜名猜测荤素或配料。</small></div>'
  return `<section class="annualSection annualIngredients"><div class="annualSectionHead"><div><small>明确食材标签出现次数</small><h3>食材标签分布</h3></div><span class="metaPill">${items.length?items.length+' 类':'暂无'}</span></div>${tags}<small>${classified?`覆盖 ${classified} 次有明确标签的记录${unclassified?`；另有 ${unclassified} 次缺少可靠标签，未作猜测。`:''}。一道菜可命中多个标签。`:'菜品标签不足时不推断荤素或营养结论。'}</small></section>`
}
function annualStageSide(side,title){
  const total=Number(side?.totalMeals)||0,classified=Number(side?.classifiedMeals)||0
  const tops=Array.isArray(side?.topTastes)?side.topTastes:[]
  let summary
  if(side?.sufficient&&tops.length===1)summary=`主要为${side.dominantTaste}`
  else if(tops.length>1)summary=`并列：${tops.join('、')}`
  else summary=`可识别口味 ${classified} 次，样本不足`
  return `<article class="annualStageCard"><small>${title}</small><b>${total} 次记录</b><span>${html(summary)}</span><small>可识别口味 ${classified} 次 · 门槛 ${Number(side?.minimumSample)||3} 次</small></article>`
}
function annualStageSection(data){
  const stage=data.preference?.stage||{},first=stage.first||{},second=stage.second||{}
  return `<section class="annualSection annualStage"><div class="annualSectionHead"><div><small>${html(stage.label||'1–6 月 / 7–12 月')}</small><h3>阶段偏好变化</h3></div><span class="metaPill">${stage.sufficient?'可比较':'暂不判断'}</span></div><div class="annualStageGrid">${annualStageSide(first,'1–6 月')}${annualStageSide(second,'7–12 月')}</div><p class="annualInsight${stage.sufficient?'':' muted'}">${html(stage.message||'阶段样本不足，暂不判断偏好变化。')}</p></section>`
}
function annualCostSection(data){
  const priced=Number(data.pricedMeals)||0,unpriced=Number(data.unpricedMeals)||0
  return `<section class="annualSection annualCost"><div class="annualSectionHead"><div><small>不是支付记录</small><h3>当前菜价估算</h3></div><span class="metaPill">¥${annualMoney(data.estimatedReferenceCost)}</span></div><p>${priced} 次记录匹配到当前菜品价格${unpriced?`，另有 ${unpriced} 次缺少价格未计入`:''}。</p><small>${html(data.priceNotice||'仅按当前收录/演示菜价累计，不是真实账单。')}</small></section>`
}
function annualLoadingPanel(){
  return `<section class="annualLoading" role="status" aria-busy="true"><span class="annualSkeleton"></span><div><b>正在整理 ${annualYear||currentReportYear(Date.now())} 年用餐记录…</b><small>只统计已保存的真实记录，不编造历史。</small></div></section>`
}
function annualErrorPanel(compact=false){
  return `<section class="annualError${compact?' compact':''}" role="alert">${icon(CircleAlert)}<div class="grow"><b>年度报告读取失败</b><small>${html(annualError||'请检查网络后重试。')}</small></div>${btn('annualRetry',icon(RotateCw)+'重试','secondary')}</section>`
}
function annualReportContent(data){
  const total=Number(data.totalMeals)||0
  const hero=`<div class="annualHero"><div><small>${data.year} 自然年 · 北京时间</small><h2>我的年度用餐报告</h2><p>${html(data.scopeLabel)}${data.completeYear?' · 完整自然年口径':' · 仅已保存记录范围'}</p></div><span class="annualHeroIcon">${icon(CalendarDays)}</span></div>`
  const error=annualError?annualErrorPanel(true):''
  const refreshing=annualStatus==='loading'?`<div class="annualRefreshing" role="status">正在刷新报告…</div>`:''
  const toolbar=`<div class="annualToolbar"><small>${html(data.timezone||'Asia/Shanghai')} 口径</small>${btn('annualRefresh',icon(RotateCw)+(annualStatus==='loading'?'刷新中…':'刷新报告'),'link',annualStatus==='loading'?'disabled':'')}</div>`
  const scope=annualScopeNote(data)
  if(!total){
    return `<div class="annualReport" data-year="${data.year}" data-scope="${html(data.scope)}">${hero}${toolbar}${error}${refreshing}${scope}<section class="annualEmpty" role="status"><span class="annualEmptyIcon">${icon(Utensils)}</span><b>${data.year} 年暂无已保存的用餐记录</b><p>报告只统计实际保存${data.completeYear?'在账号云端':'在当前设备本机'}的用餐记录，不会编造历史。从首页选一道菜并点“就吃这个”后再来看看。</p><div class="annualEmptyActions">${btn('annualGoHome',icon(House)+'去选一道菜','primary')}</div></section></div>`
  }
  const sample=!data.sampleSufficient?`<section class="annualWarning" role="note">${icon(CircleAlert)}<div><b>当前仅 ${total} 次记录，样本不足</b><p>以下只是已保存次数的汇总，不视为稳定偏好。至少需要 ${Number(data.preference?.minimumSample)||3} 次记录且 ${Number(data.preference?.minimumSample)||3} 次可识别口味，再判断口味倾向与阶段变化。</p></div></section>`:''
  const unmatched=Number(data.unmatchedMeals)>0?`<section class="annualWarning muted" role="note">${icon(Info)}<div><b>有 ${Number(data.unmatchedMeals)} 次记录匹配不到当前菜品目录</b><p>这些记录仍计入总次数和月度分布，但菜品/窗口覆盖及口味统计可能不完整。</p></div></section>`:''
  return `<div class="annualReport" data-year="${data.year}" data-scope="${html(data.scope)}">
    ${hero}${toolbar}${error}${refreshing}${scope}${sample}${unmatched}
    <section class="annualOverview" aria-label="年度总览">
      <article class="annualStat"><span>${icon(ChartColumn)}</span><b>${total}</b><small>总用餐次数</small></article>
      <article class="annualStat"><span>${icon(Utensils)}</span><b>${Number(data.uniqueDishes)||0}</b><small>覆盖菜品数</small></article>
      <article class="annualStat"><span>${icon(MapPinned)}</span><b>${Number(data.uniquePlaces)||0}</b><small>覆盖店铺/窗口</small></article>
    </section>
    ${annualTopSection('dish',data.topDishes,data)}
    ${annualTopSection('place',data.topPlaces,data)}
    ${annualMonthlySection(data)}
    ${annualTasteSection(data)}
    ${annualIngredientSection(data)}
    ${annualStageSection(data)}
    ${annualCostSection(data)}
  </div>`
}
function annualBody(){
  if(annualStatus==='loading'&&!annualData)return annualLoadingPanel()
  if(annualStatus==='error'&&!annualData)return annualErrorPanel(false)
  if(!annualData)return annualLoadingPanel()
  return annualReportContent(annualData)
}
function annualSheet(keepScroll=false){
  const scrollY=keepScroll&&dialog.open&&rootSheet===annualSheet?dialog.scrollTop:0
  rootSheet=annualSheet
  sheet(heading('年度用餐报告')+annualBody(),true)
  if(keepScroll)dialog.scrollTop=scrollY
}
async function loadAnnualReport(){
  const now=Date.now(),year=currentReportYear(now)
  annualYear=year;annualError=''
  if(!origin||!auth.signedIn){
    annualSeq++
    try{
      annualData=buildLocalAnnualReport({records:guestHistory,dishes:meals,year,now,offline:!origin})
      annualOwnerId='';annualStatus='ready'
    }catch(err){
      annualData=null;annualStatus='error';annualError=annualReportMessage(err)
    }
    if(rootSheet===annualSheet)annualSheet(dialog.open)
    else if(screen==='mine'&&!dialog.open)render()
    return
  }
  const owner=auth.user,ownerId=String(owner.id),seq=++annualSeq
  const cached=annualData&&annualOwnerId===ownerId&&annualData.year===year
  annualStatus='loading'
  if(!cached)annualData=null
  if(rootSheet===annualSheet)annualSheet(dialog.open)
  try{
    const data=await request(origin+'/api/annual-report?year='+encodeURIComponent(year))
    if(seq!==annualSeq||owner!==auth.user)return
    annualData=normalizeAnnualReport(data,{year,now});annualOwnerId=ownerId;annualStatus='ready';annualError=''
  }catch(err){
    if(seq!==annualSeq||owner!==auth.user)return
    annualError=annualReportMessage(err);annualStatus='error'
    if(!annualData)annualOwnerId=''
  }finally{
    if(seq===annualSeq&&owner===auth.user){
      if(dialog.open&&rootSheet===annualSheet)annualSheet(true)
      else if(screen==='mine'&&!dialog.open)render()
    }
  }
}
function openAnnualReport(){
  parentSheet=dialog.open&&rootSheet!==annualSheet?rootSheet:null
  rootSheet=annualSheet
  loadAnnualReport()
}
function annualMineEntry(){
  const year=currentReportYear(Date.now())
  let detail
  if(!origin)detail=`${year} 年 · 离线本机记录（最多 100 条）`
  else if(!auth.signedIn)detail=`${year} 年 · 游客本机记录（最多 100 条，不跨设备）`
  else if(annualOwnerId===String(auth.user?.id)&&annualData?.year===year)detail=`${year} 年 · 已记录 ${Number(annualData.totalMeals)||0} 次 · 账号云同步`
  else detail=`${year} 自然年 · 账号隔离并跨设备统计`
  return btn('annualReport',icon(ChartColumn)+`<div class="grow"><b>年度用餐报告</b><small>${html(detail)}</small></div>`+icon(ChevronRight),'row annualEntry')
}
function alertPlaceInfo(place){
  const key=String(place||'')
  if(key.startsWith('room:')){
    const code=key.slice(5)
    return {name:'饭搭子房间 '+code,location:'约定前 10 分钟应用内提醒'}
  }
  const p=places.find(item=>item.id===key)
  return {name:p?label(p):key,location:p?.location||''}
}
function alertTargetCopy(row){
  if(row.targetType==='room'){
    const sub=row.state==='upcoming'?'约定前 10 分钟应用内提醒 · 仅房间成员可见':row.state==='plan'?'约定时间或集合点更新 · 仅房间成员可见':row.state==='ended'?'房间已结束通知 · 仅房间成员可见':row.state==='removed'?'成员移出通知 · 仅本人可见':'房间状态更新 · 仅房间成员可见'
    return {title:'饭搭子房间 '+row.targetId,sub}
  }
  if(row.targetType==='square')return {title:'公开约饭 · 我的约饭',sub:'申请、审批与招募通知 · 仅当前账号可见'}
  const place=alertPlaceInfo(row.place)
  if(row.targetType==='dish'){
    const m=meal(row.targetId)
    const dish=m.archived?row.targetId:m.name
    return {title:place.name,sub:'关注菜品：'+dish+(place.location?' · '+place.location:'')}
  }
  return {title:place.name,sub:(place.location||'商家或摊位')+' · 关注地点变化'}
}
function alertTimeText(value){
  const ms=Number(value)
  if(!Number.isFinite(ms)||ms<=0)return '时间未知'
  return new Date(ms).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
}
function alertButton(type,id){
  const on=alerts.has(type,id),offline=alerts.isOfflineGuest()
  const text=offline?(on?'已本机关注':'本机关注'):(on?'已关注':'关注变化')
  return btn('alertToggle:'+type+':'+id,icon(on?BellRing:Bell)+text,'link alertToggle '+(on?'liked':''),'aria-pressed="'+on+'"')
}
function alertBell(){
  const count=alerts.snapshot().unreadCount
  const badge=count?'<span id="alertBadge" class="alertBadge">'+(count>99?'99+':count)+'</span>':''
  return btn('alerts',icon(count?BellRing:Bell)+badge,'round alertBell'+(count?' hasUnread':''),'id="alertBell" aria-label="'+(count?'提醒中心，'+count+' 条未读':'提醒中心')+'"')
}
function syncAlertBadge(){
  const button=el('#alertBell')
  if(!button)return
  const count=alerts.snapshot().unreadCount
  button.classList.toggle('hasUnread',count>0)
  button.setAttribute('aria-label',count?'提醒中心，'+count+' 条未读':'提醒中心')
  let badge=button.querySelector('.alertBadge')
  if(count>0){
    if(!badge){badge=document.createElement('span');badge.id='alertBadge';badge.className='alertBadge';button.append(badge)}
    badge.textContent=count>99?'99+':String(count)
  }else badge?.remove()
}
function alertBoundary(){
  return `<section class="alertBoundary">${icon(CircleAlert)}<div><b>仅应用内前台提醒，不是系统锁屏推送</b><p>打开 App、回到前台或点击刷新后可见；饭搭子在约定时间前 10 分钟生成到点提醒，申请、审批、移出、时间/集合点变化与房主结束也会在这里提示。营业变化为临时演示 / 模拟营业变化，不代表真实营业时段。</p></div></section>`
}
function alertSubscriptionRow(row){
  const copy=alertTargetCopy(row)
  return `<article class="alertSubRow">
    <span class="alertSubIcon">${icon(Bell)}</span>
    <div class="grow"><b>${html(copy.title)}</b><small>${html(copy.sub)}</small></div>
    ${btn('alertUnsub:'+row.targetType+':'+row.targetId,'取消关注','chip')}
  </article>`
}
function alertDemoPanel(subs){
  const unique=[...new Set(subs.map(row=>row.place))]
  if(!unique.length)return `<section class="alertDemoPanel"><h3>临时演示 / 模拟营业变化</h3><small>关注一个地点后，可在这里模拟恢复营业或结束营业。仅用于演示提醒，不代表真实营业时段。</small></section>`
  return `<section class="alertDemoPanel"><h3>临时演示 / 模拟营业变化</h3><small>以下按钮只用于验收状态变化提醒，不代表真实营业时段。</small>${unique.map(place=>{
    const info=alertPlaceInfo(place)
    return `<div class="alertDemoPlace"><div class="grow"><b>${html(info.name)}</b><small>${html(info.location||place)}</small></div><div class="options">${btn('alertDemo:'+place+':open',icon(BellRing)+'模拟恢复营业','chip')}${btn('alertDemo:'+place+':closed',icon(Bell)+'模拟结束营业','chip')}</div></div>`
  }).join('')}</section>`
}
function alertNotificationCard(row){
  const copy=alertTargetCopy(row),room=row.targetType==='room',square=row.targetType==='square'
  const unread=!row.read&&row.readAt==null,active=alerts.has(row.targetType,row.targetId)
  const readAction=unread?btn('alertRead:'+row.id,'标为已读','chip'):''
  const unsubAction=square?btn('myMeals',icon(ClipboardList)+'查看我的约饭','chip'):room?'<span class="alertMuted">随房间状态更新</span>':active?btn('alertUnsub:'+row.targetType+':'+row.targetId,'取消关注','chip'):'<span class="alertMuted">已取消关注</span>'
  const channel=square?'<span class="alertDemoTag">应用内约饭通知</span>':room?'<span class="alertDemoTag">'+(row.state==='upcoming'?'应用内到点提醒':'应用内房间通知')+'</span>':row.demo?'<span class="alertDemoTag">临时演示 / 模拟营业变化</span>':''
  return `<article class="alertNote${unread?' unread':''}" data-alert-id="${row.id}">
    <div class="alertNoteHead"><span class="alertUnreadDot" aria-hidden="true"></span><div class="grow"><b>${html(copy.title)}</b><small>${html(copy.sub)}</small></div><span class="alertReadState">${unread?'未读':'已读'}</span></div>
    <p class="alertReason">${html(row.reason)}</p>
    <div class="alertMeta"><span>${html(alertTimeText(row.created))}</span>${channel}</div>
    <div class="alertNoteActions">${readAction}${unsubAction}</div>
  </article>`
}
function alertAuthenticatedBody(){
  const s=alerts.snapshot(),loading=s.status==='loading',unread=s.unreadCount,notes=s.notifications
  const error=s.error?`<section class="alertError" role="alert">${icon(CircleAlert)}<div class="grow"><b>提醒读取失败</b><small>${html(s.error)}</small></div>${btn('alertRetry',icon(RotateCw)+'重试','secondary alertRetryButton')}</section>`:''
  let records=''
  if(loading)records=`<section class="alertLoading compact" role="status" aria-busy="true"><span class="alertSkeleton"></span><div><b>正在读取提醒…</b><small>仅同步当前账号的订阅与应用内提醒。</small></div></section>`+(notes.length?`<div class="alertNoteList">${notes.map(alertNotificationCard).join('')}</div>`:'')
  else if(!notes.length&&!s.error)records=`<section class="alertEmpty"><b>暂无提醒</b><small>关注商家或菜品，或参与公开约饭与饭搭子房间后，申请审批、状态变化与到点提醒会出现在这里。</small></section>`
  else records=`<div class="alertNoteList">${notes.map(alertNotificationCard).join('')}</div>`
  return `<div class="alertHero${unread?' unread':''}"><span class="alertHeroIcon">${icon(unread?BellRing:Bell)}</span><div><small>${html(s.channel)}</small><h2>${unread?'有 '+unread+' 条未读提醒':'暂无未读提醒'}</h2><p>${html(s.notice)}</p></div></div>
    ${alertBoundary()}
    <div class="alertToolbar">${btn('alertRefresh',icon(RotateCw)+'刷新','link')}${btn('alertReadAll',icon(Check)+'全部已读','link',unread?'':'disabled')}</div>
    ${error}
    <section class="alertSection"><div class="alertSectionHead"><div><h3>我关注的</h3><small>账号隔离 · 跨会话与跨设备恢复</small></div><span class="metaPill">${s.subscriptions.length} 项</span></div>
      ${s.subscriptions.length?'<div class="alertSubList">'+s.subscriptions.map(alertSubscriptionRow).join('')+'</div>':'<div class="alertEmpty compact"><b>还没有关注</b><small>在商家主页或菜品详情点“关注变化”。</small></div>'}
    </section>
    ${s.subscriptions.length?alertDemoPanel(s.subscriptions):''}
    <section class="alertSection"><div class="alertSectionHead"><div><h3>提醒记录</h3><small>未读 / 已读 · 时间 · 店铺窗口、公开约饭或饭搭子 · 触发原因</small></div>${loading&&notes.length?'<small>刷新中…</small>':''}</div>${records}</section>`
}
function alertsSheet(keepScroll=false){
  const scrollY=keepScroll&&dialog.open&&rootSheet===alertsSheet?dialog.scrollTop:0
  rootSheet=alertsSheet
  let body
  if(!origin){
    const s=alerts.snapshot()
    body=`${alertBoundary()}<section class="alertGuestGate"><span class="alertGuestIcon">${icon(Bell)}</span><div><b>游客本机关注</b><p>仅保存在当前浏览器本机记录，不接收提醒，也不会同步到其他会话或设备。</p></div></section>
      <section class="alertSection"><div class="alertSectionHead"><div><h3>本机关注</h3><small>离线预览边界</small></div><span class="metaPill">${s.subscriptions.length} 项</span></div>
      ${s.subscriptions.length?'<div class="alertSubList">'+s.subscriptions.map(alertSubscriptionRow).join('')+'</div>':'<div class="alertEmpty compact"><b>还没有本机关注</b><small>在商家主页或菜品详情点“本机关注”。</small></div>'}</section>
      <section class="alertEmpty"><b>不会生成提醒</b><small>离线页不连接账号服务：游客本机关注只记录状态，不接收提醒。</small></section>`
  }else if(!auth.signedIn){
    body=`${alertBoundary()}<section class="alertGuestGate"><span class="alertGuestIcon">${icon(Bell)}</span><div><b>登录后查看提醒中心</b><p>游客不会保存账号关注，也不接收提醒。登录后订阅会跨会话和跨设备恢复，并在应用内前台刷新时显示。</p></div></section>${btn('login',icon(UserRound)+'登录或注册','primary')}`
  }else body=alertAuthenticatedBody()
  sheet(heading('提醒中心')+body,true)
  if(keepScroll)dialog.scrollTop=scrollY
}
function openAlerts(){
  parentSheet=dialog.open&&rootSheet!==alertsSheet?rootSheet:null
  rootSheet=alertsSheet
  const pending=origin&&auth.signedIn?alerts.refresh():null
  alertsSheet()
  if(pending)pending.then(()=>{syncAlertBadge();if(dialog.open&&rootSheet===alertsSheet)alertsSheet(true)})
}
function alertMineEntry(){
  const s=alerts.snapshot()
  let detail
  if(!origin)detail=s.subscriptions.length?'本机已关注 '+s.subscriptions.length+' 项 · 仅本机记录，不接收提醒':'游客本机关注仅保存在本机，不接收提醒'
  else if(!auth.signedIn)detail='登录后关注账号提醒 · 应用内前台可见'
  else detail=(s.unreadCount?s.unreadCount+' 条未读':'暂无未读')+' · 仅应用内前台提醒，非系统推送'
  const count=s.unreadCount?'<span class="alertCount">'+(s.unreadCount>99?'99+':s.unreadCount)+'</span>':''
  return btn('alerts',icon(s.unreadCount?BellRing:Bell)+`<div class="grow"><b>提醒中心</b><small>${html(detail)}</small></div>${count}${icon(ChevronRight)}`,'row alertEntry')
}
async function toggleAlertSubscription(type,target,desired){
  const key=subscriptionKey(type,target)
  if(alerts.keyBusy(key))return
  try{
    const result=await alerts.toggle(type,target,desired)
    const on=!!(result?.subscribed??alerts.has(type,target))
    syncAlertBadge()
    if(dialog.open&&rootSheet===alertsSheet)alertsSheet(true)
    else document.querySelectorAll('[data-act="alertToggle:'+type+':'+target+'"]').forEach(node=>node.outerHTML=alertButton(type,target))
    if(screen==='mine'&&!dialog.open)render()
    say(on?(alerts.isOfflineGuest()?'已保存本机关注，仅本机记录，不接收提醒':'已关注，状态变化会显示在提醒中心'):(alerts.isOfflineGuest()?'已取消本机关注':'已取消关注'))
  }catch(err){say(alertErrorMessage(err))}
}
async function readAlert(id){
  try{
    await alerts.markRead(id);syncAlertBadge()
    if(dialog.open&&rootSheet===alertsSheet)alertsSheet(true)
    if(screen==='mine'&&!dialog.open)render()
    say('已标为已读')
  }catch(err){say(alertErrorMessage(err))}
}
async function readAllAlerts(){
  try{
    await alerts.markAllRead();syncAlertBadge()
    if(dialog.open&&rootSheet===alertsSheet)alertsSheet(true)
    if(screen==='mine'&&!dialog.open)render()
    say('全部提醒已标为已读')
  }catch(err){say(alertErrorMessage(err))}
}
async function triggerDemoAlert(place,state){
  try{
    const info=alertPlaceInfo(place)
    const result=await alerts.triggerDemo(place,state)
    syncAlertBadge()
    if(dialog.open&&rootSheet===alertsSheet)alertsSheet(true)
    say(!result?.changed?'状态未变化，未重复生成提醒':result.notified?'已触发'+info.name+demoStateLabel(state)+'，新增 '+result.notified+' 条提醒':'已触发'+info.name+demoStateLabel(state)+'，当前账号未新增提醒')
  }catch(err){say(alertErrorMessage(err))}
}
async function refreshAlerts(force=false){
  if(!origin||!auth.signedIn)return
  const pending=alerts.refresh({force})
  if(force&&dialog.open&&rootSheet===alertsSheet)alertsSheet(true)
  await pending
  syncAlertBadge()
  if(dialog.open&&rootSheet===alertsSheet)alertsSheet(true)
  else if(screen==='mine'&&!dialog.open)render()
}
function mine(){
  const account=!origin?'<p>离线游客 · 可保存本机草稿和食评；可保存本机关注，但不接收提醒。</p>':auth.signedIn?`<p>已登录为 ${html(auth.user.username)}。投稿、食评、关注与提醒会关联此账号。</p>${btn('logout','退出登录','secondary')}`:`<p>游客可直接浏览。登录后可上传照片、同步食评、生成长期口味画像、加入饭搭子和接收应用内提醒。</p>${btn('login',icon(UserRound)+'登录或注册'+icon(ChevronRight),'primary')}`
  const note=auth.signedIn&&origin?'<p>口味画像、最近吃过与关注提醒会同步到当前账号，偏好和收藏保存在本机。</p>':'<p>偏好、收藏及用餐记录保存在本机；游客本机关注不接收提醒。</p>'
  return `<h1>我的餐桌</h1>${account}${alertMineEntry()}${manage.entries()}${tasteCard()}${annualMineEntry()}${note}<div class="mineContribActions">${btn('menuImport',icon(ScanText)+'<span>拍照录菜单</span>','secondary')}${btn('upload',icon(Camera)+'<span>上传照片</span>','primary')}</div>${!origin?'<small>未连接共建服务，可在当前会话保留草稿。</small>':''}<section class="panel"><h3>收藏的店铺</h3>
    ${state.shops.map(id=>places.find(p=>p.id===id)).filter(Boolean).map(p=>btn('shop:'+p.id,icon(Heart)+'<div class="grow"><b>'+html(label(p))+'</b><small>'+html(p.location)+'</small></div>'+icon(ChevronRight),'row')).join('')||'<p>在商家主页点「收藏店铺」，下次从这里进店。</p>'}</section>
    <section class="panel"><h3>我的收藏</h3>
    ${state.favs.map(id=>row(meal(id))).join('')||'<p>点推荐卡片上的爱心，收藏想吃的菜。</p>'}</section>
    <section class="panel"><h3>最近吃过</h3>
    ${state.history.map(r=>row(meal(r.id),new Date(r.at).toLocaleString())).join('')||'<p>选中“就吃这个”后，记录会出现在这里。</p>'}</section>
    <section class="panel"><h3>我的食评</h3>${state.reviews.map(r=>row(meal(r.id),html(r.text))).join('')||'<p>在菜品详情页记录口味和评分。</p>'}</section>
    ${btn('licenses','关于与开源许可'+icon(ChevronRight),'location')}`
}

const fmtPrice=n=>Number(n).toFixed(2).replace(/\.?0+$/,'')
function leaderRow(item,idx){
  const m=meal(item.dish)
  const rank=Number(item.rank||idx+1)
  const place=[item.place,item.location].filter(Boolean).map(html).join(' · ')
  const rating=Number(item.reviews||0)?'★ '+Number(item.avgRating||0).toFixed(1):'暂无评分'
  return btn('dish:'+item.dish,
    `<span class="rankNo${idx<3?' top':''}" aria-label="第 ${rank} 名">${rank}</span>
     ${picture(m,'leaderThumb',true)}
     <span class="leaderCopy">
       <span class="leaderTitle"><b>${html(item.name)}</b><strong class="leaderScore">${Number(item.score||0).toFixed(1)}<span>分</span></strong></span>
       <small>${place} · ¥${fmtPrice(item.price)}${item.taste?' · '+html(item.taste):''}</small>
       <small class="leaderMetrics">${rating} · 收藏 ${Number(item.favorites||0)} · 现场 ${Number(item.signals||0)}</small>
       <small class="leaderSamples">${Number(item.samples||0)} 条样本 · ${Number(item.contributors||0)} 人参与</small>
     </span>${icon(ChevronRight)}`,'leaderItem')
}
function leaderPendingRow(item,threshold){
  const samples=Number(item.samples||0),contributors=Number(item.contributors||0)
  const need=Math.max(1,Number(threshold?.samples||4)),people=Math.max(1,Number(threshold?.contributors||2))
  const pct=Math.max(4,Math.min(100,Math.round(samples/need*100)))
  return btn('dish:'+item.dish,`<span class="pendingRank" aria-hidden="true">待</span>
    <span class="grow"><b>${html(item.name)}</b><small>${html(item.place||'校园')} · ${samples}/${need} 条样本 · ${contributors}/${people} 人参与</small><span class="sampleBar" aria-hidden="true"><i style="width:${pct}%"></i></span></span>${icon(ChevronRight)}`,'leaderPendingItem')
}
function leaderboardCard(){
  const periods=[['week','近 7 天'],['month','近 30 天']]
  const pill=leaderData?.period===leaderPeriod?leaderData.label:(leaderPeriod==='month'?'近 30 天':'近 7 天')
  const head=`<div class="line leaderHead"><div><h2>校园排行榜</h2><small>收藏 · 评分 · 现场反馈</small></div><span class="metaPill">${html(pill)}</span></div>
    <div class="segments leaderPeriods" role="group" aria-label="榜单周期">${periods.map(([key,text])=>btn('leaderPeriod:'+key,text,key===leaderPeriod?'selected':'','aria-pressed="'+(key===leaderPeriod)+'"')).join('')}</div>`
  if(!origin)return `<section class="leaderBoard leaderOffline" aria-label="校园排行榜">${head}<p>连接校园演示服务后可查看实时榜单。离线时仍可浏览下方菜品。</p></section>`
  if(leaderStatus==='error'&&(!leaderData||leaderData.period!==leaderPeriod))
    return `<section class="leaderBoard" aria-label="校园排行榜">${head}<div class="leaderError" role="alert"><b>${html(leaderError||'榜单暂时不可用')}</b><small>网络恢复后可重新读取，不影响浏览和选餐。</small></div>${btn('leaderRetry','重新读取榜单','primary wide')}</section>`
  if(!leaderData||leaderData.period!==leaderPeriod)
    return `<section class="leaderBoard" aria-label="校园排行榜" aria-busy="true">${head}<div class="leaderSkeleton" role="status"><b>正在整理近期校园样本…</b><small>汇总收藏、评分和现场反馈</small></div></section>`
  const data=leaderData,items=Array.isArray(data.items)?data.items:[],threshold=data.threshold||{samples:4,contributors:2},summary=data.summary||{}
  const stats=`<div class="leaderStats" aria-label="样本概览"><span><b>${Number(summary.totalSamples||0)}</b><small>条样本</small></span><span><b>${Number(summary.totalContributors||0)}</b><small>人参与</small></span><span><b>${Number(summary.qualifiedDishes??items.length)}</b><small>道菜达标</small></span></div>`
  const rule=`<p class="leaderRule">${html(data.method||'综合分 = 食评评分合计 + 收藏 × 2 + 现场反馈 × 0.5')}。每道菜至少 ${Number(threshold.samples||4)} 条样本且 ${Number(threshold.contributors||2)} 人参与才会上榜。</p>`
  const list=items.length?`<div class="leaderList">${items.map(leaderRow).join('')}</div>`:`<div class="leaderEmpty" role="status"><span class="leaderEmptyIcon">${icon(Sparkles)}</span><b>本期样本还不够</b><small>${html(data.notice||'继续写食评、收藏菜品或反馈现场情况后再来看看。')}</small><div class="actions">${btn('tab:home','去选一道菜','primary')}${btn('tab:map','逛逛窗口','secondary')}</div></div>`
  const pending=(data.pending||[]).length?`<div class="leaderPending"><div class="line"><b>还在积累样本</b><small>暂未达到上榜门槛</small></div>${data.pending.map(item=>leaderPendingRow(item,threshold)).join('')}</div>`:''
  const stale=leaderStatus==='error'?`<small class="leaderErrorText" role="alert">刷新失败，显示上次结果。${btn('leaderRetry','重试','link')}</small>`:''
  return `<section class="leaderBoard" aria-label="校园排行榜">${head}${stats}${rule}${list}${pending}${stale}</section>`
}
async function loadLeaderboard(){
  if(!origin){leaderStatus='offline';return}
  const seq=++leaderSeq,period=leaderPeriod,missing=!leaderData||leaderData.period!==period
  if(missing){leaderStatus='loading';leaderError='';if(screen==='feed'&&!dialog.open)render()}
  else leaderError=''
  try{
    const data=await request(origin+'/api/leaderboard?period='+encodeURIComponent(period))
    if(seq!==leaderSeq)return
    leaderData=data;leaderStatus='ready';leaderError=''
  }catch(err){
    if(seq!==leaderSeq)return
    leaderError=err.status?(err.message||'榜单读取失败'):'榜单暂时不可用，请检查网络'
    if(missing)leaderStatus='error'
  }finally{
    if(seq===leaderSeq&&!dialog.open&&screen==='feed')render()
  }
}
function feed(){
  const picks=meals.slice(0,8)
  return `<h1>校园食记</h1><p>看看校园热榜，或分享你拍到的美食。</p>${leaderboardCard()}<section class="feedIntro"><b>一起补全校园美食</b><small>上传窗口、菜单或美食照片，给下一位同学一点参考。</small><div class="feedIntroActions">${btn('menuImport',icon(ScanText)+'<span>拍照录菜单</span>','secondary')}${btn('upload',icon(Camera)+'<span>分享一张照片</span>','primary')}</div></section><h3 class="below">最近值得一试</h3>${picks.map(m=>`<article class="feedCard">${btn('dish:'+m.id,picture(m,'feedImage',true),'feedPhoto')}<div class="feedText"><div class="line"><b>${m.name}</b><strong>¥${m.price}</strong></div><small>${m.place.name} · ${m.taste} · 校园推荐</small>${btn('dish:'+m.id,'查看菜品 '+icon(ChevronRight),'link')}</div></article>`).join('')}`
}
function welcome(){return `<section class="welcome"><div class="welcomeBrand">${icon(Utensils)}<span>校园美食指南</span></div><div class="welcomeCopy"><small>四川大学锦江学院</small><h1>今天，<br>想吃点什么？</h1><p>逛逛校园窗口，发现附近好味道，和同学一起决定吃什么。</p>${pendingRoom?invitePreviewNote(pendingRoom):''}</div><div class="welcomeActions">${btn('welcomeLogin','登录','primary')}${btn('welcomeRegister','创建账号','secondary wide')}${btn('guest','先逛逛','link wide')}</div><small class="welcomeNote">游客可浏览校园美食，登录后可投稿和同步食评。</small></section>`}
function render(reset=false){
  if(wheelFrame){cancelAnimationFrame(wheelFrame);wheelFrame=0}
  cleanup?.();cleanup=null
  if(restoring||restoreError){
    nav.hidden=true
    main.innerHTML='<section class="blank" role="status">'+(restoring?'正在恢复登录…':'<h2>暂时无法确认登录</h2><p>检查网络后重试，或退出当前账号以游客身份浏览。</p>'+btn('retryAuth','重新连接','primary')+btn('forgetAuth','退出并以游客身份浏览','link wide'))+'</section>'
    return
  }
  if(!entered){main.innerHTML=welcome();nav.hidden=true;return}
  nav.hidden=false
  main.innerHTML=`<header>${btn('tab:map',icon(MapPin)+school+icon(ChevronRight),'school')}<div class="headerActions">${alertBell()}${btn('upload',icon(Camera),'round','aria-label="上传照片"')}</div></header>`+
    ({home,map:directory.page,group:decision,feed,mine})[screen]()
  main.insertAdjacentHTML('beforeend','<footer>校园演示版 · 菜价及营业信息为样例</footer>')
  nav.innerHTML=tabs.map(([k,title,i])=>btn('tab:'+k,icon(i)+title,k===screen?'current':'',k===screen?'aria-current="page"':'')).join('')
  if(screen==='map')cleanup=directory.mount()
  if(reset)window.scrollTo(0,0)
}
let personIndex=null,rootSheet=null,parentSheet=null
const alerts=createAlerts({origin,auth,request,resolvePlace:(type,id)=>{if(type==='place')return id;if(type==='room')return 'room:'+id;return meals.find(m=>m.id===id)?.place?.id||''}})
if(!origin)alerts.refresh()
const photos=community({el,btn,icon,html,heading,sheet,dialog,say,back:dismiss})
const menuImports=menuImport({el,btn,icon,html,heading,sheet,dialog,say,back:dismiss})
const directory=discover({showArea:id=>{directory.reset(id);changeTab('map');el('.currentFood')?.scrollIntoView({block:'center'})},shopButton,alertButton:p=>alertButton('place',p.id),el,btn,icon,html,heading,sheet,dialog,say,back:dismiss,photos,thumb,row,badge,report:()=>state.report,
  root:fn=>{rootSheet=fn;parentSheet=null},parent:()=>{parentSheet=rootSheet},nest:fn=>{parentSheet=fn}})
const manage=management({dialog,html,icon,btn,sheet,heading,say,render})
let signing=false
function login(resume,initialRegister=false){
  parentSheet=rootSheet
  function show(register=false,name=''){
    const title=register?'创建账号':'登录'
    sheet(heading(title)+'<p>'+(pendingRoom?'登录后可加入饭搭子房间，并同步自己的用餐偏好。':'登录后可投稿、同步食评，并关注商家和菜品提醒。')+'</p>'+
      '<form id="authForm"><fieldset><label>用户名<input name="username" autocomplete="username" minlength="3" maxlength="24" required placeholder="3–24 位，可用中文"></label>'+
      '<label>密码<input name="password" type="password" autocomplete="'+(register?'new-password':'current-password')+'" minlength="8" maxlength="72" required placeholder="至少 8 位"></label>'+
      '<small class="tip" role="alert"></small><button class="primary" type="submit">'+title+'</button>'+
      btn('switchAuth',register?'已有账号？登录':'还没有账号？创建账号','link wide')+'</fieldset></form>')
    const form=el('#authForm'), input=form.elements.username
    input.value=name
    form.querySelector('[data-act="switchAuth"]').onclick=()=>show(!register,input.value)
    form.onsubmit=async e=>{
      e.preventDefault()
      if(signing)return
      signing=true
      const fields=form.querySelector('fieldset')
      fields.disabled=true
      try{
        await signIn(origin,register?'register':'login',input.value.trim(),form.elements.password.value)
        entered=true;try{localStorage.setItem('meal.entered.v1','yes')}catch{}
        resetAnnualReport();state.reviews=[];resetTaste();tasteStatus='loading'
        await Promise.all([syncReviews(),syncHistory()])
        if(origin)await alerts.refresh()
        if(origin){loadRoomSquare(true);loadMyMeals(true)}
        dialog.close();parentSheet=null;profileDirty=false;render()
        if(auth.signedIn){resume?.();say(register?'账号已创建':'登录成功')}
      }catch(err){
        form.querySelector('[role=alert]').textContent=/[一-龥]/.test(err.message)?err.message:'连接失败，请稍后重试'
      }finally{signing=false;fields.disabled=false}
    }
  }
  show(initialRegister)
}
function resumeAfterLogin(){
  if(!origin||!auth.signedIn)return
  loadRoomSquare(true);loadMyMeals(true)
  if(pendingRoom)return joinRoom(pendingRoom)
  const saved=savedRoom(auth.user.id)
  if(saved)reconnectRoom(saved)
}
function dismiss(){
  if(signing||manage.back())return
  if(photos.busy()||menuImports.busy()||directory.form.busy())return
  if(sqApplyBusy||sqReportBusy||roomListingBusy||roomKickBusy)return
  directory.form.stop()
  if(parentSheet){const prior=parentSheet;parentSheet=null;prior();return}
  roomEditing=false;roomPlanMode='';roomDialogError='';roomContactError='';roomReminderKey='';roomContactError='';tasteEditing=false;tasteDraft=null;sqApplyListing=null;sqApplyError='';sqReportListing=null;sqReportReason='';sqReportError='';roomKickTarget=null;roomKickError='';roomListingError='';rootSheet=null;dialog.close()
  if(origin&&screen==='group'&&['square','online'].includes(roomMode))render()
  if(profileDirty){profileDirty=false;render()}
  if(leaderDirty&&origin&&screen==='feed'){leaderDirty=false;loadLeaderboard()}
}
dialog.oncancel=e=>{e.preventDefault();dismiss()}
function changeTab(key){rootSheet=parentSheet=null;dialog.close();profileDirty=false;screen=key;render(true)}
window.mealBack=()=>{
  if(dialog.open){dismiss();return true}
  if(screen!=='home'){changeTab('home');return true}
  return false
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-act]')
  if(!button)return
  const [act,id,...tail]=button.dataset.act.split(':');const extra=tail.join(':')
  if(origin&&!auth.signedIn&&['upload','menuImport','review','addVenue','correct','signal','report','alertToggle','alertUnsub','alertRead','alertReadAll','alertDemo','myMeals','sqApply','sqReport'].includes(act))return login(()=>dispatch(act,id,extra))
  if(origin&&!auth.signedIn&&['roomCreate','roomJoin'].includes(act)){
    if(act==='roomJoin'&&!validRoomCode(cleanRoomCode(roomJoinCode)))return dispatch('roomJoin')
    return login(()=>dispatch(act,id,extra))
  }
  dispatch(act,id,extra)
})
document.addEventListener('input',e=>{
  if(e.target.id!=='roomCodeInput')return
  const code=cleanRoomCode(e.target.value)
  roomJoinCode=code
  if(e.target.value!==code)e.target.value=code
  if(roomError){roomError='';el('.roomError')?.remove()}
})
document.addEventListener('change',e=>{
  const key={sqAreaFilter:'area',sqTagFilter:'tag',sqPeriodFilter:'period'}[e.target.id]
  if(!key)return
  squareFilter[key]=e.target.value||''
  resetSquareAndLoad()
})
document.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target.id==='roomCodeInput'){e.preventDefault();dispatch('roomJoin')}
})
function dispatch(act,id,extra){
  switch(act){
    case 'mode':solo=id==='0';render(true);break
    case 'roomMode':{
      roomMode=id==='square'?'square':id==='online'?'online':'local';roomError='';render()
      if(roomMode==='square'){if(origin)loadRoomSquare();break}
      if(roomMode==='online'&&origin&&auth.signedIn){
        if(room){pollRoom();break}
        const approved=(myMeals?.applications||[]).find(applicationCanEnter)
        if(pendingRoom){joinRoom(pendingRoom);break}
        const saved=savedRoom(auth.user.id)
        if(saved){reconnectRoom(saved);break}
        if(approved){enterTrackedRoom(approved.roomCode);break}
        loadMyMeals(true).then(()=>{if(screen==='group'&&roomMode==='online'&&!room){const found=(myMeals?.applications||[]).find(applicationCanEnter);if(found)enterTrackedRoom(found.roomCode)}})
      }
      break
    }
    case 'roomCreate':createRoom();break
    case 'roomPlanEdit':openRoomPlan('edit');break
    case 'roomListingOpen':openRoomListingSheet();break
    case 'roomListingTag':{const tag=extra?id+':'+extra:id;if(!roomListingTags.includes(tag)&&roomListingTags.length<ROOM_TAG_LIMIT)roomListingTags.push(tag);else if(roomListingTags.includes(tag))roomListingTags=roomListingTags.filter(item=>item!==tag);else roomListingError='最多选择 '+ROOM_TAG_LIMIT+' 个标签';roomListingSheet(true);break}
    case 'roomListingSubmit':submitRoomListing();break
    case 'roomListingWithdraw':withdrawRoomListing();break
    case 'roomAppsRetry':if(room)loadRoomApplications(room.code,true);break
    case 'roomAppApprove':manageRoomApplication(id,'approve');break
    case 'roomAppReject':manageRoomApplication(id,'reject');break
    case 'roomKick':openRoomKick(Number(id));break
    case 'roomKickConfirm':confirmRoomKick();break
    case 'roomCandidate':if(id&&!roomBusy){roomCandidate=id;render()}break
    case 'roomVote':if(id&&extra)voteRoom(id,extra);break
    case 'roomSwap':if(id&&extra)swapRoomDish(id,extra);break
    case 'roomDecide':if(id)decideRoom(id);break
    case 'roomAte':markRoomAte();break
    case 'contactEdit':openContactEditor();break
    case 'contactType':captureContactInput();roomContactType=id==='qq'?'qq':'wechat';roomContactError='';contactSheet(true);break
    case 'contactShared':captureContactInput();roomContactShared=!roomContactShared;roomContactError='';contactSheet(true);break
    case 'contactSave':submitContact();break
    case 'contactToggle':toggleRoomContact();break
    case 'contactClear':clearRoomContact();break
    case 'roomSay':sayRoom(extra?id+':'+extra:id);break
    case 'roomPlanSubmit':submitRoomPlan();break
    case 'roomTime':{const mins=Number(id);if(ROOM_QUICK_MINUTES.includes(mins)){roomDraftMeetAt=Date.now()+mins*60000;roomDialogError='';roomPlanSheet(true)}break}
    case 'roomPoint':if(validRoomMeetPoint(id)){roomDraftMeetPoint=id;roomDialogError='';roomPlanSheet(true)}break
    case 'roomJoin':joinRoom();break
    case 'roomEdit':if(!room||roomBusy)break;personIndex=null;tasteEditing=false;roomEditing=true;draft={...state.prefs,avoid:[...state.prefs.avoid]};filters();break
    case 'tasteEdit':if(!tasteProfile||tasteBusy)break;roomEditing=false;personIndex=null;tasteEditing=true;tasteDraft={...tasteProfile,avoid:[...(tasteProfile.avoid||[])]};tasteFilters();break
    case 'tasteBudget':if(!tasteDraft)break;tasteDraft.budget=Number(id);tasteFilters();break
    case 'tasteMins':if(!tasteDraft)break;tasteDraft.mins=Number(id);tasteFilters();break
    case 'tasteTaste':if(!tasteDraft)break;tasteDraft.taste=id;tasteFilters();break
    case 'tasteAvoid':if(!tasteDraft)break;tasteDraft.avoid=tasteDraft.avoid.includes(id)?tasteDraft.avoid.filter(x=>x!==id):[...tasteDraft.avoid,id];tasteFilters();break
    case 'tasteEnabled':if(!tasteDraft)break;tasteDraft.enabled=!tasteDraft.enabled;tasteFilters();break
    case 'tasteSave':saveTaste();break
    case 'tasteDerive':deriveTaste();break
    case 'tasteRetry':if(origin&&auth.signedIn){tasteStatus='loading';tasteError='';render();syncHistory()}break
    case 'roomLeave':leaveRoom();break
    case 'roomClear':room=null;roomCandidate='';roomError='';rememberRoom('');render();break
    case 'sqRetry':case 'sqRefresh':loadRoomSquare(true);break
    case 'sqLoadMore':loadMoreRoomSquare();break
    case 'sqFilterClear':squareFilter={area:'',tag:'',period:''};resetSquareAndLoad();break
    case 'myMeals':openMyMeals();break
    case 'sqRefreshMy':loadMyMeals(true);break
    case 'sqApply':openSquareApply(id);break
    case 'sqApplySubmit':submitSquareApply();break
    case 'sqApplyBudget':if(sqApplyPrefs){sqApplyPrefs.budget=Number(id);sqApplyError='';squareApplySheet(true)}break
    case 'sqApplyTaste':if(sqApplyPrefs){sqApplyPrefs.taste=id;sqApplyError='';squareApplySheet(true)}break
    case 'sqApplyMins':if(sqApplyPrefs){sqApplyPrefs.mins=Number(id);sqApplyError='';squareApplySheet(true)}break
    case 'sqApplyAvoid':if(sqApplyPrefs){sqApplyPrefs.avoid=(sqApplyPrefs.avoid||[]).includes(id)?sqApplyPrefs.avoid.filter(item=>item!==id):[...(sqApplyPrefs.avoid||[]),id];sqApplyError='';squareApplySheet(true)}break
    case 'sqReport':openSquareReport(id);break
    case 'sqReportReason':sqReportReason=id;sqReportError='';squareReportSheet(true);break
    case 'sqReportSubmit':submitSquareReport();break
    case 'sqWithdraw':withdrawSquareApplication(id);break
    case 'sqEnterRoom':enterTrackedRoom(id);break
    case 'roomCopy':{
      let value='',label='房间码'
      if(id==='invite'){value=roomInviteText(room,origin||location.origin);label='邀请文案'}
      else if(id==='result'){value=roomDecisionText(room);label='拍板结果'}
      else if(id==='link'){value=roomInviteLink(origin||location.origin,room?.code||'');label='邀请链接'}
      else value=room?.code||''
      if(value)copyValue(value,label)
      break
    }
    case 'spin':spin();break
    case 'leaderPeriod':{
      const next=id==='month'?'month':'week'
      if(leaderPeriod!==next){leaderPeriod=next;leaderData=null;leaderStatus='loading';leaderError='';render()}
      loadLeaderboard();break
    }
    case 'leaderRetry':leaderError='';leaderStatus=leaderData?.period===leaderPeriod?'ready':'loading';render();loadLeaderboard();break
    case 'alerts':openAlerts();break
    case 'annualReport':openAnnualReport();break
    case 'annualRefresh':case 'annualRetry':loadAnnualReport();break
    case 'annualGoHome':rootSheet=parentSheet=null;dialog.close();changeTab('home');break
    case 'alertToggle':toggleAlertSubscription(id,extra);break
    case 'alertUnsub':toggleAlertSubscription(id,extra,false);break
    case 'alertRead':readAlert(id);break
    case 'alertReadAll':readAllAlerts();break
    case 'alertDemo':triggerDemoAlert(id,extra);break
    case 'alertRefresh':refreshAlerts(true);break
    case 'alertRetry':refreshAlerts(true);break
    case 'combo':{const previous=dialog.open?rootSheet:null;comboDetail(id,previous);break}
    case 'comboAll':comboBrowse='all';comboAllSheet();break
    case 'comboMode':if(['all','cross','same'].includes(id)){comboBrowse=id;comboAllSheet()}break
    case 'comboRetry':comboError='';comboStatus=comboData?'ready':'loading';if(screen==='home'&&!dialog.open)render();loadCombos();break
    case 'shop':directory.open(id,true);break
    case 'shopFav':{
      const p=places.find(p=>p.id===id)
      if(!p)break
      state.shops=state.shops.includes(id)?state.shops.filter(x=>x!==id):[id,...state.shops]
      save()
      el('.merchantTitle button').outerHTML=shopButton(p)
      if(screen==='mine')render()
      break
    }
    case 'retryAuth':restore();break
    case 'forgetAuth':restoreError=false;entered=true;clearSession();loadMenu();break
    case 'guest':entered=true;try{localStorage.setItem('meal.entered.v1','yes')}catch{};render();break
    case 'welcomeLogin':login(resumeAfterLogin);break
    case 'welcomeRegister':login(resumeAfterLogin,true);break
    case 'tab':directory.reset();changeTab(id);if(id==='group'&&origin){loadRoomSquare();if(auth.signedIn){loadMyMeals();if(!room){if(pendingRoom)joinRoom(pendingRoom);else{const code=savedRoom(auth.user.id);if(code)reconnectRoom(code)}}}}if(id==='mine'&&origin&&auth.signedIn){loadTaste();refreshAlerts()}if(id==='feed')loadLeaderboard();break
    case 'merchant':case 'moderation':case 'roomReports':rootSheet=parentSheet=null;manage.start(act);break
    case 'login':login(resumeAfterLogin);break
    case 'logout':signOut(origin).then(()=>say('已退出登录')).catch(()=>say('本机已退出，服务端会话未确认撤销'));break
    case 'switchAuth':break
    case 'close':dismiss();break
    case 'retryMap':render();break
    case 'menuImport':case 'menuChoose':case 'menuCamera':case 'menuSource':case 'menuAdd':case 'menuRemove':case 'menuCancel':case 'menuSubmit':
      if(act==='menuImport')parentSheet=rootSheet
      menuImports.handle(act,id,extra);break
    case 'upload':case 'photo':case 'reloadPhotos':case 'source':case 'kind':case 'choosePhoto':case 'submitPhoto':case 'discardPhoto':
      if(['upload','photo','reloadPhotos'].includes(act))parentSheet=rootSheet
      photos.handle(act,id,extra);break
    case 'locate':directory.reset(id);changeTab('map');directory.open(id,true);break
    case 'archive':sheet(heading(meal(id).name)+'<p>菜品已下架或暂未同步。</p>'+state.reviews.filter(r=>r.id===id).map(r=>'<p>'+'★'.repeat(r.rating)+' '+html(r.text)+'</p>').join(''));break
    case 'dish':detail(meal(id),dialog.open?rootSheet:null);break
    case 'next':if(choices().length<2)return say('只有一道符合条件，试试调整筛选')
      index=(index+1)%choices().length;render();break
    case 'fav':{
      state.favs=state.favs.includes(id)?state.favs.filter(x=>x!==id):[id,...state.favs]
      const on=state.favs.includes(id)
      save(on?'已加入我的收藏':'已取消收藏');if(dialog.open&&el('dialog .detail'))el('dialog [data-act^="fav:"]').outerHTML=favorite(meal(id))
      index=Math.max(0,choices().findIndex(m=>m.id===id));render()
      if(origin&&auth.signedIn)request(origin+'/api/favorites',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dish:id,favorited:on})})
        .then(()=>{leaderDirty=true}).catch(()=>say('收藏已保存在本机，榜单同步失败'))
      break
    }
    case 'eat':{
      const m=meal(id)
      if(m.archived||status(m.place,state.report)==='暂停营业'){say('当前不可选，请换一道菜');break}
      if(status(m.place,state.report)==='已收摊'){sheet(heading('摊位已收摊')+'<p>请重新选一道菜。</p>');break}
      const entry={id,at:Date.now()}
      state.history=[entry,...state.history].slice(0,100)
      if(!auth.signedIn)guestHistory=state.history
      rootSheet=parentSheet=null;index=0;save();render()
      sheet(heading('已记下这顿饭')+`<p>${m.name} · ¥${m.price}</p><p>${m.place.name} · ${m.place.location}</p>
        <p>${badge(m.place)} ${hours(m.place)}</p>${btn('locate:'+m.place.id,icon(MapPin)+'查看位置','primary')}`)
      if(origin&&auth.signedIn)syncHistory([entry])
      break
    }
    case 'eatCombo':{
      const combo=listCombos().find(x=>x.id===id)
      if(!combo){say('这组搭配已不符合当前条件，请返回重新选择');break}
      const at=Date.now(),entries=combo.dishes.map(m=>({id:m.id,at}))
      state.history=[...entries,...state.history].slice(0,100)
      if(!auth.signedIn)guestHistory=state.history
      rootSheet=parentSheet=null;index=0;save();render()
      sheet(heading('已记下这组搭配')+'<p>'+html(combo.title)+' · 合计 ¥'+fmtPrice(combo.totalPrice)+'</p>'+combo.dishes.map(m=>row(m,html(placeShort(m.place)))).join('')+'<small>'+html(combo.tip||'')+' 搭配记录会参与最近七天去重与长期口味归纳，过敏原仍以窗口实际配料为准。</small>')
      if(origin&&auth.signedIn)syncHistory(entries)
      break
    }
    case 'person': case 'filter':roomEditing=false;tasteEditing=false;personIndex=act==='person'?Number(id):null
      draft={...(personIndex===null?state.prefs:group[personIndex])};filters();break
    case 'budget':case 'mins':draft[act]=Number(id);filters();break
    case 'taste':draft.taste=id;filters();break
    case 'avoid':draft.avoid=draft.avoid.includes(id)?draft.avoid.filter(x=>x!==id):[...draft.avoid,id];filters();break
    case 'skip':case 'open':draft[act]=!draft[act];filters();break
    case 'reset':draft={...defaults};filters();break
    case 'apply':
      if(roomEditing&&room&&auth.signedIn){
        const next={...draft,avoid:[...draft.avoid]}
        state.prefs=next;drawn='';index=0;save()
        const mine=room.members.find(m=>m.id===auth.user?.id)
        if(mine)mine.prefs={...next,avoid:[...next.avoid]}
        roomEditing=false;dialog.close();render();updateRoomPrefs(next)
      }else{
        if(personIndex===null){state.prefs=draft;drawn='';index=0;save()}else group[personIndex]=draft
        roomEditing=false;dialog.close();render()
      }
      break
    case 'less':if(group.length>2)group.pop();else say('至少需要两个人');render();break
    case 'more':if(group.length<5)group.push({...defaults});else say('最多支持五个人');render();break
      case 'report':{
        if(!origin){state.report={state:id,at:Date.now()};save();directory.open('cart',true);break}
        const kind=id==='已出摊'?'stall-open':'stall-closed',owner=auth.user
        request(origin+'/api/signals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dish:'cart',kind})})
          .then(()=>Promise.all([refreshCrowd(request,origin),refreshAlerts()])).then(()=>{if(owner!==auth.user)return;const s=crowdSignals().find(x=>x.dish==='cart'&&x.kind===kind);state.report=s?{state:id,at:Number(s.at)}:null;save();directory.open('cart',true);say('摊位状态已同步，30 分钟内有效')})
          .catch(err=>say(err.message));break
      }
    case 'signal':{
      const [dish,minutes]=extra.split(':'),payload={dish,kind:id,...(id==='queue'?{minutes:Number(minutes)}:{})},owner=auth.user
      request(origin+'/api/signals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
        .then(()=>Promise.all([refreshCrowd(request,origin),refreshAlerts()])).then(()=>{if(owner!==auth.user)return;leaderDirty=true;if(dialog.open&&el('dialog .detail')&&el('dialog .detail img')?.dataset.img===dish)rootSheet?.();else render();say('反馈已同步，30 分钟内有效')})
        .catch(err=>say(err.message));break
    }
    case 'review':parentSheet=rootSheet;sheet(heading('给'+meal(id).name+'写食评')+
      '<p>评分（1–5 星）</p><input type="range" min="1" max="5" value="5" step="1" aria-label="评分"><output>★★★★★</output>'+
      '<textarea maxlength="120" placeholder="说说味道和分量…" aria-label="食评"></textarea>'+btn('post:'+id,origin?'保存到账号':'保存到本机','primary'))
      el('dialog input').oninput=e=>el('output').textContent='★'.repeat(+e.target.value);break
    case 'post':{
      const text=el('textarea').value.trim()
      if(!text){el('textarea').placeholder='请先填写食评';return}
      const rating=+el('dialog input').value,owner=auth.user
      if(!origin){state.reviews.unshift({id,text,rating});save();render();parentSheet=null;rootSheet?.();break}
      const submit=el('dialog .primary');submit.disabled=true
      request(origin+'/api/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,text,rating})}).then(()=>{if(owner!==auth.user)return;leaderDirty=true;state.reviews.unshift({id,text,rating});render();if(dialog.open&&submit.isConnected){parentSheet=null;rootSheet?.()}say('食评已同步')}).catch(err=>say(err.message)).finally(()=>submit.disabled=false);break
    }
    default:directory.handle(act,id,extra);break
    case 'licenses':sheet(heading('吃什么 · 0.6.0 开发版')+'<p>窝不明白小组 · 校园导览使用四川大学锦江学院局部示意 · 菜图示例来自 Unsplash，不代表真实菜单、店铺位置或营业状态。</p><p>饭搭子邀请二维码使用 QR Code Generator for JavaScript（Copyright © 2009 Kazuhiko Arase，MIT License）。</p><pre>'+html(lucideLicense)+'</pre>');break
  }
}
render()
if(origin&&pendingRoom)loadRoomPreview(pendingRoom)
function loadMenu(){
  const jobs=[sync(request,origin),refreshCrowd(request,origin)]
  if(origin&&auth.signedIn)jobs.push(refreshAlerts())
  return Promise.all(jobs).then(()=>{refreshStatus();if(!dialog.open&&screen!=='map')render();return loadCombos()}).catch(()=>{})
}
async function restore(){
  restoring=true;restoreError=false;render()
  let signed=false
  try{
    if(await verify(origin)){
      signed=true;entered=true
      resetAnnualReport();state.reviews=[];resetTaste();tasteStatus='loading'
      syncReviews().then(()=>{if(screen==='mine'&&!dialog.open)render()})
      syncHistory()
      refreshAlerts()
    }
  }catch{restoreError=true}
  restoring=false;render()
  if(!restoreError){
    loadMenu()
    refreshPhotos().then(()=>{if(!dialog.open&&screen!=='map')render()})
    loadLeaderboard()
    if(signed)resumeAfterLogin()
  }
}
if(origin)restore()
window.addEventListener('meal-logout',()=>{
  alerts.reset()
  resetAnnualReport()
  state.reviews=localReviews;state.history=guestHistory;resetTaste();rootSheet=parentSheet=null;dialog.close()
  room=null;roomCandidate='';roomAteBusy=false;roomError='';roomMode='local';roomEditing=false;roomBusy=false;roomRefreshing=false;roomJoinCode=pendingRoom||'';roomPlanMode='';roomDialogError='';roomContactError='';roomReminderKey=''
  roomApps=[];roomAppsListing=null;roomAppsCode='';roomAppsStatus='idle';roomAppsError='';roomAppsSeq++;roomAppsCheckedAt=0;roomAppsSig=''
  squareItems=[];squareStatus='idle';squareError='';squareSeq++;squareLoading=false;squareFilter={area:'',tag:'',period:''};squareNextCursor=null;squareHasMore=false;squareLoadingMore=false;squareMoreError='';squarePageCount=0
  myMeals=null;myMealsStatus='idle';myMealsError='';myMealsSeq++;myMealsLoading=false
  sqApplyListing=null;sqApplyPrefs=null;sqApplyError='';sqApplyBusy=false;sqReportListing=null;sqReportReason='';sqReportError='';sqReportBusy=false;squareActionBusy=''
  render()
  if(origin&&screen==='group'&&roomMode==='square')loadRoomSquare(true)
})
function refreshStatus(){
  if(origin){
    const open=crowdFor('cart').find(s=>s.kind==='stall-open'),closed=crowdFor('cart').find(s=>s.kind==='stall-closed')
    state.report=open&&closed?null:open?{state:'已出摊',at:Number(open.at)}:closed?{state:'已收摊',at:Number(closed.at)}:null
  }
  if(screen==='map')directory.draw()
  if(!dialog.open && (screen==='home'||screen==='group'))render()
  document.querySelectorAll('[data-pid]').forEach(node=>{
    node.textContent=status(places.find(p=>p.id===node.dataset.pid),state.report)
  })
}
setInterval(()=>{
  const jobs=[refreshCrowd(request,origin),origin&&auth.signedIn?refreshAlerts():Promise.resolve()]
  if(origin&&screen==='group'&&roomMode==='square')jobs.push(refreshRoomSquareSoft())
  if(origin&&screen==='group'&&['square','online'].includes(roomMode)&&auth.signedIn)jobs.push(loadMyMeals(true))
  Promise.all(jobs).then(()=>{if(!dialog.open&&(screen==='home'||screen==='group'))render();refreshStatus()})
},30000)
setInterval(pollRoom,1800)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)return
  if(origin&&auth.signedIn)refreshAlerts()
  if(origin&&screen==='group'&&roomMode==='square')refreshRoomSquareSoft()
  if(origin&&screen==='group'&&['square','online'].includes(roomMode)&&auth.signedIn)loadMyMeals(true)
  if(!dialog.open)Promise.all([loadMenu(),refreshPhotos()]).then(()=>{refreshStatus();pollRoom();if(auth.signedIn)loadTaste();if(screen==='feed')loadLeaderboard()})
})













