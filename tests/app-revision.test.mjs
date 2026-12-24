import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const app=readFileSync('src/app.js','utf8')
const photos=readFileSync('src/photos.js','utf8')
const community=readFileSync('spring-backend/src/main/java/cn/scujj/Community.java','utf8')
const manage=readFileSync('src/manage.js','utf8')
const schema=readFileSync('spring-backend/src/main/resources/schema.sql','utf8')

test('动态交互使用独立帖子点赞和评论动作',()=>{
  assert.match(app,/case 'postLike'/)
  assert.match(app,/case 'postComment'/)
  assert.match(app,/case 'postCommentSubmit'/)
  assert.match(photos,/postLike:/)
  assert.match(photos,/postComment:/)
})
test('动态后端按帖子保存点赞和评论并校验登录与长度',()=>{
  assert.match(community,/post_likes/)
  assert.match(community,/post_comments/)
  assert.match(community,/评论请填写 1 到 500 个字/)
  assert.match(schema,/PRIMARY KEY\(post_id,uid\)/)
})
test('饭搭子前端只展示服务端自动推荐',()=>{
  assert.match(app,/api\/rooms\/.*recommendations/)
  assert.match(app,/临时推荐/)
  assert.match(app,/prefsReady:false/)
  assert.doesNotMatch(app,/查看全部符合条件的菜和转盘/)
  assert.doesNotMatch(app,/roomVoteActions|roomDecisionCard|roomSwap|roomCandidate|roomSelectedPlan/)
  assert.match(app,/roomRecommendationList/)
  assert.match(app,/系统整理了 \$\{Math\.min\(matches\.length,3\)\} 家推荐/)
})
test('我的页面保留常用服务、记录与角色入口',()=>{
  for(const label of ['常用服务','收藏与食评','服务与许可','审核工作台'])assert.match(app,new RegExp(label))
  for(const entry of ['提醒中心','口味画像','年度用餐报告','拍照录菜单','上传照片','收藏店铺','我的收藏','最近吃过','我的食评','开源许可'])assert.ok(app.includes(entry),entry)
  for(const entry of ['商家中心','审核中心','约饭举报'])assert.ok(manage.includes(entry),entry)
})
