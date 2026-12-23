import assert from 'node:assert/strict'
export async function register(page){
 await page.locator('#authForm').waitFor()
 await page.locator('[data-act=switchAuth]').click()
 const name='qa_'+crypto.randomUUID().slice(0,8)
 await page.fill('#authForm [name=username]',name)
 await page.fill('#authForm [name=password]',crypto.randomUUID())
 await page.locator('#authForm button[type=submit]').click()
 await page.locator('#authForm').waitFor({state:'detached'})
 return name
}
export async function admin(url){
 const r=await fetch(url+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:process.env.ADMIN_USERNAME,password:process.env.ADMIN_PASSWORD})})
 assert.equal(r.status,200)
 const headers={Authorization:'Bearer '+(await r.json()).token}
 return async(path='',method='GET')=>{
   const res=await fetch(url+'/api/moderation'+path,{method,headers})
   assert.equal(res.status,200)
   return res.json()
 }
}
