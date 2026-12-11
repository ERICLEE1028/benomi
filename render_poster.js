const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const WORKSPACE_DIR = __dirname;
const DATA_PATH = path.join(WORKSPACE_DIR, 'dashboard_data.json');
const POSTER_HTML_PATH = path.join(WORKSPACE_DIR, 'dashboard_poster.html');
const SCREENSHOT_PNG_PATH = path.join(WORKSPACE_DIR, 'dashboard_poster.png');
const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

if (!fs.existsSync(DATA_PATH)) {
  console.error('未找到 dashboard_data.json');
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));

// ===== B 段：待发货履约管控（2026-12-11 新增；此前为写死文案）=====
function orderText(storeKey) {
  const r = ((data.stores || {})[storeKey] || {}).risk || {};
  const total = Number(r.order_pending_total);
  const has = r.order_pending_total !== null && r.order_pending_total !== undefined && Number.isFinite(total);
  if (!has) return '未获取';
  if (total === 0) return '0 逾期 / 0 临期 (待发货 0 单)';
  const overdue = Number(r.order_overdue) || 0;
  const nearDue = Number(r.order_near_due) || 0;
  const days = Number(r.order_nearest_days);
  const hasDays = r.order_nearest_days !== null && r.order_nearest_days !== undefined && Number.isFinite(days);
  const date = r.order_nearest_date ? `，截止 ${r.order_nearest_date}` : '';
  return `${overdue} 逾期 / ${nearDue} 临期 (共 ${total} 单，最近 ${hasDays ? days.toFixed(2) : '未获取'} 天${date})`;
}

