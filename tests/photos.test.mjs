import {test} from 'node:test'
import {createServer} from 'node:http'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {openStore,photoApi,pending,moderate} from '../server/photos.mjs'
import {validPoint} from '../src/map.js'

test('共建图片校验、去重、私有待审、持久化、通过及下架',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'meals-'))
  let db=openStore(dir)
  const server=createServer((req,res)=>photoApi(db)(req,res,new URL(req.url,'http://localhost')))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>{server.close();db.close();rmSync(dir,{recursive:true,force:true})})
  const endpoint='http://127.0.0.1:'+server.address().port+'/api/photos'
  const buf=await sharp('src/images/chicken.webp').jpeg().withMetadata().toBuffer()
  const post=(query,body=buf)=>fetch(endpoint+'?'+query,{method:'POST',headers:{'Content-Type':'image/jpeg'},body})
  const query='kind=food&dish=chicken&place=west&source=merchant'
  assert.equal((await post(query.replace('west','east'))).status,400)
  assert.equal((await post(query,'not a photo')).status,422)
  assert.equal((await post(query.replace('merchant','admin'))).status,400)
  assert.equal((await post(query,Buffer.alloc(3145729))).status,413)
  assert.equal((await (await post(query)).json()).status,'pending')
  await post(query)
  assert.equal(pending(db).length,1)
  const {id}=pending(db)[0]
  db.close();db=openStore(dir)
  assert.equal((await fetch(endpoint+'/'+id)).status,404)
  assert.deepEqual(await (await fetch(endpoint)).json(),[])
  assert.equal(moderate(db,id,'approve'),1)
  assert.equal((await (await fetch(endpoint)).json())[0].id,id)
  const info=await sharp(Buffer.from(await (await fetch(endpoint+'/'+id)).arrayBuffer())).metadata()
  assert.equal(info.exif,undefined)
  assert.equal((await fetch(endpoint+'/'+id+'/thumb')).status,200)
  assert.equal(moderate(db,id,'reject'),1)
  assert.equal((await fetch(endpoint+'/'+id)).status,404)
  for(const kind of ['menu','window'])assert.equal((await post('kind='+kind+'&place=east&source=student')).status,201)
})
test('校园相对位置只允许局部图范围',()=>{
  assert.equal(validPoint([0,.5]),true)
  assert.equal(validPoint([1,1]),true)
  assert.equal(validPoint([1.01,.5]),false)
  assert.equal(validPoint([.5,-.01]),false)
  assert.equal(validPoint([103,30]),false)
})
