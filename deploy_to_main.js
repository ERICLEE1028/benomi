const fs = require('fs');
const path = require('path');

// 读取当前调试完美的 v2 构建脚本
const v2Script = fs.readFileSync(path.join(__dirname, 'build_dashboard_tech_v2.js'), 'utf8');

// 将输出目标修改为主看板 dashboard.html
const mainScript = v2Script.replace(
  "const HTML_FILE = path.join(__dirname, 'dashboard_tech_v2.html');",
  "const HTML_FILE = path.join(__dirname, 'dashboard.html');"
);

// 固化写回主构建脚本 build_complete_dashboard.js
fs.writeFileSync(path.join(__dirname, 'build_complete_dashboard.js'), mainScript, 'utf8');
console.log('build_complete_dashboard.js 固化更新成功！');
