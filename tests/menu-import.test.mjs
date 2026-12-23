import {test} from 'node:test'
import assert from 'node:assert/strict'
import {simulatedMenuItems,validateMenuDraft} from '../src/menu-import-rules.js'

const valid=()=>({
  blob:new Blob(['jpeg'],{type:'image/jpeg'}),
  place:'campus-canteen-0',
  source:'student',
  caption:'午市菜单人工校对',
  items:[{name:'宫保鸡丁',price:'12.00'},{name:'米饭',price:'2'}]
})

test('模拟识别结果明确为三道样例菜品',()=>{
  assert.deepEqual(simulatedMenuItems(),[
    {name:'宫保鸡丁',price:'12.00'},
    {name:'番茄炒蛋',price:'10.00'},
    {name:'米饭',price:'2.00'}
  ])
  assert.notEqual(simulatedMenuItems(),simulatedMenuItems())
})

test('菜单草稿校验图片、窗口、身份与说明',()=>{
  assert.ok(validateMenuDraft(valid()).ok)

  const noPhoto=valid();noPhoto.blob=null
  let result=validateMenuDraft(noPhoto)
  assert.equal(result.ok,false)
  assert.ok(result.errors.some(e=>e.field==='photo'))

  const noPlace=valid();noPlace.place=' '
  assert.ok(validateMenuDraft(noPlace).errors.some(e=>e.field==='place'))

  const badSource=valid();badSource.source='admin'
  assert.ok(validateMenuDraft(badSource).errors.some(e=>e.field==='source'))

  const longCaption=valid();longCaption.caption='字'.repeat(81)
  assert.ok(validateMenuDraft(longCaption).errors.some(e=>e.field==='caption'))
})

test('菜品非空、价格格式、范围和重复项校验',()=>{
  const empty=valid();empty.items=[{name:'',price:''}]
  let result=validateMenuDraft(empty)
  assert.equal(result.errors.filter(e=>e.index===0).length,2)
  assert.ok(result.errors.some(e=>e.field==='name'&&e.message.includes('不能为空')))
  assert.ok(result.errors.some(e=>e.field==='price'&&e.message.includes('不能为空')))

  for(const price of ['0','0.00','-1','1.234','12.345','1000','abc']){
    const draft=valid();draft.items=[{name:'测试菜',price}]
    assert.equal(validateMenuDraft(draft).ok,false,'非法价格应拒绝：'+price)
  }
  for(const price of ['0.01','1','12.5','12.50','999']){
    const draft=valid();draft.items=[{name:'测试菜',price}]
    assert.equal(validateMenuDraft(draft).ok,true,'合法价格应通过：'+price)
  }

  const duplicate=valid()
  duplicate.items=[{name:'宫保鸡丁',price:'12'},{name:' 宫保鸡丁 ',price:'13'}]
  result=validateMenuDraft(duplicate)
  assert.equal(result.ok,false)
  assert.ok(result.errors.some(e=>e.index===1&&e.field==='name'&&e.message.includes('重复')))

  const special=valid();special.items=[{name:'<script>',price:'12'}]
  assert.equal(validateMenuDraft(special).ok,false)
})

test('菜品数量限制在 1 到 50 道并返回规范化结果',()=>{
  const zero=valid();zero.items=[]
  assert.ok(validateMenuDraft(zero).errors.some(e=>e.field==='items'))

  const draft=valid()
  draft.caption='  已人工核对  '
  draft.items=[{name:'  宫保鸡丁  ',price:' 12.50 '},{name:'米饭',price:'2'}]
  const result=validateMenuDraft(draft)
  assert.equal(result.ok,true)
  assert.equal(result.caption,'已人工核对')
  assert.deepEqual(result.items,[{name:'宫保鸡丁',price:'12.50'},{name:'米饭',price:'2'}])

  const fifty=valid();fifty.items=Array.from({length:50},(_,i)=>({name:'菜'+i,price:'10'}))
  assert.equal(validateMenuDraft(fifty).ok,true)
  fifty.items.push({name:'多出来的一道',price:'10'})
  assert.ok(validateMenuDraft(fifty).errors.some(e=>e.field==='items'&&e.message.includes('50')))
})
