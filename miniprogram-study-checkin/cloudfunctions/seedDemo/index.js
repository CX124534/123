/**
 * 云函数 seedDemo：生成演示数据（仅用于课程作业演示）
 * 免费环境云函数超时只有 3 秒，所以一次只生成一小批，可多次调用追加：
 *   第一批：{ users: 3, days: 20 }
 *   继续追加：{ users: 3, days: 20, from: 3, append: true }
 *   { users: 3, days: 20, from: 6, append: true }
 * 参数：
 *   users   本次生成几个用户（1—6）
 *   days    最近多少天（3—30）
 *   from    用户编号偏移（默认 0），保证多次追加的虚拟用户不重号
 *   append  是否保留已有演示数据（默认 false，会先清空 demo=true）
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const COLLECTION = 'checkins'

const SUBJECTS = [
  { name: '数学', w: 3 },
  { name: '英语', w: 3 },
  { name: '专业课', w: 3 },
  { name: '编程', w: 2 },
  { name: '考研/考证', w: 2 },
  { name: '其他', w: 1 }
]
const NAMES = ['小林', '阿泽', 'Momo', '王同学', '李同学', '陈同学', '周同学', '吴同学',
  '郑同学', '孙同学', '赵同学', '钱同学']

function pad2(n) { return n < 10 ? '0' + n : '' + n }
function fmtDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) }
function addDays(s, n) { const p = s.split('-'); const d = new Date(+p[0], +p[1] - 1, +p[2]); d.setDate(d.getDate() + n); return fmtDate(d) }

function pick(list) { return list[Math.floor(Math.random() * list.length)] }
function randInt(a, b) { return Math.floor(Math.random() * (b - a + 1)) + a }
function gauss() { return (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2 }

exports.main = async (event) => {
  const userCount = Math.min(Math.max(Number(event.users) || 3, 1), 6)
  const days = Math.min(Math.max(Number(event.days) || 20, 3), 30)
  const from = Math.max(Number(event.from) || 0, 0)
  const append = !!event.append
  const today = fmtDate(new Date())
  const start = addDays(today, -(days - 1))

  // 非追加模式：先清掉上一次生成的演示数据（幂等）
  if (!append) {
    try {
      await db.collection(COLLECTION).where({ demo: true }).remove()
    } catch (e) {
      console.warn('clean demo data failed', e)
    }
  }

  const weights = []
  SUBJECTS.forEach(s => { for (let i = 0; i < s.w; i++) weights.push(s.name) })

  const docs = []
  for (let u = 0; u < userCount; u++) {
    const idx = from + u
    const openid = 'demo-openid-' + pad2(idx + 1)
    const nickname = NAMES[idx % NAMES.length]
    const diligence = 0.55 + Math.random() * 0.45
    const base = 40 + Math.random() * 90

    for (let d = 0; d < days; d++) {
      const date = addDays(start, d)
      const dow = new Date(date).getDay()
      const weekend = dow === 0 || dow === 6
      if (Math.random() > diligence) continue
      const subCount = randInt(1, weekend ? 2 : 3)
      const used = {}
      for (let k = 0; k < subCount; k++) {
        const subject = pick(weights)
        if (used[subject]) continue
        used[subject] = 1
        let minutes = Math.round(base * (weekend ? 0.7 : 1) + gauss() * 30)
        minutes = Math.max(10, Math.min(240, minutes))
        docs.push({
          _openid: openid,
          date: date,
          subject: subject,
          minutes: minutes,
          note: '',
          nickname: nickname,
          demo: true,
          createdAt: new Date(),
          updatedAt: new Date()
        })
      }
    }
  }

  // 并发写入（每批 40 条），在 3 秒内完成
  let inserted = 0
  for (let i = 0; i < docs.length; i += 40) {
    const batch = docs.slice(i, i + 40)
    await Promise.all(batch.map(doc => db.collection(COLLECTION).add({ data: doc })))
    inserted += batch.length
  }

  return {
    ok: true,
    users: userCount,
    days: days,
    from: from,
    append: append,
    inserted: inserted,
    range: { start: start, end: today }
  }
}
