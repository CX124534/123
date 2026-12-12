/**
 * 数据访问层（Repository）
 * 通过 config.backend 切换两种后端，页面只调用这里的接口，不直接碰存储：
 *
 *   'local' —— 本地存储（默认）。数据存在 wx.storage，零配置、离线可用、测试号可跑；
 *              容量上限约 10MB，本场景（每人每天 1~3 条）足够存数年。
 *   'cloud' —— 微信云开发。需要真实 AppID 与云环境，支持多设备同步与跨用户汇总。
 *
 * 统一的数据结构：
 *   { _id, owner, date, subject, minutes, note, nickname, createdAt, updatedAt, demo }
 * 本地模式下 owner 为 'me'；演示数据为 'demo-01' 等，用于让看板有“多用户”效果。
 */
const config = require('../config/index')

const KEY = 'checkins_v1'
const ME = 'me'

function cloudOn() {
  return config.backend === 'cloud' &&
    typeof wx !== 'undefined' && wx.cloud && wx.cloud.database
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

function normalizeRow(r) {
  return {
    _id: r._id || uid(),
    owner: r.owner || r._openid || ME,
    date: r.date,
    subject: r.subject,
    minutes: Number(r.minutes),
    note: r.note || '',
    nickname: r.nickname || '',
    createdAt: r.createdAt || null,
    updatedAt: r.updatedAt || null,
    demo: !!r.demo
  }
}

function inRange(r, opt) {
  if (!opt) return true
  if (opt.start && r.date < opt.start) return false
  if (opt.end && r.date > opt.end) return false
  return true
}

/* ============================================================ 本地实现 */
function readLocal() {
  try {
    const v = wx.getStorageSync(KEY)
    return Array.isArray(v) ? v : []
  } catch (e) {
    console.error('[store] 读取本地存储失败', e)
    return []
  }
}

function writeLocal(list) {
  try {
    wx.setStorageSync(KEY, list)
    return true
  } catch (e) {
    console.error('[store] 写入本地存储失败（可能超出 10MB）', e)
    return false
  }
}

async function localList(opt) {
  const rows = readLocal().map(normalizeRow).filter(r => inRange(r, opt))
  return rows.sort((a, b) => (a.date === b.date
    ? String(a.subject).localeCompare(String(b.subject))
    : (a.date < b.date ? -1 : 1)))
}

async function localUpsert(rec) {
  const list = readLocal()
  const owner = rec.owner || ME
  const idx = list.findIndex(r => r.owner === owner && r.date === rec.date && r.subject === rec.subject)
  const now = new Date().toISOString()
  if (idx > -1) {
    list[idx] = Object.assign({}, list[idx], {
      minutes: rec.minutes,
      note: rec.note || '',
      nickname: rec.nickname || list[idx].nickname || '',
      updatedAt: now
    })
  } else {
    list.push(normalizeRow({
      _id: uid(),
      owner: owner,
      date: rec.date,
      subject: rec.subject,
      minutes: rec.minutes,
      note: rec.note,
      nickname: rec.nickname,
      createdAt: now,
      updatedAt: now,
      demo: rec.demo || false
    }))
  }
  if (!writeLocal(list)) throw new Error('storage write failed')
  return true
}

async function localRemove(id) {
  const list = readLocal().filter(r => r._id !== id)
  if (!writeLocal(list)) throw new Error('storage write failed')
  return true
}

async function localClearDemo() {
  const list = readLocal().filter(r => !r.demo)
  writeLocal(list)
  return true
}

/* ============================================================ 云开发实现 */
function db() {
  return wx.cloud.database()
}

async function cloudList(opt) {
  const _ = db().command
  const where = {}
  if (opt && opt.start) where.date = _.gte(opt.start).and(_.lte(opt.end))
  let rows = []
  let skip = 0
  while (rows.length < 300) {
    const res = await db().collection('checkins')
      .where(where)
      .orderBy('date', 'asc')
      .skip(skip)
      .limit(20)
      .get()
    rows = rows.concat(res.data)
    if (res.data.length < 20) break
    skip += 20
  }
  return rows.map(normalizeRow)
}

async function cloudUpsert(rec) {
  const col = db().collection('checkins')
  const exist = await col.where({ date: rec.date, subject: rec.subject }).limit(1).get()
  if (exist.data && exist.data.length) {
    await col.doc(exist.data[0]._id).update({
      data: {
        minutes: rec.minutes,
        note: rec.note || '',
        nickname: rec.nickname || '',
        updatedAt: db().serverDate()
      }
    })
  } else {
    await col.add({
      data: {
        date: rec.date,
        subject: rec.subject,
        minutes: rec.minutes,
        note: rec.note || '',
        nickname: rec.nickname || '',
        createdAt: db().serverDate(),
        updatedAt: db().serverDate()
      }
    })
  }
  return true
}

async function cloudRemove(id) {
  await db().collection('checkins').doc(id).remove()
  return true
}

/* ============================================================ 对外接口 */
module.exports = {
  /** 当前模式：'local' | 'cloud' */
  mode() {
    return cloudOn() ? 'cloud' : 'local'
  },

  /** 当前用户标识（本地模式恒为 'me'，云模式由 _openid 决定） */
  me() {
    return ME
  },

  /** 我的记录（按日期升序） */
  async listMine(opt) {
    if (cloudOn()) return cloudList(opt)
    const rows = await localList(opt)
    return rows.filter(r => r.owner === ME && !r.demo)
  },

  /**
   * 全部记录（仅本地模式可用；云模式受“仅创建者可读写”限制，
   * 跨用户汇总必须走云函数 checkinStats）
   */
  async listAll(opt) {
    if (cloudOn()) throw new Error('cloud mode must use cloud function')
    return localList(opt)
  },

  /** 写入：同 (owner, date, subject) 已存在则覆盖 */
  async upsert(rec) {
    if (cloudOn()) return cloudUpsert(rec)
    return localUpsert(rec)
  },

  async remove(id) {
    if (cloudOn()) return cloudRemove(id)
    return localRemove(id)
  },

  /** 生成本地演示数据（仅本地模式） */
  async seedDemo(users, days) {
    if (cloudOn()) throw new Error('cloud mode should call cloud function seedDemo')
    const demo = require('./demo')
    return demo.seedLocal(this, users, days)
  },

  async clearDemo() {
    if (cloudOn()) throw new Error('cloud mode: 请在控制台清理 demo 标记的数据')
    return localClearDemo()
  },

  /** 本地模式下的记录条数（调试用） */
  async count() {
    if (cloudOn()) return -1
    return readLocal().length
  }
}
