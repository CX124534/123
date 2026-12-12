const dateUtil = require('../../utils/date')
const stat = require('../../utils/stat')
const store = require('../../utils/store')

const RANGES = ['本周', '本月', '近 30 天']

function buildRange(idx) {
  const end = dateUtil.todayStr()
  if (idx === 0) return { start: dateUtil.weekStart(end), end: end }
  if (idx === 1) return { start: dateUtil.monthStart(end), end: end }
  return { start: dateUtil.addDays(end, -29), end: end }
}

Page({
  data: {
    ranges: RANGES,
    rangeIndex: 0,
    loading: true,
    source: '',
    totalHours: '0.0',
    avgPerDay: '0',
    activeDays: 0,
    streak: 0,
    recordCount: 0,
    maxDayText: '—',
    lineData: null,
    pieData: null,
    subjects: [],
    forecast: { text: '数据不足', sub: '', trend: 'flat', trendText: '→ 平稳' }
  },

  onLoad() {
    this.load()
  },

  onShow() {
    if (this._loadedOnce) this.load()
    this._loadedOnce = true
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  switchRange(e) {
    const idx = Number(e.currentTarget.dataset.index)
    if (idx === this.data.rangeIndex) return
    this.setData({ rangeIndex: idx })
    this.load()
  },

  /**
   * 取数策略：
   *   cloud 模式下先调云函数（服务端聚合，回包小）；
   *   local 模式或云函数不可用时，用本地存储的明细自行计算（同一套算法）。
   */
  async load() {
    const { start, end } = buildRange(this.data.rangeIndex)
    this.setData({ loading: true })

    let result = null
    let source = store.mode()

    if (source === 'cloud') {
      try {
        const res = await wx.cloud.callFunction({
          name: 'checkinStats',
          data: { action: 'personal', start: start, end: end }
        })
        if (res.result && res.result.ok) result = res.result.data
        else throw new Error((res.result && res.result.msg) || 'cloud failed')
      } catch (e) {
        console.warn('[stats] 云函数不可用，改用本地计算', e)
        source = 'local'
      }
    }

    if (!result) {
      try {
        const rows = await store.listMine({ start: start, end: end })
        result = stat.summarize(rows, start, end)
      } catch (err) {
        console.error('[stats] 本地计算失败', err)
        this.setData({ loading: false })
        wx.showToast({ title: '数据读取失败', icon: 'none' })
        return
      }
    }
    this.render(result, source)
  },

  render(r, source) {
    const totalHours = (r.totalMinutes / 60).toFixed(1)
    const maxDayText = r.maxDay && r.maxDay.minutes
      ? dateUtil.shortLabel(r.maxDay.date) + '（' + r.maxDay.minutes + ' 分钟）'
      : '—'

    const lineData = {
      labels: r.trend.labels,
      series: [
        { name: '每日时长', values: r.trend.values, color: '#2F6FED', area: true },
        { name: '7 日移动平均', values: r.trend.ma7, color: '#F59E0B', dash: true, area: false }
      ]
    }

    const pieData = {
      items: r.subjects.map(s => ({ name: s.name, value: s.minutes, color: s.color })),
      centerTitle: '总分钟',
      centerValue: String(r.totalMinutes)
    }

    const f = r.forecast
    const trendText = f.direction === 'up' ? '↗ 上升' : (f.direction === 'down' ? '↘ 下降' : '→ 平稳')
    const forecast = {
      text: (f.nextWeekMinutes / 60).toFixed(1) + ' 小时',
      sub: f.basis + '；近 14 天日均变化 ' + (f.slope > 0 ? '+' : '') + f.slope + ' 分钟/天',
      trend: f.direction,
      trendText: trendText
    }

    this.setData({
      loading: false,
      source: source,
      totalHours: totalHours,
      avgPerDay: String(r.avgPerDay),
      activeDays: r.activeDays,
      streak: r.streak,
      recordCount: r.recordCount,
      maxDayText: maxDayText,
      lineData: lineData,
      pieData: pieData,
      subjects: r.subjects.slice(0, 6),
      forecast: forecast
    })
  }
})
