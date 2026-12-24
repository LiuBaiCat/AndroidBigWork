import {campuses} from './campus-data.js'

// 以校园局部图的相对位置布置建筑。楼栋共用后街入口，店铺分界待确认。
export function district(btn){
 const hall=campuses.filter(p=>p.map==='canteen').length
 const street=campuses.length-hall

 const row=(x,w,names)=>names.map((n,i)=>{
   const y=45+i*30
   return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="18" rx="5" fill="#cbdcd2"/><rect x="'+x+'" y="'+(y-2)+'" width="'+w+'" height="18" rx="5" fill="#fffef9"/><text x="'+(x+w/2)+'" y="'+(y+10)+'">'+n+'</text>'
 }).join('')
 const gate=(type,cls,label)=>btn('plan:'+type,label,'building '+cls)
 return '<div class="district scenic"><svg viewBox="0 0 360 238" aria-hidden="true">'+
 '<rect width="360" height="238" fill="#e3efdf"/><path d="M0 32H330V238M104 0V177Q104 209 146 233M211 32V238M0 69H330M0 129H104M211 129H330M0 188H104M211 188H330" stroke="#fffdf5" stroke-width="10" fill="none"/>'+
 row(12,78,['十一 A 公寓','十号公寓','九号公寓','八号公寓','七号公寓'])+row(223,66,['六号公寓','五号公寓','四号公寓','三号公寓','二号公寓','一号公寓'])+
 row(118,80,['第六综合楼'])+
 '<text x="46" y="20">医务室</text><text x="157" y="20">第五综合楼</text><rect x="123" y="150" width="72" height="52" rx="8" fill="#f7ecd5"/><text x="159" y="179">杏坛广场</text><text x="50" y="215">校车站</text><text x="238" y="226">第一综合楼</text>'+
 Array.from({length:22},(_,i)=>'<circle cx="'+[95,217,115,201][i%4]+'" cy="'+(i%4<2?49+Math.floor(i/4)*30:149+Math.floor(i/4)*13)+'" r="4" fill="'+(i%3?'#94c69a':'#77ae83')+'"/>').join('')+
 '</svg>'+gate('canteen','dining','<b>一食堂</b><span>一楼 · '+hall+' 家</span>')+gate('backstreet','four','四综合楼')+gate('backstreet','three','三综合楼')+gate('backstreet','two','二综合楼')+
 '</div><div class="districtLinks">'+gate('canteen','overviewHall','<b>一食堂</b><small>'+hall+' 家窗口</small><i>›</i>')+gate('backstreet','overviewStreet','<b>后街</b><small>'+street+' 家店铺</small><i>›</i>')+'</div>'
}
