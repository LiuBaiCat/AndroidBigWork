import qrcode from 'qrcode-generator'

const valid=/^[A-HJ-NP-Z2-9]{6}$/
export const ROOM_MEET_POINTS=Object.freeze(['一食堂门口','二食堂门口','杏坛广场','校车站','图书馆南侧','东门','后街入口'])
export const ROOM_QUICK_MINUTES=Object.freeze([30,60,120,240])
export const ROOM_VOTES=Object.freeze(['想去','都行','不想去'])
export const ROOM_PHRASES=Object.freeze(['我到了','在集合点等你','晚 5 分钟','改到 12:30','今天不去了'])
export const ROOM_MAX_AHEAD=24*60*60*1000

export function cleanRoomCode(value){
  return String(value??'').toUpperCase().replace(/\s+/g,'').replace(/[^A-HJ-NP-Z2-9]/g,'').slice(0,6)
}
export function validRoomCode(value){
  return valid.test(String(value||''))
}
export function roomCodeFromLink(value){
  try{
    const code=cleanRoomCode(new URL(String(value||''),'http://localhost').searchParams.get('room')||'')
    return validRoomCode(code)?code:''
  }catch{return ''}
}
export function roomInviteLink(origin,code){
  return String(origin||'').replace(/\/+$/,'')+'/?room='+encodeURIComponent(code)
}
export function roomQrSvg(link){
  const qr=qrcode(0,'M')
  qr.addData(String(link))
  qr.make()
  return qr.createSvgTag({cellSize:4,margin:3,scalable:true,alt:'饭搭子邀请二维码',title:'扫码加入房间'})
}
export function roomStorageKey(uid){
  return 'meal.room.v1.'+uid
}
export function validRoomMeetPoint(value){
  return ROOM_MEET_POINTS.includes(String(value||''))
}
export function validRoomMeetAt(value,now=Date.now()){
  const at=Number(value)
  return Number.isFinite(at)&&at>now&&at<=now+ROOM_MAX_AHEAD
}
export function roomLocalDateTimeValue(value){
  const date=new Date(Number(value))
  if(!Number.isFinite(date.getTime()))return ''
  const pad=n=>String(n).padStart(2,'0')
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
export function roomMeetAtFromLocal(value){
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value||''))
  if(!match)return 0
  const [year,month,day,hour,minute]=match.slice(1).map(Number)
  const date=new Date(year,month-1,day,hour,minute,0,0)
  if(date.getFullYear()!==year||date.getMonth()!==month-1||date.getDate()!==day||date.getHours()!==hour||date.getMinutes()!==minute)return 0
  return date.getTime()
}
export function roomTimeText(value,now=Date.now()){
  const at=Number(value),target=new Date(at),base=new Date(Number(now))
  if(!Number.isFinite(at)||!Number.isFinite(base.getTime()))return '时间待确认'
  const day=(new Date(target.getFullYear(),target.getMonth(),target.getDate())
    -new Date(base.getFullYear(),base.getMonth(),base.getDate()))/86400000
  const label=day===0?'今天':day===1?'明天':day===-1?'昨天':`${target.getMonth()+1}月${target.getDate()}日`
  const pad=n=>String(n).padStart(2,'0')
  return `${label} ${pad(target.getHours())}:${pad(target.getMinutes())}`
}
export function roomInviteText(room,origin,now=Date.now()){
  const code=room?.code||''
  if(!validRoomCode(code))return ''
  const link=roomInviteLink(origin,code)
  return `约饭邀请：${roomTimeText(room.meetAt,now)}，在${room.meetPoint||'集合点'}集合。\n房间码：${code}\n加入链接：${link}`
}

export function nextRoomDish(options,swapped=[]){
  const used=new Set(Array.isArray(swapped)?swapped:[])
  return (Array.isArray(options)?options:[]).find(item=>item&&!used.has(item.id))||null
}
export function roomVoteSummary(members,place){
  const out={'想去':0,'都行':0,'不想去':0,total:0}
  for(const member of Array.isArray(members)?members:[]){
    const vote=member?.votes?.[place]
    if(vote&&Object.hasOwn(out,vote)&&vote!=='total'){out[vote]++;out.total++}
  }
  return out
}
export function roomDecisionText(room,now=Date.now()){
  const decision=room?.decision
  if(!decision)return ''
  const picks=(Array.isArray(decision.picks)?decision.picks:[]).map(pick=>`${pick.username}：${pick.dishName}`).join('\n')
  return `【饭搭子拍板结果】\n地点：${decision.placeName}\n时间：${roomTimeText(room.meetAt,now)}\n集合点：${room.meetPoint}\n${picks}`
}
export function validRoomContact(type,value){
  const text=String(value??'').trim()
  if(type==='wechat')return /^[A-Za-z0-9_-]{6,20}$/.test(text)
  if(type==='qq')return /^[0-9]{5,12}$/.test(text)
  return false
}