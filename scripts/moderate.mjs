import {openStore,pending,moderate} from '../server/photos.mjs'
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const db=openStore(),[action,id]=process.argv.slice(2)
if(!action||action==='list')console.table(pending(db))
else if(action==='view'){
  const item=db.prepare('SELECT image FROM photos WHERE id=?').get(id)
  if(!item)throw Error('图片不存在')
  const path=resolve(process.env.MEAL_DATA||'.meal-data',id+'.jpg')
  writeFileSync(path,item.image); console.log(path)
}else if(!moderate(db,id,action))throw Error('图片不存在或已处理')
else console.log('已处理',id)
db.close()
