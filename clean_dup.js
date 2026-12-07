const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, 'auto_align_dashboard.js');
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);

console.log('总行数:', lines.length);
// 找到第 728 行之后的重复段落
const startIdx = lines.findIndex((l, idx) => idx > 720 && l.includes('let benomiDailyMsg = null;'));
const endIdx = lines.findIndex((l, idx) => idx > startIdx && l.includes('// B. 对齐周检'));

console.log('重复段起止行:', startIdx + 1, '至', endIdx);
if (startIdx > -1 && endIdx > -1) {
  lines.splice(startIdx, endIdx - startIdx);
  fs.writeFileSync(file, lines.join('\n'), 'utf8');
  console.log('已清理重复代码，新行数:', lines.length);
}
