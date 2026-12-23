import {campus,validPoint} from './map.js'
import {origin,request} from './photos.js'
import {position} from './directory.js'
import {auth} from './auth.js'

export function venueForm({el,heading,html,sheet,dialog,say,back}){
  let picker,saving=false
  function stop(){picker?.destroy();picker=null}
  function show(p){
    const moving=p?.kind==='流动摊位'
    const key='venueDraft.'+(auth.user?auth.user.id+'.':'')+(p?.id||'new')
    const title=!p?'添加商家':moving?'更新摊位位置':'位置纠错'
    const field=(name,label,placeholder='',max=24,attrs='')=>`<label>${label}<input name="${name}" maxlength="${max}" placeholder="${placeholder}" ${attrs}></label>`
    const kinds=['校内店铺','食堂窗口','校外商家','流动摊位']
    const pair=(a,b)=>'<div class="pair">'+a+b+'</div>'
    sheet(heading(title)+`<form id="venueForm"><fieldset>
    ${p?`<p>${html(p.name)} · ${html(p.location)}</p>${p.hall?'<small>食堂入口坐标由同栋楼的窗口共用。</small>':''}
    ${field('reason',moving?'摊位附近的地标':'纠错说明','例如，入口在大楼北侧',80,'required')}`:
    `<label>商家类型<select name="kind">${kinds.map(k=>'<option>'+k+'</option>').join('')}</select></label>
    ${field('name','商家或窗口名称','例如，陈记小面',24,'required')}
    <div id="hallInfo">${field('hall','食堂名称','请填写食堂全名')}${pair(field('floor','楼层','1',2,'type="number" min="1" max="10"'),field('number','窗口号','06',8))}</div>
    <div id="address">${field('location','位置说明','例如，校门外向东 50 米',48)}</div>
    ${pair(field('dish','招牌菜（选填）'),field('price','菜价（元）','',6,'type="number" min=".01" max="999" step=".01"'))}
    ${pair(field('start','营业时间（选填）','',5,'type="time"'),field('end','结束时间','',5,'type="time"'))}
    ${field('mins','从校园中心步行（分钟，选填）','',3,'type="number" min="1" max="120"')}`}
    <h4>商家位置</h4><div id="pickHost"></div><small id="pickTip"></small>
    ${pair(field('x','横向位置','0.0–1.0',12,'inputmode="decimal"'),field('y','纵向位置','0.0–1.0',12,'inputmode="decimal"'))}
    <label>投稿身份<select name="source"><option value="student">用户</option><option value="merchant">商家</option></select></label>
    <p>${origin?'身份为自述，人工审核通过后公开。流动摊位位置自上报起 30 分钟有效。':'未连接共建服务，可以先保存本机草稿。'}</p>
    <small role="alert" id="venueError"></small>
    <div class="sendBar"><button class="primary" type="submit">${origin?'提交审核':'保存草稿'}</button></div>
    </fieldset></form>`)
    const form=el('#venueForm'),fields=form.elements,tip=el('#pickTip')
    const restore=()=>{
      try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}
    }
    const stored=restore()
    for(const [name,value] of Object.entries(stored)){
      const input=fields.namedItem(name)
      if(input)input.value=value
    }
    const message=text=>{el('#venueError').textContent=text}
    function remember(){
      try{localStorage.setItem(key,JSON.stringify(Object.fromEntries(new FormData(form))));return true}
      catch{message('本机存储不可用，请保留当前页面。');return false}
    }
    function update(){
      if(p)return
      const hall=fields.kind.value==='食堂窗口'
      el('#hallInfo').hidden=!hall;el('#address').hidden=hall
      for(const name of ['hall','floor','number'])fields[name].required=hall
      fields.location.required=!hall
      fields.price.required=!!fields.dish.value
      fields.dish.required=!!fields.price.value
      fields.start.required=!!fields.end.value;fields.end.required=!!fields.start.value
    }
    update()
    form.oninput=()=>{update();message('');remember()}
    function manual(){tip.textContent='请选择校园局部区域，并补充入口、楼栋或摊位附近地标。'}
    const coordinate=name=>{const text=fields[name].value.trim();return text?Number(text):NaN}
    const value=()=>[coordinate('x'),coordinate('y')]
    tip.textContent='点击校园局部示意选择区域，或在下方填写相对位置。'
    picker=campus(el('#pickHost'),origin,{onFail:manual,onPick:point=>{
      if(!Array.isArray(point))return
      fields.x.value=point[0].toFixed(4);fields.y.value=point[1].toFixed(4)
      tip.textContent=validPoint(point)?'已选择校园区域，可重新点选。':'请选择有效的校园区域。'
      remember()
    }})
    const current=p&&!p.demo?position(p):null
    if(!validPoint(value())&&validPoint(current)){
      fields.x.value=current[0].toFixed(4);fields.y.value=current[1].toFixed(4)
    }
    const initial=validPoint(value())?value():null
    if(initial)picker.update([{id:'pin',position:initial,label:'参考位置'}],'pin')
    form.onsubmit=async e=>{
      e.preventDefault()
      if(saving)return
      if(!origin){if(remember()){back();say('草稿已保存到本机')}return}
      if(!validPoint(value()))return message('请选择校园区域或填写 0 到 1 之间的相对位置。')
      const data=Object.fromEntries(new FormData(form))
      for(const name of ['floor','price','mins'])data[name]=data[name]?Number(data[name]):null
      data.campusPoint=value()
      if(p){data.target=p.id;data.revision=p.revision??0}
      remember();saving=true;el('#venueForm fieldset').disabled=true;message('正在提交…')
      try{
        await request(origin+'/api/venues',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
        try{localStorage.removeItem(key)}catch{}
        saving=false;back();say('已提交，审核通过后展示')
      }catch(err){
        saving=false;el('#venueForm fieldset').disabled=false
        if(!auth.signedIn)return say('请重新登录，草稿已保留')
        message(/[\u4e00-\u9fff]/.test(err.message)?err.message:'暂时无法提交，内容已保留，请重试。')
      }
    }
  }
  return {show,stop,busy:()=>saving}
}
