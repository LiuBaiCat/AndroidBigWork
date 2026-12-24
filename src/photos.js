import {menu} from './directory.js'
import {places,meals} from './meals.js'
import samples from '../spring-backend/src/main/resources/feed/posts.json'
import {examples} from './food.js'
import {Utensils,ScanText,ImagePlus,Camera,Store,UserRound,RotateCw,ChevronRight,ChevronLeft,MapPin,Heart,MessageCircleMore,ZoomIn,ZoomOut,X} from 'lucide'
import {auth,headers,clearSession} from './auth.js'

export const origin=__API_ORIGIN__||(/^https?:$/.test(location.protocol)&&location.hostname!=='appassets.androidplatform.net'?location.origin:'')
const endpoint=origin+'/api/photos'
const kinds={window:'窗口',menu:'菜单',food:'美食'}
const sources={student:'用户',merchant:'商家'}
const imageURL=(photo,thumb=false,index=0)=>photo.local?examples[photo.images[index]]:endpoint+'/'+encodeURIComponent(photo.id)+(thumb?'/thumb':'')+(index?'?index='+index:'')
let photos=[],failure=false,photoSeq=0
const localSamples=origin?[]:samples.map((s,index)=>{
  let state
  try{state=JSON.parse(localStorage.getItem('meal.sample.'+s.id))}catch{}
  const created=Date.now()-s.minutes*60000
  const seeded=s.comments.map((text,i)=>({username:samples[(index+1+i)%samples.length].author,text,created:created+(i+1)*45000})).reverse()
  const comments=Array.isArray(state?.comments)?state.comments:seeded
  return {...s,kind:'food',local:true,demo:true,created,comments,commentsCount:comments.length,imageCount:s.images.length,
    liked:!!state?.liked,likes:seeded.length+Number(!!state?.liked)}
})
const findPhoto=id=>(origin?photos:localSamples).find(p=>p.id===id)
const photoCount=item=>[2,3].includes(item.imageCount)?item.imageCount:1
const authorOf=item=>item.demo?item.author.replace(/·演示$/,''):item.author||sources[item.source]||'同学'
export function timeAgo(created){
  const age=Math.max(0,Date.now()-Number(created))
  return age<60000?'刚刚':age<3600000?Math.floor(age/60000)+' 分钟前':age<86400000?Math.floor(age/3600000)+' 小时前':new Date(Number(created)).toLocaleDateString('zh-CN')
}
export function cover(m,thumb=false){
  const match=photos.find(p=>!p.demo&&p.dish===m.id)
  return match?imageURL(match,thumb):''
}
const pendingLikes=new Set()
function feedCards({btn,html,icon},invitations=[]){
  const items=(origin?photos:localSamples).filter(p=>p.kind==='food'||p.kind==='window')
    .sort((a,b)=>b.created-a.created||b.id.localeCompare(a.id)).slice(0,12)
  const cards=items.map(photo=>{
    const dish=meals.find(item=>item.id===photo.dish),place=places.find(item=>item.id===photo.place)
    const where=[place?.name,place?.shop].filter(Boolean).join(' · ')
    const title=dish?.name||place?.shop||place?.name||'校园美食'
    const author=authorOf(photo),id=photo.id,count=photoCount(photo)
    const relation=place?`<div class="socialPlace">${btn('shop:'+place.id,icon(MapPin)+html(where),'placeName')}
      ${dish?btn('dish:'+dish.id,html(dish.name)+icon(ChevronRight),'dishName'):icon(ChevronRight)}</div>`:''
    const images=Array.from({length:count},(_,i)=>btn('photo:'+id+(i?':'+i:''),
      `<img src="${imageURL(photo,count>1,i)}" loading="lazy" alt="${html(title).replaceAll('"','&quot;')} 配图 ${i+1}">`,
      'socialPhoto',`aria-label="查看大图，第 ${i+1} 张"`)).join('')
    const actions=`<div class="socialActions">
      ${btn('postComment:'+id+':write','说点什么…','commentHint','aria-label="写评论"')}
      ${btn('postLike:'+id,icon(Heart)+`<span>${Number(photo.likes||0)}</span>`,'likeBtn',
          `aria-label="${photo.liked?'取消点赞':'点赞'}" aria-pressed="${!!photo.liked}" ${pendingLikes.has(id)?'disabled':''}`)}
      ${btn('postComment:'+id,icon(MessageCircleMore)+`<span>${Number(photo.commentsCount||0)}</span>`,'commentsBtn','aria-label="查看评论"')}
    </div>`
    return {created:photo.created,content:`<article class="socialCard${photo.demo?' socialDemoCard':''}" data-post-id="${id}">
      <div class="socialAuthor"><span class="socialAvatar" aria-hidden="true">${html(Array.from(author)[0])}</span>
      <span><b>${html(author)}</b><small>${timeAgo(photo.created)}</small></span>${photo.demo?'<span class="demoBadge">演示内容</span>':''}</div>
      <p class="socialCaption">${html(photo.caption||title)}</p>
      <div class="socialPhotos photos${count}">${images}</div>${relation}${actions}</article>`}
  })
  const notice=failure?`<div class="feedEmpty" role="alert">动态加载失败${btn('feedReloadPhotos',icon(RotateCw)+'重试','link')}</div>`:
    !cards.length&&!invitations.length?'<div class="feedEmpty">还没有分享，来写第一条评价吧。</div>':''
  return `<section class="socialFeed" aria-label="同学最新分享">${notice}${[...cards,...invitations].sort((a,b)=>b.created-a.created).map(row=>row.content).join('')}</section>`
}

