const fs = require('fs');
const path = require('path');

const jobsFile = 'C:/Users/Administrator/.accio/accounts/1771426563_410002/automations/jobs.json';
const backupPath = 'C:/Users/Administrator/AccioWork/2026-10-15-11-55-15-676-b194600f/cron_backup/jobs_pre_update.json';

const raw = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
fs.writeFileSync(backupPath, JSON.stringify(raw, null, 2), 'utf8');
console.log('原 jobs.json 已备份至:', backupPath);

const hookText = "\n\n【看板全自动对齐】本轮任务全部执行完毕后，在末尾执行 node 'C:/Users/Administrator/AccioWork/2026-10-15-11-55-15-676-b194600f/auto_align_dashboard.js' 自动将最新数据同步刷新至全局看板。";

let updatedCount = 0;

raw.jobs.forEach(job => {
  let msg = job.payload && job.payload.message ? job.payload.message : (job.prompt || '');
  
  // 1. 如果存在字面量的 \\n，先还原为真实换行 \n
  msg = msg.replace(/\\n/g, '\n');
  
  // 2. 检查并追加对齐钩子
  if (!msg.includes('auto_align_dashboard.js')) {
    msg += hookText;
  }
  
  // 3. 全局规范化：反斜杠一律转为正斜杠，双引号一律转为单引号
  msg = msg.replace(/\\/g, '/').replace(/"/g, "'");

  if (job.payload && job.payload.message) {
    job.payload.message = msg;
  }
  if (job.prompt) {
    job.prompt = msg;
  }
  job.updatedAtMs = Date.now();
  updatedCount++;

  console.log(`[OK] 已更新任务: ${job.name} (ID: ${job.id})`);
});

fs.writeFileSync(jobsFile, JSON.stringify(raw, null, 2), 'utf8');
console.log(`[Success] 共 ${updatedCount} 个定时任务已安全更新 jobs.json！`);
