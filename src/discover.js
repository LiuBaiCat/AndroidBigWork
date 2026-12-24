import {district} from './district.js'
import {points} from './campus-data.js'
import {Search,Plus,ArrowUpRight,SlidersHorizontal,RotateCw,Store,Utensils,ChevronRight,ShoppingBasket,MapPin} from 'lucide'
import {origin,request} from './photos.js'
import {places,hours,status} from './meals.js'
import {building,menu,label,walking,isOpen,position,results,sync} from './directory.js'
import {venueForm} from './venue-form.js'


const defaults={kind:'',q:'',price:0,mins:0,open:false,real:false}
export function discover(ui){
  const {btn,html,icon,heading,sheet,el,dialog,badge,photos,thumb,row,report,back,root,parent,nest}=ui
  const form=venueForm(ui)
  let filters={...defaults},focus='',groups=[],planKey='overview',session=0
  const find=id=>places.find(p=>p.id===id)
  function page(){
    return `<section class="explore"><div class="line exploreTitle"><h1>寻味地图</h1>${btn('addVenue',icon(Plus)+'添加商家','link')}</div>
    <div class="searchBox">${icon(Search)}<input type="search" aria-label="查找餐饮点" placeholder="搜菜名、商家或窗口" maxlength="50"></div>
    <div class="segments mapSources">${[['overview','总览'],['canteen','一食堂'],['backstreet','后街']].map(([key,t])=>btn('plan:'+key,icon(({overview:MapPin,canteen:Utensils,backstreet:Store})[key])+t)).join('')}</div>
    <div class="quick"></div><div id="campus" aria-label="校园美食地图"></div>
    <div class="mapInfo"><small id="mapNote"></small><div id="switchMap"></div></div>
    <div class="line"><h3 id="resultCount"></h3></div>
    <div id="places"></div><div class="campusActions"></div></section>`
  }
  function chips(){
    const chip=(key,text,on)=>btn(key,text,'chip'+(on?' on':''),'aria-pressed="'+!!on+'"')
    const f=filters
    el('.quick').innerHTML=chip('mapFilters',icon(SlidersHorizontal)+'筛选',f.mins||f.price||f.real)+
      [['食堂','食堂'],['店铺','校内'],['校外','校外'],['摊位','小摊']].map(([k,t])=>chip('category:'+k,t,f.kind===k)).join('')+
      chip('openNow','营业中',f.open)
  }
  function listItem(g){
    const p=g.members.find(x=>isOpen(x,report()))||g.members[0],m=g.dishes[0]
    const note=filters.q&&m?g.dishes.map(d=>d.name).join('、'):p.hall?g.members.length+' 个窗口':p.location
    return btn('place:'+g.id,(m&&!p.dish?thumb(m):icon(Store))+`<div class="grow"><b>${html(g.name)}</b>
      <small>${html(note)}${p.mins?' · '+walking(p):''}</small>
      ${p.demo?'':'<small>共建 · '+(position(p)?'已审核':'位置待更新')+'</small>'}</div>${badge(p)}${icon(ChevronRight)}`,'row '+(g.members.some(p=>p.id===focus)?'selected':''))
  }

  const types=[
    [/咖啡/,'咖啡','cup'],[/茶百道|蜜雪|书亦/,'茶饮','cup'],[/酸奶|水果/,'鲜果','fruit'],
    [/超市|商店|零食/,'便利零售','bag'],[/曹操|猪肚鸡|砂锅/,'锅物','pot'],
    [/粥|稀饭/,'粥点','rice'],[/水饺|灌汤包|生煎|抄手/,'面点','bun'],
    [/煎饼|手抓饼|关东煮|卤|鸭脖/,'小吃','bun'],[/拌饭|套饭|套餐|铁板饭|煲仔饭|亦饭/,'饭类','rice'],
    [/面|粉/,'粉面','noodle'],[/KFC|塔斯汀|炸鸡/,'快餐','bag'],[/烧腊|川味|江湖菜/,'中餐','pot']
  ]
  function guideCard(p,active){
    const [_,kind,art]=types.find(([re])=>re.test(p.name))||[null,'菜单待补充','shop']
    const hall=p.map==='canteen'
    const sub=(hall?'一食堂 1F':'校内后街')+' · '+p.section
    const [title,extra]=p.name.split('（')
    return btn('place:'+p.id,'<span class="foodArt '+art+'">'+illustration(art)+'</span><span class="foodCopy"><b>'+html(title)+'</b><small>'+html(extra?extra.replace('）',''):kind)+' · '+sub+'</small></span><span class="guideCode">'+p.code+'</span>'+icon(ChevronRight),'foodRow '+(hall?'hallFood':'streetFood')+(p===active?' currentFood':''))
  }
  function illustration(key){
    const art={
      shop:'<rect x="9" y="19" width="30" height="20" rx="3" fill="#fffcf1"/><path d="M14 39V26H23V39M27 26H35V33H27Z" fill="#975435"/><path d="M10 10H38L43 20Q39 26 34 21Q29 26 24 21Q19 26 14 21Q9 26 5 20Z" fill="#eb633d"/><path d="M17 10H22L21 21Q17 25 14 21ZM27 10H32L34 21Q29 25 26 21Z" fill="#ffce78"/>',
      cup:'<path d="M12 15H36L33 40H15Z" fill="#fffaf2"/><path d="M13 21H35L34 34H14Z" fill="#af6742"/><path d="M9 12H39V16H9ZM13 8H35V12H13Z" fill="#50372c"/><ellipse cx="24" cy="27" rx="4" ry="5" fill="#ffe3bc" transform="rotate(30 24 27)"/>',
      fruit:'<path d="M24 15C2 4 6 44 24 39C42 44 46 4 24 15" fill="#ff6143"/><path d="M24 15Q23 3 36 6Q34 15 24 15" fill="#43895a"/><path d="M14 24Q14 19 18 19" stroke="white" stroke-width="3" fill="none"/>',
      bag:'<path d="M10 16H38L41 40H7Z" fill="#e79535"/><path d="M17 20V14A7 7 0 0 1 31 14V20" fill="none" stroke="#70422b" stroke-width="3"/><path d="M18 28Q24 36 30 28" fill="none" stroke="white" stroke-width="3"/>',
      pot:'<path d="M4 23H44M24 16V11" stroke="#73382a" stroke-width="5"/><path d="M8 22H40V31Q39 39 32 39H16Q8 39 8 31ZM7 19Q24 6 41 19Z" fill="#df4d2d"/><path d="M12 26H35" stroke="#ff9971" stroke-width="3"/>',
      bun:'<path d="M24 10C18 15 6 17 6 30C6 43 42 43 42 30C42 17 30 15 24 10" fill="#fff9e8" stroke="#db9953" stroke-width="2"/><path d="M24 12Q13 20 15 25M24 12Q34 21 32 25M24 12V23" fill="none" stroke="#f0bf7a" stroke-width="2"/>'
    }
    const bowl='<circle cx="24" cy="23" r="14" fill="#fffefa"/><circle cx="18" cy="18" r="6" fill="#ffbe39"/><path d="M29 21L40 5M32 23L45 9" stroke="#784433" stroke-width="2"/><path d="M5 22H43Q41 38 24 39Q7 38 5 22" fill="#279286"/><path d="M7 26H41" stroke="#bce6cf" stroke-width="2"/>'
    return '<svg aria-hidden="true" viewBox="0 0 48 48"><ellipse cx="24" cy="40" rx="16" ry="3" fill="#502616" opacity=".11"/>'+(art[key]||bowl)+'</svg>'
  }
  function draw(){
    if(!el('#campus'))return
    const all=results(filters,report())
    const matches=all.filter(g=>g.members[0].planOnly)
    if(filters.q&&planKey!=='overview'&&!matches.some(g=>g.members[0].map===planKey))planKey='overview'
    groups=planKey==='overview'?all:matches.filter(g=>g.members[0].map===planKey)
    el('.mapSources').querySelectorAll('button').forEach(b=>{
      const active=b.dataset.act==='plan:'+(planKey||'auto')
      b.classList.toggle('selected',active);b.setAttribute('aria-pressed',active)
    })
    el('#campus').classList.toggle('guide',!!planKey)
    const overview=planKey==='overview'
    el('.quick').hidden=true
    el('.mapInfo').hidden=true
    el('.campusActions').hidden=true
    el('#resultCount').parentElement.hidden=!overview
    el('#places').hidden=!overview
    const visible=matches.map(g=>g.members[0]).sort((a,b)=>a.code.localeCompare(b.code))
    const others=all.filter(g=>!g.members[0].planOnly)
    el('#resultCount').innerHTML=(filters.q?'搜索结果':'校园餐饮')+'<span>'+(visible.length+others.length)+' 家</span>'
    el('#places').innerHTML=overview?(visible.map(p=>guideCard(p)).join('')+
      (others.length?'<h3 class="extraPlaces">其他地点 · 含演示数据</h3>'+others.map(listItem).join(''):'')||
      '<div class="blank">没找到相关地点'+btn('clearMap','清空搜索','link wide')+'</div>'):''
    const host=el('#campus')
    if(planKey==='overview'){
      host.innerHTML=filters.q?'':district(btn)
    }else if(planKey){
      const hall=planKey==='canteen'
      const data=points.filter(p=>p.map===planKey)
      const show=data.filter(p=>groups.some(g=>g.id===p.id)||p.landmark&&!filters.q)
      const active=show.find(p=>p.id===focus)||show.find(p=>!p.landmark)
      const block=active?.block??(hall?0:3)
      const ids=[...new Set(show.map(p=>p.block))]
      const entries=show.filter(p=>p.block===block)
      const tag=i=>data.find(p=>p.block===i).section
      const line=hall?'M30 117V22H292':'M25 24H284V122'
      const coords=p=>{
        const n=+p.code.slice(1)-1
        if(hall)return n<13?[55+n*19,22]:[30,34+(n-13)*10+(n>=18?12:0)]
        return n<10?[25+25*n,24]:[284,24+(n-10)*2.72]
      }
      const dots=data.map(p=>{
        const [x,y]=coords(p)
        return '<circle cx="'+x+'" cy="'+y+'" r="'+(hall||p.block===3?3:1.2)+'" fill="'+(p.block===block?'#ff713d':'#afc7be')+'"/>'
      }).join('')
      const [x,y]=active?coords(active):[0,0]
      const area=hall?'<text x="8" y="91">西</text><text x="283" y="92">东出口</text><text x="100" y="137">南出口 1 ↓</text><text x="194" y="137">南出口 2 ↓</text>':'<text x="24" y="49">库迪咖啡</text><text x="216" y="48">茶百道</text><text x="207" y="120">零食有鸣</text>'
      const diagram='<svg viewBox="0 0 320 150" class="route" aria-label="相对位置示意"><path d="'+line+'" stroke="#ffffff" stroke-width="15" fill="none" stroke-linejoin="round" stroke-linecap="round"/>'+dots+area+(active?'<circle cx="'+x+'" cy="'+y+'" r="10" fill="#fa602b" stroke="white" stroke-width="3"/>':'')+'</svg>'
      host.innerHTML='<div class="atlas">'+diagram+'<div class="atlasTitle"><small>'+ (hall?'第七综合楼 · 一食堂一楼':'二至四综合楼 · 后街')+'</small><strong>'+html(active?.name.split('（')[0]||'暂无匹配')+'</strong><small>'+(active?active.code+'　'+active.section:'试试其他关键词')+'</small></div></div>'+
        '<div class="strip">'+ids.map(i=>btn('zone:'+i,tag(i),'zone '+(i===block?'chosen':''))).join('')+'</div>'+
        '<div class="line"><h3>'+tag(block)+'</h3><small>'+ (block===0||block===3?'从左往右 →':'从上往下 ↓')+'</small></div>'+
        '<div class="foodGroup">'+entries.map(p=>p.landmark?'<span class="serviceTag">'+html(p.name)+'</span>':guideCard(p,active)).join('')+'</div>'+
        '<small>编号仅用于导览，位置按原图顺序示意。</small>'
      if(el('.chosen'))el('.strip').scrollLeft=el('.chosen').offsetLeft-el('.strip').offsetLeft-85
    }
  }
  function mount(){
    const current=++session
    const search=el('.searchBox input')
    search.value=filters.q
    search.oninput=()=>{filters.q=search.value;focus='';draw()}
    draw()
    sync(request,origin).then(()=>{if(current===session)draw()}).catch(()=>{
      if(current===session)draw()
    })
    return ()=>{session++}
  }
  function choose(ids){
    if(dialog.open)return
    const matches=groups.filter(g=>ids.includes(g.id))
    if(matches.length===1)open(matches[0].id)
    else if(matches.length)sheet(heading('附近的地点')+matches.map(listItem).join(''))
  }
  function open(id,exact=false){
    const p=find(id)
    if(!p)return
    focus=id;draw()
    if(!p.hall||exact)return detail(p)
    const g=groups.find(g=>g.id===id)
    const members=building(p)
    hall(members,Math.min(...members.map(v=>v.floor)))
  }
  function hall(members,floor){
    const floors=[...new Set(members.map(p=>p.floor))].sort((a,b)=>a-b)
    const p=members[0]
    root(()=>hall(building(p),floor))
    sheet(heading(html(p.hall))+`<p>${members.length} 个窗口 · ${p.demo?'演示数据':'共建数据'}</p>
    <div class="segments floors">${floors.map(n=>btn('floor:'+p.id+':'+n,n+' 楼',n===floor?'selected':'','aria-pressed="'+(n===floor)+'"')).join('')}</div>`+
    members.filter(v=>v.floor===floor).map(v=>btn('window:'+v.id,`<div class="grow"><b>${html(v.number)} 号 · ${html(label(v))}</b><small>${html(menu(v).map(m=>m.name).join('、')||hours(v))}</small></div>${badge(v)}${icon(ChevronRight)}`,'row')).join('')+
    btn('addVenue',icon(Plus)+'添加窗口','link wide'))
  }
  function detail(p,previous=null){
    root(()=>detail(p,previous))
    const r=report(),moving=p.kind==='流动摊位'
    const dishes=menu(p)
    const art=types.find(([re])=>re.test(p.name))?.[2]||'shop'
    sheet(heading('商家主页')+`<div class="merchantTitle"><span class="foodArt ${art}">${illustration(art)}</span><div class="grow"><h2>${html(label(p))}</h2><small>${html(p.kind)}</small></div><div class="shopActions">${ui.shopButton(p)}${ui.alertButton?ui.alertButton(p):''}</div></div>
    <section class="shopInfo"><div class="line">${badge(p)}<small>${hours(p)}</small></div>
    ${btn((p.hall?'allFloors:':'showArea:')+p.id,icon(MapPin)+html(p.location)+icon(ChevronRight),'location')}
    <small>${p.demo?'演示商家 · 请勿用于导航':p.planOnly?'校园导览 · 编号表示相对位置':moving?(position(p)?'位置有效 30 分钟':'位置已过期'):walking(p)}</small></section>
    ${p.planOnly&&!p.catalogued?'':('<div class="line">'+btn((p.demo?'addVenue':'correct')+':'+p.id,icon(MapPin)+(p.demo?'添加真实商家':moving?'更新摊位位置':position(p)?'位置纠错':'补充地图位置'),'link')+'</div>')}
    ${p.id==='cart'?`<small>${origin?'临时演示 / 模拟营业变化反馈':'本机记录'} · 30 分钟后失效${r?' · 上次 '+new Date(r.at).toLocaleTimeString():''} · 仅应用内前台提醒</small>
    <div class="options">${btn('report:已出摊','已出摊','chip')}${btn('report:已收摊','已收摊','chip')}</div>`:''}
    ${p.dish?`<section class="menuPanel"><h3>招牌菜</h3><div class="merchantDish"><b>${html(p.dish)}</b><strong>¥${p.price}</strong></div></section>`:dishes.length?`<section class="menuPanel"><h3>菜单</h3><small>可点击菜品查看详情、评价和现场反馈</small>${dishes.map(m=>row(m)).join('')}</section>`:'<section class="menuPanel"><h3>菜单</h3><small>菜单待补充，欢迎上传窗口或菜单照片。</small></section>'}
    ${photos.gallery(p)}`,true)
    if(previous)nest(previous)
  }
  function filterSheet(){
    const choice=(k,label,values)=>`<label>${label}<select name="${k}">${values.map(n=>`<option value="${n}" ${n===filters[k]?'selected':''}>${n?n+' 以内':'不限'}</option>`).join('')}</select></label>`
    sheet(heading('筛选地点')+`<form id="mapFilters">${choice('price','单道菜预算（元）',[0,8,10,12,15,20,30])}
      ${choice('mins','从校园中心步行（分钟）',[0,5,8,10,15])}
      <label><input type="checkbox" name="real" ${filters.real?'checked':''}> 只看共建商家</label>
      <small>设置预算或步行时间后，会隐藏缺少对应信息的商家。</small>
      <div class="actions">${btn('clearMap','全部重置','secondary')}<button type="submit" class="primary">查看地点</button></div></form>`)
    el('#mapFilters').onsubmit=e=>{
      e.preventDefault();const f=new FormData(e.target)
      filters.price=+f.get('price');filters.mins=+f.get('mins');filters.real=f.has('real');back();draw()
    }
  }
  function handle(act,id,extra){
    switch(act){
      case 'showArea':ui.showArea(id);break
      case 'pin':case 'place':open(id);break
      case 'zone':focus=points.find(p=>p.block===+id&&groups.some(g=>g.id===p.id))?.id;draw();break
      case 'plan':filters={...defaults};el('.searchBox input').value='';focus='';planKey=id;draw();break
      case 'window':{const p=find(id);detail(p,()=>hall(building(p),p.floor));break}
      case 'allFloors':hall(building(find(id)),find(id).floor);break
      case 'floor':hall(building(find(id)),+extra);break
      case 'addVenue':parent();form.show(find(id)?.demo?null:find(id));break
      case 'correct':parent();form.show(find(id));break
      case 'showReal':sheet(heading('共建地点')+groups.filter(g=>!g.members[0].demo).map(listItem).join(''));break
      case 'category':filters.kind=filters.kind===id?'':id;draw();break
      case 'openNow':filters.open=!filters.open;draw();break
      case 'mapFilters':filterSheet();break
      case 'clearMap':if(dialog.open)back();filters={...defaults};el('.searchBox input').value='';draw();break
    }
  }
  return {page,mount,open,handle,draw,form,reset(id=''){focus=id;planKey=id?(find(id)?.map||'overview'):'overview';if(id)filters={...defaults}}}
}
