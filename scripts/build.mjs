import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

import {existsSync} from 'node:fs'
const args=process.argv.slice(2)
const outIndex=args.indexOf('--out'),outDir=outIndex>=0?args[outIndex+1]:''
const originIndex=args.indexOf('--origin')
if(originIndex<0&&existsSync('.env.local'))process.loadEnvFile('.env.local')
const origin=originIndex>=0?(args[originIndex+1]||''):(process.env.MEAL_API_ORIGIN||'')
if(origin){
  const u=new URL(origin),privateHttp=u.protocol==='http:'&&u.port==='4173'&&(/^(localhost|127\.0\.0\.1|10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.(?:\d{1,3}\.){1}\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.(?:\d{1,3}\.){1}\d{1,3})$/.test(u.hostname))
  if(u.origin!==origin||!(u.protocol==='https:'||privateHttp))throw Error('MEAL_API_ORIGIN 只接受 HTTPS 或本机局域网演示地址')
}
const result = await build({ entryPoints: ['src/app.js'], bundle:true, define:{__API_ORIGIN__:JSON.stringify(origin)},loader:{"":"text",".webp":"dataurl"}, write:false, minify:true,
  target:'chrome95', legalComments:'inline', format:'iife' })
const css = await readFile('src/style.css','utf8')
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob: 'self' ${origin}; frame-src 'self' ${origin}; connect-src 'self' ${origin}; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>吃什么 · 校园选餐</title><style>${css}</style></head>
<body><script>if(${JSON.stringify(origin)}&&!location.search.includes('offline=1')&&location.origin!==${JSON.stringify(origin)})location.replace(${JSON.stringify(origin)}+location.search+location.hash)</script><main></main><nav></nav><dialog></dialog><div id="messages"><div id="phraseToast" role="status"></div><div id="toast" role="status"></div></div>
<script>${result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')}</script></body></html>`
const dirs=outDir?[outDir]:['dist','harmony/entry/src/main/resources/rawfile/site']
for (const dir of dirs) {
  await mkdir(dir,{recursive:true})
  await writeFile(dir+'/index.html',html)
}
await writeFile(dirs[0]+'/demo-url.txt',origin)
console.log('Built site:',Buffer.byteLength(html),'bytes')


