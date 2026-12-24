import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'

const api='http://127.0.0.1:'+Number(process.env.MEAL_PORT||18081)
const site=process.env.SITE_DIR||'dist'

const server=createServer(async(req,res)=>{
  const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Photo-Caption','Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS'}
  const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store',...cors});res.end(JSON.stringify(obj))}
  try{
    const url=new URL(req.url,'http://localhost')
    if(url.pathname.startsWith('/api/')&&req.method==='OPTIONS'){res.writeHead(204,cors);return res.end()}
    if(url.pathname.startsWith('/api/')){
      const headers={}
      for(const name of ['authorization','content-type','x-photo-caption'])if(req.headers[name])headers[name]=req.headers[name]
      let body
      if(req.method==='POST'){
        const limit=url.pathname==='/api/photos'?(/^multipart\/form-data/i.test(req.headers['content-type'])?10485760:3145728):url.pathname==='/api/menu-imports'?4194304:16384
        let size=0
        const chunks=[]
        for await(const chunk of req){
          size+=chunk.length
          if(size>limit)return send(413,{message:'内容过大'})
          chunks.push(chunk)
        }
        body=Buffer.concat(chunks)
      }else if(!['GET','DELETE'].includes(req.method))return send(405,{message:'请求方式有误'})
      const result=await fetch(api+url.pathname+url.search,{method:req.method,headers,body,redirect:'error',signal:AbortSignal.timeout(15000)})
      if(url.pathname==='/api/venues'&&req.method==='GET'&&result.ok)
        return send(200,{...await result.json(),map:false,localMap:true})
      const data=Buffer.from(await result.arrayBuffer())
      res.writeHead(result.status,{'Content-Type':result.headers.get('content-type')||'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...cors})
      return res.end(data)
    }
    if(!['/','/index.html'].includes(url.pathname))return send(404,{})
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store',...cors})
    res.end(await readFile(site+'/index.html'))
  }catch{send(503,{message:'共建服务暂不可用，请稍后重试'})}
})
const blocked=new Set([1,7,9,11,13,15,17,19,20,21,22,23,25,37,42,43,53,69,77,79,87,95,101,102,103,104,109,110,111,113,115,117,119,123,135,137,139,143,161,179,389,427,465,512,513,514,515,526,530,531,532,540,548,554,556,563,587,601,636,989,990,993,995,1719,1720,1723,2049,3659,4045,4190,5060,5061,6000,6566,6665,6666,6667,6668,6669,6679,6697,10080])
const port=Number(process.env.PORT||4173)
const listen=()=>new Promise((resolve,reject)=>{
  server.once('error',reject)
  server.listen(port===0?0:port,'0.0.0.0',()=>{
    server.off('error',reject)
    const actual=server.address().port
    if(port===0&&blocked.has(actual)){server.close(()=>listen().then(resolve,reject));return}
    console.log('http://127.0.0.1:'+actual)
    resolve()
  })
})
await listen()

