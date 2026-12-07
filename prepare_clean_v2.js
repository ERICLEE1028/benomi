const fs = require('fs');
const path = require('path');

const backupDir = 'C:/Users/Administrator/AccioWork/2026-10-15-11-55-15-676-b194600f/cron_backup';
const jobs = JSON.parse(fs.readFileSync(path.join(backupDir, 'jobs_backup_before_hook.json'), 'utf8'));

const hookText = "\n\n【看板全自动对齐】本轮任务全部执行完毕后，在末尾执行 node 'C:/Users/Administrator/AccioWork/2026-10-15-11-55-15-676-b194600f/auto_align_dashboard.js' 自动将最新数据同步刷新至全局看板。";

jobs.forEach(job => {
  let prompt = fs.readFileSync(path.join(backupDir, job.id + '.txt'), 'utf8');
  // 如果原文本里的换行是字面量 \\n，将其转为真实换行 \n
  prompt = prompt.replace(/\\n/g, '\n');
  // 把路径中的反斜杠转为正斜杠（包括 Windows 路径中的 \\ 或 \）
  prompt = prompt.replace(/\\+/g, '/');
  // 把所有双引号转为单引号
  prompt = prompt.replace(/"/g, "'");

  if (!prompt.includes('auto_align_dashboard.js')) {
    prompt += hookText;
  }

  fs.writeFileSync(path.join(backupDir, job.id + '_clean.txt'), prompt, 'utf8');
  console.log(`Job ${job.id} 规范化完成，行数: ${prompt.split('\n').length}, 长度: ${prompt.length}`);
});
