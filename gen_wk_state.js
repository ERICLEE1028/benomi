const fs = require('fs');
const path = require('path');

const deliverDir = 'C:/Users/Administrator/AccioWork/automation-2026-10-09-11-40-30-647-ed157fa9/deliver';
const wkState = {
  "round": "周检",
  "roundNum": "wk",
  "checkDate": "2026-10-18 – 2026-10-24（7 天）",
  "roundLabel": "2026-10-18 – 2026-10-24（7 天）",
  "updatedAt": "2026-10-26 16:46:49",
  "benomi": {
    "total": 35,
    "passed": 23,
    "failed": 10,
    "pending": 2,
    "passRate": 65.71,
    "sheetName": "贝诺美询盘回复质量检查（10.18-10.24）",
    "sheetUrl": "https://alidocs.dingtalk.com/i/nodes/R1zknDm0WRYLzeZKSdl6padl8BQEx5rG",
    "csvFile": "benomi_wk_1018.csv"
  },
  "nova": {
    "total": 26,
    "passed": 16,
    "failed": 8,
    "pending": 2,
    "passRate": 61.54,
    "sheetName": "诺瓦询盘回复质量检查（10.18-10.24）",
    "sheetUrl": "https://alidocs.dingtalk.com/i/nodes/QG53mjyd80EKgjdeuzRMNLrdW6zbX04v",
    "csvFile": "nova_wk_1018.csv"
  }
};

fs.writeFileSync(path.join(deliverDir, 'quality_state_wk.json'), JSON.stringify(wkState, null, 2), 'utf8');
console.log('已写入 quality_state_wk.json');
