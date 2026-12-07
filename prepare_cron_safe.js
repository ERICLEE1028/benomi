const fs = require('fs');
const path = require('path');

const jobsFile = 'C:/Users/Administrator/.accio/accounts/1771426563_410002/automations/jobs.json';
const raw = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
const jobs = raw.jobs || [];

const hookText = "\n\n【看板全自动对齐】本轮任务全部执行完毕后，在末尾执行 node 'C:/Users/Administrator/AccioWork/2026-10-15-11-55-15-676-b194600f/auto_align_dashboard.js' 自动将最新数据同步刷新至全局看板。";

const processedJobs = jobs.map(j => {
  let msg = j.payload && j.payload.message ? j.payload.message : (j.prompt || '');
  if (!msg.includes('auto_align_dashboard.js')) {
    msg += hookText;
  }
  // 在真实字符串层面：反斜杠转正斜杠，双引号转单引号
  msg = msg.replace(/\\/g, '/').replace(/"/g, "'");
  return {
    id: j.id,
    name: j.name,
    prompt: msg
  };
});

// 验证字符码：确保没有反斜杠(92)和双引号(34)
processedJobs.forEach(pj => {
  let backslashCount = 0;
  let doubleQuoteCount = 0;
  for (let i = 0; i < pj.prompt.length; i++) {
    const code = pj.prompt.charCodeAt(i);
    if (code === 92) backslashCount++;
    if (code === 34) doubleQuoteCount++;
  }
  console.log(`Job ${pj.id}: 长度=${pj.prompt.length}, 反斜杠=${backslashCount}, 双引号=${doubleQuoteCount}`);
  fs.writeFileSync(path.join('C:/Users/Administrator/AccioWork/2026-10-15-11-55-15-676-b194600f/cron_backup', pj.id + '_ready.txt'), pj.prompt, 'utf8');
});
