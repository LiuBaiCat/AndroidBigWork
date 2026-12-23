import {openStore} from '../server/photos.mjs'
import {queue,review,published} from '../server/venues.mjs'
const db=openStore(),[action='list',id]=process.argv.slice(2)
try{
  if(action==='list')console.dir(queue(db).map(e=>({...e,before:published(db).find(p=>p.id===e.target)})),{depth:4})
  else if(action==='public')console.dir(published(db),{depth:4})
  else {review(db,id,action);console.log('已处理',id)}
}finally{db.close()}
