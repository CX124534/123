const dateUtil = require('../../utils/date')
const stat = require('../../utils/stat')
const csvUtil = require('../../utils/csv')
const store = require('../../utils/store')

const RANGE_OPTIONS = [
  { label: '近 7 天', days: 7 },
  { label: '近 30 天', days: 30 },
  { label: '近 90 天', days: 90 }
]

Page({
  data: {
    ranges: RANGE_OPTIONS,
    rangeIndex: 1,
    groups: [],
    totalMinutes: 0,
    totalHours: '0.0',
    totalCount: 0,
    loading: false,
    loaded: false
  },

  onLoad() {
    this.loadAll()
  },

  onShow() {
    if (this.data.loaded) this.loadAll()
  },

  onPullDownRefresh() {
    this.loadAll().then(() => wx.stopPullDownRefresh())
  },

  switchRange(e) {
    const idx = Number(e.currentTarget.dataset.index)
    if (idx === this.data.rangeIndex) return
    this.setData({ rangeIndex: idx })
    this.loadAll()
  },

  async loadAll() {
    if (this.data.loading) return
    this.setData({ loading: true })
    const end = dateUtil.todayStr()
    const days = RANGE_OPTIONS[this.data.rangeIndex].days
    const start = dateUtil.addDays(end, -(days - 1))
    try {
      const raw = await store.listMine({ start: start, end: end })
      const rows = stat.normalize(raw) // 去重 + 异常值过滤

      const map = {}
      rows.forEach(r => {
        if (!map[r.date]) map[r.date] = { date: r.date, total: 0, items: [] }
        map[r.date].total += r.minutes
        map[r.date].items.push({
          _id: r._id,
          subject: r.subject,
          minutes: r.minutes,
          note: r.note,
          color: stat.colorOf(r.subject)
        })
      })
      const groups = Object.keys(map)
        .sort((a, b) => (a < b ? 1 : -1))
        .map(d => {
          const g = map[d]
          g.items.sort((x, y) => y.minutes - x.minutes)
          g.label = dateUtil.labelCN(d)
          return g
        })

      const totalMinutes = rows.reduce((a, b) => a + b.minutes, 0)
      this.setData({
        groups: groups,
        totalMinutes: totalMinutes,
        totalHours: (totalMinutes / 60).toFixed(1),
        totalCount: rows.length,
        loaded: true,
        loading: false
      })
    } catch (e) {
      console.error('[records] 读取失败', e)
      this.setData({ loading: false, loaded: true })
      wx.showToast({ title: '读取失败：' + (e.message || ''), icon: 'none' })
    }
  },

  deleteItem(e) {
    const id = e.currentTarget.dataset.id
    const subject = e.currentTarget.dataset.subject
    wx.showModal({
      title: '删除记录',
      content: '确定删除「' + subject + '」的这条打卡吗？',
      confirmColor: '#EF4444',
      success: async r => {
        if (!r.confirm) return
        try {
          await store.remove(id)
          wx.showToast({ title: '已删除', icon: 'none' })
          this.loadAll()
        } catch (err) {
          console.error('[records] 删除失败', err)
          wx.showToast({ title: '删除失败', icon: 'none' })
        }
      }
    })
  },

  /** 导出当前区间的全部记录 */
  async exportCsv() {
    const end = dateUtil.todayStr()
    const days = RANGE_OPTIONS[this.data.rangeIndex].days
    const start = dateUtil.addDays(end, -(days - 1))
    wx.showLoading({ title: '生成中', mask: true })
    try {
      const raw = await store.listMine({ start: start, end: end })
      const rows = stat.normalize(raw).sort((a, b) => (a.date < b.date ? 1 : -1))
      if (!rows.length) {
        wx.hideLoading()
        wx.showToast({ title: '该区间暂无记录', icon: 'none' })
        return
      }
      const content = csvUtil.rowsToCsv(rows)
      const name = 'study-checkin-' + start + '_' + end + '.csv'
      const res = await csvUtil.exportCsv(name, content)
      wx.hideLoading()
      if (res === 'share') wx.showToast({ title: '已发送文件', icon: 'none' })
      else if (res === 'copy') wx.showToast({ title: '已复制到剪贴板', icon: 'none' })
    } catch (e) {
      wx.hideLoading()
      console.error('[records] 导出失败', e)
      wx.showToast({ title: '导出失败', icon: 'none' })
    }
  }
})
