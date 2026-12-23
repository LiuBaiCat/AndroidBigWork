const PRICE=/^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/
const BAD_NAME=/[\u0000-\u001f<>]/

export function simulatedMenuItems(){
  // 临时演示模拟识别结果，并非从图片读取的真实 OCR 文本。
  return [
    {name:'宫保鸡丁',price:'12.00'},
    {name:'番茄炒蛋',price:'10.00'},
    {name:'米饭',price:'2.00'}
  ]
}

export function validateMenuDraft(draft){
  const errors=[],items=[]
  if(!draft?.blob)errors.push({index:-1,field:'photo',message:'请选择菜单照片'})
  const place=String(draft?.place||'').trim()
  if(!place||place.length>48)errors.push({index:-1,field:'place',message:'请选择所属窗口或商家'})
  const source=String(draft?.source||'')
  if(!['student','merchant'].includes(source))errors.push({index:-1,field:'source',message:'请选择投稿身份'})
  const caption=String(draft?.caption||'').trim()
  if(caption.length>80||/[\u0000-\u001f]/.test(caption))errors.push({index:-1,field:'caption',message:'菜单说明最多 80 个字'})
  const rows=Array.isArray(draft?.items)?draft.items:[]
  if(!rows.length)errors.push({index:-1,field:'items',message:'请至少填写一道菜'})
  if(rows.length>50)errors.push({index:-1,field:'items',message:'菜单最多录入 50 道菜'})
  const seen=new Map()
  rows.forEach((row,index)=>{
    const name=String(row?.name??'').trim()
    const price=String(row?.price??'').trim()
    let nameOk=true,priceOk=true
    if(!name){
      errors.push({index,field:'name',message:'第 '+(index+1)+' 道菜名不能为空'});nameOk=false
    }else if(name.length>24||BAD_NAME.test(name)){
      errors.push({index,field:'name',message:'第 '+(index+1)+' 道菜名需为 1 到 24 个字且不含特殊控制字符'});nameOk=false
    }else{
      const key=name.toLowerCase()
      if(seen.has(key)){
        errors.push({index,field:'name',message:'第 '+(index+1)+' 道菜名“'+name+'”与第 '+(seen.get(key)+1)+' 道重复'});nameOk=false
      }else seen.set(key,index)
    }
    if(!price){
      errors.push({index,field:'price',message:'第 '+(index+1)+' 道价格不能为空'});priceOk=false
    }else if(!PRICE.test(price)){
      errors.push({index,field:'price',message:'第 '+(index+1)+' 道价格格式应为 12 或 12.50，最多两位小数'});priceOk=false
    }else{
      const value=Number(price)
      if(!(value>0&&value<=999)){
        errors.push({index,field:'price',message:'第 '+(index+1)+' 道价格应在 0.01 到 999 元之间'});priceOk=false
      }
    }
    if(nameOk&&priceOk)items.push({name,price})
  })
  return {ok:errors.length===0,errors,items,place,source,caption}
}