export async function request(url,{timeoutMs=18000,...options}={}){
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),timeoutMs)
  try{
    const owner=auth.user
    const response=await fetch(url,{...options,headers:headers(options.headers),signal:controller.signal,credentials:'omit'})
    const result=await response.json()
    if(response.status===401&&owner&&owner===auth.user)clearSession()
    if(!response.ok)throw Object.assign(Error(result.message||'服务暂不可用'),{status:response.status})
    return result
  }finally{clearTimeout(timer)}
}
export async function refreshPhotos(){
  if(!origin)return
  const seq=++photoSeq,owner=auth.user
  try{
    const result=await request(endpoint)
    if(seq!==photoSeq||owner!==auth.user)return
    if(!Array.isArray(result))throw Error()
    photos=result.filter(p=>Object.keys(kinds).includes(p.kind)&&Object.keys(sources).includes(p.source)&&/^[a-f0-9-]{36}$/.test(p.id))
    failure=false
  }catch{if(seq===photoSeq&&owner===auth.user)failure=true}
}
// 本机保存一个未提交草稿，包含处理后的图片，不持久化系统相册路径。
function localDraft(op,value){
  return new Promise((ok,fail)=>{
    const req=indexedDB.open(auth.user?'mealPhotos.'+auth.user.id:'mealPhotos',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('draft')
    req.onerror=()=>fail(req.error)
    req.onsuccess=()=>{
      const db=req.result, tx=db.transaction('draft','readwrite'),store=tx.objectStore('draft')
      const row=op==='put'?store.put(value,1):op==='delete'?store.delete(1):store.get(1)
      tx.oncomplete=()=>{db.close();ok(row.result)}
      tx.onabort=()=>{db.close();fail(tx.error)}
    }
  })
}
export async function compressPhoto(file){
  if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw Error('请选择 20 MB 以内的照片')
  const url=URL.createObjectURL(file),img=new Image()
  try{
    img.src=url
    try{await img.decode()}catch{throw Error('无法打开照片，请换用 JPG 或 PNG')}
    const scale=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas')
    c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale))
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height)
    const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.86))
    if(!blob||blob.size>3*1024*1024)throw Error('照片太大，请裁剪后再试')
    return blob
  }finally{URL.revokeObjectURL(url)}
}
export function community({el,btn,icon,html,heading,sheet,dialog,say,back,refreshFeed,login}){
  let draft,previews=[],saving=false,context,volatile=false,appendPhotos=false
  const releaseImages=()=>{previews.forEach(url=>URL.revokeObjectURL(url));previews=[]}
  dialog.addEventListener('close',()=>{if(!dialog.open)releaseImages()})
  let lastOwner
  const remember=()=>localDraft('put',draft).catch(()=>{volatile=true})
  const notice=(msg='',invalid=false)=>{
    const message=el('#photoError');if(!message)return
    message.textContent=msg
    el('#choosePhoto').setAttribute('aria-invalid',String(invalid))
    if(msg)message.scrollIntoView({block:'center'})
  }
  function gallery(p,m){
    const items=photos.filter(x=>!x.demo&&x.place===p.id&&(!m||!x.dish||x.dish===m.id))
    return `<div class="line below"><h3>大家拍的</h3>${btn('upload:'+p.id+':'+(m?.id||''),icon(Camera)+'传照片','link')}</div>
    ${failure?btn('reloadPhotos',icon(RotateCw)+'照片加载失败，重试','location'):''}
    ${items.length?`<div class="gallery">${items.map(x=>btn('photo:'+x.id,`<img src="${imageURL(x,true)}" loading="lazy" alt="${kinds[x.kind]}照片"><small>${kinds[x.kind]} · ${sources[x.source]}</small>`,'tile')).join('')}</div>`:(p.demoPhoto&&!m?`<div class="gallery"><div class="tile demoPhoto"><img src="${html(p.demoPhoto)}" alt="${html(p.photoLabel||'临时演示门牌照片')}"><small>临时演示 · 非真实门牌</small></div></div>`:'<small>还没有照片，可以拍下窗口、菜单或这道菜。</small>')}`
  }
  function draw(){
    const dishes=menu(places.find(p=>p.id===draft.place)||{})
    releaseImages()
    if(draft.blob)previews=[draft.blob,...(draft.extraImages||[])].map(blob=>URL.createObjectURL(blob))
    const segment=(field,pairs)=>`<div class="segments">${Object.entries(pairs).map(([key,label])=>btn(field+':'+key,label,draft[field]===key?'selected':'','aria-pressed="'+(draft[field]===key)+'"')).join('')}</div>`
    const select=(field,label,items)=>`<label>${label}<select id="${field}">${items.map(x=>`<option value="${x.id}" ${x.id===draft[field]?'selected':''}>${html(x.name)}${x.location?' · '+html(x.location):''}</option>`).join('')}</select></label>`
    const scroll=el('#choosePhoto')?dialog.scrollTop:0
    sheet(`${heading('上传照片')}<form id="contribute"><fieldset ${saving?'disabled':''}>
      ${segment('kind',{window:icon(Store)+kinds.window,menu:icon(ScanText)+kinds.menu,food:icon(Utensils)+kinds.food})}
      <input id="picker" type="file" hidden accept="image/*" multiple>
      ${btn('choosePhoto',previews.length?previews.map(url=>'<img alt="投稿预览" src="'+url+'">').join('')+'<span>重新选择</span>':'<strong>'+icon(ImagePlus)+'</strong><b>从相册选择照片</b><small>最多 3 张 · '+({window:'拍清招牌和窗口位置',menu:'拍清菜名和价格',food:'展示菜品和实际分量'})[draft.kind]+'</small>','picker'+(previews.length>1?' multiPicker':''),'id="choosePhoto" aria-describedby="photoError"')}
      ${previews.length&&previews.length<3?btn('choosePhoto:add',icon(ImagePlus)+'继续添加图片（'+previews.length+'/3）','link wide'):''}
      <small role="alert" id="photoError"></small>
      ${select('place','所属窗口',places.filter(p=>!p.planOnly||p.catalogued))}
      ${draft.kind==='food'?(dishes.length?select('dish','对应菜品',dishes):'<p>暂无菜品，可先上传菜单或窗口照片。</p>'):''}
      <label><span class="captionHead">店铺评价或照片说明<small id="captionCount"></small></span><input id="caption" maxlength="80" placeholder="例如饭量足，午高峰要排队"></label>
      <h4>投稿身份</h4>${segment('source',{student:icon(UserRound)+'用户',merchant:icon(Store)+'商家'})}
      <p>请避开人脸和付款码，只上传已获授权的照片。身份由本人填写，审核后公开。</p>
      ${!origin?'<p class="tip">当前版本未连接共建服务，照片只能保存在本机。</p>':''}
      ${volatile?'<p>本机存储不可用，关闭应用前请完成投稿。</p>':''}
      ${draft.blob?btn('discardPhoto','清除草稿','link wide'):''}
      <div class="sendBar">${btn('submitPhoto',saving?'正在处理…':origin?'提交审核':'保存草稿','primary')}</div>
      </fieldset></form>`)
    dialog.scrollTop=scroll
    el('#caption').value=draft.caption
    const count=()=>{el('#captionCount').textContent=el('#caption').value.length+'/80'}
    count()
    el('#caption').oninput=e=>{draft.caption=e.target.value;count();remember()}
    el('#contribute').onsubmit=e=>e.preventDefault()
    el('#place').onchange=e=>{draft.place=e.target.value;draft.dish=menu(places.find(p=>p.id===draft.place))[0]?.id||'';remember();draw()}
    if(el('#dish'))el('#dish').onchange=e=>{draft.dish=e.target.value;remember()}
    el('#picker').onchange=async e=>{
      const files=Array.from(e.target.files)
      if(!files.length)return
      const images=appendPhotos&&draft.blob?[draft.blob,...(draft.extraImages||[])]:[]
      if(files.length+images.length>3){e.target.value='';return notice('每条动态最多添加 3 张照片',true)}
      saving=true;el('fieldset').disabled=true;notice('正在处理照片…')
      try{
        for(const file of files)images.push(await compressPhoto(file))
        draft.blob=images[0];draft.extraImages=images.slice(1)
        await remember();saving=false;draw()
      }
      catch(err){saving=false;el('fieldset').disabled=false;notice(err.message,true);e.target.value=''}
    }
  }
  async function clear(){
    draft=null
    releaseImages();await localDraft('delete').catch(()=>{volatile=true})
  }
  function saveSample(item){
    try{localStorage.setItem('meal.sample.'+item.id,JSON.stringify({liked:item.liked,comments:item.comments}))}
    catch{say('本机存储不可用，仅在当前页面保留')}
  }
  function updateActions(item){
    const row=el(`[data-post-id="${item.id}"] .socialActions`)
    if(!row)return
    const like=row.querySelector('.likeBtn')
    like.disabled=pendingLikes.has(item.id)
    like.setAttribute('aria-pressed',String(!!item.liked))
    like.setAttribute('aria-label',item.liked?'取消点赞':'点赞')
    like.querySelector('span').textContent=item.likes
    row.querySelector('.commentsBtn span').textContent=item.commentsCount
  }
  const post=(item,action,data)=>request(endpoint+'/'+item.id+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  async function toggleLike(item){
    const id=item.id,owner=auth.user,liked=!item.liked
    if(pendingLikes.has(id))return
    if(!item.local&&!auth.signedIn)return login(()=>{if(!findPhoto(id)?.liked)handle('postLike',id)})
    pendingLikes.add(id);updateActions(item)
    try{
      const result=item.local?{liked,likes:item.likes+(liked?1:-1)}:await post(item,'like',{liked})
      const current=findPhoto(id)
      if(owner!==auth.user||!current)return
      photoSeq++
      current.liked=result.liked;current.likes=result.likes
      if(item.local)saveSample(current)
    }catch(err){if(owner===auth.user)say(err.status?err.message:'点赞没有同步，请重试')}
    finally{pendingLikes.delete(id);if(findPhoto(id))updateActions(findPhoto(id))}
  }
  const commentRow=c=>`<div class="commentRow"><span class="socialAvatar">${html(Array.from(c.username)[0])}</span><div>
    <b>${html(c.username)}</b><small>${timeAgo(c.created)}</small><p>${html(c.text)}</p></div></div>`
  async function showComments(item,write){
    const canWrite=item.local||auth.signedIn
    if(write&&!canWrite)return login(()=>handle('postComment',item.id,'write'))
    sheet(heading('评论')+`<div class="postComments" aria-live="polite"><small>正在加载评论…</small></div>
      ${canWrite?`<div class="commentBar"><textarea id="postCommentText" rows="1" maxlength="500" aria-label="写评论" placeholder="说点什么…"></textarea>
      ${btn('postCommentSubmit:'+item.id,'发送','primary','aria-label="发布评论" disabled')}</div>`:
      btn('postComment:'+item.id+':write','登录后写评论','primary wide')}`)
    const list=el('.postComments'),field=el('#postCommentText'),submit=el('.commentBar button')
    if(field){
      field.oninput=()=>{submit.disabled=!field.value.trim();field.style.height='auto';field.style.height=Math.min(108,field.scrollHeight+2)+'px'}
      if(write)field.focus()
    }
    try{
      const comments=item.local?item.comments:await request(endpoint+'/'+item.id+'/comments')
      if(!list.isConnected||!dialog.open||list.dataset.posted)return
      list.innerHTML=comments.map(commentRow).join('')||'<small>还没有评论，来写第一条吧。</small>'
      const current=findPhoto(item.id)
      if(current&&comments.length<100){current.commentsCount=comments.length;updateActions(current)}
    }catch{
      if(list.isConnected&&!list.dataset.posted)list.innerHTML=btn('postComment:'+item.id,'评论加载失败，点击重试','link')
    }
  }
  async function submitComment(item){
    const field=el('#postCommentText'),text=field?.value.trim(),submit=el('.commentBar button'),owner=auth.user
    if(!text||!submit||submit.disabled)return
    saving=true;submit.disabled=true;field.readOnly=true;submit.textContent='发送中'
    try{
      const saved=item.local?{username:'我',text,created:Date.now()}:await post(item,'comments',{text})
      const current=findPhoto(item.id)
      if(owner!==auth.user||!current)return
      if(current.local){current.comments.unshift(saved);saveSample(current)}
      photoSeq++
      current.commentsCount=Number(current.commentsCount||0)+1;updateActions(current)
      if(!field.isConnected)return
      const list=el('.postComments')
      list.dataset.posted='true'
      if(!list.querySelector('.commentRow'))list.innerHTML=''
      list.insertAdjacentHTML('afterbegin',commentRow(saved))
      list.scrollTop=0;field.value='';field.blur()
    }catch(err){if(owner===auth.user)say(err.status?err.message:'评论发送失败，内容已保留，请重试')}
    finally{saving=false;submit.textContent='发送';field.readOnly=false;field.oninput()}
  }
  function showPhoto(item,index){
    const count=photoCount(item)
    sheet(`<div class="photoViewer">
      <div class="viewerHead">${btn('close',icon(X),'','aria-label="关闭大图"')}<span></span>${btn('zoomPhoto',icon(ZoomIn),'','aria-label="放大图片"')}</div>
      <div class="viewerStage"></div>
      <div class="viewerFoot">${count>1?btn('previousPhoto',icon(ChevronLeft),'','aria-label="上一张"'):''}
        <p>${html(item.caption||kinds[item.kind]+'照片')}</p>${count>1?btn('nextPhoto',icon(ChevronRight),'','aria-label="下一张"'):''}</div></div>`,true)
    dialog.classList.add('photoSheet')
    const stage=el('.viewerStage'),zoom=el('.viewerHead button:last-child')
    const magnify=()=>{
      const large=stage.classList.toggle('zoomed')
      zoom.innerHTML=icon(large?ZoomOut:ZoomIn);zoom.setAttribute('aria-label',large?'缩小图片':'放大图片')
      stage.scrollTo((stage.scrollWidth-stage.clientWidth)/2,(stage.scrollHeight-stage.clientHeight)/2)
    }
    const drawImage=step=>{
      index=(index+step+count)%count
      el('.viewerHead span').textContent=(index+1)+' / '+count
      stage.classList.remove('zoomed');zoom.innerHTML=icon(ZoomIn);zoom.setAttribute('aria-label','放大图片')
      stage.innerHTML='<img alt="动态大图" draggable="false">'
      const img=stage.firstElementChild
      img.onerror=()=>{if(img.isConnected)stage.innerHTML='<p>图片加载失败，请重新打开</p>'}
      img.src=imageURL(item,false,index)
    }
    zoom.onclick=magnify
    if(count>1){
      el('.viewerFoot button:first-child').onclick=()=>drawImage(-1)
      el('.viewerFoot button:last-child').onclick=()=>drawImage(1)
    }
    let start
    stage.ontouchstart=e=>{start=e.touches[0]}
    stage.ontouchend=e=>{
      if(!start||count===1||stage.classList.contains('zoomed'))return
      const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
      if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)){e.preventDefault();drawImage(dx<0?1:-1)}
    }
    stage.onclick=()=>stage.classList.contains('zoomed')?magnify():back()
    drawImage(0)
  }
  async function handle(act,id,extra){
    if(saving)return
    switch(act){
      case 'postLike':case 'postComment':case 'postCommentSubmit':case 'photo':{
        const item=findPhoto(id)
        if(!item)return say('这条动态暂时不可用，请刷新')
        if(act==='postLike')return toggleLike(item)
        if(act==='postComment')return showComments(item,extra==='write')
        if(act==='postCommentSubmit')return submitComment(item)
        return showPhoto(item,Number(extra)||0)
      }
      case 'reloadPhotos':await refreshPhotos();back();break
      case 'feedReloadPhotos':await refreshPhotos();refreshFeed?.();break
      case 'upload':{
        
        if(lastOwner!==auth.user?.id||!draft){lastOwner=auth.user?.id;draft=await localDraft('get').catch(()=>{volatile=true})}
        context=()=>({place:id||places[0].id,dish:extra||menu(places.find(p=>p.id===id)||places[0])[0]?.id||'',kind:extra?'food':'window',source:'student',caption:''})
        if(!draft?.blob&&!draft?.caption)draft=context()
        draw()
        if(draft.blob||draft.caption)notice('已恢复上次草稿，请确认所属窗口。')
        break
      }
      case 'kind':case 'source':draft[act]=id;remember();draw();break
      case 'choosePhoto':appendPhotos=id==='add';el('#picker').click();break
      case 'discardPhoto':
        if(el('.confirm')){await clear();draft=context();draw()}
        else{const button=el('[data-act="discardPhoto"]');button.classList.add('confirm');button.textContent='再次点击确认清除'}break
      case 'submitPhoto':{
        if(!places.some(p=>p.id===draft.place))return notice('请重新选择已收录的窗口')
        if(draft.kind==='food'&&!draft.dish)return notice('请先选择有菜品的窗口')
        if(!draft.blob)return notice('请先选择照片',true)
        if(!origin){await remember();if(volatile)return notice('存储不可用，草稿仅在本次打开时保留');back();say('草稿已保存在本机');return}
        saving=true;draw()
        try{
          const {place,dish,source,kind,caption,blob}=draft
          const query=new URLSearchParams({place,source,kind,dish:kind==='food'?dish:''})
          let body=blob
          const headers={'X-Photo-Caption':encodeURIComponent(caption)}
          if(draft.extraImages?.length){
            body=new FormData()
            for(const image of [blob,...draft.extraImages])body.append('images',image,'photo.jpg')
          }else headers['Content-Type']='image/jpeg'
          const result=await request(endpoint+'?'+query,{method:'POST',body,headers})
          if(!['public','pending'].includes(result.status))throw Error()
          await clear();if(result.status==='public')await refreshPhotos();saving=false;back();if(result.status==='public')refreshFeed();say(result.status==='public'?'分享已公开':'已提交，审核通过后展示')
        }catch(err){saving=false;if(!auth.signedIn)return say('请重新登录，草稿已保留');draw();notice((/[\u4e00-\u9fff]/.test(err.message)?err.message:'暂时无法上传')+'，已保留草稿，请重试')}
        break
      }
    }
  }
  return {gallery,handle,feedCards:invitations=>feedCards({btn,html,icon},invitations),busy:()=>saving}
}

