import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import sharp from 'sharp'
import {initVenues,published} from './venues.mjs'
import {meals} from '../src/meals.js'

export function openStore(folder=process.env.MEAL_DATA || '.meal-data') {
  mkdirSync(folder,{recursive:true})
  const db=new DatabaseSync(resolve(folder,'photos.db'))
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY, fingerprint TEXT UNIQUE, kind TEXT, place TEXT, dish TEXT,
      source TEXT, caption TEXT, created INTEGER, status TEXT DEFAULT 'pending',
      image BLOB, thumbnail BLOB
    ); CREATE INDEX IF NOT EXISTS published ON photos(status,created DESC)`)
  initVenues(db)
  return db
}
const columns='id,kind,place,dish,source,caption,created'
export const pending=db=>db.prepare('SELECT '+columns+" FROM photos WHERE status='pending' ORDER BY created").all()
export function moderate(db,id,action){
  if(!['approve','reject'].includes(action))throw Error('无效审核操作')
  const sql=action==='approve'?"UPDATE photos SET status='public' WHERE status='pending' AND id=?":"DELETE FROM photos WHERE id=?"
  return db.prepare(sql).run(id).changes
}
const limit=3*1024*1024
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})}
async function submit(db,req,url){
  if(req.headers['content-type']!=='image/jpeg')fail(415,'请选择图片')
  const {kind,place,dish='',source}=Object.fromEntries(url.searchParams)
  let caption
  try{caption=decodeURIComponent(req.headers['x-photo-caption']||'').trim()}catch{fail(400,'说明格式错误')}
  const venue=published(db).find(p=>p.id===place)
  if(!venue||!['window','menu','food'].includes(kind)||
    !['student','merchant'].includes(source)||caption.length>80||
    (kind==='food'?!(meals.some(m=>m.id===dish&&m.place.id===place)||(venue.dish&&dish==='menu-'+place)):dish!==''))fail(400,'请核对窗口、菜品和照片类型')
  let size=0
  const parts=[]
  for await (const part of req){
    size+=part.length
    if(size>limit)fail(413,'图片超过 3 MB，请换一张')
    parts.push(part)
  }
  const buf=Buffer.concat(parts)
  const hash=createHash('sha256').update(JSON.stringify([kind,place,dish,source,caption])).update(buf).digest('hex')
  let image,thumbnail
  try{
    const photo=sharp(buf,{limitInputPixels:16000000,failOn:'error'})
    if(buf[0]!==255||buf[1]!==216||(await photo.metadata()).format!=='jpeg')throw Error()
    image=await photo.rotate().resize(2000,2000,{fit:'inside',withoutEnlargement:true}).jpeg({quality:89}).toBuffer()
    thumbnail=await sharp(image).resize(420,360,{fit:'inside',withoutEnlargement:true}).jpeg().toBuffer()
  }catch{fail(422,'图片无法读取，请换一张')}
  db.prepare('INSERT OR IGNORE INTO photos (id,fingerprint,kind,place,dish,source,caption,created,image,thumbnail) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(randomUUID(),hash,kind,place,dish,source,caption,Date.now(),image,thumbnail)
  return db.prepare('SELECT status FROM photos WHERE fingerprint=?').get(hash)
}
export function photoApi(db){
  let active=0
  return async (req,res,url)=>{
    res.setHeader('Access-Control-Allow-Origin','*')
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Photo-Caption')
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    const json=(code,value)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))}
    try{
      if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
      if(url.pathname==='/api/photos'){
        if(req.method==='GET')return json(200,db.prepare('SELECT '+columns+" FROM photos WHERE status='public' ORDER BY created DESC LIMIT 300").all())
        if(req.method==='POST'){
          if(active>=3)fail(429,'投稿较多，请稍后重试')
          active++
          try{return json(201,await submit(db,req,url))}finally{active--}
        }
      }
      const match=url.pathname.match(/^\/api\/photos\/([0-9a-f-]{36})(\/thumb)?$/)
      if(match&&req.method==='GET'){
        const item=db.prepare('SELECT '+(match[2]?'thumbnail':'image')+" AS data FROM photos WHERE status='public' AND id=?").get(match[1])
        if(item){res.writeHead(200,{'Content-Type':'image/jpeg'});return res.end(item.data)}
      }
      json(404,{message:'图片不存在'})
    }catch(err){json(err.status||500,{message:err.status?err.message:'服务暂不可用，请稍后重试'})}
  }
}
