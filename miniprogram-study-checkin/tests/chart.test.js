/* 图表组件冒烟测试：用假的 Canvas 2D 上下文真正执行绘制函数，捕捉运行时崩溃 */
const path = require('path')
const ROOT = path.join(__dirname, '..', 'miniprogram')

let def = null
global.Component = d => { def = d }
global.wx = {}

require(path.join(ROOT, 'components/study-chart/study-chart.js'))

let pass = 0
let fail = 0
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name) }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  →  ' + extra : '')) }
}

/** 记录调用次数的最小 2D 上下文 */
function makeCtx() {
  const calls = {}
  const rec = name => (...args) => { calls[name] = (calls[name] || 0) + 1 }
  return {
    _calls: calls,
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '', lineJoin: '', lineCap: '',
    clearRect: rec('clearRect'),
    fillRect: rec('fillRect'),
    beginPath: rec('beginPath'),
    closePath: rec('closePath'),
    moveTo: rec('moveTo'),
    lineTo: rec('lineTo'),
    quadraticCurveTo: rec('quadraticCurveTo'),
    arc: rec('arc'),
    fill: rec('fill'),
    stroke: rec('stroke'),
    fillText: rec('fillText'),
    setLineDash: rec('setLineDash'),
    createLinearGradient: () => ({ addColorStop() {} })
  }
}

function instance(data) {
  const self = { data: data, _w: 340, _h: 230, _ctx: makeCtx() }
  Object.keys(def.methods).forEach(k => { self[k] = def.methods[k].bind(self) })
  return self
}

console.log('\n[1] 组件定义')
ok('Component 已定义', !!def && !!def.methods)
ok('properties 含 type/chart/height', !!def.properties.type && !!def.properties.chart && !!def.properties.height)
ok('observers 监听 type 与 chart', !!def.observers['type, chart'])
ok('方法齐全', ['draw', 'drawLine', 'drawPie', 'drawBar', 'drawEmpty', 'initCanvas'].every(k => typeof def.methods[k] === 'function'))

console.log('\n[2] 折线图')
const self1 = instance({
  type: 'line', unit: '分钟',
  chart: {
    labels: ['11/1', '11/2', '11/3', '11/4', '11/5', '11/6', '11/7'],
    series: [
      { name: '每日', values: [30, 0, 60, 45, 90, 0, 120], color: '#2F6FED', area: true },
      { name: 'MA7', values: [null, null, null, null, null, null, 49.3], color: '#F59E0B', dash: true, area: false }
    ]
  }
})
self1.draw()
ok('绘制未抛异常', self1._ctx._calls.fillRect === 1)
ok('画了网格线', self1._ctx._calls.stroke >= 4, String(self1._ctx._calls.stroke))
ok('画了面积填充', self1._ctx._calls.fill >= 1)
ok('写了文字（刻度/标签）', self1._ctx._calls.fillText > 5, String(self1._ctx._calls.fillText))
ok('处理了虚线', self1._ctx._calls.setLineDash >= 2)

console.log('\n[3] 折线图边界')
const self2 = instance({ type: 'line', chart: { labels: [], series: [] } })
self2.draw()
ok('空数据不崩', self2._ctx._calls.fillText >= 1)
const self3 = instance({ type: 'line', chart: { labels: ['11/1'], series: [{ values: [60], color: '#2F6FED' }] } })
self3.draw()
ok('单点不崩（分母保护）', self3._ctx._calls.stroke >= 1)
const self4 = instance({ type: 'line', chart: { labels: ['a', 'b'], series: [{ values: [0, 0], color: '#2F6FED' }] } })
self4.draw()
ok('全 0 数据不崩（max 兜底）', self4._ctx._calls.stroke >= 1)
const self5 = instance({ type: 'line', chart: null })
self5.draw()
ok('chart 为 null 不崩', self5._ctx._calls.fillText >= 1)

console.log('\n[4] 环形图')
const self6 = instance({
  type: 'pie',
  chart: {
    items: [
      { name: '数学', value: 300, color: '#2F6FED' },
      { name: '英语', value: 150, color: '#14B8A6' },
      { name: '专业课', value: 90, color: '#F59E0B' }
    ],
    centerTitle: '总分钟', centerValue: '540'
  }
})
self6.draw()
ok('绘制未抛异常', self6._ctx._calls.fillRect === 1)
ok('圆弧数量 = 3 项 ×（外弧 + 内弧 + 图例圆点）', self6._ctx._calls.arc === 9, String(self6._ctx._calls.arc))
ok('中心文字 + 图例 ≥ 7 段文字', self6._ctx._calls.fillText >= 7, String(self6._ctx._calls.fillText))
const self7 = instance({ type: 'pie', chart: { items: [] } })
self7.draw()
ok('无科目时显示占位文案', self7._ctx._calls.fillText >= 1)

console.log('\n[5] 柱状图')
const self8 = instance({
  type: 'bar',
  chart: { labels: ['数学', '英语', '编程'], values: [300, 150, 90] }
})
self8.draw()
ok('绘制未抛异常', self8._ctx._calls.fillRect === 1)
ok('三根柱子都画了（含顶部数值）', self8._ctx._calls.quadraticCurveTo >= 3, String(self8._ctx._calls.quadraticCurveTo))
const self9 = instance({ type: 'bar', chart: { labels: [], values: [] } })
self9.draw()
ok('空数据不崩', self9._ctx._calls.fillText >= 1)

console.log('\n' + (fail === 0 ? '全部通过' : '存在失败') + '：' + pass + ' passed, ' + fail + ' failed')
process.exit(fail ? 1 : 0)
