/* 本地单元验证：不依赖微信环境，直接跑 utils 中的纯函数 */
const path = require('path')
const ROOT = path.join(__dirname, '..', 'miniprogram')
const stat = require(path.join(ROOT, 'utils/stat.js'))
const dateUtil = require(path.join(ROOT, 'utils/date.js'))
const csv = require(path.join(ROOT, 'utils/csv.js'))

let pass = 0
let fail = 0
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name) }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  →  ' + extra : '')) }
}

console.log('\n[1] 去重与异常值过滤')
const raw = [
  { _id: 'a', date: '2026-11-01', subject: '数学', minutes: 60, updatedAt: '2026-11-01T10:00:00Z' },
  { _id: 'b', date: '2026-11-01', subject: '数学', minutes: 90, updatedAt: '2026-11-01T12:00:00Z' }, // 同键，较新
  { _id: 'c', date: '2026-11-01', subject: '英语', minutes: 30, updatedAt: '2026-11-01T09:00:00Z' },
  { _id: 'd', date: '2026-11-02', subject: '数学', minutes: 0, updatedAt: '2026-11-02T09:00:00Z' },   // 非法
  { _id: 'e', date: '2026-11-02', subject: '数学', minutes: 800, updatedAt: '2026-11-02T09:00:00Z' }, // 超上限
  { _id: 'f', date: '2026-11-02', subject: '编程', minutes: '45', updatedAt: '2026-11-02T09:00:00Z' } // 字符串数字
]
const clean = stat.normalize(raw)
ok('同键保留最新一条（90 分钟）', clean.filter(r => r.date === '2026-11-01' && r.subject === '数学')[0].minutes === 90)
ok('记录数 = 3（剔除 0 与 800）', clean.length === 3, 'got ' + clean.length)
ok('字符串时长被转成数字', clean.some(r => r.subject === '编程' && r.minutes === 45))
ok('保留 _id 以便删除', clean.every(r => typeof r._id === 'string'))

console.log('\n[2] 缺失日期补 0')
const daily = stat.buildDaily(clean, '2026-11-01', '2026-11-04')
ok('日历轴长度 = 4', daily.length === 4, daily.map(d => d.date).join(','))
ok('11-03 补 0', daily[2].minutes === 0)
ok('11-01 合计 = 120', daily[0].minutes === 120, String(daily[0].minutes))

console.log('\n[3] 移动平均与斜率')
const ma = stat.movingAverage([10, 20, 30, 40], 3)
ok('前 2 个为 null', ma[0] === null && ma[1] === null)
ok('MA3[2] = 20', ma[2] === 20, String(ma[2]))
ok('MA3[3] = 30', ma[3] === 30, String(ma[3]))
ok('线性上升斜率 ≈ 10', Math.abs(stat.linearSlope([10, 20, 30, 40]) - 10) < 1e-9)
ok('持平斜率为 0', stat.linearSlope([5, 5, 5]) === 0)

console.log('\n[4] 汇总统计')
const s = stat.summarize(raw, '2026-11-01', '2026-11-04')
ok('总时长 165', s.totalMinutes === 165, String(s.totalMinutes))
ok('有效记录 3 条', s.recordCount === 3)
ok('打卡天数 2', s.activeDays === 2)
ok('日均 = 41.3（165/4）', s.avgPerDay === 41.3, String(s.avgPerDay))
ok('单日最高 120', s.maxDay.minutes === 120)
ok('连续天数：末两日为 0 → 0', s.streak === 0, String(s.streak))
ok('科目分布第一为数学 90', s.subjects[0].name === '数学' && s.subjects[0].minutes === 90)
ok('占比合计≈100', Math.abs(s.subjects.reduce((a, b) => a + b.ratio, 0) - 100) < 0.2,
  String(s.subjects.reduce((a, b) => a + b.ratio, 0)))
ok('趋势长度 = 4', s.trend.values.length === 4)
ok('预测非负', s.forecast.nextWeekMinutes >= 0)
ok('趋势方向取值合法', ['up', 'down', 'flat'].indexOf(s.forecast.direction) > -1)

console.log('\n[5] 连续打卡')
const d2 = [
  { date: '2026-11-01', minutes: 30 }, { date: '2026-11-02', minutes: 0 },
  { date: '2026-11-03', minutes: 20 }, { date: '2026-11-04', minutes: 40 }
]
ok('末尾连续 2 天', stat.streakDays(d2) === 2, String(stat.streakDays(d2)))

console.log('\n[6] 日期工具')
ok('本周一为 2026-11-02（周三=11-04）', dateUtil.weekStart('2026-11-04') === '2026-11-02',
  dateUtil.weekStart('2026-11-04'))
ok('跨月加减', dateUtil.addDays('2026-11-01', -1) === '2026-10-31')
ok('rangeDates 升序且长度正确', dateUtil.rangeDates('2026-11-04', 3).join(',') === '2026-11-02,2026-11-03,2026-11-04')

console.log('\n[7] CSV')
const text = csv.rowsToCsv([{ date: '2026-11-01', subject: '数学', minutes: 90, note: '含逗号,和引号"' }])
ok('含表头', text.split('\n')[0].indexOf('日期,科目') === 0)
ok('含小时列', text.indexOf('1.50') > -1)
ok('引号被转义且加引号', text.indexOf('"含逗号,和引号"""') > -1, text.split('\n')[1])

console.log('\n' + (fail === 0 ? '全部通过' : '存在失败') + '：' + pass + ' passed, ' + fail + ' failed')
process.exit(fail ? 1 : 0)
