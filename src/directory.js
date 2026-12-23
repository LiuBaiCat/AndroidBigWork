import {meals,places,status} from './meals.js'
import {validPoint} from './map.js'

export const menu=p=>p.dish?[{id:'menu-'+p.id,name:p.dish,price:p.price,place:p}]:meals.filter(m=>m.place===p)
export const label=p=>p.shop||p.name
export const building=p=>places.filter(v=>v.hall&&v.hall===p.hall&&!!v.demo===!!p.demo)
export const walking=p=>p.mins?'步行约 '+p.mins+' 分钟':'步行时间待补充'
export const position=p=>{
  if(p.at&&Date.now()-p.at>=1800000)return null
  const point=p.campusPoint||p.localPoint
  return validPoint(point)?point:null
}
export const isOpen=(p,report,now=Date.now())=>['营业时段','已出摊'].includes(status(p,report,now))
let loading
export async function applyDemoCatalog(request,origin){
  // 临时演示假数据：后端写死的菜品、价格、口味、营业时段与门牌占位图。
  // 真实菜单资料上传并审核后应替换这部分，页面继续标注“演示/示例”。
  let demo
  try{demo=await request(origin+'/api/demo-data')}catch{return false}
  if(!demo?.temporary)return false
  for(const item of demo.dishes||[]){
    const m=meals.find(x=>x.id===item.id&&!x.managed)
    if(m){m.name=item.name;m.price=item.price;m.taste=item.taste;m.tags=Array.isArray(item.tags)?[...item.tags]:m.tags}
  }
  for(const [id,detail] of Object.entries(demo.venues||{})){
    const p=places.find(x=>x.id===id&&x.demo)
    if(!p)continue
    if(Array.isArray(detail.hours))p.hours=detail.hours
    if(typeof detail.demoPhoto==='string'&&detail.demoPhoto.startsWith('data:image/svg+xml'))p.demoPhoto=detail.demoPhoto
    if(typeof detail.photoLabel==='string')p.photoLabel=detail.photoLabel
  }
  return true
}
export function sync(request,origin){
  if(!origin)return Promise.resolve(false)
  if(!loading)loading=(async()=>{
    const result=await request(origin+'/api/venues')
    for(const v of result.venues){
      const p=places.find(x=>x.id===v.id)
      if(p){delete p.campusPoint;delete p.gcj02;delete p.dish;delete p.price;Object.assign(p,v);delete p.gcj02}
      else places.push(v)
    }
    for(let i=meals.length-1;i>=0;i--)if(meals[i].managed)meals.splice(i,1)
    for(const p of places)for(const item of p.menu||[]){
      meals.push({...item,place:p,managed:true,tags:[item.category]})
    }
    await applyDemoCatalog(request,origin)
    return result.map
  })().finally(()=>{loading=null})
  return loading
}
export function results(filters,report,now=Date.now()){
  const terms=filters.q.trim().toLowerCase().split(/\s+/)
  const groups=new Map()
  for(const p of places){
    if(filters.kind&&!p.kind.includes(filters.kind))continue
    if(filters.mins&&!(p.mins<=filters.mins))continue
    if(filters.open&&!isOpen(p,report,now))continue
    if(filters.real&&p.demo)continue
    const description=[p.name,p.kind,p.location,p.shop,p.hall,p.floor&&p.floor+'楼',p.number].join(' ').toLowerCase()
    const dishes=menu(p).filter(m=>(!filters.price||m.price<=filters.price)&&terms.every(t=>
      [description,m.name,m.taste,m.category,...(m.tags||[])].join(' ').toLowerCase().includes(t)))
    if(!dishes.length&&(filters.price||!terms.every(t=>description.includes(t))))continue
    const key=p.hall?'hall-'+!!p.demo+p.hall:p.id
    if(!groups.has(key))groups.set(key,{id:p.id,name:p.hall||p.name,members:[],dishes:[]})
    const g=groups.get(key)
    g.members.push(p);g.dishes.push(...dishes)
  }
  return [...groups.values()].sort((a,b)=>Number(!!a.members[0].demo)-Number(!!b.members[0].demo))
}
