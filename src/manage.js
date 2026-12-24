import {Store,ClipboardCheck,ChevronRight,ScanText,Flag} from 'lucide'
import {auth,headers} from './auth.js'
import {origin,request,refreshPhotos} from './photos.js'
import {sync,menu} from './directory.js'
import {places} from './meals.js'

const modes={auto:'按营业时间',open:'营业中',closed:'暂停营业'}
const api=(path,data)=>request(origin+'/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
const place=id=>places.find(v=>v.id===id)
export function management({dialog,html,icon,btn,sheet,heading,say,render}){
  const row=(act,title,note,symbol)=>btn(act,(symbol?icon(symbol):'')+'<div class="grow"><b>'+html(title)+'</b><small>'+html(note)+'</small></div>'+icon(ChevronRight),'row')
  const entries=()=>!auth.signedIn?'':row('merchant','商家中心','认领店铺、维护菜单和营业状态',Store)+
    (auth.user.moderator?row('moderation','审核中心','商家、位置、认领、照片与菜单',ClipboardCheck)+row('roomReports','约饭举报','处理公开约饭房卡举报',Flag):'')
  let previous,busy=false,previews=[]
  function release(){
    previews.forEach(url=>URL.revokeObjectURL(url))
    previews=[]
  }
  dialog.addEventListener('close',()=>{
    if(dialog.open)return
    release()
    previous=null
    for(const key of Object.keys(actions))delete actions[key]
    dialog.querySelector('.manage')?.remove()
  })
  function show(title,body,back){
    release()
    previous=back
    sheet(heading(title)+'<div class="manage">'+body+'</div>')
    const handlers=dialog.querySelectorAll('[data-do]')
    for(const b of handlers){
      const handler=actions[b.dataset.do]
      b.onclick=()=>run(handler)
      delete actions[b.dataset.do]
    }
    delete actions.submit
    const form=dialog.querySelector('form')
    if(form)form.onsubmit=e=>{
      e.preventDefault()
      run(()=>actions.submit(Object.fromEntries(new FormData(form))))
    }
  }
  async function run(fn){
    if(busy)return
    busy=true
    const host=dialog.querySelector('.manage')
    if(host)host.inert=true
    try{await fn()}catch(e){say(e.message||'操作失败，请重试')}
    finally{busy=false;if(host)host.inert=false}
  }
  const actions={}
  const button=(id,title,fn,cls='primary')=>{
    actions[id]=fn
    return `<button type="button" class="${cls}" data-do="${id}">${title}</button>`
  }
  const submit=title=>`<button type="submit" class="primary">${title}</button>`
  const options=(values,current)=>Object.entries(values).map(([k,v])=>`<option value="${k}" ${current===k?'selected':''}>${html(v)}</option>`).join('')
  const resync=async()=>{await sync(request,origin);render()}
  async function center(selected){
    const owner=auth.user
    const data=await api('merchant')
    await resync()
    if(owner!==auth.user||!dialog.open)return
    const current=data.stores.find(s=>s.place===selected)
    if(current)return store(current)
    const available=places.filter(v=>!v.demo&&(!v.planOnly||v.catalogued)&&!v.menu&&!data.claims.some(c=>c.place===v.id&&c.status==='pending'))
    const claims=data.claims.filter(c=>c.status!=='public')
    show('商家中心',data.stores.map(s=>button(s.place,`<div class="grow"><b>${html(place(s.place).name)}</b><small>${modes[s.mode]} · ${s.items.length} 道菜</small></div>${icon(ChevronRight)}`,()=>store(s),'row')).join('')+
      (available.length?`<h4>申请认领</h4><form><label>店铺<select name="place">${options(Object.fromEntries(available.map(v=>[v.id,v.name+' · '+v.location])))}</select></label>
      <label>经营证明说明<textarea name="proof" maxlength="200" required placeholder="请说明经营关系和现场核验方式，请勿填写证件号码或密码。"></textarea></label>${submit('提交认领申请')}</form>`:
      '<p>暂无可认领店铺。可从地图添加真实商家，审核通过后再申请认领。</p>')+
      (claims.length?'<h4>申请记录</h4>'+claims.map(c=>'<p>'+html(c.name)+' · '+(c.status==='pending'?'待审核':'已驳回')+'</p>').join(''):''))
    actions.submit=async data=>{await api('merchant/claim',data);await center();say('已提交认领申请')}
  }
  async function save(s,data){
    await api('merchant/'+s.place+'/edit',{...data,version:s.version})
    await center(s.place)
    say('已保存')
  }
  function store(s){
    show(html(place(s.place).name),button('back','‹ 商家中心',()=>center(),'link')+
      `<form><label>营业状态<select name="mode">${options(modes,s.mode)}</select></label>${submit('更新营业状态')}</form>
      <div class="line"><h3>菜单</h3>${button('add','＋ 新增菜品',()=>edit(s,{}),'link')}</div>`+
      (s.items.map(m=>button(m.id,`<div class="grow"><b>${html(m.name)}</b><small>${html(m.category)} · ${m.active?'已上架':'已下架'}</small></div><strong>¥${m.price}</strong>${icon(ChevronRight)}`,()=>edit(s,m),'row')).join('')||'<p>添加第一道菜，顾客就能在地图上搜索它。</p>')+
      '<small>上架后可从「我的 → 上传照片」选择店铺和菜品，实拍图审核通过后展示。</small>',()=>center())
    actions.submit=data=>save(s,{op:'mode',...data})
  }
  function edit(s,m){
    show(m.id?'编辑菜品':'新增菜品',button('back','‹ 返回菜单',()=>store(s),'link')+
      `<form><label>菜名<input name="name" required maxlength="24"></label>
      <label>价格（元）<input name="price" required type="number" inputmode="decimal" min="0.01" step="0.01" max="999"></label>
      <label>分类<input name="category" maxlength="12" required placeholder="例如 盖饭"></label>
      <label>口味<select name="taste">${options({'未标注':'未标注','咸香':'咸香','清淡':'清淡','香辣':'香辣'},m.taste)}</select></label>
      <label>展示状态<select name="active">${options({yes:'上架',no:'下架'},m.active===false?'no':'yes')}</select></label>
      ${submit('保存菜品')}</form>`+
      (m.id?button('remove','删除菜品',()=>show('确认删除？','<p>'+html(m.name)+' 将从菜单中永久移除。临时售罄可改为下架。</p><div class="actions">'+button('cancel','取消',()=>edit(s,m),'secondary')+button('confirm','确认删除',()=>save(s,{op:'delete',id:m.id}))+'</div>',()=>edit(s,m)),'link'):''),()=>store(s))
    for(const k of ['name','price','category'])dialog.querySelector('[name='+k+']').value=m[k]??''
    actions.submit=data=>save(s,{...data,op:'save',id:m.id,price:Number(data.price),active:data.active==='yes'})
  }
  async function queue(){
    const owner=auth.user
    const list=await api('moderation')
    await resync()
    if(owner!==auth.user||!dialog.open)return
    const groups={}
    for(const item of list){
      const d=typeof item.payload==='string'?JSON.parse(item.payload):item.payload
      const type=d.target?'位置纠错':({venue:'新增商家',claim:'认领申请',photo:'照片',menu:'菜单录入'})[item.category]
      const v=place(d.target||d.place)
      const title=d.name||v?.name||'未知商家'
      ;(groups[type]??=[]).push(button(item.id,`<div class="grow"><b>${html(title)}</b><small>账号 #${item.uid} · ${new Date(item.created).toLocaleString()}</small></div>${icon(ChevronRight)}`,()=>review(item,d,type,v,title),'row'))
    }
    show('审核中心',list.length?Object.entries(groups).map(([k,rows])=>'<h4>'+k+' · '+rows.length+'</h4>'+rows.join('')).join(''):'<p>暂无待审核内容</p>')
  }
  async function review(item,d,type,v,title){
    const isMenu=item.category==='menu',menuItems=isMenu&&Array.isArray(d.items)?d.items:[]
    const decide=async action=>{
      await api('moderation/'+item.id+'/'+action,{})
      await refreshPhotos()
      await queue()
      say(action==='reject'?'已驳回':isMenu?'菜单审核已通过，仍暂存隔离区，未写入真实菜单':'审核已通过')
    }
    const info=[title,d.location||v?.location,!isMenu&&d.kind&&({food:'美食',window:'窗口',menu:'菜单'}[d.kind]||d.kind),!isMenu&&d.dish&&(v?menu(v).find(m=>m.id===d.dish)?.name||d.dish:d.dish+' ¥'+d.price),
      d.mins&&'步行约 '+d.mins+' 分钟',d.hours?.map(pair=>pair.map(t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0')).join('–')).join(' / '),
      d.target&&'原位置 '+(v?.campusPoint?.map(n=>Number(n).toFixed(2)).join('、')||'已过期'),d.campusPoint&&'申请校园相对位置 '+d.campusPoint.map(n=>Number(n).toFixed(2)).join('、'),
      isMenu&&'投稿身份：'+(d.source==='merchant'?'商家':'用户')+'（自述）',d.reason,d.proof,d.caption]
    const menuReview=isMenu?`<section class="menuReviewBox">
      <div class="menuRecognitionNote"><div class="line"><b>${icon(ScanText)}临时演示识别</b><span class="metaPill">非真实 OCR</span></div><small>菜品名称与价格来自投稿人人工校对后的模拟识别结果，并非从菜单图片读取的真实文字。通过后仅进入隔离审核结果，不会写入或公开真实菜单。</small></div>
      <div class="menuReviewHead"><h4>人工校对菜品</h4><span class="metaPill">${menuItems.length} 道</span></div>
      <ol>${menuItems.map(row=>'<li><span>'+html(row.name)+'</span><strong>¥'+html(row.price)+'</strong></li>').join('')}</ol>
    </section>`:''
    const previewable=item.category==='photo'||isMenu
    const count=!isMenu&&[2,3].includes(d.imageCount)?d.imageCount:1
    show(type,button('back','‹ 审核中心',queue,'link')+'<small>账号 #'+item.uid+' · '+new Date(item.created).toLocaleString()+'</small>'+
      info.filter(Boolean).map(t=>'<p>'+html(t)+'</p>').join('')+menuReview+
      (d.proof?'<small>请线下核验经营关系。通过后该账号可直接修改菜单及营业状态。</small>':'')+
      (previewable?('<img class="full'+(isMenu?' menuReviewPhoto':'')+'" alt="'+(isMenu?'待审核菜单照片':'待审核照片')+'">').repeat(count):'')+
      '<div class="actions">'+button('reject','驳回',()=>decide('reject'),'secondary')+button('approve','通过',()=>decide('approve'))+'</div>',queue)
    if(previewable){
      const images=[...dialog.querySelectorAll('img.full')]
      const accept=dialog.querySelector('[data-do=approve]')
      if(images.length!==count||!accept)return
      accept.disabled=true
      await Promise.all(images.map(async(img,index)=>{
        const r=await fetch(origin+'/api/moderation/preview/'+item.id+(index?'?index='+index:''),{headers:headers(),redirect:'error',signal:AbortSignal.timeout(15000)})
        if(!r.ok)throw Error('预览失败，请返回重试')
        const blob=await r.blob()
        if(!img.isConnected)return
        const url=URL.createObjectURL(blob)
        previews.push(url);img.src=url
        try{await img.decode()}catch{throw Error('图片预览失败，请返回重试')}
      }))
      if(accept.isConnected)accept.disabled=false
    }
  }
  const reportStatus={pending:'待处理',dismissed:'已驳回',upheld:'已下架'}
  async function reportQueue(){
    const owner=auth.user
    const data=await api('room-reports')
    if(owner!==auth.user||!dialog.open)return
    const items=Array.isArray(data.items)?data.items:[],pending=items.filter(item=>item.status==='pending'),closed=items.filter(item=>item.status!=='pending')
    const reportRow=item=>{
      const card=item.listing||{}
      return button(item.id,`<div class="grow"><b>${html(card.hostName||'房卡')} · ${html(item.reasonLabel)}</b><small>${html(card.area||'校园')} · ${html(card.statusText||item.status)} · 举报${html(reportStatus[item.status]||item.status)} · 举报人 ${html(item.reporterName)} · 同房卡 ${item.reportCount} 条</small></div>${icon(ChevronRight)}`,()=>reviewReport(item),'row')
    }
    show('约饭举报',`<p class="reportSummary">${icon(Flag)}<span>只处理公开房卡举报：可驳回单条举报，或下架公开内容并阻止该房间重新发布。当前待处理 ${Number(data.pendingCount)||0} 条。</span></p>`+(pending.length?'<h4>待处理 · '+pending.length+'</h4>'+pending.map(reportRow).join(''):'<p>暂无待处理举报</p>')+(closed.length?'<h4>已处理 · '+closed.length+'</h4>'+closed.map(reportRow).join(''):''))
  }
  function reviewReport(item){
    const card=item.listing||{},pending=item.status==='pending'
    const info=[card.hostName&&('发起人 '+card.hostName),card.area&&('所在区域 '+card.area),card.meetAt&&new Date(card.meetAt).toLocaleString('zh-CN'),card.budgetMin&&('预算 ¥'+card.budgetMin+(card.budgetMax!==card.budgetMin?'–¥'+card.budgetMax:'')),card.tags?.length&&('标签 '+card.tags.join('、')),'公开状态：'+(card.statusText||'未知'),'举报理由：'+item.reasonLabel,'举报人：'+item.reporterName,'同一房卡累计举报：'+item.reportCount+' 条','处理状态：'+reportStatus[item.status]]
    const decide=async action=>{
      await api('room-reports/'+item.id+'/'+action,{})
      await reportQueue()
      say(action==='dismiss'?'已驳回该条举报':'已下架公开房卡并阻止该房间重新发布')
    }
    show('举报详情',button('back','‹ 返回约饭举报',reportQueue,'link')+`<section class="reportDetail">${info.filter(Boolean).map(text=>'<p>'+html(text)+'</p>').join('')}<small>管理员只看到公开房卡摘要与受控举报理由，不会看到也不应索取房间码、联系方式或偏好明细。</small></section>`+(pending?`<div class="actions">${button('dismiss','驳回举报',()=>decide('dismiss'),'secondary')}${button('takeDown','下架公开房卡',()=>decide('take-down'),'primary')}</div>`:'<p>该举报已处理，不能重复操作。</p>'),reportQueue)
  }
  return {entries,start(key){
    show(key==='merchant'?'商家中心':key==='roomReports'?'约饭举报':'审核中心','<p>正在加载…</p>')
    run(key==='merchant'?()=>center():key==='roomReports'?reportQueue:queue)
  },back(){
    if(!dialog.open||!dialog.querySelector('.manage'))return false
    if(busy)return true
    if(previous){run(previous);return true}
    return false
  }}
}
