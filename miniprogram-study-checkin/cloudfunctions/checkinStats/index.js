/**
 * 云函数 checkinStats
 * 职责：服务端预聚合 + 数据清洗，避免小程序端拉取全量明细
 *
 * 入参：
 *   { action: 'personal', start: 'YYYY-MM-DD', end: 'YYYY-MM-DD' }
 *   { action: 'admin',    start, end }
 *   { action: 'whoami' }
 *
 * 出参：{ ok: true, data: {...} } / { code: 403, openid }
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

// 管理员白名单：填入你自己的 openid（先在「看板」页复制）
const ADMIN_OPENIDS = ['oFiUbxmDkjySC1QvswLic4yxtT9k']
const MINUTE_MAX = 720
const COLLECTION = 'checkins'

/* ------------------------------------------------------------- 日期工具 */
function pad2(n) { return n < 10 ? '0' + n : '' + n }
function fmtDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) }
function parseDate(s) { const p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]) }
function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return fmtDate(d) }
function diffDays(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000) }
function rangeDates(end, days) { const o = []; for (let i = days - 1; i >= 0; i--) o.push(addDays(end, -i)); return o }
function shortLabel(s) { const d = parseDate(s); return (d.getMonth() + 1) + '/' + d.getDate() }

/* ------------------------------------------------------------- 数据清洗 */
/** 去重（同 date+subject 取 updatedAt 最新）+ 异常值过滤 */
function normalize(rows) {
  const latest = {}
  ;(rows || []).forEach(r => {
    const minutes = Number(r.minutes)
    if (!r.date || !r.subject) return
    if (!isFinite(minutes) || minutes <= 0 || minutes > MINUTE_MAX) return
    const key = r.date + '|' + r.subject
    const t = r.updatedAt ? new Date(r.updatedAt).getTime() : 0
    if (!latest[key] || t >= latest[key]._t) {
      latest[key] = { date: r.date, subject: r.subject, minutes: minutes, note: r.note || '', _t: t }
    }
  })
  return Object.keys(latest).map(k => latest[k])
}

/** 按天汇总，缺失日期补 0 */
function buildDaily(rows, start, end) {
  const map = {}
  rows.forEach(r => {
    if (!map[r.date]) map[r.date] = { date: r.date, minutes: 0, count: 0 }
    map[r.date].minutes += r.minutes
    map[r.date].count += 1
  })
  return rangeDates(end, diffDays(start, end) + 1).map(d => map[d] || { date: d, minutes: 0, count: 0 })
}

function movingAverage(values, k) {
  return values.map((_, i) => {
    if (i < k - 1) return null
    let s = 0
    for (let j = i - k + 1; j <= i; j++) s += values[j]
    return Math.round((s / k) * 10) / 10
  })
}

function linearSlope(values) {
  const n = values.length
  if (n < 2) return 0
  const mx = (n - 1) / 2
  let my = 0
  values.forEach(v => { my += v })
  my /= n
  let num = 0
  let den = 0
  values.forEach((v, i) => {
    num += (i - mx) * (v - my)
    den += (i - mx) * (i - mx)
  })
  return den === 0 ? 0 : num / den
}

function summarize(rows, start, end) {
  const clean = normalize(rows)
  const daily = buildDaily(clean, start, end)
  const values = daily.map(d => d.minutes)
  const total = values.reduce((a, b) => a + b, 0)
  const activeDays = daily.filter(d => d.minutes > 0).length

  const subMap = {}
  clean.forEach(r => {
    if (!subMap[r.subject]) subMap[r.subject] = { name: r.subject, minutes: 0, count: 0 }
    subMap[r.subject].minutes += r.minutes
    subMap[r.subject].count += 1
  })
  const subjects = Object.keys(subMap).map(k => subMap[k])
    .map(s => Object.assign(s, { ratio: total ? Math.round((s.minutes / total) * 1000) / 10 : 0 }))
    .sort((a, b) => b.minutes - a.minutes)

  let maxDay = { date: end, minutes: 0 }
  daily.forEach(d => { if (d.minutes > maxDay.minutes) maxDay = { date: d.date, minutes: d.minutes } })

  let streak = 0
  for (let i = daily.length - 1; i >= 0; i--) {
    if (daily[i].minutes > 0) streak += 1
    else break
  }

  const ma7 = movingAverage(values, Math.min(7, values.length))
  const last7 = values.slice(-7)
  const ma7Last = last7.length ? last7.reduce((a, b) => a + b, 0) / last7.length : 0
  const slope = linearSlope(values.slice(-14))

  return {
    range: { start: start, end: end, days: daily.length },
    totalMinutes: total,
    recordCount: clean.length,
    activeDays: activeDays,
    avgPerDay: daily.length ? Math.round((total / daily.length) * 10) / 10 : 0,
    avgPerActiveDay: activeDays ? Math.round((total / activeDays) * 10) / 10 : 0,
    maxDay: maxDay,
    streak: streak,
    subjects: subjects,
    daily: daily,
    trend: { labels: daily.map(d => shortLabel(d.date)), values: values, ma7: ma7 },
    forecast: {
      nextWeekMinutes: Math.max(0, Math.round(ma7Last * 7)),
      basis: '最近 7 日均值 × 7',
      slope: Math.round(slope * 10) / 10,
      direction: slope > 1 ? 'up' : (slope < -1 ? 'down' : 'flat')
    }
  }
}

