/**
 * 全局配置
 *
 * backend：
 *   'local' —— 本地存储模式（默认）。不需要云开发、不需要真实 AppID，
 *              数据存在手机本地，打卡/记录/统计/图表/CSV 全部可用；
 *              代价是换设备不同步、管理端只能看本机（含演示数据）。
 *   'cloud' —— 微信云开发模式。需要真实 AppID 与云环境，支持多设备同步与跨用户汇总。
 *
 * cloudEnv：云开发环境 ID，留空则使用开发者工具当前选中的环境（仅 backend='cloud' 时生效）
 */
module.exports = {
  backend: 'cloud',
  cloudEnv: 'bloody-wolverine-d9erbjv49f32e1c',
  appName: '学习打卡',

  // 科目清单：可自由增删，颜色用于饼图与标签
  subjects: [
    { name: '数学', color: '#2F6FED' },
    { name: '英语', color: '#14B8A6' },
    { name: '专业课', color: '#F59E0B' },
    { name: '编程', color: '#8B5CF6' },
    { name: '考研/考证', color: '#EF4444' },
    { name: '其他', color: '#94A3B8' }
  ],

  // 单次打卡的合法时长区间（分钟），超出视为异常值
  minutesMin: 1,
  minutesMax: 720
}

