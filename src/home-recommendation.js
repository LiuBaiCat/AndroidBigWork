export const HOME_RECOMMENDATION_LIMIT = 3

export function recommendationSet(items, limit = HOME_RECOMMENDATION_LIMIT) {
  const rows = Array.isArray(items) ? items : []
  const seen = new Set()
  const out = []
  const cap = Math.max(0, Math.min(HOME_RECOMMENDATION_LIMIT, Math.trunc(Number(limit) || 0)))
  if (!cap) return out
  for (const item of rows) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
    if (out.length >= cap) break
  }
  return out
}

export function nextRecommendationIndex(index, count) {
  const n = Math.max(0, Math.trunc(Number(count) || 0))
  if (!n) return 0
  return (Math.trunc(Number(index) || 0) + 1 + n) % n
}

export function rankByDailyMood(items, mood) {
  const preferred = ({
    '想清爽点': '清淡',
    '想吃点香的': '咸香',
    '想来点辣的': '香辣'
  })[mood]
  if (!preferred || !Array.isArray(items)) return Array.isArray(items) ? [...items] : []
  return items.map((item, index) => ({item,index}))
    .sort((a,b) => Number(b.item?.taste === preferred) - Number(a.item?.taste === preferred) || a.index - b.index)
    .map(row => row.item)
}

export function rankRoomRecommendations(rows, limit = 3) {
  const max = Math.max(1, Math.min(3, Math.trunc(Number(limit) || 3)))
  return (Array.isArray(rows) ? rows : [])
    .filter(row => row && Array.isArray(row.picks) && row.picks.length > 0 && row.picks.every(pick => pick?.dish))
    .map((row, index) => ({
      ...row,
      _order: index,
      _score: row.picks.reduce((sum,pick) => sum + (Number.isFinite(Number(pick.rank)) ? Number(pick.rank) : 999), 0),
      _open: row.open === true,
      _walk: Number(row.maxMins) || 999
    }))
    .sort((a,b) => a._score-b._score || Number(b._open)-Number(a._open) || a._walk-b._walk || a._order-b._order)
    .slice(0,max)
    .map(({_order,_score,_open,_walk,...row}) => row)
}

export function localDayKey(now = Date.now()) {
  const date = new Date(now)
  return [date.getFullYear(), date.getMonth()+1, date.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
}

export function normalizeDailyPrefs(value, now = Date.now()) {
  const row = value && typeof value === 'object' ? value : {}
  const dayKey = localDayKey(now)
  const fresh = row.dayKey === dayKey || row.dayKey === new Date(now).toLocaleDateString('en-CA')
  return {
    mood: fresh && ['平常','想清爽点','想吃点香的','想来点辣的'].includes(row.mood) ? row.mood : '平常',
    period: fresh && row.period === true,
    taste: fresh && ['不限','咸香','清淡','香辣'].includes(row.taste) ? row.taste : '不限',
    dayKey: fresh ? dayKey : ''
  }
}
