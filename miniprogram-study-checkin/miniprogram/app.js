const config = require('./config/index')

App({
  globalData: {
    openid: '',
    nickname: '',
    mode: config.backend
  },

  onLaunch() {
    // 本地模式：不需要云开发，直接用 wx.storage
    if (config.backend !== 'cloud') {
      console.log('[app] 本地存储模式（未启用云开发）')
      this.globalData.nickname = wx.getStorageSync('nickname') || ''
      return
    }

    if (!wx.cloud) {
      console.error('[app] 请使用 2.2.3 或以上基础库以使用云能力，或把 backend 改为 local')
      return
    }
    try {
      wx.cloud.init({
        env: config.cloudEnv || undefined,
        traceUser: true
      })
    } catch (e) {
      console.error('[app] 云开发初始化失败', e)
    }
    this.globalData.nickname = wx.getStorageSync('nickname') || ''
  }
})
