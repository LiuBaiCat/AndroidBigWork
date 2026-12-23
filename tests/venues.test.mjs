import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openStore} from '../server/photos.mjs'
import {initVenues,published,queue,propose,review} from '../server/venues.mjs'
const point=[.30,.42]
function dbtest(fn){
  const dir=mkdtempSync(join(tmpdir(),'meal-venues-')),db=openStore(dir)
  try{fn(db)}finally{db.close();rmSync(dir,{recursive:true,force:true})}
}
const windowData=extra=>({source:'merchant',kind:'食堂窗口',name:'测试窗口',shop:'现炒饭',dish:'现炒饭',price:12,hall:'测试食堂',floor:1,number:'01',campusPoint:point,...extra})

test('新商家先私有待审核，通过后加入公开点位，支持跨窗口同步与窗口号去重',()=>dbtest(db=>{
  const first=propose(db,windowData({}))
  assert.equal(queue(db).length,1)
  assert.ok(!published(db).some(p=>p.name==='测试窗口'))
  review(db,queue(db)[0].id,'approve')
  const initial=published(db).filter(p=>p.hall==='测试食堂')
  assert.equal(initial.length,1)
  assert.equal(initial[0].shop,'现炒饭')
  propose(db,windowData({number:'02',name:'新窗口',campusPoint:[.32,.44]}))
  review(db,queue(db).at(-1).id,'approve')
  const siblings=published(db).filter(p=>p.hall==='测试食堂')
  assert.equal(siblings.length,2)
  assert.deepEqual(siblings[0].campusPoint,siblings[1].campusPoint)
  assert.throws(()=>propose(db,windowData({})),/周边|同号/)
  assert.equal(first.status,'pending')
}))

test('用户位置纠错进入审核，提交冲突后要求重新核对',()=>dbtest(db=>{
  const item=published(db).find(p=>p.id==='west')
  const request={source:'student',target:'west',revision:item.revision,reason:'东侧入口',campusPoint:point}
  propose(db,request)
  propose(db,{...request,campusPoint:[.32,.44]})
  const id=queue(db)[0].id
  review(db,id,'approve')
  assert.throws(()=>review(db,queue(db)[0].id,'approve'),/旧版本纠错/)
  const changed=published(db).find(p=>p.id==='west')
  assert.deepEqual(changed.campusPoint,point)
  assert.equal(changed.revision,1)
  assert.throws(()=>propose(db,request),/已更新/)
}))

test('移动摊贩位置到期后隐藏，过期编辑不能发布',()=>dbtest(db=>{
  const start=1000000000000
  propose(db,{source:'student',kind:'流动摊位',name:'夜宵摊',location:'东门路口',campusPoint:point},start)
  const entry=queue(db)[0]
  assert.equal(published(db,start).some(p=>p.id===entry.id),false)
  assert.equal(published(db,start+1800000).some(p=>p.id===entry.id),false)
  assert.throws(()=>review(db,entry.id,'approve',start+1800000),/过期/)
  assert.equal(queue(db).length,1)
}))

test('拒绝不在校园周边的坐标、无效时间和窗口楼层',()=>dbtest(db=>{
  assert.throws(()=>propose(db,windowData({campusPoint:[2,0]})),/校园局部/)
  assert.throws(()=>propose(db,windowData({floor:0})),/楼层/)
  assert.throws(()=>propose(db,windowData({start:'23:10',end:'07:30'})),/结束时间/)
}))

test('旧版经纬度待审投稿不能批准发布，可明确驳回',()=>dbtest(db=>{
  const id='legacy-pending'
  db.prepare('INSERT INTO edits(id,target,revision,data,source,created,status) VALUES(?,?,?,?,?,?,?)')
    .run(id,'',0,JSON.stringify({kind:'校内店铺',name:'旧版店铺',location:'旧版位置',gcj02:[103.87,30.21]}),'student',1000,'pending')
  assert.throws(()=>review(db,id,'approve',2000),/旧投稿缺少校园位置/)
  assert.equal(db.prepare('SELECT status FROM edits WHERE id=?').get(id).status,'pending')
  review(db,id,'reject',2000)
  assert.equal(db.prepare('SELECT status FROM edits WHERE id=?').get(id).status,'reject')
  assert.equal(published(db).some(x=>x.name==='旧版店铺'),false)
}))

test('公开列表隐藏遗留的地理坐标字段',()=>dbtest(db=>{
  db.prepare('INSERT INTO venues VALUES(?,?,?)').run('legacy-public',JSON.stringify({id:'legacy-public',kind:'校内店铺',name:'遗留点位',location:'旧址',campusPoint:[103.87,30.21],gcj02:[103.87,30.21],hours:[]}),0)
  const p=published(db).find(x=>x.id==='legacy-public')
  assert.ok(p)
  assert.equal(p.campusPoint,undefined)
  assert.equal(p.gcj02,undefined)
}))

