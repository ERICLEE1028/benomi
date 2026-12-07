/**
 * 双平台定时任务看板数据同步脚本
 * 用途：在每次定时任务跑完后，自动化将最新的检查结果、指标及钉钉在线表格链接同步进 dashboard_data.json
 * 使用示例：
 *   node update_dashboard.js --task ads --store benomi --spend 779.15 --round "09:00 轮"
 *   node update_dashboard.js --task quality --store benomi --passed 2 --failed 0 --total 2
 *   node update_dashboard.js --sync-cron (自动从系统 cron 状态刷新下次运行时间与最后耗时)
 */

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'dashboard_data.json');

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    console.error('Data file not found:', DATA_FILE);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
}

function saveData(data) {
  data.last_synced_at = new Date().toLocaleString('zh-CN', { hour12: false });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
  console.log(`[Dashboard] Data successfully updated at ${data.last_synced_at}`);
}

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].substring(2);
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
      parsed[key] = val;
      if (val !== true) i++;
    }
  }
  return parsed;
}

function main() {
  const params = parseArgs();
  const data = loadData();

  if (params['task'] && params['store']) {
    const store = params['store']; // benomi or nova
    const task = params['task'];

    if (!data.stores[store]) {
      console.error(`Store ${store} not recognized. Must be benomi or nova.`);
      return;
    }

    if (task === 'ads') {
      if (params['spend']) data.stores[store].ads.spend = parseFloat(params['spend']);
      if (params['round']) data.stores[store].ads.latest_round = params['round'];
      if (params['cvr3']) data.stores[store].ads.cvr3_leads = parseInt(params['cvr3'], 10);
      if (params['sheet_name']) data.stores[store].ads.sheet_name = params['sheet_name'];
      if (params['sheet_url']) data.stores[store].ads.sheet_url = params['sheet_url'];
      console.log(`Updated ads for ${store}`);
    } else if (task === 'quality') {
      const q = data.stores[store].daily_quality;
      if (params['round']) q.latest_round = params['round'];
      if (params['total']) q.total_checked = parseInt(params['total'], 10);
      if (params['passed']) q.passed = parseInt(params['passed'], 10);
      if (params['failed']) q.failed = parseInt(params['failed'], 10);
      if (params['pending']) q.pending = parseInt(params['pending'], 10);
      q.pass_rate = q.total_checked > 0 ? ((q.passed / q.total_checked) * 100).toFixed(1) : 100.0;
      if (params['sheet_name']) q.sheet_name = params['sheet_name'];
      if (params['sheet_url']) q.sheet_url = params['sheet_url'];
      console.log(`Updated quality for ${store}`);
    } else if (task === 'risk') {
      const r = data.stores[store].risk;
      if (params['round']) r.latest_round = params['round'];
      if (params['balance']) r.balance = parseFloat(params['balance']);
      if (params['rfq_quota']) r.rfq_quota = parseInt(params['rfq_quota'], 10);
      if (params['violations'] !== undefined) r.violations = parseInt(params['violations'], 10);
      if (params['order_alerts'] !== undefined) r.order_alerts = parseInt(params['order_alerts'], 10);
      console.log(`Updated risk for ${store}`);
    } else if (task === 'sync') {
      const s = data.stores[store].inquiry_sync;
      if (params['round']) s.latest_round = params['round'];
      if (params['incremental']) s.incremental_count = parseInt(params['incremental'], 10);
      console.log(`Updated inquiry sync for ${store}`);
    }

    saveData(data);
  } else {
    // 默认打印当前看板数据摘要
    console.log('[Dashboard Status]');
    console.log(`Last Synced: ${data.last_synced_at}`);
    console.log(`Benomi Ads: ¥${data.stores.benomi.ads.spend} (${data.stores.benomi.ads.latest_round})`);
    console.log(`Nova Ads: ¥${data.stores.nova.ads.spend} (${data.stores.nova.ads.latest_round})`);
    console.log(`Weekly Checked Inquiries: ${data.weekly_quality.total_inquiries}`);
  }
}

main();
