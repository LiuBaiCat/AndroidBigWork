const key='meal.auth.v2'
let token='',user=null
export const auth={get user(){return user},get signedIn(){return !!user},get token(){return token}}
export const headers=(value={})=>token?{...value,Authorization:'Bearer '+token}:value
export function clearSession(){
  user=null;token=''
  try{localStorage.removeItem(key);sessionStorage.removeItem(key)}catch{}
  dispatchEvent(new Event('meal-logout'))
}
function savedToken(){
  try{
    let value=localStorage.getItem(key)
    if(!value){value=sessionStorage.getItem(key);if(value){localStorage.setItem(key,value);sessionStorage.removeItem(key)}}
    return value
  }catch{return ''}
}
async function account(origin,path,options={}){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000)
  try{
    const r=await fetch(origin+'/api/auth/'+path,{...options,signal:ctrl.signal,credentials:'omit',redirect:'error'})
    const data=await r.json()
    if(!r.ok)throw Object.assign(Error(data.message||'请检查用户名和密码格式'),{status:r.status})
    return data
  }finally{clearTimeout(timer)}
}
export async function verify(origin){
  let saved
  saved=savedToken()
  if(!saved)return false
  try{
    const me=await account(origin,'me',{headers:{Authorization:'Bearer '+saved}})
    if(token||savedToken()!==saved)return false
    token=saved;user=me
    return true
   }catch(err){
    if(savedToken()!==saved)return false
    if(err.status===401||err.status===403){clearSession();return false}
    throw err
  }
}
export async function signIn(origin,mode,username,password){
  const data=await account(origin,mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})})
  if(!data.token)throw Error('账号服务不可用')
  token=data.token;user={id:data.id,username:data.username,moderator:!!data.moderator}
  try{localStorage.setItem(key,token);sessionStorage.removeItem(key)}catch{}
}
export async function signOut(origin){
  const options={method:'POST',headers:headers()}
  clearSession()
  return account(origin,'logout',options)
}
