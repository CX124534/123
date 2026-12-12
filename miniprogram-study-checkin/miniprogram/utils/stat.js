/**
 * 数据处理与统计（纯函数，与云函数 checkinStats 中的逻辑保持一致）
 *
 * 处理链路：去重 -> 异常值过滤 -> 缺失日期补 0 -> 描述性统计 -> 移动平均预测
 * 之所以做成纯函数，是为了能在页面兜底计算、也便于单独测试。
 */
const dateUtil = require('./date')
const config = require('../config/index')

const COLOR_MAP = {}
config.subjects.forEach(s => { COLOR_MAP[s.name] = s.color })

function colorOf(name) {
  return COLOR_MAP[name] || '#94A3B8'
}

/**
 * 1) 去重：同一 (owner, date, subject) 只保留 updatedAt 最新的一条
 * 2) 异常值：minutes 非数字 / <=0 / >minuteMax 一律丢弃
 */
function normalize(rows) {
  const latest = {}
  ;(rows || []).forEach(r => {
    const minutes = Number(r.minutes)
    if (!r.date || !r.subject) return
    if (!isFinite(minutes) || minutes <= 0 || minutes > config.minutesMax) return
    const key = (r.owner || 'me') + '|' + r.date + '|' + r.subject
    const t = r.updatedAt ? new Date(r.updatedAt).getTime() : (r.createdAt ? new Date(r.createdAt).getTime() : 0)
    if (!latest[key] || t >= latest[key]._t) {
      latest[key] = {
        _id: r._id,
        owner: r.owner || 'me',
        date: r.date,
        subject: r.subject,
        minutes: minutes,
        note: r.note || '',
        _t: t
      }
    }
  })
  return Object.keys(latest).map(k => latest[k]).sort((a, b) => a.date < b.date ? -1 : 1)
}

/** 按天汇总，缺失日期补 0（缺失值处理） */
function buildDaily(rows, startDate, endDate) {
  const days = dateUtil.diffDays(startDate, endDate) + 1
  const map = {}
  rows.forEach(r => {
    if (!map[r.date]) map[r.date] = { date: r.date, minutes: 0, count: 0 }
    map[r.date].minutes += r.minutes
    map[r.date].count += 1
  })
  return dateUtil.rangeDates(endDate, days).map(d => map[d] || { date: d, minutes: 0, count: 0 })
}

/** 简单移动平均：窗口内不足 k 个点时返回 null */
function movingAverage(values, k) {
  return values.map((_, i) => {
    if (i < k - 1) return null
    let s = 0
    for (let j = i - k + 1; j <= i; j++) s += values[j]
    return Math.round((s / k) * 10) / 10
  })
}

/** 最小二乘斜率（每天的变化量），用于判断趋势方向 */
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

/** 连续打卡天数：从 end 往回数，遇到时长为 0 的天停止 */
function streakDays(daily) {
  let n = 0
  for (let i = daily.length - 1; i >= 0; i--) {
    if (daily[i].minutes > 0) n += 1
    else break
  }
  return n
}

/**
 * 完整统计
 * @param {Array} rawRows 原始记录
 * @param {string} startDate 起始日期（含）
 * @param {string} endDate 结束日期（含）
 */
