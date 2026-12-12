/* 数据访问层（本地模式）验证：用内存对象模拟 wx.storage，不依赖微信环境 */
const path = require('path')
const ROOT = path.join(__dirname, '..', 'miniprogram')

// ---- 模拟 wx ----
const memory = {}
global.wx = {
  getStorageSync(k) { return memory[k] },
  setStorageSync(k, v) { memory[k] = JSON.parse(JSON.stringify(v)) },
  removeStorageSync(k) { delete memory[k] }
}

const store = require(path.join(ROOT, 'utils/store.js'))
const stat = require(path.join(ROOT, 'utils/stat.js'))

let pass = 0
let fail = 0
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name) }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  →  ' + extra : '')) }
}

;(async function run() {
  console.log('\n[1] 模式与写入')
  ok('默认本地模式', store.mode() === 'local', store.mode())

  await store.upsert({ date: '2026-11-01', subject: '数学', minutes: 60, note: '极限' })
  await store.upsert({ date: '2026-11-01', subject: '英语', minutes: 30 })
  let rows = await store.listMine({ start: '2026-11-01', end: '2026-11-30' })
  ok('写入 2 条', rows.length === 2, String(rows.length))

  console.log('\n[2] 同键覆盖（不产生重复）')
  await store.upsert({ date: '2026-11-01', subject: '数学', minutes: 90, note: '改了' })
  rows = await store.listMine({ start: '2026-11-01', end: '2026-11-30' })
  const math = rows.filter(r => r.subject === '数学')
  ok('仍为 1 条数学记录', math.length === 1, String(math.length))
  ok('时长被覆盖为 90', math[0].minutes === 90, String(math[0].minutes))
  ok('备注被覆盖', math[0].note === '改了', math[0].note)

  console.log('\n[3] 区间过滤与 owner')
  const onlyOne = await store.listMine({ start: '2026-11-02', end: '2026-11-30' })
  ok('区间外记录被过滤', onlyOne.length === 0, String(onlyOne.length))
  ok('owner 均为 me', rows.every(r => r.owner === 'me'))

  console.log('\n[4] 删除')
  await store.remove(math[0]._id)
  rows = await store.listMine({ start: '2026-11-01', end: '2026-11-30' })
  ok('删除后剩 1 条', rows.length === 1, String(rows.length))

  console.log('\n[5] 演示数据与看板聚合')
  const seeded = await store.seedDemo(5, 20)
  ok('生成成功且条数 > 0', seeded.inserted > 0, String(seeded.inserted))
  ok('演示用户数 = 5', seeded.users === 5)
  const mineAfter = await store.listMine({ start: seeded.range.start, end: seeded.range.end })
  ok('演示数据不影响“我的记录”', mineAfter.every(r => !r.demo))
  const all = await store.listAll({ start: seeded.range.start, end: seeded.range.end })
  const summary = stat.adminSummary(all, seeded.range.start, seeded.range.end)
  ok('看板用户数 >= 5', summary.users >= 5, String(summary.users))
  ok('看板总时长 > 0', summary.totalMinutes > 0)
  ok('Top5 不超过 5 条', summary.top.length <= 5, String(summary.top.length))
  ok('Top5 按时长降序', summary.top.every((u, i) => i === 0 || summary.top[i - 1].minutes >= u.minutes))
  ok('每日序列长度 = 区间天数', summary.daily.length === 20, String(summary.daily.length))

  console.log('\n[6] 清除演示数据')
  await store.clearDemo()
  const after = await store.listAll({ start: '2026-01-01', end: '2030-12-31' })
  ok('演示数据已清空', after.every(r => !r.demo))
  ok('我自己的记录仍在（英语 30 分钟）',
    after.length === 1 && after[0].subject === '英语' && after[0].minutes === 30,
    JSON.stringify(after.map(r => r.subject + r.minutes)))

  console.log('\n' + (fail === 0 ? '全部通过' : '存在失败') + '：' + pass + ' passed, ' + fail + ' failed')
  process.exit(fail ? 1 : 0)
})()
