/**
 * 演示数据生成（本地模式）
 * 目的：让「看板」在没有真实用户、也没有云开发的情况下依然有可展示的多用户聚合效果。
 * 生成的数据带 demo:true 与 owner:'demo-xx' 标记，可一键清除。
 */
const config = require('../config/index')

const NAMES = ['小林', '阿泽', 'Momo', '王同学', '李同学', '陈同学', '周同学', '吴同学',
  '郑同学', '孙同学', '赵同学', '钱同学']

function pad2(n) { return n < 10 ? '0' + n : '' + n }
function fmtDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) }
function addDays(s, n) {
  const p = s.split('-')
  const d = new Date(+p[0], +p[1] - 1, +p[2])
  d.setDate(d.getDate() + n)
  return fmtDate(d)
}
function randInt(a, b) { return Math.floor(Math.random() * (b - a + 1)) + a }
function gauss() { return (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2 }

/**
 * @param {object} store 数据层实例（提供 upsert）
 * @param {number} users 虚拟用户数
 * @param {number} days  天数
 */
async function seedLocal(store, users, days) {
  const userCount = Math.min(Math.max(Number(users) || 12, 1), 20)
  const dayCount = Math.min(Math.max(Number(days) || 60, 7), 120)
  const today = fmtDate(new Date())
  const start = addDays(today, -(dayCount - 1))

  const subjects = config.subjects.map(s => s.name)
  const weights = []
  subjects.forEach((name, i) => {
    const w = i < 3 ? 3 : (i < 5 ? 2 : 1) // 前几个科目出现得更频繁
    for (let k = 0; k < w; k++) weights.push(name)
  })
  const pick = list => list[Math.floor(Math.random() * list.length)]

  let inserted = 0
  for (let u = 0; u < userCount; u++) {
    const owner = 'demo-' + pad2(u + 1)
    const nickname = NAMES[u % NAMES.length]
    const diligence = 0.55 + Math.random() * 0.45   // 每个人不同的努力程度
    const base = 40 + Math.random() * 90            // 每个人的基准时长

    for (let d = 0; d < dayCount; d++) {
      const date = addDays(start, d)
      const dow = new Date(date).getDay()
      const weekend = dow === 0 || dow === 6
      if (Math.random() > diligence) continue       // 约 15%~45% 的日子没学习（缺失来源）

      const used = {}
      const count = randInt(1, weekend ? 2 : 3)
      for (let k = 0; k < count; k++) {
        const subject = pick(weights)
        if (used[subject]) continue
        used[subject] = 1
        let minutes = Math.round(base * (weekend ? 0.7 : 1) + gauss() * 30)
        minutes = Math.max(10, Math.min(240, minutes))
        await store.upsert({
          owner: owner,
          date: date,
          subject: subject,
          minutes: minutes,
          note: '',
          nickname: nickname,
          demo: true
        })
        inserted += 1
      }
    }
  }
  return { users: userCount, days: dayCount, inserted: inserted, range: { start: start, end: today } }
}

module.exports = { seedLocal, addDays, fmtDate }
