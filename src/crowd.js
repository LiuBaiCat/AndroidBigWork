let signals=[]
export const crowdSignals=()=>signals
export const crowdFor=dish=>signals.filter(s=>s.dish===dish&&s.expires>Date.now())
export async function refreshCrowd(request,origin){
 if(!origin)return signals
 try{const next=await request(origin+'/api/signals');if(Array.isArray(next))signals=next.filter(s=>typeof s.dish==='string'&&['queue','soldout','stall-open','stall-closed'].includes(s.kind)&&Number(s.expires)>Date.now())}catch{}
 return signals
}
