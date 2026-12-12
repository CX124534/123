/**
 * study-chart：基于 Canvas 2d 的轻量图表组件（无第三方依赖）
 * 支持三种类型：
 *   line: { labels:[], series:[{ name, values:[], color, dash?, area? }] }
 *   pie : { items:[{ name, value, color }], centerTitle, centerValue }
 *   bar : { labels:[], values:[], color? }
 */
const FONT = '-apple-system, "PingFang SC", sans-serif'

function niceMax(v) {
  if (!v || v <= 0) return 60
  const steps = [30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 960, 1200, 1500, 1800]
  for (let i = 0; i < steps.length; i++) if (v <= steps[i]) return steps[i]
  return Math.ceil(v / 600) * 600
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x, y + h)
  ctx.lineTo(x, y + rr)
  ctx.quadraticCurveTo(x, y, x + rr, y)
  ctx.closePath()
}

Component({
  properties: {
    type: { type: String, value: 'line' },
    chart: { type: Object, value: null },
    height: { type: Number, value: 220 },
    unit: { type: String, value: '分钟' }
  },

  data: {
    ready: false
  },

  observers: {
    'type, chart': function () {
      this.scheduleDraw()
    },
    'height': function () {
      this.initCanvas()
    }
  },

  lifetimes: {
    ready() {
      this.initCanvas()
    },
    detached() {
      this._ctx = null
      if (this._timer) clearTimeout(this._timer)
    }
  },

  methods: {
    initCanvas() {
      const query = wx.createSelectorQuery().in(this)
      query.select('#chart').fields({ node: true, size: true }).exec(res => {
        if (!res || !res[0] || !res[0].node) return
        const canvas = res[0].node
        const ctx = canvas.getContext('2d')
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
        const dpr = info.pixelRatio || 2
        canvas.width = res[0].width * dpr
        canvas.height = res[0].height * dpr
        ctx.scale(dpr, dpr)
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        this._ctx = ctx
        this._w = res[0].width
        this._h = res[0].height
        this.setData({ ready: true })
        this.draw()
      })
    },

    scheduleDraw() {
      if (this._timer) clearTimeout(this._timer)
      this._timer = setTimeout(() => this.draw(), 60)
    },

    draw() {
      const ctx = this._ctx
      if (!ctx) return
      const w = this._w
      const h = this._h
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, w, h)

      const d = this.data.chart || {}
      const type = this.data.type
      if (type === 'pie') this.drawPie(ctx, w, h, d)
      else if (type === 'bar') this.drawBar(ctx, w, h, d)
      else this.drawLine(ctx, w, h, d)
    },

    drawEmpty(ctx, w, h, text) {
      ctx.fillStyle = '#B6C0CC'
      ctx.font = '13px ' + FONT
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text || '暂无数据', w / 2, h / 2)
    },

    /* ------------------------------------------------ 折线图 */
    drawLine(ctx, w, h, d) {
      const labels = d.labels || []
      const series = (d.series || []).filter(s => s && s.values && s.values.length)
      if (!labels.length || !series.length) {
        this.drawEmpty(ctx, w, h, '该时段还没有打卡记录')
        return
      }
      const padL = 42
      const padR = 12
      const padT = 16
      const padB = 26
      const plotW = Math.max(10, w - padL - padR)
      const plotH = Math.max(10, h - padT - padB)

      let rawMax = 0
      series.forEach(s => s.values.forEach(v => { if (v > rawMax) rawMax = v }))
      const maxV = niceMax(rawMax)
      const n = labels.length
      const xAt = i => padL + (n === 1 ? plotW / 2 : (plotW * i) / (n - 1))
      const yAt = v => padT + plotH - (plotH * v) / maxV

      // 网格与 y 轴刻度
      ctx.font = '10px ' + FONT
      ctx.textBaseline = 'middle'
      for (let g = 0; g <= 4; g++) {
        const v = (maxV * g) / 4
        const y = yAt(v)
        ctx.strokeStyle = g === 0 ? '#DDE3EA' : '#EFF2F6'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(padL, y)
        ctx.lineTo(padL + plotW, y)
        ctx.stroke()
        ctx.fillStyle = '#9AA6B2'
        ctx.textAlign = 'right'
        ctx.fillText(String(Math.round(v)), padL - 6, y)
      }

      // x 轴标签（最多 7 个，避免拥挤）
      const step = Math.ceil(n / 7)
      ctx.textAlign = 'center'
      ctx.fillStyle = '#9AA6B2'
      for (let i = 0; i < n; i++) {
        if (i % step !== 0 && i !== n - 1) continue
        ctx.fillText(labels[i], xAt(i), padT + plotH + 13)
      }

      // 面积填充（仅第一条）
      const s0 = series[0]
      if (s0.area !== false) {
        const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH)
        grad.addColorStop(0, 'rgba(47,111,237,0.22)')
        grad.addColorStop(1, 'rgba(47,111,237,0.02)')
        ctx.beginPath()
        ctx.moveTo(xAt(0), padT + plotH)
        s0.values.forEach((v, i) => ctx.lineTo(xAt(i), yAt(v)))
        ctx.lineTo(xAt(n - 1), padT + plotH)
        ctx.closePath()
        ctx.fillStyle = grad
        ctx.fill()
      }

      // 折线
      series.forEach(s => {
        ctx.beginPath()
        let started = false
        s.values.forEach((v, i) => {
          if (v === null || v === undefined || isNaN(v)) { started = false; return }
          if (!started) { ctx.moveTo(xAt(i), yAt(v)); started = true }
          else ctx.lineTo(xAt(i), yAt(v))
        })
        ctx.strokeStyle = s.color || '#2F6FED'
        ctx.lineWidth = s.dash ? 1.6 : 2.4
        if (s.dash) ctx.setLineDash([4, 4])
        else ctx.setLineDash([])
        ctx.stroke()
        ctx.setLineDash([])

        // 数据点
        if (!s.dash && n <= 32) {
          s.values.forEach((v, i) => {
            if (v === null || v === undefined) return
            ctx.beginPath()
            ctx.arc(xAt(i), yAt(v), 2.6, 0, Math.PI * 2)
            ctx.fillStyle = '#FFFFFF'
            ctx.fill()
            ctx.lineWidth = 1.6
            ctx.strokeStyle = s.color || '#2F6FED'
            ctx.stroke()
          })
        }
      })
    },

    /* ------------------------------------------------ 饼图（环形） */
    drawPie(ctx, w, h, d) {
      const items = (d.items || []).filter(it => it && it.value > 0)
      if (!items.length) {
        this.drawEmpty(ctx, w, h, '暂无科目数据')
        return
      }
      const total = items.reduce((a, b) => a + b.value, 0)
      const cx = w * 0.32
      const cy = h * 0.5
      const r = Math.min(w * 0.26, h * 0.4)
      const inner = r * 0.58

      let start = -Math.PI / 2
      items.forEach(it => {
        const ang = (it.value / total) * Math.PI * 2
        ctx.beginPath()
        ctx.arc(cx, cy, r, start, start + ang)
        ctx.arc(cx, cy, inner, start + ang, start, true)
        ctx.closePath()
        ctx.fillStyle = it.color || '#94A3B8'
        ctx.fill()
        ctx.strokeStyle = '#FFFFFF'
        ctx.lineWidth = 2
        ctx.stroke()
        start += ang
      })

      // 中心文字
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#1F2D3D'
      ctx.font = 'bold 18px ' + FONT
      const centerVal = d.centerValue !== undefined ? d.centerValue : String(Math.round(total))
      ctx.fillText(centerVal, cx, cy - 8)
      ctx.font = '10px ' + FONT
      ctx.fillStyle = '#8A94A6'
      ctx.fillText(d.centerTitle || this.data.unit, cx, cy + 12)

      // 图例
      const lx = cx + r + 16
      const rows = items.length
      const rowH = Math.min(22, (h - 20) / rows)
      let ly = cy - (rows * rowH) / 2 + rowH / 2
      ctx.textAlign = 'left'
      items.forEach(it => {
        ctx.beginPath()
        ctx.arc(lx + 5, ly, 4.5, 0, Math.PI * 2)
        ctx.fillStyle = it.color || '#94A3B8'
        ctx.fill()

        ctx.font = '11px ' + FONT
        ctx.fillStyle = '#3C4A5A'
        const pct = ((it.value / total) * 100).toFixed(1) + '%'
        const name = it.name.length > 5 ? it.name.slice(0, 5) : it.name
        ctx.fillText(name, lx + 16, ly)
        ctx.fillStyle = '#8A94A6'
        ctx.font = '10px ' + FONT
        ctx.fillText(pct, lx + 16 + 58, ly)
        ly += rowH
      })
    },

    /* ------------------------------------------------ 柱状图 */
    drawBar(ctx, w, h, d) {
      const labels = d.labels || []
      const values = d.values || []
      if (!labels.length || !values.length) {
        this.drawEmpty(ctx, w, h, '暂无数据')
        return
      }
      const padL = 42
      const padR = 12
      const padT = 16
      const padB = 26
      const plotW = Math.max(10, w - padL - padR)
      const plotH = Math.max(10, h - padT - padB)
      const maxV = niceMax(Math.max.apply(null, values))
      const n = values.length
      const slot = plotW / n
      const barW = Math.min(26, slot * 0.56)

      ctx.font = '10px ' + FONT
      ctx.textBaseline = 'middle'
      for (let g = 0; g <= 4; g++) {
        const v = (maxV * g) / 4
        const y = padT + plotH - (plotH * v) / maxV
        ctx.strokeStyle = g === 0 ? '#DDE3EA' : '#EFF2F6'
        ctx.beginPath()
        ctx.moveTo(padL, y)
        ctx.lineTo(padL + plotW, y)
        ctx.stroke()
        ctx.fillStyle = '#9AA6B2'
        ctx.textAlign = 'right'
        ctx.fillText(String(Math.round(v)), padL - 6, y)
      }

      const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH)
      grad.addColorStop(0, d.color || '#2F6FED')
      grad.addColorStop(1, '#8FB2FF')

      values.forEach((v, i) => {
        const bh = Math.max(2, (plotH * v) / maxV)
        const x = padL + slot * i + (slot - barW) / 2
        const y = padT + plotH - bh
        roundRect(ctx, x, y, barW, bh, 4)
        ctx.fillStyle = grad
        ctx.fill()

        if (n <= 14) {
          ctx.fillStyle = '#5A6772'
          ctx.font = '9px ' + FONT
          ctx.textAlign = 'center'
          ctx.textBaseline = 'bottom'
          ctx.fillText(String(Math.round(v)), x + barW / 2, y - 3)
          ctx.textBaseline = 'middle'
        }
      })

      const step = Math.ceil(n / 7)
      ctx.fillStyle = '#9AA6B2'
      ctx.font = '10px ' + FONT
      ctx.textAlign = 'center'
      labels.forEach((lb, i) => {
        if (i % step !== 0 && i !== n - 1) return
        ctx.fillText(lb, padL + slot * i + slot / 2, padT + plotH + 13)
      })
    }
  }
})
