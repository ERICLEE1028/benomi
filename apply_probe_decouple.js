const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, 'auto_align_dashboard.js');
let code = fs.readFileSync(file, 'utf8');

// 1. 11 点实探解耦
code = code.replace(
  `  // 3. 动态实探今天 11 点询盘质检
  let today11QualityCompleted = false;
  let today11QualityTime = null;
  let today11QualitySheets = [];
  const qDeliverDir = path.join(QUALITY_DIR, 'deliver');
  if (fs.existsSync(qDeliverDir)) {
    const notify11Today = fs.readdirSync(qDeliverDir).find(f => (f.startsWith('notify11') || f.startsWith('notify_11')) && f.endsWith('.json') && f.includes(todayMMDD));`,
  `  // 3. 动态实探今天 11 点询盘质检
  let today11QualityCompleted = false;
  let today11QualityTime = null;
  let today11QualitySheets = [];
  const qDeliverDir = path.join(QUALITY_DIR, 'deliver');
  if (fs.existsSync(qDeliverDir)) {
    const qState11 = path.join(qDeliverDir, 'quality_state_11.json');
    if (fs.existsSync(qState11)) {
      try {
        const qs = JSON.parse(fs.readFileSync(qState11, 'utf8'));
        if (qs.updatedAt && qs.updatedAt.startsWith(todayStr)) {
          today11QualityCompleted = true;
          today11QualityTime = qs.updatedAt;
          if (qs.benomi && qs.benomi.sheetUrl) today11QualitySheets.push({ store: '贝诺美', name: qs.benomi.sheetName, url: qs.benomi.sheetUrl });
          if (qs.nova && qs.nova.sheetUrl) today11QualitySheets.push({ store: '诺瓦', name: qs.nova.sheetName, url: qs.nova.sheetUrl });
        }
      } catch(e) {}
    }
    const notify11Today = !today11QualityCompleted ? fs.readdirSync(qDeliverDir).find(f => (f.startsWith('notify11') || f.startsWith('notify_11')) && f.endsWith('.json') && f.includes(todayMMDD)) : null;`
);

// 2. 16 点实探解耦
code = code.replace(
  `  // 6. 动态实探今天 16 点询盘质检
  let today16QualityCompleted = false;
  let today16QualityTime = null;
  let today16QualitySheets = [];
  if (fs.existsSync(qDeliverDir)) {
    const notify16Today = fs.readdirSync(qDeliverDir).find(f => (f.startsWith('notify16') || f.startsWith('notify_16')) && f.endsWith('.json') && f.includes(todayMMDD));`,
  `  // 6. 动态实探今天 16 点询盘质检
  let today16QualityCompleted = false;
  let today16QualityTime = null;
  let today16QualitySheets = [];
  if (fs.existsSync(qDeliverDir)) {
    const qState16 = path.join(qDeliverDir, 'quality_state_16.json');
    if (fs.existsSync(qState16)) {
      try {
        const qs = JSON.parse(fs.readFileSync(qState16, 'utf8'));
        if (qs.updatedAt && qs.updatedAt.startsWith(todayStr)) {
          today16QualityCompleted = true;
          today16QualityTime = qs.updatedAt;
          if (qs.benomi && qs.benomi.sheetUrl) today16QualitySheets.push({ store: '贝诺美', name: qs.benomi.sheetName, url: qs.benomi.sheetUrl });
          if (qs.nova && qs.nova.sheetUrl) today16QualitySheets.push({ store: '诺瓦', name: qs.nova.sheetName, url: qs.nova.sheetUrl });
        }
      } catch(e) {}
    }
    const notify16Today = !today16QualityCompleted ? fs.readdirSync(qDeliverDir).find(f => (f.startsWith('notify16') || f.startsWith('notify_16')) && f.endsWith('.json') && f.includes(todayMMDD)) : null;`
);

// 3. 周检实探解耦
code = code.replace(
  `  // 8. 动态实探周检 (周一 16:30)
  let todayWkCompleted = false;
  let todayWkTime = null;
  let todayWkSheets = [];
  if (fs.existsSync(qDeliverDir)) {
    const notifyWkToday = fs.readdirSync(qDeliverDir).find(f => f.startsWith('notify_wk') && f.includes(todayMMDD));`,
  `  // 8. 动态实探周检 (周一 16:30)
  let todayWkCompleted = false;
  let todayWkTime = null;
  let todayWkSheets = [];
  if (fs.existsSync(qDeliverDir)) {
    const qStateWk = path.join(qDeliverDir, 'quality_state_wk.json');
    if (fs.existsSync(qStateWk)) {
      try {
        const qs = JSON.parse(fs.readFileSync(qStateWk, 'utf8'));
        if (qs.updatedAt && qs.updatedAt.startsWith(todayStr)) {
          todayWkCompleted = true;
          todayWkTime = qs.updatedAt;
          if (qs.benomi && qs.benomi.sheetUrl) todayWkSheets.push({ store: '贝诺美', name: qs.benomi.sheetName, url: qs.benomi.sheetUrl });
          if (qs.nova && qs.nova.sheetUrl) todayWkSheets.push({ store: '诺瓦', name: qs.nova.sheetName, url: qs.nova.sheetUrl });
        }
      } catch(e) {}
    }
    const notifyWkToday = !todayWkCompleted ? fs.readdirSync(qDeliverDir).find(f => f.startsWith('notify_wk') && f.includes(todayMMDD)) : null;`
);

fs.writeFileSync(file, code, 'utf8');
console.log('探测器解耦应用完成');
