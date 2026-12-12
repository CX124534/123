/**
 * 云函数 seedDemo：生成演示数据（仅用于课程作业演示，正式使用请删除）
 * 入参：{ users: 12, days: 60 }  —— 生成 12 个虚拟用户近 60 天的打卡
 * 说明：云函数写库可显式指定 _openid，因此可以造出多用户数据供管理端看板演示。
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command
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
  const userCount = Math.min(Math.max(Number(event.users) || 12, 1), 20)
  const days = Math.min(Math.max(Number(event.days) || 60, 7), 120)
  const today = fmtDate(new Date())
  const start = addDays(today, -(days - 1))

  // 幂等：先清掉上一次生成的演示数据
  try {
    await db.collection(COLLECTION).where({ demo: true }).remove()
  } catch (e) {
    console.warn('clean demo data failed', e)
  }

  const weights = []
  SUBJECTS.forEach(s => { for (let i = 0; i < s.w; i++) weights.push(s.name) })

  const tasks = []
  let inserted = 0

  for (let u = 0; u < userCount; u++) {
    const openid = 'demo-openid-' + pad2(u + 1)
    const nickname = NAMES[u % NAMES.length]
    // 每个用户有自己的「努力程度」与「周节奏」，让数据看起来真实
    const diligence = 0.55 + Math.random() * 0.45
    const base = 40 + Math.random() * 90

    for (let d = 0; d < days; d++) {
      const date = addDays(start, d)
      const dow = new Date(date).getDay()
      const weekend = dow === 0 || dow === 6
      // 约 15% 的日子完全没学习（缺失值来源）
      if (Math.random() > diligence) continue
      const subCount = randInt(1, weekend ? 2 : 3)
      const used = {}
      for (let k = 0; k < subCount; k++) {
        const subject = pick(weights)
        if (used[subject]) continue
        used[subject] = 1
        let minutes = Math.round(base * (weekend ? 0.7 : 1) + gauss() * 30)
        minutes = Math.max(10, Math.min(240, minutes))
        tasks.push({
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
        inserted += 1
      }
      // 每 40 条写一批，避免单次请求过大
      if (tasks.length >= 40) {
        await Promise.all(tasks.splice(0).map(doc => db.collection(COLLECTION).add({ data: doc })))
      }
    }
  }
  if (tasks.length) {
    await Promise.all(tasks.map(doc => db.collection(COLLECTION).add({ data: doc })))
  }

  return {
    ok: true,
    users: userCount,
    days: days,
    inserted: inserted,
    range: { start: start, end: today }
  }
}
