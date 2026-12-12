/** CSV 导出：生成文件后调用微信的文件转发能力，失败则退化为复制到剪贴板 */

function rowsToCsv(rows) {
  const head = ['日期', '科目', '时长(分钟)', '时长(小时)', '备注']
  const lines = [head.join(',')]
  rows.forEach(r => {
    const cells = [
      r.date,
      r.subject,
      String(r.minutes),
      (Math.round((r.minutes / 60) * 100) / 100).toFixed(2),
      String(r.note || '').replace(/"/g, '""')
    ].map(c => /[",\n]/.test(c) ? '"' + c + '"' : c)
    lines.push(cells.join(','))
  })
  return lines.join('\n')
}

/**
 * @param {string} fileName 形如 'study-checkin-2026-11.csv'
 * @param {string} content  CSV 文本
 * @returns {Promise<'share'|'copy'>}
 */
function exportCsv(fileName, content) {
  return new Promise((resolve, reject) => {
    const fs = wx.getFileSystemManager()
    const filePath = wx.env.USER_DATA_PATH + '/' + fileName
    try {
      // 加 BOM，保证 Excel 打开中文不乱码
      fs.writeFileSync(filePath, '\ufeff' + content, 'utf8')
    } catch (e) {
      reject(e)
      return
    }
    if (wx.shareFileMessage) {
      wx.shareFileMessage({
        filePath: filePath,
        fileName: fileName,
        success: () => resolve('share'),
        fail: (err) => {
          // 用户取消或环境不支持时，退化为复制文本
          if (err && String(err.errMsg || '').indexOf('cancel') > -1) {
            resolve('cancel')
            return
          }
          wx.setClipboardData({ data: content, success: () => resolve('copy') })
        }
      })
    } else {
      wx.setClipboardData({ data: content, success: () => resolve('copy') })
    }
  })
}

module.exports = { rowsToCsv, exportCsv }