function summarize(rawRows, startDate, endDate) {
  const rows = normalize(rawRows)
  const daily = buildDaily(rows, startDate, endDate)
  const values = daily.map(d => d.minutes)
  const total = values.reduce((a, b) => a + b, 0)
  const activeDays = daily.filter(d => d.minutes > 0).length
  const days = daily.length

  // 科目分布
  const subMap = {}
  rows.forEach(r => {
    if (!subMap[r.subject]) subMap[r.subject] = { name: r.subject, minutes: 0, count: 0 }
    subMap[r.subject].minutes += r.minutes
    subMap[r.subject].count += 1
  })
  const subjects = Object.keys(subMap)
    .map(k => subMap[k])
    .map(s => Object.assign(s, {
      ratio: total > 0 ? Math.round((s.minutes / total) * 1000) / 10 : 0,
      color: colorOf(s.name)
    }))
    .sort((a, b) => b.minutes - a.minutes)

  // 最大值所在的那一天
  let maxDay = { date: endDate, minutes: 0 }
  daily.forEach(d => { if (d.minutes > maxDay.minutes) maxDay = { date: d.date, minutes: d.minutes } })

  // 移动平均与下周预测
  const ma7 = movingAverage(values, Math.min(7, days))
  const last7 = values.slice(-7)
  const ma7Last = last7.length ? last7.reduce((a, b) => a + b, 0) / last7.length : 0
  const slope = linearSlope(values.slice(-14))
  const nextWeek = Math.max(0, Math.round(ma7Last * 7))
  let direction = 'flat'
  if (slope > 1) direction = 'up'
  else if (slope < -1) direction = 'down'

  return {
    range: { start: startDate, end: endDate, days: days },
    totalMinutes: total,
    recordCount: rows.length,
    activeDays: activeDays,
    avgPerDay: days ? Math.round((total / days) * 10) / 10 : 0,
    avgPerActiveDay: activeDays ? Math.round((total / activeDays) * 10) / 10 : 0,
    maxDay: maxDay,
    streak: streakDays(daily),
    subjects: subjects,
    daily: daily,
    trend: {
      labels: daily.map(d => dateUtil.shortLabel(d.date)),
      values: values,
      ma7: ma7
    },
    forecast: {
      nextWeekMinutes: nextWeek,
      basis: '最近 7 日均值 × 7',
      slope: Math.round(slope * 10) / 10,
      direction: direction
    }
  }
}

/** 今日概览（打卡页用） */
function todaySummary(rawRows, day) {
  const rows = normalize(rawRows).filter(r => r.date === day)
  const total = rows.reduce((a, b) => a + b.minutes, 0)
  return { total: total, count: rows.length, list: rows }
}

/**
 * 管理端汇总（本地模式使用；云模式由云函数聚合）
 * @param {Array} rawRows 全部用户的原始记录
 */
function adminSummary(rawRows, startDate, endDate) {
  const rows = normalize(rawRows)
  const daily = buildDaily(rows, startDate, endDate)
  const totalMinutes = daily.reduce((a, b) => a + b.minutes, 0)

  const subMap = {}
  rows.forEach(r => {
    if (!subMap[r.subject]) subMap[r.subject] = { name: r.subject, minutes: 0, count: 0 }
    subMap[r.subject].minutes += r.minutes
    subMap[r.subject].count += 1
  })
  const subjects = Object.keys(subMap).map(k => subMap[k]).sort((a, b) => b.minutes - a.minutes)

  const userMap = {}
  rows.forEach(r => {
    const key = r.owner || 'me'
    if (!userMap[key]) userMap[key] = { owner: key, minutes: 0, days: {}, nickname: '' }
    userMap[key].minutes += r.minutes
    userMap[key].days[r.date] = 1
    if (!userMap[key].nickname && r.nickname) userMap[key].nickname = r.nickname
  })
  const users = Object.keys(userMap)
  const top = users.map(k => ({
    ownerTail: String(k).slice(-4),
    nickname: userMap[k].nickname || (String(k) === 'me' ? '我' : ''),
    minutes: userMap[k].minutes,
    days: Object.keys(userMap[k].days).length
  })).sort((a, b) => b.minutes - a.minutes).slice(0, 5)

  return {
    users: users.length,
    totalMinutes: totalMinutes,
    totalCount: rows.length,
    avgPerUser: users.length ? Math.round((totalMinutes / users.length) * 10) / 10 : 0,
    daily: daily.map(d => ({ date: d.date, minutes: d.minutes })),
    subjects: subjects,
    top: top
  }
}

module.exports = {
  normalize,
  buildDaily,
  movingAverage,
  linearSlope,
  streakDays,
  summarize,
  todaySummary,
  adminSummary,
  colorOf
}