/* ------------------------------------------------------------- 取数 */
async function fetchAll(where, max) {
  const limit = 100
  const rows = []
  let skip = 0
  while (rows.length < max) {
    const res = await db.collection(COLLECTION).where(where).orderBy('date', 'asc')
      .skip(skip).limit(limit).get()
    rows.push.apply(rows, res.data)
    if (res.data.length < limit) break
    skip += limit
  }
  return rows
}

async function personal(openid, start, end) {
  const rows = await fetchAll({ _openid: openid, date: _.gte(start).and(_.lte(end)) }, 1000)
  return { ok: true, data: summarize(rows, start, end) }
}

/** 管理端：用聚合管道在数据库侧完成分组，减少传输量 */
async function adminDashboard(start, end) {
  const match = { date: _.gte(start).and(_.lte(end)) }
  const col = db.collection(COLLECTION)

  // 免费环境云函数只能跑 3 秒，5 个聚合改为并行，减少串行等待
  const [totalRes, dailyRes, subRes, userRes, userCountRes] = await Promise.all([
    col.aggregate()
      .match(match)
      .group({ _id: null, minutes: $.sum('$minutes'), count: $.sum(1) })
      .end(),
    col.aggregate()
      .match(match)
      .group({ _id: '$date', minutes: $.sum('$minutes'), count: $.sum(1) })
      .sort({ _id: 1 })
      .end(),
    col.aggregate()
      .match(match)
      .group({ _id: '$subject', minutes: $.sum('$minutes'), count: $.sum(1) })
      .sort({ minutes: -1 })
      .end(),
    col.aggregate()
      .match(match)
      .group({
        _id: { u: '$_openid', d: '$date' },
        minutes: $.sum('$minutes'),
        nickname: $.first('$nickname')
      })
      .group({
        _id: '$_id.u',
        minutes: $.sum('$minutes'),
        days: $.sum(1),
        nickname: $.first('$nickname')
      })
      .sort({ minutes: -1 })
      .limit(5)
      .end(),
    col.aggregate()
      .match(match)
      .group({ _id: '$_openid' })
      .group({ _id: null, n: $.sum(1) })
      .end()
  ])

  const totalRow = (totalRes.list && totalRes.list[0]) || { minutes: 0, count: 0 }
  const dailyMap = {}
  ;(dailyRes.list || []).forEach(x => { dailyMap[x._id] = x.minutes })
  const daily = rangeDates(end, diffDays(start, end) + 1).map(d => ({ date: d, minutes: dailyMap[d] || 0 }))
  const subjects = (subRes.list || []).map(x => ({ name: x._id, minutes: x.minutes, count: x.count }))

  const users = (userCountRes.list && userCountRes.list[0] && userCountRes.list[0].n) || 0
  const totalMinutes = totalRow.minutes || 0

  return {
    ok: true,
    data: {
      range: { start: start, end: end },
      users: users,
      totalMinutes: totalMinutes,
      totalCount: totalRow.count || 0,
      avgPerUser: users ? Math.round((totalMinutes / users) * 10) / 10 : 0,
      daily: daily,
      subjects: subjects,
      top: (userRes.list || []).map(u => ({
        openidTail: String(u._id).slice(-4),
        nickname: u.nickname || '',
        minutes: u.minutes,
        days: u.days
      }))
    }
  }
}

/* ------------------------------------------------------------- 入口 */
exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  const action = event.action || 'personal'
  const end = event.end || fmtDate(new Date())
  const start = event.start || addDays(end, -6)

  if (action === 'whoami') {
    return { ok: true, openid: OPENID, isAdmin: ADMIN_OPENIDS.indexOf(OPENID) > -1 }
  }

  if (action === 'admin') {
    if (ADMIN_OPENIDS.indexOf(OPENID) === -1) {
      return { code: 403, msg: 'not admin', openid: OPENID }
    }
    try {
      return await adminDashboard(start, end)
    } catch (e) {
      console.error('[checkinStats] admin error', e)
      return { ok: false, msg: String(e && e.message || e) }
    }
  }

  try {
    return await personal(OPENID, start, end)
  } catch (e) {
    console.error('[checkinStats] personal error', e)
    return { ok: false, msg: String(e && e.message || e) }
  }
}
