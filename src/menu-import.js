import {ImagePlus,Camera,Plus,Trash2,ScanText,CircleAlert} from 'lucide'
import {auth} from './auth.js'
import {origin,request,compressPhoto} from './photos.js'
import {places} from './meals.js'
import {validateMenuDraft,simulatedMenuItems} from './menu-import-rules.js'

const attr=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const placeName=p=>p.hall?p.hall+(p.floor?' '+p.floor+' 楼':'')+(p.shop?' · '+p.shop:''):(p.shop||p.name||p.id||'校园')

export function menuImport({el,btn,icon,html,heading,sheet,dialog,say,back}){
  let draft=null,preview='',busy=false,submitting=false,errors=[],cancelArmed=false,lastOwner
  const availablePlaces=()=>places.filter(p=>p.catalogued||!p.planOnly)
  const defaultPlace=()=>{
    const p=places.find(v=>v.catalogued&&!v.planOnly)||places.find(v=>!v.demo&&!v.planOnly)||places.find(v=>v.catalogued)||places.find(v=>!v.demo)||places[0]
    return p?.id||''
  }
  const err=(index,field)=>errors.find(e=>e.index===index&&e.field===field)
  const clears=field=>errors=errors.filter(e=>e.field!==field)

  function draw(){
    const scroll=el('#menuImportForm')?dialog.scrollTop:0
    if(preview)URL.revokeObjectURL(preview)
    preview=draft.blob?URL.createObjectURL(draft.blob):''
    const photoError=err(-1,'photo'),placeError=err(-1,'place'),itemsError=err(-1,'items'),captionError=err(-1,'caption'),requestError=err(-1,'request')
    const previewHtml=preview
      ?`<div class="menuPhotoPreview"><img src="${preview}" alt="菜单照片预览"><span class="metaPill">图片已载入</span></div>`
      :btn('menuChoose',icon(ImagePlus)+'<b>选择菜单照片</b><small>可从相册选择，或拍摄一张菜单照片后导入</small>','menuPhotoPlaceholder')
    const rows=draft.items.map((item,index)=>{
      const nameErr=err(index,'name'),priceErr=err(index,'price'),invalid=!!(nameErr||priceErr)
      const detail=[nameErr?.message,priceErr?.message].filter(Boolean).join('；')
      return `<div class="menuItemRow${invalid?' invalid':''}" data-row="${index}">
        <span class="menuItemNo" aria-hidden="true">${index+1}</span>
        <label>菜名<input class="menuItemName" data-index="${index}" value="${attr(item.name)}" maxlength="24" placeholder="例如 招牌盖饭" aria-label="第 ${index+1} 道菜名" aria-invalid="${!!nameErr}"></label>
        <label class="menuPriceField">价格（元）<input class="menuItemPrice" data-index="${index}" value="${attr(item.price)}" inputmode="decimal" maxlength="6" placeholder="12.00" aria-label="第 ${index+1} 道价格" aria-invalid="${!!priceErr}"></label>
        ${btn('menuRemove:'+index,icon(Trash2),'round menuRemove','aria-label="删除第 '+(index+1)+' 道菜"')}
        <small class="fieldError" role="${invalid?'alert':'presentation'}">${html(detail)}</small>
      </div>`
    }).join('')
    const sourceSegment='<div class="segments">'+Object.entries({student:'用户',merchant:'商家'}).map(([key,label])=>btn('menuSource:'+key,label,draft.source===key?'selected':'','aria-pressed="'+(draft.source===key)+'"')).join('')+'</div>'
    const selectPlaces=availablePlaces()
    sheet(`${heading('拍照录入菜单')}<form id="menuImportForm" novalidate><fieldset ${busy||submitting?'disabled':''}>
      <section class="menuPhotoPanel">
        ${previewHtml}
        ${photoError?`<small class="menuFieldError" role="alert">${html(photoError.message)}</small>`:''}
        <div class="actions menuPhotoActions">${btn('menuChoose',icon(ImagePlus)+(preview?'更换图片':'选择图片'),'secondary')}${btn('menuCamera',icon(Camera)+(preview?'重新拍摄':'拍摄菜单'),'secondary')}</div>
        <input id="menuPicker" type="file" hidden accept="image/*">
        <input id="menuCameraInput" type="file" hidden accept="image/*" capture="environment">
        <small id="menuPhotoStatus" aria-live="polite">${draft.blob?'已生成临时演示识别结果，请以人工校对为准。':'选择图片后会载入临时演示识别结果，不会读取照片中的真实文字。'}</small>
      </section>
      ${draft.blob?`<section class="menuRecognitionNote"><div class="line"><b>${icon(ScanText)}临时演示识别</b><span class="metaPill">非真实 OCR</span></div><small>尚未接入真实识别模型。下方菜名和价格是模拟结果，不是从这张菜单读出的文字，请逐项人工校对。</small></section>`:''}
      <h3 class="menuItemsTitle">逐项校对菜品 <span class="metaPill">${draft.items.length} 道</span></h3>
      ${rows?`<div class="menuItemList">${rows}</div>`:'<div class="menuItemsEmpty">还没有菜品。选择菜单图片会自动载入模拟结果，也可以手动添加。</div>'}
      ${itemsError?`<small class="menuFieldError" role="alert">${html(itemsError.message)}</small>`:''}
      ${btn('menuAdd',icon(Plus)+'添加一道菜','secondary menuAdd')}
      <label>所属窗口或商家<select id="menuPlace">${selectPlaces.map(p=>`<option value="${attr(p.id)}" ${p.id===draft.place?'selected':''}>${html(placeName(p))}${p.location?' · '+html(p.location):''}</option>`).join('')}</select></label>
      ${placeError?`<small class="menuFieldError" role="alert">${html(placeError.message)}</small>`:''}
      <h4>录入身份</h4>${sourceSegment}
      <label>菜单说明（选填）<input id="menuCaption" maxlength="80" value="${attr(draft.caption)}" placeholder="例如午市新菜单，已逐项核对"></label>
      ${captionError?`<small class="menuFieldError" data-error="caption" role="alert">${html(captionError.message)}</small>`:''}
      <p class="menuIsolationNote">提交后进入待审核隔离区。审核前不会公开，也不会直接写入真实菜单。</p>
      ${!origin?'<p class="tip">当前未连接共建服务，只能在当前会话保留草稿，不能提交审核。</p>':''}
      ${requestError?`<p class="menuSubmitError" role="alert">${html(requestError.message)}</p>`:''}
      <div class="actions menuImportActions">
        ${btn('menuCancel',cancelArmed?'再次点击取消并清空':'取消录入','secondary')}
        ${btn('menuSubmit',submitting?'正在提交…':origin?'提交待审核':'保留当前草稿','primary',submitting?'disabled':'')}
      </div>
    </fieldset></form>`)
    dialog.scrollTop=scroll
    const placeSelect=el('#menuPlace')
    if(placeSelect)placeSelect.onchange=e=>{draft.place=e.target.value;errors=errors.filter(e=>e.field!=='place');cancelArmed=false;draw()}
    const caption=el('#menuCaption')
    if(caption)caption.oninput=e=>{draft.caption=e.target.value;clears('caption');el('[data-error=caption]')?.remove();cancelArmed=false}
    dialog.querySelectorAll('.menuItemName,.menuItemPrice').forEach(input=>input.addEventListener('input',e=>{
      const index=Number(e.target.dataset.index),field=e.target.classList.contains('menuItemName')?'name':'price'
      if(!draft.items[index])return
      draft.items[index][field]=e.target.value
      errors=errors.filter(e=>!(e.index===index&&e.field===field))
      e.target.setAttribute('aria-invalid','false')
      const row=e.target.closest('.menuItemRow'),left=errors.filter(e=>e.index===index&&(e.field==='name'||e.field==='price'))
      row.classList.toggle('invalid',left.length>0)
      row.querySelector('.fieldError').textContent=left.map(e=>e.message).join('；')
      cancelArmed=false
    }))
    for(const [selector,source] of [['#menuPicker','gallery'],['#menuCameraInput','camera']]){
      const input=el(selector)
      if(input)input.onchange=e=>{const file=e.target.files?.[0];e.target.value='';if(file)loadImage(file)}
    }
  }

  async function loadImage(file){
    if(busy||submitting)return
    busy=true
    const form=el('#menuImportForm fieldset')
    if(form)form.disabled=true
    const status=el('#menuPhotoStatus');if(status)status.textContent='正在处理菜单图片…'
    try{
      const blob=await compressPhoto(file)
      draft.blob=blob;draft.items=simulatedMenuItems();draft.recognition='demo'
      errors=[];cancelArmed=false;busy=false;draw();say('已载入临时演示识别结果，请逐项校对')
    }catch(error){
      busy=false
      if(form)form.disabled=false
      errors=[{index:-1,field:'photo',message:/[\u4e00-\u9fff]/.test(error?.message||'')?error.message:'无法读取菜单图片'}]
      draw()
    }
  }

  function clearDraft(){
    if(preview)URL.revokeObjectURL(preview)
    preview='';draft=null;errors=[];cancelArmed=false;submitting=false;busy=false
  }

  async function submit(){
    if(submitting||busy)return
    const checked=validateMenuDraft(draft)
    if(!checked.ok){
      errors=checked.errors;cancelArmed=false;draw();say('请先修正菜单校对内容')
      const first=errors.find(e=>e.index>=0)
      if(first)el('.menuItemRow[data-row="'+first.index+'"] [aria-invalid="true"]')?.focus()
      return
    }
    if(!origin){back();say('菜单草稿已在当前会话保留，连接共建服务后才能提交审核');return}
    if(!auth.signedIn){back();say('请重新登录后提交，当前菜单草稿仍保留');return}
    submitting=true;errors=[];draw()
    const form=new FormData()
    form.append('image',draft.blob,'menu.jpg')
    form.append('payload',JSON.stringify({place:checked.place,source:checked.source,caption:checked.caption,recognition:'demo',items:checked.items}))
    try{
      const result=await request(origin+'/api/menu-imports',{method:'POST',body:form})
      if(result?.status!=='pending'||result?.published!==false||result?.isolated!==true)throw Error('提交状态异常')
      const count=checked.items.length
      submitting=false;clearDraft();back()
      sheet(heading('菜单已提交待审核')+`<p>共 ${count} 道菜，当前为待审核隔离状态。</p><p>审核前不会公开，也不会直接写入真实菜单。</p><small>本次识别来源为临时演示识别，非真实 OCR。管理员通过后仅进入隔离审核结果，后续仍需专门的人工发布流程。</small>`+btn('close','知道了','primary'))
      say('菜单已提交，等待审核')
    }catch(error){
      submitting=false
      errors=[{index:-1,field:'request',message:(error?.message&&/[\u4e00-\u9fff]/.test(error.message)?error.message:'暂时无法提交')+'，菜单草稿已保留，请重试'}]
      draw()
    }
  }

  async function handle(act,id){
    if(busy||submitting)return
    switch(act){
      case 'menuImport':
        if(lastOwner!==auth.user?.id){lastOwner=auth.user?.id;draft=null}
        if(!draft)draft={place:defaultPlace(),source:'student',caption:'',blob:null,items:[],recognition:'demo'}
        errors=[];cancelArmed=false;draw();break
      case 'menuChoose':el('#menuPicker')?.click();break
      case 'menuCamera':el('#menuCameraInput')?.click();break
      case 'menuSource':if(['student','merchant'].includes(id)){draft.source=id;cancelArmed=false;draw()}break
      case 'menuAdd':
        if(draft.items.length>=50)return say('最多录入 50 道菜')
        draft.items.push({name:'',price:''});errors=errors.filter(e=>e.field!=='items');cancelArmed=false;draw();el('.menuItemRow:last-child .menuItemName')?.focus();break
      case 'menuRemove':{const index=Number(id);if(!Number.isInteger(index))break;draft.items.splice(index,1);errors=[];cancelArmed=false;draw();break}
      case 'menuCancel':
        if(!cancelArmed){cancelArmed=true;draw()}
        else{clearDraft();back();say('已取消菜单录入')}
        break
      case 'menuSubmit':await submit();break
    }
  }
  return {handle,busy:()=>busy||submitting}
}
