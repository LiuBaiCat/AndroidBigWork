import assert from 'node:assert/strict'
import sharp from 'sharp'

const clone=value=>JSON.parse(JSON.stringify(value))

export async function menuImportApi(url){
  const base=url.replace(/\/$/,'')
  const suffix=crypto.randomUUID().replaceAll('-','').slice(0,8)
  const username='菜单接口'+suffix,password=crypto.randomUUID()
  let res=await fetch(base+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})})
  assert.equal(res.status,200,'注册菜单测试账号失败')
  const user=await res.json(),userHeaders={Authorization:'Bearer '+user.token}

  assert.ok(process.env.ADMIN_USERNAME&&process.env.ADMIN_PASSWORD,'缺少测试管理员凭据')
  res=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:process.env.ADMIN_USERNAME,password:process.env.ADMIN_PASSWORD})})
  assert.equal(res.status,200,'管理员登录失败')
  const adminToken=(await res.json()).token,adminHeaders={Authorization:'Bearer '+adminToken}

  const jpeg=await sharp({create:{width:320,height:200,channels:3,background:{r:220,g:150,b:90}}}).jpeg({quality:88}).toBuffer()
  const jpeg2=await sharp({create:{width:360,height:240,channels:3,background:{r:90,g:160,b:120}}}).jpeg({quality:86}).toBuffer()
  const png=await sharp({create:{width:80,height:80,channels:3,background:{r:10,g:20,b:30}}}).png().toBuffer()

  const valid={
    place:'campus-canteen-0',source:'student',caption:'午市菜单已人工校对',recognition:'demo',
    items:[{name:'宫保鸡丁',price:'12.00'},{name:'米饭',price:'2'}]
  }
  const submit=async(token,payload,image=jpeg)=>{
    const form=new FormData()
    if(image!==null)form.append('image',new Blob([image],{type:'image/jpeg'}),'menu.jpg')
    if(payload!==undefined)form.append('payload',typeof payload==='string'?payload:JSON.stringify(payload))
    return fetch(base+'/api/menu-imports',{method:'POST',headers:token?{Authorization:'Bearer '+token}:{},body:form})
  }

  assert.equal((await submit(null,valid)).status,401,'未登录不能提交菜单')
  assert.equal((await submit(user.token,'{')).status,400,'损坏的 payload 应拒绝')

  const invalidCases=[
    ['未知窗口',d=>{d.place='not-a-place'}],
    ['非法身份',d=>{d.source='admin'}],
    ['非 demo 识别',d=>{d.recognition='ocr'}],
    ['无菜品',d=>{d.items=[]}],
    ['重复菜名',d=>{d.items=[{name:'宫保鸡丁',price:'12'},{name:' 宫保鸡丁 ',price:'13'}]}],
    ['非法菜名',d=>{d.items=[{name:'<script>',price:'12'}]}],
    ['价格超过两位小数',d=>{d.items=[{name:'测试菜',price:'12.345'}]}],
    ['零价格',d=>{d.items=[{name:'测试菜',price:'0'}]}],
    ['价格过高',d=>{d.items=[{name:'测试菜',price:'1000'}]}],
    ['说明过长',d=>{d.caption='字'.repeat(81)}]
  ]
  for(const [label,mutate] of invalidCases){
    const payload=clone(valid);mutate(payload)
    assert.equal((await submit(user.token,payload)).status,400,label+' 应返回 400')
  }

  assert.equal((await submit(user.token,valid,Buffer.alloc(0))).status,422,'空图片应返回 422')
  assert.equal((await submit(user.token,valid,Buffer.from('not a jpeg'))).status,422,'损坏图片应返回 422')
  assert.equal((await submit(user.token,valid,png)).status,422,'非 JPEG 图片应返回 422')
  assert.equal((await submit(user.token,valid,Buffer.alloc(3145729))).status,413,'超过 3 MB 图片应返回 413')

  const venuesBefore=await (await fetch(base+'/api/venues')).json()
  const photosBefore=await (await fetch(base+'/api/photos')).json()

  res=await submit(user.token,valid)
  assert.equal(res.status,200,'有效菜单投稿应成功')
  const created=await res.json()
  assert.match(created.id,/^[a-f0-9-]{36}$/)
  assert.equal(created.ok,true)
  assert.equal(created.status,'pending')
  assert.equal(created.published,false)
  assert.equal(created.itemCount,2)
  assert.equal(created.recognition,'demo')
  assert.equal(created.ocrIntegrated,false)
  assert.equal(created.isolated,true)
  assert.ok(created.notice.includes('非真实 OCR'))

  res=await submit(user.token,valid)
  assert.equal(res.status,200)
  const duplicate=await res.json()
  assert.equal(duplicate.id,created.id,'相同账号、内容和图片重复提交应返回同一待审记录')
  assert.equal(duplicate.status,'pending')

  assert.ok(!(await (await fetch(base+'/api/photos')).json()).some(p=>p.id===created.id),'菜单提交不能进入公开照片列表')
  assert.equal((await fetch(base+'/api/photos/'+created.id)).status,404,'菜单提交不能经公开照片接口读取')
  assert.equal((await fetch(base+'/api/moderation/preview/'+created.id)).status,401,'未登录不能预览待审菜单图')
  assert.equal((await fetch(base+'/api/moderation/preview/'+created.id,{headers:userHeaders})).status,403,'普通用户不能预览待审菜单图')
  assert.equal((await fetch(base+'/api/moderation',{headers:userHeaders})).status,403,'普通用户不能查看审核队列')

  const queue=await (await fetch(base+'/api/moderation',{headers:adminHeaders})).json()
  const pending=queue.find(row=>row.id===created.id)
  assert.ok(pending,'管理员待审队列应包含菜单录入')
  assert.equal(pending.category,'menu')
  const payload=typeof pending.payload==='string'?JSON.parse(pending.payload):pending.payload
  assert.equal(payload.recognition,'demo')
  assert.equal(payload.ocrIntegrated,false)
  assert.ok(payload.notice.includes('非真实 OCR'))
  assert.deepEqual(payload.items,[{name:'宫保鸡丁',price:'12'},{name:'米饭',price:'2'}])

  res=await fetch(base+'/api/moderation/preview/'+created.id,{headers:adminHeaders})
  assert.equal(res.status,200,'管理员应能预览待审菜单图')
  assert.ok((res.headers.get('content-type')||'').startsWith('image/jpeg'))
  const previewBytes=Buffer.from(await res.arrayBuffer())
  assert.equal(previewBytes[0],0xff)
  assert.equal(previewBytes[1],0xd8)
  const meta=await sharp(previewBytes).metadata()
  assert.equal(meta.format,'jpeg')
  assert.equal(meta.width,320)
  assert.equal(meta.height,200)
  assert.equal(meta.exif,undefined,'重新编码后的菜单图不应保留原始 EXIF')

  res=await fetch(base+'/api/moderation/'+created.id+'/approve',{method:'POST',headers:{...adminHeaders,'Content-Type':'application/json'},body:'{}'})
  assert.equal(res.status,200)
  const approved=await res.json()
  assert.deepEqual(approved,{ok:true,status:'approved',published:false})
  assert.deepEqual(await (await fetch(base+'/api/venues')).json(),venuesBefore,'菜单审核通过后不能改写真实商家/菜单数据')
  assert.deepEqual(await (await fetch(base+'/api/photos')).json(),photosBefore,'菜单审核通过后不能进入公开照片数据')
  assert.equal((await fetch(base+'/api/photos/'+created.id)).status,404)
  assert.equal((await fetch(base+'/api/moderation/preview/'+created.id,{headers:adminHeaders})).status,404,'通过后的菜单图保持隔离，不再作为待审预览')
  assert.ok(!(await (await fetch(base+'/api/moderation',{headers:adminHeaders})).json()).some(row=>row.id===created.id))

  const rejectPayload={...clone(valid),source:'merchant',caption:'待驳回测试',items:[{name:'测试盖饭',price:15.5}]}
  res=await submit(user.token,rejectPayload,jpeg2)
  assert.equal(res.status,200)
  const second=await res.json()
  assert.notEqual(second.id,created.id)
  assert.equal(second.status,'pending')
  res=await fetch(base+'/api/moderation/'+second.id+'/reject',{method:'POST',headers:{...adminHeaders,'Content-Type':'application/json'},body:'{}'})
  assert.equal(res.status,200)
  assert.deepEqual(await res.json(),{ok:true,status:'rejected',published:false})
  assert.equal((await fetch(base+'/api/photos/'+second.id)).status,404)
  assert.ok(!(await (await fetch(base+'/api/moderation',{headers:adminHeaders})).json()).some(row=>row.id===second.id))

  console.log('拍照录菜单接口：登录边界、字段/图片校验、重复提交、待审隔离、管理员预览、通过与驳回且不写真实菜单通过')
}