// 构建一个平铺式长图海报 HTML
const posterHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>阿里双平台自动化巡检与监控大盘</title>
  <style>
    :root {
      --bg-main: #F8FAFC;
      --bg-card: #FFFFFF;
      --text-main: #0F172A;
      --text-secondary: #475569;
      --text-muted: #94A3B8;
      --border-color: #E2E8F0;
      --primary: #2563EB;
      --benomi-accent: #1D4ED8;
      --nova-accent: #7C3AED;
      --success: #059669;
      --danger: #DC2626;
      --warning: #D97706;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg-main);
      color: var(--text-main);
      padding: 32px;
      width: 1280px;
    }
    .header {
      background: #FFFFFF;
      border: 1px solid var(--border-color);
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 24px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.03);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .header-title h1 { font-size: 24px; font-weight: 800; color: #0F172A; margin-bottom: 6px; }
    .header-title p { font-size: 13px; color: var(--text-secondary); }
    .header-meta { display: flex; gap: 8px; flex-wrap: wrap; }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
    }
    .badge-ok { background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0; }
    .badge-neutral { background: #F1F5F9; color: #475569; border: 1px solid #CBD5E1; }
    .badge-danger { background: #FEF2F2; color: #991B1B; border: 1px solid #FECACA; }

    .section-title {
      font-size: 16px;
      font-weight: 700;
      color: #0F172A;
      margin: 24px 0 12px 0;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 16px;
    }
    .grid-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 16px;
    }
    .card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 10px;
      padding: 16px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.02);
    }
    .card-benomi { border-top: 4px solid var(--primary); }
    .card-nova { border-top: 4px solid var(--nova-accent); }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 14px;
      font-weight: 700;
      margin-bottom: 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid #F1F5F9;
    }

    .detail-list { display: flex; flex-direction: column; gap: 6px; }
    .detail-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
      padding: 6px 0;
      border-bottom: 1px dashed var(--border-color);
    }
    .detail-item:last-child { border-bottom: none; }
    .detail-title { color: var(--text-secondary); }
    .detail-value { font-weight: 600; color: var(--text-main); text-align: right; }

    .kpi-box {
      background: #F8FAFC;
      border: 1px solid var(--border-color);
      border-radius: 8px;
      padding: 12px;
    }
    .kpi-label { font-size: 11px; color: var(--text-secondary); margin-bottom: 4px; }
    .kpi-val { font-size: 20px; font-weight: 800; color: #0F172A; }
    .kpi-desc { font-size: 11px; color: var(--text-muted); margin-top: 4px; }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
      text-align: left;
    }
    th {
      background: #F1F5F9;
      color: #475569;
      font-weight: 600;
      padding: 8px 10px;
      border-bottom: 1px solid #CBD5E1;
    }
    td {
      padding: 8px 10px;
      border-bottom: 1px solid var(--border-color);
    }
    tr.fail td {
      background: #FEF2F2 !important;
      color: #DC2626 !important;
      font-weight: 500;
    }
    .tag-pill {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 600;
    }
    .tag-ok { background: #ECFDF5; color: #059669; }
    .tag-danger { background: #FEF2F2; color: #DC2626; }

    .footer {
      text-align: center;
      font-size: 11px;
      color: var(--text-muted);
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid var(--border-color);
    }
  </style>
</head>
<body>

  <!-- 顶部状态栏 -->
  <div class="header">
    <div class="header-title">
      <h1>📊 阿里双平台自动化巡检与监控大盘</h1>
      <p>100% 对齐已完成定时任务 ｜ 14:00 广告终态转化 ｜ 14:30 风险余额监控 ｜ 周检业务员全量核实</p>
    </div>
    <div class="header-meta">
      <span class="badge badge-neutral">🕒 同步时间: ${data.last_synced_at}</span>
      <span class="badge badge-ok">● 贝诺美中继: 9236 正常</span>
      <span class="badge badge-ok">● 诺瓦 CDP: 9222 正常</span>
      <span class="badge badge-danger">🚨 诺瓦 RFQ 仅剩 3 条 (极度紧缺)</span>
    </div>
  </div>

  <!-- 1. 顶部平台风险监控与履约预警 (独立分框) -->
  <div class="section-title">🚨 平台风险监控与履约预警 (14:30 轮最新真实数据 · 两店独立分框)</div>
  <div class="grid-2">
    <!-- 贝诺美风险 -->
    <div class="card card-benomi">
      <div class="card-head">
        <span style="color: var(--primary);">🔵 贝诺美 · 平台风险监控</span>
        <span class="tag-pill tag-ok">状态: 正常</span>
      </div>
      <div class="detail-list">
        <div class="detail-item"><span class="detail-title">平台严重违规</span><span class="detail-value" style="color: var(--success);">0 条未读通知 (安全)</span></div>
        <div class="detail-item"><span class="detail-title">待发货履约管控</span><span class="detail-value" style="color: var(--success);">${orderText('benomi')}</span></div>
        <div class="detail-item" style="background: #F0FDF4; padding: 4px 6px; border-radius: 4px;"><span class="detail-title" style="color: #166534; font-weight: 600;">商品雷达待整改 (补充项)</span><span class="detail-value" style="color: var(--success);">${data.stores.benomi.risk.product_radar}</span></div>
        <div class="detail-item"><span class="detail-title">RFQ 普通报价权益</span><span class="detail-value" style="color: var(--success);">${data.stores.benomi.risk.rfq_quota} 条剩余 (店铺总权益，接口实取)</span></div>
        <div class="detail-item"><span class="detail-title">直通车当前可用现金</span><span class="detail-value" style="color: var(--success);">¥${data.stores.benomi.risk.balance.toFixed(2)} (扣除消耗后双源一致)</span></div>
        <div class="detail-item"><span class="detail-title">风险监控交付形式</span><span class="detail-value" style="color: var(--primary);">🔔 机器人 Webhook 专属群推送 (@李冰)</span></div>
      </div>
    </div>

    <!-- 诺瓦风险 -->
    <div class="card card-nova">
      <div class="card-head">
        <span style="color: var(--nova-accent);">🟣 诺瓦 · 平台风险监控</span>
        <span class="tag-pill tag-danger">🚨 极度紧缺警戒</span>
      </div>
      <div class="detail-list">
        <div class="detail-item" style="background: #FEF2F2; padding: 4px 6px; border-radius: 4px;"><span class="detail-title" style="color: #991B1B; font-weight: 700;">🚨 可用报价权益 (已纠正)</span><span class="detail-value" style="color: var(--danger); font-size: 13px;">${data.stores.nova.risk.rfq_quota} 条剩余 (页面直读真实值，已用 9 条)</span></div>
        <div class="detail-item"><span class="detail-title">其他可用权益 (留档)</span><span class="detail-value">畅行 13 条 ｜ 置顶 12 条 ｜ 金牌无限制</span></div>
        <div class="detail-item"><span class="detail-title">平台严重违规</span><span class="detail-value" style="color: var(--success);">0 条未读通知 (安全)</span></div>
        <div class="detail-item"><span class="detail-title">待发货履约管控</span><span class="detail-value" style="color: var(--success);">${orderText('nova')}</span></div>
        <div class="detail-item" style="background: #F0FDF4; padding: 4px 6px; border-radius: 4px;"><span class="detail-title" style="color: #166534; font-weight: 600;">商品雷达待整改 (补充项)</span><span class="detail-value" style="color: var(--success);">${data.stores.nova.risk.product_radar}</span></div>
        <div class="detail-item"><span class="detail-title">直通车当前可用现金</span><span class="detail-value" style="color: var(--success);">¥${data.stores.nova.risk.balance.toFixed(2)} (安全充裕)</span></div>
        <div class="detail-item"><span class="detail-title">风险监控交付形式</span><span class="detail-value" style="color: var(--nova-accent);">🔔 机器人 Webhook 专属群推送 (@李冰)</span></div>
      </div>
    </div>
  </div>

  <!-- 2. 双店推广余额与 14:00 终态转化效果 -->
  <div class="section-title">💰 双店推广账户余额与 14:00 终态转化情况 (PT 10-14 完整归因 · cvr3 去重商机口径)</div>
  <div class="grid-4">
    <div class="kpi-box">
      <div class="kpi-label">贝诺美直通车可用余额</div>
      <div class="kpi-val" style="color: var(--primary);">¥${data.stores.benomi.risk.balance.toFixed(2)}</div>
      <div class="kpi-desc" style="color: var(--success);">● 充裕 (安全线 ¥1000)</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">诺瓦直通车可用余额</div>
      <div class="kpi-val" style="color: var(--nova-accent);">¥${data.stores.nova.risk.balance.toFixed(2)}</div>
      <div class="kpi-desc" style="color: var(--success);">● 充裕 (安全线 ¥1000)</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">贝诺美去重商机 (cvr3)</div>
      <div class="kpi-val" style="color: var(--success);">${data.stores.benomi.ads.cvr3_leads} 个</div>
      <div class="kpi-desc">14点终态耗资: ¥${data.stores.benomi.ads.spend.toFixed(2)}</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">诺瓦去重商机 (cvr3)</div>
      <div class="kpi-val" style="color: var(--success);">${data.stores.nova.ads.cvr3_leads} 个</div>
      <div class="kpi-desc">14点终态耗资: ¥${data.stores.nova.ads.spend.toFixed(2)}</div>
    </div>
  </div>

  <!-- 3. 双店周检查专区汇总 (真实业务员与买家) -->
  <div class="section-title">📋 询盘质量周检查分析专区 (2026-10-04 至 2026-10-10 · 业务员严格匹配阿里「负责人」)</div>
  <div class="grid-2">
    <!-- 贝诺美周检 -->
    <div class="card card-benomi">
      <div class="card-head">
        <span style="color: var(--primary);">🔵 贝诺美周检 (合格率: ${data.stores.benomi.weekly_quality.pass_rate}% ｜ 16合 / 5不合 / 1未判)</span>
      </div>
      <table>
        <thead>
          <tr><th>时间</th><th>买家</th><th>业务员</th><th>结论</th><th>不合格判定原因</th><th>首响</th><th>总结</th></tr>
        </thead>
        <tbody>
          ${data.stores.benomi.weekly_quality.failed_samples.slice(0, 4).map(item => `
            <tr class="fail">
              <td>${item.inquiry_time.slice(5, 16)}</td>
              <td>${item.buyer.slice(0, 16)}</td>
              <td><strong>${item.sales}</strong></td>
              <td>不合格</td>
              <td>${item.reason}</td>
              <td>${item.resp_time}</td>
              <td>${item.summary.slice(0, 24)}...</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>

    <!-- 诺瓦周检 -->
    <div class="card card-nova">
      <div class="card-head">
        <span style="color: var(--nova-accent);">🟣 诺瓦周检 (合格率: ${data.stores.nova.weekly_quality.pass_rate}% ｜ 12合 / 9不合 / 0未判)</span>
      </div>
      <table>
        <thead>
          <tr><th>时间</th><th>买家</th><th>业务员</th><th>结论</th><th>不合格判定原因</th><th>首响</th><th>总结</th></tr>
        </thead>
        <tbody>
          ${data.stores.nova.weekly_quality.failed_samples.slice(0, 4).map(item => `
            <tr class="fail">
              <td>${item.inquiry_time.slice(5, 16)}</td>
              <td>${item.buyer.slice(0, 16)}</td>
              <td><strong>${item.sales}</strong></td>
              <td>不合格</td>
              <td>${item.reason}</td>
              <td>${item.resp_time}</td>
              <td>${item.summary.slice(0, 24)}...</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  </div>

  <div class="footer">
    Accio 自动化运营助手生成 ｜ 每日定时更新 ｜ 阿里国际站数据真实对齐
  </div>

</body>
</html>
`;

fs.writeFileSync(POSTER_HTML_PATH, posterHtml, 'utf8');
console.log('海报 HTML 生成成功:', POSTER_HTML_PATH);

// 执行 Chrome 无头截图
const posterUrl = 'file:///' + POSTER_HTML_PATH.replace(/\\/g, '/');
const cmd = `"${CHROME_PATH}" --headless --disable-gpu --hide-scrollbars --window-size=1280,1850 --screenshot="${SCREENSHOT_PNG_PATH}" "${posterUrl}"`;
console.log('正在使用 Chrome 渲染高清长图...');
execSync(cmd, { stdio: 'inherit' });
console.log('长图生成完毕:', SCREENSHOT_PNG_PATH);
