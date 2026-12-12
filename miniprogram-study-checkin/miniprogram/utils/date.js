/** 日期工具：全部以本地时区的 'YYYY-MM-DD' 字符串为键，避免时区偏移 */

function pad2(n) {
  return n < 10 ? '0' + n : '' + n
}

/** Date -> 'YYYY-MM-DD' */
function fmtDate(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}

/** 'YYYY-MM-DD' -> Date（本地零点） */
function parseDate(s) {
  const p = String(s).split('-')
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]))
}

function todayStr() {
  return fmtDate(new Date())
}

/** 在日期串上加减天数，返回日期串 */
function addDays(s, n) {
  const d = parseDate(s)
  d.setDate(d.getDate() + n)
  return fmtDate(d)
}

/** 两个日期串相差的天数（b - a） */
function diffDays(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000)
}

/** 以 end 结尾、长度为 days 的连续日期数组（升序） */
function rangeDates(end, days) {
  const out = []
  for (let i = days - 1; i >= 0; i--) out.push(addDays(end, -i))
  return out
}

/** 本周一 */
function weekStart(s) {
  const d = parseDate(s)
  const w = d.getDay() === 0 ? 7 : d.getDay() // 1..7
  return addDays(s, -(w - 1))
}

/** 本月一号 */
function monthStart(s) {
  const d = parseDate(s)
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-01'
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function weekdayCN(s) {
  return WEEK[parseDate(s).getDay()]
}

/** 列表用友好标签：今天 / 昨天 / M月D日 周X */
function labelCN(s) {
  const t = todayStr()
  if (s === t) return '今天'
  if (s === addDays(t, -1)) return '昨天'
  const d = parseDate(s)
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + weekdayCN(s)
}

/** 短标签，用于图表横轴：M/D */
function shortLabel(s) {
  const d = parseDate(s)
  return (d.getMonth() + 1) + '/' + d.getDate()
}

module.exports = {
  pad2,
  fmtDate,
  parseDate,
  todayStr,
  addDays,
  diffDays,
  rangeDates,
  weekStart,
  monthStart,
  weekdayCN,
  labelCN,
  shortLabel
}
