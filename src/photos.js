import {menu} from './directory.js'
import {places,meals} from './meals.js'
import {ImagePlus,Camera,Store,UserRound,RotateCw} from 'lucide'
import {auth,headers,clearSession} from './auth.js'

export const origin=__API_ORIGIN__||(/^https?:$/.test(location.protocol)&&location.hostname!=='appassets.androidplatform.net'?location.origin:'')
const endpoint=origin+'/api/photos'
const kinds={window:'窗口',menu:'菜单',food:'美食'}
const sources={student:'用户',merchant:'商家'}
const imageURL=(photo,thumb=false)=>endpoint+'/'+encodeURIComponent(photo.id)+(thumb?'/thumb':'')
let photos=[],failure=false
export function cover(m,thumb=false){
  const match=photos.find(p=>p.dish===m.id)
  return match?imageURL(match,thumb):''
}
export async function request(url,options={}){
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),18000)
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
  try{
    const result=await request(endpoint)
    if(!Array.isArray(result))throw Error()
    photos=result.filter(p=>Object.keys(kinds).includes(p.kind)&&Object.keys(sources).includes(p.source)&&/^[a-f0-9-]{36}$/.test(p.id))
    failure=false
  }catch{failure=true}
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
export function community({el,btn,icon,html,heading,sheet,dialog,say,back}){
  let draft,preview,saving=false,context,volatile=false
  let lastOwner
  const remember=()=>localDraft('put',draft).catch(()=>{volatile=true})
  const notice=(msg='',invalid=false)=>{
    const message=el('#photoError');if(!message)return
    message.textContent=msg
    el('#choosePhoto').setAttribute('aria-invalid',String(invalid))
    if(msg)message.scrollIntoView({block:'center'})
  }
  function gallery(p,m){
    const items=photos.filter(x=>x.place===p.id&&(!m||!x.dish||x.dish===m.id))
    return `<div class="line below"><h3>大家拍的</h3>${btn('upload:'+p.id+':'+(m?.id||''),icon(Camera)+'传照片','link')}</div>
    ${failure?btn('reloadPhotos',icon(RotateCw)+'照片加载失败，重试','location'):''}
    ${items.length?`<div class="gallery">${items.map(x=>btn('photo:'+x.id,`<img src="${imageURL(x,true)}" loading="lazy" alt="${kinds[x.kind]}照片"><small>${kinds[x.kind]} · ${sources[x.source]}</small>`,'tile')).join('')}</div>`:(p.demoPhoto&&!m?`<div class="gallery"><div class="tile demoPhoto"><img src="${html(p.demoPhoto)}" alt="${html(p.photoLabel||'临时演示门牌照片')}"><small>临时演示 · 非真实门牌</small></div></div>`:'<small>还没有照片，可以拍下窗口、菜单或这道菜。</small>')}`
  }
  function draw(){
    const dishes=menu(places.find(p=>p.id===draft.place)||{})
    if(preview)URL.revokeObjectURL(preview)
    preview=draft.blob?URL.createObjectURL(draft.blob):''
    const segment=(field,pairs)=>`<div class="segments">${Object.entries(pairs).map(([key,label])=>btn(field+':'+key,label,draft[field]===key?'selected':'','aria-pressed="'+(draft[field]===key)+'"')).join('')}</div>`
    const select=(field,label,items)=>`<label>${label}<select id="${field}">${items.map(x=>`<option value="${x.id}" ${x.id===draft[field]?'selected':''}>${html(x.name)}${x.location?' · '+html(x.location):''}</option>`).join('')}</select></label>`
    const scroll=el('#choosePhoto')?dialog.scrollTop:0
    sheet(`${heading('上传照片')}<form id="contribute"><fieldset ${saving?'disabled':''}>
      ${segment('kind',kinds)}
      <input id="picker" type="file" hidden accept="image/*">
      ${btn('choosePhoto',preview?`<img alt="投稿预览" src="${preview}"><span>重新选择</span>`:icon(ImagePlus)+'从相册选择照片','picker','id="choosePhoto" aria-describedby="photoError"')}
      <small role="alert" id="photoError"></small>
      ${select('place','所属窗口',places.filter(p=>!p.planOnly||p.catalogued))}
      ${draft.kind==='food'?(dishes.length?select('dish','对应菜品',dishes):'<p>暂无菜品，可先上传菜单或窗口照片。</p>'):''}
      <label>照片说明<input id="caption" maxlength="80" placeholder="选填，例如午市新菜单"></label>
      <h4>投稿身份</h4>${segment('source',{student:icon(UserRound)+'用户',merchant:icon(Store)+'商家'})}
      <p>请避开人脸和付款码，仅分享已获授权的照片。身份为自述，审核后公开。</p>
      ${!origin?'<p class="tip">当前版本未连接共建服务，照片只能保存在本机。</p>':''}
      ${volatile?'<p>本机存储不可用，关闭应用前请完成投稿。</p>':''}
      ${draft.blob?btn('discardPhoto','清除草稿','link wide'):''}
      <div class="sendBar">${btn('submitPhoto',saving?'正在处理…':origin?'提交审核':'保存草稿','primary')}</div>
      </fieldset></form>`)
    dialog.scrollTop=scroll
    el('#caption').value=draft.caption
    el('#caption').oninput=e=>{draft.caption=e.target.value;remember()}
    el('#contribute').onsubmit=e=>e.preventDefault()
    el('#place').onchange=e=>{draft.place=e.target.value;draft.dish=menu(places.find(p=>p.id===draft.place))[0]?.id||'';remember();draw()}
    if(el('#dish'))el('#dish').onchange=e=>{draft.dish=e.target.value;remember()}
    el('#picker').onchange=async e=>{
      const file=e.target.files[0];if(!file)return
      saving=true;el('fieldset').disabled=true;notice('正在处理照片…')
      try{draft.blob=await compressPhoto(file);await remember();saving=false;draw()}
      catch(err){saving=false;el('fieldset').disabled=false;notice(err.message,true);e.target.value=''}
    }
  }
  async function clear(){
    draft=null
    if(preview)URL.revokeObjectURL(preview)
    preview='';await localDraft('delete').catch(()=>{volatile=true})
  }
  async function handle(act,id,extra){
    if(saving)return
    switch(act){
      case 'photo':{
        const item=photos.find(x=>x.id===id);if(!item)return
        sheet(heading(kinds[item.kind]+'照片')+`<img class="full" src="${imageURL(item)}" alt="${kinds[item.kind]}照片"><p>${sources[item.source]}投稿（自述） · ${new Date(item.created).toLocaleDateString()}</p><p>${html(item.caption)}</p>`);break
      }
      case 'reloadPhotos':await refreshPhotos();back();break
      case 'upload':{
        
        if(lastOwner!==auth.user?.id||!draft){lastOwner=auth.user?.id;draft=await localDraft('get').catch(()=>{volatile=true})}
        context=()=>({place:id||places[0].id,dish:extra||menu(places.find(p=>p.id===id)||places[0])[0]?.id||'',kind:extra?'food':'window',source:'student',caption:''})
        if(!draft?.blob&&!draft?.caption)draft=context()
        draw()
        if(draft.blob||draft.caption)notice('已恢复上次草稿，请确认所属窗口。')
        break
      }
      case 'kind':case 'source':draft[act]=id;remember();draw();break
      case 'choosePhoto':el('#picker').click();break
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
          const result=await request(endpoint+'?'+query,{method:'POST',body:blob,headers:{'Content-Type':'image/jpeg','X-Photo-Caption':encodeURIComponent(caption)}})
          if(!['public','pending'].includes(result.status))throw Error()
          await clear();saving=false;back();say(result.status==='public'?'照片已公开':'已提交，审核通过后展示')
        }catch(err){saving=false;if(!auth.signedIn)return say('请重新登录，草稿已保留');draw();notice((/[\u4e00-\u9fff]/.test(err.message)?err.message:'暂时无法上传')+'，已保留草稿，请重试')}
        break
      }
    }
  }
  return {gallery,handle,busy:()=>saving}
}

