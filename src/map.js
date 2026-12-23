export const school='四川大学锦江学院'
export const center=[0.5,0.5]
export const embedded=''
export function validPoint(point){
  return Array.isArray(point)&&point.length===2&&point.every(v=>Number.isFinite(v)&&v>=0&&v<=1)
}

export function campus(host,_origin,{onSelect,onFail,onPick}){
  const zones=[['canteen','一食堂一楼',[.30,.42]],['backstreet','后街（二至四综合楼）',[.70,.42]],['square','杏坛广场',[.50,.66]],['gate','校车站附近',[.20,.78]]]
  const panel=document.createElement('div')
  panel.className='localPicker'
  panel.innerHTML='<div class="localPickerMap" aria-label="四川大学锦江学院局部位置选择">'+
    '<span class="localRoad roadA"></span><span class="localRoad roadB"></span>'+
    '<span class="localBuilding b1">一食堂</span><span class="localBuilding b2">后街</span>'+
    '<span class="localBuilding b3">综合楼</span><span class="localBuilding b4">杏坛广场</span>'+
    zones.map(([id,label])=>'<button type="button" data-zone="'+id+'">'+label+'</button>').join('')+'</div><small>选择最接近的区域，详细位置请在说明中填写。点位仅用于校园内展示。</small>'
  host.replaceChildren(panel)
  const buttons=[...panel.querySelectorAll('[data-zone]')]
  const mark=button=>buttons.forEach(x=>x.classList.toggle('selected',x===button))
  buttons.forEach(button=>button.addEventListener('click',()=>{
    const zone=zones.find(x=>x[0]===button.dataset.zone)
    mark(button);onPick?.(zone[2]);onSelect?.([zone[0]])
  }))
  return {destroy(){panel.remove()},update(points,focus){
    const point=points?.find(x=>x.id===focus)?.position
    if(!validPoint(point))return
    const nearest=zones.reduce((a,b)=>Math.hypot(a[2][0]-point[0],a[2][1]-point[1])<Math.hypot(b[2][0]-point[0],b[2][1]-point[1])?a:b)
    const button=panel.querySelector('[data-zone="'+nearest[0]+'"]')
    if(button)mark(button)
  }}
}
