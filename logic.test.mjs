import test from 'node:test'
import assert from 'node:assert/strict'
import {domainOf, colorFor, plan, releaseIds} from './logic.mjs'

const tab = (id, extra = {}) => ({id, windowId: 1, groupId: -1, url: 'https://a.example.com', ...extra})
const groups = [{id: 4, title: 'example.com'}, {id: 5, title: '仕事'}]
const empty = {join: [], ungroup: []}

test('ドメイン抽出と複合サフィックス', () => {
  for (const [url, domain] of [
    ['http://www.Example.com:80/path', 'example.com'],
    ['https://www.shop.example.co.jp', 'example.co.jp'],
    ['https://a.example.com.au', 'example.com.au'],
    ['https://192.168.1.10:3000', '192.168.1.10'],
    ['chrome://settings', null], ['file:///test', null], ['bad', null]
  ]) assert.equal(domainOf(url), domain)
})

test('分割、ピン留め、内部ページを数えない', () => {
  const excluded = [tab(2,{splitViewId: 0}), tab(3,{splitViewId: 12}),
    tab(4,{pinned:true}), tab(5,{url:'chrome://settings'})]
  assert.deepEqual(plan([tab(1), ...excluded], []), empty)
  assert.deepEqual(plan([tab(1), tab(6,{splitViewId:-1}), ...excluded], []).join[0].ids, [1,6])
})

test('最小数と既存グループの再利用', () => {
  const tabs = [tab(1,{groupId:4}),tab(2)]
  assert.deepEqual(plan(tabs,groups,{},3).ungroup,[1])
  assert.deepEqual(plan(tabs,groups).join,[{domain:'example.com',groupId:4,ids:[2]}])
  assert.deepEqual(plan([tab(1)],[]),empty)
})

test('手動タイトルと無関係なドメイン名を尊重する', () => {
  const tabs = [tab(1,{groupId:5}),tab(2,{groupId:6}),tab(3)]
  assert.deepEqual(plan(tabs,[...groups,{id:6,title:'other.net'}]),empty)
})

test('旧ドメインからの離脱と移動', () => {
  const moved = tab(1,{groupId:4,url:'https://other.net'})
  const previous = {1:{groupId:4,domain:'example.com'}}
  assert.deepEqual(plan([moved],groups,previous).ungroup,[1])
  assert.deepEqual(plan([moved,tab(2,{url:moved.url})],groups,previous).join[0].ids,[1,2])
  assert.deepEqual(plan([{...moved,splitViewId:3}],groups,previous),empty)
})

test('解除時も分割ビューと手動グループを保護する', () => {
  assert.deepEqual(releaseIds([tab(1,{groupId:4}),tab(2,{groupId:4,splitViewId:1}),
    tab(3,{groupId:5})],groups),[1])
})

test('色は決定的で複数色を使用する', () => {
  const domains = ['example.com','example.org','example.co.jp']
  const colors = domains.map(colorFor)
  assert.deepEqual(domains.map(colorFor),colors)
  assert.ok(new Set(colors).size > 1)
})

test('操作直前に分割されたタブをグループ化・解除しない', async () => {
  let listener
  const event = {addListener() {}}
  const mutations = []
  let groupId = -1
  globalThis.chrome = {
    windows:{getAll:async()=>[{id:1}]},
    runtime:{onStartup:event,onInstalled:event,onMessage:{addListener(fn){listener=fn}}},
    storage:{local:{get:async defaults=>defaults},session:{get:async()=>({}),set:async()=>{}}},
    tabGroups:{query:async()=>groupId === -1 ? [] : groups},
    tabs:{
      onCreated:event,onUpdated:event,onRemoved:event,
      query:async()=>[tab(1,{groupId}),tab(2,{groupId})],
      get:async id=>tab(id,{groupId,splitViewId:7}),
      group:args=>mutations.push(args),ungroup:ids=>mutations.push(ids)
    }
  }
  await import('./background.mjs')
  const run = mode => new Promise(resolve=>listener({mode},{},resolve))
  assert.equal(await run('group'),true)
  groupId = 4
  assert.equal(await run('release'),true)
  assert.deepEqual(mutations,[])
  delete globalThis.chrome
})
