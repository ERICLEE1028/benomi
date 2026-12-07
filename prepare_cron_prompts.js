const fs = require('fs');
const path = require('path');

const backupDir = 'C:/Users/Administrator/AccioWork/2026-10-15-11-55-15-676-b194600f/cron_backup';
const jobs = JSON.parse(fs.readFileSync(path.join(backupDir, 'jobs_backup_before_hook.json'), 'utf8'));

const hookText = "\n\n【看板全自动对齐】本轮任务全部执行完毕后，在末尾执行 node 'C:/Users/Administrator/AccioWork/2026-10-15-11-55-15-676-b194600f/auto_align_dashboard.js' 自动将最新数据同步刷新至全局看板。";

jobs.forEach(job => {
  let prompt = fs.readFileSync(path.join(backupDir, job.id + '.txt'), 'utf8');
  if (!prompt.includes('auto_align_dashboard.js')) {
    prompt += hookText;
  }
  // 规范化：反斜杠转正斜杠（除换行符外），双引号转单引号
  // 注意保持普通的换行
  let cleanPrompt = prompt
    .replace(/\\/g, '/')
    .replace(/"/g, "'");

  fs.writeFileSync(path.join(backupDir, job.id + '_clean.txt'), cleanPrompt, 'utf8');
  console.log(`Job ${job.id} (${job.name}) 已生成 clean prompt, 长度: ${cleanPrompt.length}`);
});
