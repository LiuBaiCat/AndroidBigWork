import {test} from 'node:test'
import assert from 'node:assert/strict'
import {recommendationSet,nextRecommendationIndex,normalizeDailyPrefs,rankByDailyMood,rankRoomRecommendations} from '../src/home-recommendation.js'

test('首页推荐最多固定三张，去掉重复项并保留现有筛选顺序',()=>{
  const rows=Array.from({length:7},(_,i)=>({id:'d'+i,taste:i%2?'清淡':'咸香'}))
  assert.deepEqual(recommendationSet([...rows,rows[0]]).map(x=>x.id),['d0','d1','d2'])
  assert.deepEqual(recommendationSet(rows,2).map(x=>x.id),['d0','d1'])
  assert.deepEqual(recommendationSet(rows,0),[])
  assert.deepEqual(recommendationSet(null),[])
})

test('三张卡切换只在当前有限集合内循环',()=>{
  assert.equal(nextRecommendationIndex(0,3),1)
  assert.equal(nextRecommendationIndex(2,3),0)
  assert.equal(nextRecommendationIndex(0,1),0)
  assert.equal(nextRecommendationIndex(0,0),0)
})

test('当天心情仅软调整推荐顺序，不扩展或删除符合条件的菜',()=>{
  const rows=[{id:'a',taste:'咸香'},{id:'b',taste:'清淡'},{id:'c',taste:'香辣'}]
  assert.deepEqual(rankByDailyMood(rows,'想清爽点').map(x=>x.id),['b','a','c'])
  assert.deepEqual(rankByDailyMood(rows,'平常').map(x=>x.id),['a','b','c'])
  assert.equal(recommendationSet(rankByDailyMood(rows,'想来点辣的')).length,3)
})

test('生理期选项只接受布尔值且不会改变完整筛选字段',()=>{
  const now=Date.now(),dayKey=new Date(now).toLocaleDateString('en-CA')
  const prefs=normalizeDailyPrefs({dayKey,mood:'想清爽点',period:true,taste:'不限',budget:10,avoid:['鸡蛋']},now)
  assert.deepEqual(prefs,{mood:'想清爽点',period:true,taste:'不限',dayKey})
  const expired=normalizeDailyPrefs({dayKey:'2000-01-01',mood:'想来点辣的',period:true,taste:'香辣'},now)
  assert.deepEqual(expired,{mood:'平常',period:false,taste:'不限',dayKey:''})
  assert.equal(normalizeDailyPrefs({period:'true'}).period,false)
  assert.equal(normalizeDailyPrefs({mood:'未知',taste:'未知'}).mood,'平常')
  assert.equal(normalizeDailyPrefs({mood:'未知',taste:'未知'}).taste,'不限')
})

test('饭搭子只保留全员有菜的最多三处，并优先全员排序较高的地点',()=>{
  const rows=Array.from({length:5},(_,i)=>({place:{id:'p'+i},picks:[{dish:{id:'d'+i},rank:i}],open:false,maxMins:8}))
  rows.push({place:{id:'missing'},picks:[{dish:null,rank:0}],open:true,maxMins:2})
  assert.deepEqual(rankRoomRecommendations(rows).map(row=>row.place.id),['p0','p1','p2'])
  const ranked=rankRoomRecommendations([{...rows[0],open:false},{...rows[1],open:true}],3)
  assert.equal(ranked[0].place.id,'p0','个人候选排序优先，营业情况作为并列次序')
})
