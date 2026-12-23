import {randomUUID} from 'node:crypto'
import {places} from '../src/meals.js'
import {validPoint} from '../src/map.js'

export function initVenues(db){
  db.exec(`CREATE TABLE IF NOT EXISTS venues (
    id TEXT PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS edits (
    id TEXT PRIMARY KEY, target TEXT, revision INTEGER, data TEXT NOT NULL,
    source TEXT, created INTEGER, status TEXT DEFAULT 'pending'
  );
  CREATE UNIQUE INDEX IF NOT EXISTS duplicate_edit ON edits(target,data) WHERE status='pending';`)
  const seed=db.prepare('INSERT OR IGNORE INTO venues VALUES (?,?,0)')
  for(const p of places)seed.run(p.id,JSON.stringify(p))
}
const parse=row=>({...JSON.parse(row.data),revision:row.revision})
const get=(db,id)=>db.prepare('SELECT * FROM venues WHERE id=?').get(id)
export function published(db,now=Date.now()){
  return db.prepare('SELECT * FROM venues ORDER BY rowid').all().map(row=>{
    const p=parse(row)
    if(p.kind==='流动摊位'&&p.campusPoint&&now-p.at>=1800000)delete p.campusPoint
    if(!validPoint(p.campusPoint))delete p.campusPoint
    delete p.gcj02
    return p
  })
}
export function queue(db){
  return db.prepare("SELECT * FROM edits WHERE status='pending' ORDER BY created").all().map(row=>({...row,data:JSON.parse(row.data)}))
}
function check(ok,message){
  if(!ok)throw Object.assign(Error(message),{status:400})
}
function field(str,max=24){
  check(typeof str==='string'&&str.trim()&&str.length<=max&&!/[\x00-\x1F<>]/.test(str),'请核对名称和位置说明')
  return str.trim()
}
export function propose(db,input,now=Date.now()){
  check(input&&['student','merchant'].includes(input.source),'请选择投稿身份')
  const {source,campusPoint,kind}=input
  check(validPoint(campusPoint),'请选取校园局部区域')
  const target=input.target?field(input.target,40):''
  const old=target&&get(db,target)
  check(!target||old&&old.revision===input.revision,'商家信息已更新，请刷新后重试')
  let data
  if(old){
    data={campusPoint,reason:field(input.reason,80)}
  }else{
    check(['食堂窗口','校内店铺','校外商家','流动摊位'].includes(kind),'请选择商家类型')
    data={kind,name:field(input.name),campusPoint,hours:[]}
    if(kind==='食堂窗口'&&input.shop)data.shop=field(input.shop)
    if(kind==='食堂窗口'){
      data.hall=field(input.hall)
      data.floor=input.floor
      check(Number.isInteger(input.floor)&&input.floor>=1&&input.floor<=10,'请核对楼层')
      data.number=field(input.number,8)
      data.location=data.hall+' · '+data.floor+' 楼 · '+data.number+' 号窗口'
    }else data.location=field(input.location,48)
    if(input.dish){
      data.dish=field(input.dish)
      check(Number.isFinite(input.price)&&input.price>0&&input.price<=999,'请核对菜价')
      data.price=input.price
    }
    if(input.mins!=null){
      check(Number.isInteger(input.mins)&&input.mins>0&&input.mins<=120,'请核对步行时间')
      data.mins=input.mins
    }
    const current=published(db)
    if(data.hall)check(!current.some(p=>p.hall===data.hall&&p.floor===data.floor&&p.number===data.number),'已有同号窗口')
    if(input.start||input.end){
      const minutes=s=>{
        check(typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s),'请核对营业时间')
        return Number(s.slice(0,2))*60+Number(s.slice(3))
      }
      const start=minutes(input.start),end=minutes(input.end)
      check(end>start,'结束时间应晚于开始时间')
      data.hours=[[start,end]]
    }
  }
  db.prepare("UPDATE edits SET status='expired' WHERE status='pending' AND created<=? AND (json_extract(data,'$.kind')='流动摊位' OR target IN (SELECT id FROM venues WHERE json_extract(data,'$.kind')='流动摊位'))").run(now-1800000)
  db.prepare('INSERT OR IGNORE INTO edits(id,target,revision,data,source,created) VALUES(?,?,?,?,?,?)')
    .run(randomUUID(),target,old?.revision||0,JSON.stringify(data),source,now)
  return {status:'pending'}
}

export function review(db,id,action,now=Date.now()){
  check(['approve','reject'].includes(action),'审核操作无效')
  db.exec('BEGIN IMMEDIATE')
  try{
    const edit=db.prepare("SELECT * FROM edits WHERE id=? AND status='pending'").get(id)
    check(edit,'记录不存在或已处理')
    if(action==='approve'){
      const data=JSON.parse(edit.data)
      check(validPoint(data.campusPoint),'旧投稿缺少校园位置，请驳回后重新提交')
      const old=edit.target&&get(db,edit.target)
      check(!edit.target||old&&old.revision===edit.revision,'旧版本纠错，请驳回并重新核对')
      const p=old?{...parse(old),campusPoint:data.campusPoint}:{...data,id}
      if(p.kind==='流动摊位'&&old){check(now-edit.created<1800000,'摊位位置已过期，请驳回');p.at=edit.created}
      if(p.kind==='流动摊位'){
        check(now-edit.created<1800000,'摊位位置已过期，请驳回')
        p.at=edit.created
      }
      const all=published(db,now)
      const siblings=p.hall?all.filter(x=>x.hall===p.hall&&!!x.demo===!!p.demo&&x.id!==p.id):[]
      if(!old){
        check(!siblings.some(x=>x.floor===p.floor&&x.number===p.number),'已有同号窗口')
        check(p.hall||!all.some(x=>!x.demo&&x.name===p.name&&x.location===p.location),'已有同名同址商家')
        if(siblings.length)p.campusPoint=siblings[0].campusPoint
        db.prepare('INSERT INTO venues VALUES(?,?,1)').run(id,JSON.stringify(p))
      }else{
        const update=db.prepare('UPDATE venues SET data=?, revision=revision+1 WHERE id=?')
        for(const v of [p,...siblings])update.run(JSON.stringify({...v,campusPoint:p.campusPoint}),v.id)
      }
    }
    db.prepare('UPDATE edits SET status=? WHERE id=?').run(action,id)
    db.exec('COMMIT')
  }catch(err){db.exec('ROLLBACK');throw err}
}
export async function venuesApi(db,req,res){
  const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'})
    res.end(JSON.stringify(data))}
  try{
    if(req.method==='OPTIONS')return send(204)
    if(req.method==='GET')return send(200,{venues:published(db),map:false,localMap:true})
    check(req.method==='POST'&&req.headers['content-type']==='application/json','提交格式错误')
    const parts=[]
    let size=0
    for await(const chunk of req){
      size+=chunk.length
      check(size<=4096,'内容过长')
      parts.push(chunk)
    }
    send(201,propose(db,JSON.parse(Buffer.concat(parts).toString())))
  }catch(err){send(err.status||(err instanceof SyntaxError?400:500),{message:err.status?err.message:'无法处理提交，请稍后重试'})}
}
