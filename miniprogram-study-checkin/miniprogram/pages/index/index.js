const config = require('../../config/index')
const dateUtil = require('../../utils/date')
const stat = require('../../utils/stat')
const store = require('../../utils/store')

const SUBJECTS = config.subjects
const PRESETS = [25, 45, 60, 90]

Page({
  data: {
    subjects: SUBJECTS,
    presets: PRESETS,
    subjectIndex: 0,
    minutes: '',
    note: '',
    today: '',
    todayLabel: '',
    todayTotal: 0,
    todayHours: '0.0',
    todayCount: 0,
    todayList: [],
    submitting: false,
    nickname: '',
    mode: 'local'
  },

  onLoad() {
    const today = dateUtil.todayStr()
    this.setData({
      today: today,
      todayLabel: (dateUtil.parseDate(today).getMonth() + 1) + '月' +
        dateUtil.parseDate(today).getDate() + '日 ' + dateUtil.weekdayCN(today),
      nickname: wx.getStorageSync('nickname') || '',
      mode: store.mode()
    })
  },

  onShow() {
    this.loadToday()
  },

  onPullDownRefresh() {
    this.loadToday().then(() => wx.stopPullDownRefresh())
  },

  /* ------------------------------------------------------- 读取今日记录 */
  async loadToday() {
    const today = this.data.today
    try {
      const rows = await store.listMine({ start: today, end: today })
      const s = stat.todaySummary(rows, today)
      this.setData({
        todayTotal: s.total,
        todayHours: (s.total / 60).toFixed(1),
        todayCount: s.count,
        todayList: s.list.map(item => ({
          _id: item._id,
          subject: item.subject,
          minutes: item.minutes,
          note: item.note,
          color: stat.colorOf(item.subject)
        }))
      })
    } catch (e) {
      console.error('[index] 读取今日记录失败', e)
      this.setData({ todayTotal: 0, todayHours: '0.0', todayCount: 0, todayList: [] })
    }
  },

  /* ------------------------------------------------------- 表单交互 */
  selectSubject(e) {
    this.setData({ subjectIndex: Number(e.currentTarget.dataset.index) })
  },

  onMinutesInput(e) {
    this.setData({ minutes: e.detail.value })
  },

  onNoteInput(e) {
    this.setData({ note: e.detail.value })
  },

  pickPreset(e) {
    this.setData({ minutes: String(e.currentTarget.dataset.value) })
  },

  async ensureNickname() {
    let nickname = wx.getStorageSync('nickname') || ''
    if (nickname) return nickname
    const res = await new Promise(resolve => {
      wx.showModal({
        title: '设置昵称',
        editable: true,
        placeholderText: '用于看板排行展示',
        success: r => resolve(r),
        fail: () => resolve({ confirm: false })
      })
    })
    if (res.confirm && res.content) {
      nickname = res.content.trim().slice(0, 12)
      wx.setStorageSync('nickname', nickname)
      this.setData({ nickname: nickname })
    }
    return nickname || '同学'
  },

  /* ------------------------------------------------------- 提交打卡 */
  async submit() {
    if (this.data.submitting) return
    const minutes = Number(this.data.minutes)
    if (!minutes || minutes < config.minutesMin || minutes > config.minutesMax) {
      wx.showToast({
        title: '请输入 ' + config.minutesMin + '-' + config.minutesMax + ' 分钟',
        icon: 'none'
      })
      return
    }
    const subject = SUBJECTS[this.data.subjectIndex].name
    const note = (this.data.note || '').trim().slice(0, 60)
    const nickname = await this.ensureNickname()

    this.setData({ submitting: true })
    wx.showLoading({ title: '保存中', mask: true })
    try {
      // 数据层内部按 (date, subject) 做覆盖写，天然不会重复
      await store.upsert({
        date: this.data.today,
        subject: subject,
        minutes: minutes,
        note: note,
        nickname: nickname
      })
      wx.hideLoading()
      wx.showToast({ title: '打卡成功', icon: 'success' })
      this.setData({ minutes: '', note: '' })
      this.loadToday()
    } catch (e) {
      wx.hideLoading()
      console.error('[index] 保存失败', e)
      wx.showToast({ title: '保存失败：' + (e.message || '未知错误'), icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  },

  /* ------------------------------------------------------- 删除 */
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
          this.loadToday()
        } catch (err) {
          console.error('[index] 删除失败', err)
          wx.showToast({ title: '删除失败', icon: 'none' })
        }
      }
    })
  }
})
