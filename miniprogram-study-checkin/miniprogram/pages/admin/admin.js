const dateUtil = require('../../utils/date')
const stat = require('../../utils/stat')
const store = require('../../utils/store')

const RANGES = ['近 7 天', '近 14 天', '近 30 天']
const DAYS = [7, 14, 30]

Page({
  data: {
    ranges: RANGES,
    rangeIndex: 0,
    loading: true,
    denied: false,
    openid: '',
    mode: 'local',
    users: 0,
    totalHours: '0.0',
    totalCount: 0,
    avgPerUser: '0',
    lineData: null,
    barData: null,
    top: [],
    subjects: []
  },

  onLoad() {
    this.load()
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

  async load() {
    this.setData({ loading: true, mode: store.mode() })
    const end = dateUtil.todayStr()
    const days = DAYS[this.data.rangeIndex]
    const start = dateUtil.addDays(end, -(days - 1))

    // 本地模式：直接聚合本地存储（可见“我”与演示用户）
    if (store.mode() === 'local') {
      try {
        const rows = await store.listAll({ start: start, end: end })
        this.render(stat.adminSummary(rows, start, end))
      } catch (e) {
        console.error('[admin] 本地聚合失败', e)
        this.setData({ loading: false })
        wx.showToast({ title: '读取失败', icon: 'none' })
      }
      return
    }

    // 云模式：走云函数聚合（含 openid 白名单鉴权）
    try {
      const res = await wx.cloud.callFunction({
        name: 'checkinStats',
        data: { action: 'admin', start: start, end: end }
      })
      const r = res.result || {}
      if (r.code === 403) {
        this.setData({ loading: false, denied: true, openid: r.openid || '' })
        return
      }
      if (!r.ok) throw new Error(r.msg || 'admin failed')
      this.render(r.data)
    } catch (e) {
      console.error('[admin] 读取失败', e)
      this.setData({ loading: false })
      wx.showToast({ title: '看板数据读取失败', icon: 'none' })
    }
  },

  render(d) {
    this.setData({
      loading: false,
      denied: false,
      users: d.users,
      totalHours: (d.totalMinutes / 60).toFixed(1),
      totalCount: d.totalCount,
      avgPerUser: String(d.avgPerUser),
      lineData: {
        labels: d.daily.map(x => dateUtil.shortLabel(x.date)),
        series: [{ name: '每日总时长', values: d.daily.map(x => x.minutes), color: '#2F6FED', area: true }]
      },
      barData: {
        labels: d.subjects.map(s => s.name),
        values: d.subjects.map(s => s.minutes),
        color: '#14B8A6'
      },
      subjects: d.subjects,
      top: d.top.map((u, i) => ({
        rank: i + 1,
        name: u.nickname || ('用户' + (u.openidTail || '')),
        minutes: u.minutes,
        hours: (u.minutes / 60).toFixed(1),
        days: u.days,
        width: d.top[0] ? Math.max(8, Math.round((u.minutes / d.top[0].minutes) * 100)) : 0
      }))
    })
  },

  /* ---------------------------------------------- 本地模式的演示数据 */
  seedDemo() {
    wx.showModal({
      title: '生成演示数据',
      content: '将写入 12 个虚拟用户近 60 天的学习记录，仅用于看板演示，可一键清除。',
      confirmText: '生成',
      success: async r => {
        if (!r.confirm) return
        wx.showLoading({ title: '生成中', mask: true })
        try {
          const res = await store.seedDemo(12, 60)
          wx.hideLoading()
          wx.showToast({ title: '已生成 ' + res.inserted + ' 条', icon: 'none' })
          this.load()
        } catch (e) {
          wx.hideLoading()
          console.error('[admin] 生成演示数据失败', e)
          wx.showToast({ title: '生成失败', icon: 'none' })
        }
      }
    })
  },

  clearDemo() {
    wx.showModal({
      title: '清除演示数据',
      content: '只会删除演示数据，你自己的打卡记录不受影响。',
      confirmColor: '#EF4444',
      success: async r => {
        if (!r.confirm) return
        try {
          await store.clearDemo()
          wx.showToast({ title: '已清除', icon: 'none' })
          this.load()
        } catch (e) {
          console.error('[admin] 清除失败', e)
          wx.showToast({ title: '清除失败', icon: 'none' })
        }
      }
    })
  },

  copyOpenid() {
    if (!this.data.openid) return
    wx.setClipboardData({
      data: this.data.openid,
      success: () => wx.showToast({ title: '已复制 openid', icon: 'none' })
    })
  }
})
