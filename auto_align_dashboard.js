/**
 * 定时任务与看板全自动对齐与重新构建引擎 (auto_align_dashboard.js - 增强版)
 * 职责：
 * 1. 自动对齐广告快照最新轮次（如 round1016-9 / round1015-14）
 * 2. 自动对齐平台风险监控最新数据（支持 direct_answer.md / 03_直通车余额 / 04_RFQ权益 等多源解析）
 * 3. 自动对齐询盘质检（日检与周检）最新结果与真实在线表格链接
 * 4. 自动刷新 dashboard_data.json
 * 5. 调用 build_complete_dashboard.js 生成 dashboard.html 并同步 index.html
 * 6. 自动 Git Commit 并 Push 到 GitHub
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const WORKSPACE_DIR = __dirname;
const DASHBOARD_DATA_PATH = path.join(WORKSPACE_DIR, 'dashboard_data.json');
const BUILD_SCRIPT_PATH = path.join(WORKSPACE_DIR, 'build_complete_dashboard.js');

const ADS_DIR = 'C:/Users/Administrator/AccioWork/automation-2026-10-09-14-00-01-306-8ccbce24';
const RISK_DIR = 'C:/Users/Administrator/AccioWork/automation-2026-10-09-14-30-00-987-8c02253d/deliveries';
const QUALITY_DIR = 'C:/Users/Administrator/AccioWork/automation-2026-10-09-11-40-30-647-ed157fa9';

// 1. 对齐广告数据
function alignAdsData(dashboardData) {
  if (!fs.existsSync(ADS_DIR)) return false;
  const entries = fs.readdirSync(ADS_DIR);
  const roundDirs = entries
    .filter(name => name.startsWith('round') && fs.statSync(path.join(ADS_DIR, name)).isDirectory())
    .map(name => ({
      name,
      path: path.join(ADS_DIR, name),
      mtime: fs.statSync(path.join(ADS_DIR, name)).mtimeMs
    }))
    .sort((a, b) => b.mtime - a.mtime);

  if (roundDirs.length === 0) return false;
  const latestDir = roundDirs[0].path;
  const roundName = roundDirs[0].name;

  // 贝诺美
  const benomiState = path.join(latestDir, 'benomi', 'build_state.json');
  if (fs.existsSync(benomiState)) {
    try {
      const state = JSON.parse(fs.readFileSync(benomiState, 'utf-8'));
      dashboardData.stores.benomi.ads.spend = parseFloat(state.total_cost || 0);
      dashboardData.stores.benomi.ads.cvr3_leads = parseInt(state.total_cvr3 || 0, 10);
      dashboardData.stores.benomi.ads.active_campaigns = state.spend_campaigns || 2;
      dashboardData.stores.benomi.ads.latest_round = `${roundName.includes('-9') ? '09:00' : '14:00'} 轮 (PT ${state.pt_date} 真实数据)`;
       if (state.doc_url) dashboardData.stores.benomi.ads.sheet_url = state.doc_url;
       // 表名/日期随本轮新建表格同步（避免看板残留旧日期表名）
       if (state.doc_name) dashboardData.stores.benomi.ads.sheet_name = state.doc_name;
       if (state.pt_date) dashboardData.stores.benomi.ads.date = state.pt_date;

       // 提取广告快照中的直通车账户实时余额（2026-10-20 用户要求：随广告快照一并统计并同步看板）
      // 优先 build_state.balance（prep 阶段从 account_balance.cashBalance 解析），兜底 ads-daily.json
      let benomiAdsBal = (typeof state.balance === 'number') ? state.balance : null;
      let benomiAdsTs = Date.parse(state.snapshot || '') || 0;
      const benomiDailyFile = path.join(latestDir, 'benomi', 'ads-daily.json');
      if (fs.existsSync(benomiDailyFile)) {
        try {
          const adsDaily = JSON.parse(fs.readFileSync(benomiDailyFile, 'utf-8'));
          if (benomiAdsBal === null && adsDaily.account_balance && adsDaily.account_balance.cashBalance) {
            benomiAdsBal = parseFloat(adsDaily.account_balance.cashBalance);
          }
          if (!benomiAdsTs) benomiAdsTs = fs.statSync(benomiDailyFile).mtimeMs;
        } catch(e) {}
      }
      if (benomiAdsBal !== null) {
        // 只在新于看板现有余额来源时覆盖（避免 9 点快照把更新一轮的余额冲掉）
        const prevAt = dashboardData.stores.benomi.risk.balance_at || 0;
        if (benomiAdsTs >= prevAt) {
          dashboardData.stores.benomi.risk.balance = benomiAdsBal;
          dashboardData.stores.benomi.risk.balance_source = `广告消耗快照 (${roundName.includes('-9') ? '09:00' : '14:00'}轮)`;
          dashboardData.stores.benomi.risk.balance_at = benomiAdsTs;
        }
      }

      console.log(`[AutoAlign] 贝诺美广告已对齐: ${dashboardData.stores.benomi.ads.latest_round}, 消耗: ¥${state.total_cost}`);
    } catch (e) {
      console.error('[AutoAlign] 解析贝诺美广告失败:', e.message);
    }
  }

  // 诺瓦
  const novaState = path.join(latestDir, 'nova', 'build_state.json');
  if (fs.existsSync(novaState)) {
    try {
      const state = JSON.parse(fs.readFileSync(novaState, 'utf-8'));
      dashboardData.stores.nova.ads.spend = parseFloat(state.total_cost || 0);
      dashboardData.stores.nova.ads.cvr3_leads = parseInt(state.total_cvr3 || 0, 10);
      dashboardData.stores.nova.ads.active_campaigns = state.spend_campaigns || 1;
      dashboardData.stores.nova.ads.latest_round = `${roundName.includes('-9') ? '09:00' : '14:00'} 轮 (PT ${state.pt_date} 真实数据)`;
       if (state.doc_url) dashboardData.stores.nova.ads.sheet_url = state.doc_url;
       // 表名/日期随本轮新建表格同步（避免看板残留旧日期表名）
       if (state.doc_name) dashboardData.stores.nova.ads.sheet_name = state.doc_name;
       if (state.pt_date) dashboardData.stores.nova.ads.date = state.pt_date;


      // 提取广告快照中的直通车账户实时余额（2026-10-20 用户要求：随广告快照一并统计并同步看板）
      let novaAdsBal = (typeof state.balance === 'number') ? state.balance : null;
      let novaAdsTs = Date.parse(state.snapshot || '') || 0;
      const novaDailyFile = path.join(latestDir, 'nova', 'ads-daily.json');
      if (fs.existsSync(novaDailyFile)) {
        try {
          const adsDaily = JSON.parse(fs.readFileSync(novaDailyFile, 'utf-8'));
          if (novaAdsBal === null && adsDaily.account_balance && adsDaily.account_balance.cashBalance) {
            novaAdsBal = parseFloat(adsDaily.account_balance.cashBalance);
          }
          if (!novaAdsTs) novaAdsTs = fs.statSync(novaDailyFile).mtimeMs;
        } catch(e) {}
      }
      if (novaAdsBal !== null) {
        const prevAt = dashboardData.stores.nova.risk.balance_at || 0;
        if (novaAdsTs >= prevAt) {
          dashboardData.stores.nova.risk.balance = novaAdsBal;
          dashboardData.stores.nova.risk.balance_source = `广告消耗快照 (${roundName.includes('-9') ? '09:00' : '14:00'}轮)`;
          dashboardData.stores.nova.risk.balance_at = novaAdsTs;
        }
      }

      console.log(`[AutoAlign] 诺瓦广告已对齐: ${dashboardData.stores.nova.ads.latest_round}, 消耗: ¥${state.total_cost}`);
    } catch (e) {
      console.error('[AutoAlign] 解析诺瓦广告失败:', e.message);
    }
  }

  return true;
}

// 2. 对齐风险监控数据
function alignRiskData(dashboardData) {
  if (!fs.existsSync(RISK_DIR)) return false;
  const dateDirs = fs.readdirSync(RISK_DIR)
    .filter(d => /^\d{8}$/.test(d) && fs.statSync(path.join(RISK_DIR, d)).isDirectory())
    .sort().reverse();
  if (dateDirs.length === 0) return false;

  const todayDir = path.join(RISK_DIR, dateDirs[0]);
  // 轮次目录选取：用「目录内最新文件时间」而非目录自身 mtime
  // （2026-10-19 修正：Windows 下覆盖已有文件不会更新目录 mtime，导致新一轮被判为旧轮）
  const runEntries = fs.readdirSync(todayDir)
    .filter(name => name.startsWith('risk-'))
    .map(name => {
      const p = path.join(todayDir, name);
      let newest = 0;
      try {
        fs.readdirSync(p).forEach((f) => {
          try {
            const st = fs.statSync(path.join(p, f));
            if (st.isFile() && st.mtimeMs > newest) newest = st.mtimeMs;
          } catch (e) {}
        });
      } catch (e) {}
      let dirM = 0;
      try { dirM = fs.statSync(p).mtimeMs; } catch (e) {}
      return { name, path: p, mtime: Math.max(newest, dirM) };
    })
    .sort((a, b) => b.mtime - a.mtime);

  if (runEntries.length === 0) return false;
  const targetDir = runEntries[0].path;
  const runName = runEntries[0].name;
  const roundLabel = runName.includes('-1000') ? '10:00 轮' : '14:30 轮';
  // 本轮风险监控的数据新鲜度（用于与广告快照余额比较，谁新用谁）
  const riskTs = runEntries[0].mtime;

  dashboardData.stores.benomi.risk.latest_round = roundLabel;
  dashboardData.stores.nova.risk.latest_round = roundLabel;

  // 1. 读取贝诺美
  // 优先读取结构化 benomi_C_bal.json
  // 余额「按新鲜度取胜」：风险监控只在比现有来源更新时覆盖（2026-10-20 起广告快照也写余额）
  let benomiRiskBal = null;
  const bBalJson = path.join(targetDir, 'benomi_C_bal.json');
  if (fs.existsSync(bBalJson)) {
    try {
      let raw = fs.readFileSync(bBalJson, 'utf8');
      if (raw.startsWith('__BAL_RESULT__')) raw = raw.replace('__BAL_RESULT__', '');
      let balObj = JSON.parse(raw);
      // 2026-10-21 修正：子代理可能写出 {segment, raw_bal_result:{...}} 嵌套结构
      if (balObj && balObj.raw_bal_result && typeof balObj.raw_bal_result === 'object') balObj = balObj.raw_bal_result;
      if (balObj.cashBalanceNum) benomiRiskBal = balObj.cashBalanceNum;
      else if (balObj.cashBalance) benomiRiskBal = parseFloat(balObj.cashBalance);
    } catch(e) {}
  } else {
    const bBalMd = path.join(targetDir, '03_直通车余额明细_贝诺美.md');
    if (fs.existsSync(bBalMd)) {
      try {
        const text = fs.readFileSync(bBalMd, 'utf8');
        const m = text.match(/cashBalance\s*=\s*([\d.]+)/) || text.match(/当前可用现金\s*\|\s*([\d.]+)/);
        if (m) benomiRiskBal = parseFloat(m[1]);
      } catch(e) {}
    } else {
      const directAnswer = path.join(targetDir, 'direct_answer.md');
      if (fs.existsSync(directAnswer)) {
        try {
          const text = fs.readFileSync(directAnswer, 'utf8');
          const bBal = text.match(/cashBalance=([\d.]+)/);
          if (bBal) benomiRiskBal = parseFloat(bBal[1]);
        } catch (e) {}
      }
    }
  }

  // 读取贝诺美 RFQ
  const bRfqMd = path.join(targetDir, '04_RFQ权益明细_贝诺美.md');
  if (fs.existsSync(bRfqMd)) {
    try {
      const text = fs.readFileSync(bRfqMd, 'utf8');
      const m = text.match(/可用报价权益[」」]?\s*\|\s*(\d+)\s*条/);
      if (m) dashboardData.stores.benomi.risk.rfq_quota = parseInt(m[1], 10);
    } catch(e) {}
  }
  // 贝诺美「本月已用 / 到期时间」→ 从本轮结构化 JSON 解析（2026-10-19 修正：原先写死）
  {
    let applied = false;
    const bRfqJson = path.join(targetDir, 'benomi_D_equity.json');
    if (fs.existsSync(bRfqJson)) {
      try {
        const d = JSON.parse(fs.readFileSync(bRfqJson, 'utf8'));
        const q = parseInt(d.availableQuoteEquity, 10);
        const qFromBase = parseInt(String(d.availBase || '').replace(/[^\d]/g, ''), 10);
        const qFinal = !isNaN(q) ? q : qFromBase;
        if (!isNaN(qFinal)) {
          dashboardData.stores.benomi.risk.rfq_quota = qFinal;
          dashboardData.stores.benomi.risk.rfq_warning = `普通报价权益剩余 ${qFinal} 条`;
        }
        // 优先：按「权益使用明细」原始行现算（结构稳定，不受 usageByAccount 形状漂移影响）
        if (!applied && Array.isArray(d.equityPages) && d.equityPages.length) {
          const allRows = [];
          d.equityPages.forEach((pg) => { if (pg && Array.isArray(pg.rows)) pg.rows.forEach((r) => allRows.push(r)); });
          if (allRows.length) {
            const usage = computeRfqUsageFromRows(allRows, pacificMonthKey());
            dashboardData.stores.benomi.risk.rfq_used_detail = fmtRfqUsedDetail(usage);
            applied = true;
          }
        }
        // 兜底：usageByAccount 若为 {姓名: 条数} 的简单字典（注意：子代理偶尔返回 {account,count,quantity} 单条对象，需排除）
        if (!applied && d.usageByAccount && typeof d.usageByAccount === 'object' && !Array.isArray(d.usageByAccount)) {
          const by = {};
          let total = 0;
          Object.keys(d.usageByAccount).forEach((k) => {
            const v = d.usageByAccount[k];
            const n = (typeof v === 'number') ? v : parseInt(v, 10);
            if (Number.isFinite(n) && n > 0) { by[k] = n; total += n; }
          });
          if (total > 0) { dashboardData.stores.benomi.risk.rfq_used_detail = fmtRfqUsedDetail({ total, by }); applied = true; }
        }
        const exp = extractExpireDate(d.expiryText || d.expiryNotice);
        if (exp) dashboardData.stores.benomi.risk.rfq_expire = exp;
      } catch (e) {
        console.error('[AutoAlign] 解析 benomi_D_equity.json 失败:', e.message);
      }
    }
    if (!applied) {
      const bRfqMd2 = path.join(targetDir, '04_RFQ权益明细_贝诺美.md');
      if (fs.existsSync(bRfqMd2)) {
        try {
          const text = fs.readFileSync(bRfqMd2, 'utf8');
          const exp = extractExpireDate(text);
          if (exp) dashboardData.stores.benomi.risk.rfq_expire = exp;
          const sum = text.match(/合计\s*(\d+)\s*=\s*页面/);
          if (sum) dashboardData.stores.benomi.risk.rfq_used_detail = `本月已用 ${parseInt(sum[1], 10)} 条`;
        } catch (e) {}
      }
    }
  }
  // 2026-11-17 修正：原为写死 0，改为按本轮落盘的 benomi_E_radar.json 解析（解析失败保留原值）
  try {
    const bRadarJson = path.join(targetDir, 'benomi_E_radar.json');
    let radarText = null;
    if (fs.existsSync(bRadarJson)) {
      const rj = JSON.parse(fs.readFileSync(bRadarJson, 'utf8'));
      radarText = (rj.taskLines || rj.lines || []).join('\n');
    }
    if (radarText) {
      const mAll = radarText.match(/全部\((\d+)\)/);
      const mRisk = radarText.match(/下架\/删品风险\((\d+)\)/) || radarText.match(/下架\/删品风险\s*(\d+)(?!\s*问题)/);
      const mPick = mRisk || mAll;
      if (mPick) {
        const n = parseInt(mPick[1], 10);
        dashboardData.stores.benomi.risk.product_radar = n === 0
          ? '0 个 (暂无待整改任务)'
          : `${n} 个${mRisk ? ` (下架/删品风险 ${mRisk[1]})` : ''}`;
      } else if (/暂无待整改任务/.test(radarText)) {
        dashboardData.stores.benomi.risk.product_radar = '0 个 (暂无待整改任务)';
      }
    }
  } catch (e) { console.error('[AutoAlign] 解析 benomi_E_radar.json 失败:', e.message); }
  if (benomiRiskBal !== null && riskTs >= (dashboardData.stores.benomi.risk.balance_at || 0)) {
    dashboardData.stores.benomi.risk.balance = benomiRiskBal;
    dashboardData.stores.benomi.risk.balance_source = `风险监控 (${roundLabel})`;
    dashboardData.stores.benomi.risk.balance_at = riskTs;
  }
  console.log(`[AutoAlign] 贝诺美风险监控已对齐 (${roundLabel}): 余额 ¥${dashboardData.stores.benomi.risk.balance}, RFQ: ${dashboardData.stores.benomi.risk.rfq_quota}条`);

  // 2. 读取诺瓦
  let novaRiskBal = null;
  // 2026-10-21 修正：优先读 cdp_run.js 产出的 nova_raw.json 的 bal 段（结构化），
  // 原实现只认 md 里「当前可用现金 | <数字>」，本仓库 md 习惯写「¥4214.83」→ 正则不匹配 → 长期沿用旧余额
  const nRawJson = path.join(targetDir, 'nova_raw.json');
  if (fs.existsSync(nRawJson)) {
    try {
      const rawObj = JSON.parse(fs.readFileSync(nRawJson, 'utf8'));
      const balRaw = rawObj && rawObj.bal;
      if (typeof balRaw === 'string' && balRaw.trim()) {
        const parsed = JSON.parse(balRaw.replace('__BAL_RESULT__', ''));
        if (parsed && parsed.cashBalanceNum) novaRiskBal = parsed.cashBalanceNum;
        else if (parsed && parsed.cashBalance) novaRiskBal = parseFloat(parsed.cashBalance);
      } else if (balRaw && typeof balRaw === 'object' && balRaw.cashBalanceNum) {
        novaRiskBal = balRaw.cashBalanceNum;
      }
    } catch (e) {}
  }
  if (novaRiskBal === null) {
    const nBalMd = path.join(targetDir, '03_直通车余额明细_诺瓦.md');
    if (fs.existsSync(nBalMd)) {
      try {
        const text = fs.readFileSync(nBalMd, 'utf8');
        const bal = text.match(/当前可用现金\s*\|\s*[¥￥]?\s*([\d.]+)/);
        if (bal) novaRiskBal = parseFloat(bal[1]);
      } catch (e) {}
    }
  }

  // 诺瓦 RFQ (优先结构化 JSON)
  const nRfqJson = path.join(targetDir, 'nova_equity_full.json');
  if (fs.existsSync(nRfqJson)) {
    try {
      const full = JSON.parse(fs.readFileSync(nRfqJson, 'utf8'));
      if (full.overview && full.overview.availBase) {
        const num = parseInt(full.overview.availBase.replace(/[^\d]/g, ''), 10);
        if (!isNaN(num)) dashboardData.stores.nova.risk.rfq_quota = num;
      }
      // 「本月已用」由权益使用明细动态统计（2026-10-19 修正：原先写死 9 条/3-3-3）
      {
        const mk = full.monthKey || pacificMonthKey();
        if (full.usage && Array.isArray(full.usage.rowsAll)) {
          const detail = fmtRfqUsedDetail(computeRfqUsageFromRows(full.usage.rowsAll, mk));
          if (detail) dashboardData.stores.nova.risk.rfq_used_detail = detail;
        }
        const nExp = extractExpireDate(full.overview && full.overview.expiryNotice);
        if (nExp) dashboardData.stores.nova.risk.rfq_expire = nExp;
      }
      dashboardData.stores.nova.risk.product_radar = '0 个 (暂无待整改任务)';
      dashboardData.stores.nova.risk.status = dashboardData.stores.nova.risk.rfq_quota < 5 ? 'warning' : 'normal';
      dashboardData.stores.nova.risk.rfq_warning = dashboardData.stores.nova.risk.rfq_quota < 5 ? '可用报价权益紧缺' : '权益充裕';
      console.log(`[AutoAlign] 诺瓦风险监控已对齐 (${roundLabel}): 余额 ¥${dashboardData.stores.nova.risk.balance}, RFQ: ${dashboardData.stores.nova.risk.rfq_quota}条`);
    } catch (e) {
      console.error('[AutoAlign] 解析 nova_equity_full.json 失败:', e.message);
    }
  } else {
    const nRfqMd = path.join(targetDir, '04_RFQ权益明细_诺瓦.md');
    if (fs.existsSync(nRfqMd)) {
      try {
        const text = fs.readFileSync(nRfqMd, 'utf8');
        const quota = text.match(/可用报价权益[」」]?\s*\|\s*(\d+)\s*条/);
        if (quota) dashboardData.stores.nova.risk.rfq_quota = parseInt(quota[1], 10);
        const exp2 = extractExpireDate(text);
        if (exp2) dashboardData.stores.nova.risk.rfq_expire = exp2;
        const sum2 = text.match(/合计\s*(\d+)\s*=\s*页面/);
        if (sum2) dashboardData.stores.nova.risk.rfq_used_detail = `本月已用 ${parseInt(sum2[1], 10)} 条`;
        dashboardData.stores.nova.risk.product_radar = '0 个 (暂无待整改任务)';
      } catch (e) {}
    }
  }

  if (novaRiskBal !== null && riskTs >= (dashboardData.stores.nova.risk.balance_at || 0)) {
    dashboardData.stores.nova.risk.balance = novaRiskBal;
    dashboardData.stores.nova.risk.balance_source = `风险监控 (${roundLabel})`;
    dashboardData.stores.nova.risk.balance_at = riskTs;
  }

  // ===== B 段：待发货履约管控（2026-12-11 新增；此前看板这行是写死文案，从未接过真实数据） =====
  // 贝诺美读本轮 benomi_B_order.txt（__ORDER_RESULT__ 前缀），诺瓦读 nova_raw.json 的 order 段
  (function alignOrderSegments() {
    function parseSeg(raw) {
      if (raw === null || raw === undefined) return null;
      const t = String(raw).trim();
      const i = t.indexOf('{');
      if (i < 0) return null;
      try { return JSON.parse(t.slice(i)); } catch (e) { return null; }
    }
    function apply(storeKey, obj, srcLabel) {
      if (!obj) return false;
      const total = Number(obj.pendingTotal);
      if (!Number.isFinite(total)) return false;
      const risk = dashboardData.stores[storeKey].risk;
      const rows = Array.isArray(obj.rows) ? obj.rows : [];
      const overdue = rows.filter((r) => r && r.overdue === true).length;
      const nearDue = rows.filter((r) => r && r.alert === true && r.overdue !== true).length;
      risk.order_pending_total = total;
      risk.order_overdue = overdue;
      risk.order_near_due = nearDue;
      risk.order_alerts = overdue + nearDue;
      const oud = Number(obj.officialUnDeliveryCount);
      risk.order_official_undelivered = Number.isFinite(oud) ? oud : null;
      const nd = obj.nearestDeadline || null;
      if (nd) {
        const d = Number(nd.remainingDays);
        risk.order_nearest_days = Number.isFinite(d) ? Math.round(d * 100) / 100 : null;
        const dm = String(nd.shipDeadlineText || '').match(/(\d{4}-\d{2}-\d{2})/);
        risk.order_nearest_date = dm ? dm[1] : null;
        risk.order_nearest_order = nd.orderId || null;
        risk.order_nearest_amount = nd.amount || null;
        risk.order_nearest_route = (nd.buyerCountry || '–') + '→' + (nd.shipTo || '–');
      } else {
        risk.order_nearest_days = null;
        risk.order_nearest_date = null;
        risk.order_nearest_order = null;
        risk.order_nearest_amount = null;
        risk.order_nearest_route = null;
      }
      risk.order_segment_at = obj.capturedAtISO || null;
      risk.order_source = srcLabel;
      risk.order_truncated = obj.truncated === true;
      console.log(`[AutoAlign] ${srcLabel} 发货段已对齐: 待发货 ${total} 单，逾期 ${overdue}，临期 ${nearDue}，最近 ${risk.order_nearest_days} 天（${risk.order_nearest_date || '–'}）`);
      return true;
    }

    // 贝诺美
    let bOk = false;
    const bTxt = path.join(targetDir, 'benomi_B_order.txt');
    const bJson = path.join(targetDir, 'benomi_B_order.json');
    if (fs.existsSync(bTxt)) bOk = apply('benomi', parseSeg(fs.readFileSync(bTxt, 'utf8')), 'benomi_B_order.txt');
    if (!bOk && fs.existsSync(bJson)) bOk = apply('benomi', parseSeg(fs.readFileSync(bJson, 'utf8')), 'benomi_B_order.json');
    if (!bOk) console.warn('[AutoAlign] 贝诺美发货段缺失 → 看板该行保持上一轮值（不写 0）');

    // 诺瓦
    let nOk = false;
    const nRaw = path.join(targetDir, 'nova_raw.json');
    if (fs.existsSync(nRaw)) {
      try {
        const rawObj = JSON.parse(fs.readFileSync(nRaw, 'utf8'));
        nOk = apply('nova', parseSeg(rawObj.order), 'nova_raw.json(order)');
      } catch (e) { }
    }
    if (!nOk) console.warn('[AutoAlign] 诺瓦发货段缺失 → 看板该行保持上一轮值（不写 0）');
  })();

  // ===== F 段：退款/售后「进行中」单量（2026-10-29 新增，两店各自独立、按文件 mtime 取新） =====
  ['benomi', 'nova'].forEach((st) => {
    const fPath = path.join(targetDir, st + '_F_refund.json');
    const cur = dashboardData.stores[st].refund || {};
    if (!fs.existsSync(fPath)) {
      // 本轮没跑 F 段 → 保留上一轮数据，但标注轮次；从未有过则标未获取
      if (cur.total === undefined) {
        dashboardData.stores[st].refund = Object.assign({
          available: false, total: null, breakdown_text: '纠纷 – ｜ 拒付 – ｜ 售后 –',
          terminal_text: '', items: [], captured_at: '', round: roundLabel, at: 0
        }, cur);
      }
      return;
    }
    try {
      const f = JSON.parse(fs.readFileSync(fPath, 'utf8'));
      const fTs = fs.statSync(fPath).mtimeMs;
      if (fTs < (cur.at || 0)) return; // 旧文件不覆盖新数据
      const ip = f.in_progress || {};
      const numOrNull = (v) => (Number.isFinite(v) ? v : null);
      dashboardData.stores[st].refund = {
        available: true,
        ok: !!f.ok,
        total: numOrNull(ip.total),
        dispute: numOrNull(ip.dispute),
        chargeback: numOrNull(ip.chargeback),
        aftersales: numOrNull(ip.aftersales),
        breakdown_text: f.breakdown_text || '',
        terminal_text: f.terminal_text || '',
        items: Array.isArray(f.in_progress_items) ? f.in_progress_items : [],
        captured_at: f.captured_at || '',
        round: roundLabel,
        at: fTs
      };
      console.log(`[AutoAlign] ${st} 退款/售后已对齐 (${roundLabel}): 进行中 ${ip.total} 条 (${f.breakdown_text})`);
    } catch (e) {
      console.error('[AutoAlign] 解析 ' + st + '_F_refund.json 失败:', e.message);
    }
  });

  // ===== G 段：新增不足五星评价（2026-10-29 新增，两店各自独立、按文件 mtime 取新） =====
  ['benomi', 'nova'].forEach((st) => {
    const gPath = path.join(targetDir, st + '_G_review.json');
    const curRev = dashboardData.stores[st].review || {};
    if (!fs.existsSync(gPath)) {
      if (curRev.new_count === undefined) {
        dashboardData.stores[st].review = Object.assign({
          available: false, new_count: null, items: [],
          at: 0, round: roundLabel
        }, curRev);
      }
      return;
    }
    try {
      const g = JSON.parse(fs.readFileSync(gPath, 'utf8'));
      const gTs = fs.statSync(gPath).mtimeMs;
      if (gTs < (curRev.at || 0)) return;
      // 不再写入店铺评分（用户 2026-10-29：看板不展示店铺评分）
      dashboardData.stores[st].review = {
        available: true,
        ok: !!g.ok,
        new_count: Number.isFinite(g.new_count) ? g.new_count : 0,
        low_star_total: Number.isFinite(g.low_star_total) ? g.low_star_total : null,
        items: Array.isArray(g.new_items) ? g.new_items : [],
        window_items: Array.isArray(g.low_star_items) ? g.low_star_items : [],
        window_days: Number.isFinite(g.window_days) ? g.window_days : 30,
        window_start: g.window_start || '',
        in_window_count: Number.isFinite(g.in_window_count) ? g.in_window_count : null,
        latest_time: g.latest_time || '',
        captured_at: g.at || '',
        round: roundLabel,
        at: gTs
      };
      console.log(`[AutoAlign] ${st} 评价已对齐 (${roundLabel}): 近 ${dashboardData.stores[st].review.window_days} 天新增差评 ${g.new_count} 条（窗口内 ${g.in_window_count} 条评价）`);
    } catch (e) {
      console.error('[AutoAlign] 解析 ' + st + '_G_review.json 失败:', e.message);
    }
  });

  return true;
}

// ===== RFQ「本月已用」动态解析辅助（2026-10-19 修正：不再写死） =====

// 以美西时间取当前月份键 YYYY-MM（页面口径：采购直达权益相关时间均以美国时间为准）
function pacificMonthKey(d) {
  const dt = d || new Date();
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' })
      .format(dt).slice(0, 7);
  } catch (e) {
    const y = dt.getFullYear(), m = String(dt.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }
}

// 从「权益使用明细」行数组统计当月报价消耗：只取类型含「报价消耗」、排除帐号 alibaba、排除跨月
function computeRfqUsageFromRows(rows, monthKey) {
  const by = {};
  let total = 0;
  (rows || []).forEach((r) => {
    if (!Array.isArray(r) || r.length < 3) return;
    const time = String(r[0] || '');
    const acct = String(r[1] || '').trim();
    const type = String(r[2] || '');
    if (monthKey && !time.startsWith(monthKey)) return;
    if (type.indexOf('报价消耗') < 0) return;
    if (acct === 'alibaba') return;
    // 口径（用户 2026-10-19 确认）：按「报价消耗」行数计条数，不累加行内数量（批量行仍算 1 条）
    total += 1;
    by[acct] = (by[acct] || 0) + 1;
  });
  return { total, by };
}

// 统一文案：本月已用 N 条（按业务员：A x 条、B y 条）
function fmtRfqUsedDetail(usage) {
  if (!usage || typeof usage.total !== 'number') return null;
  const names = Object.keys(usage.by || {}).sort((a, b) => (usage.by[b] - usage.by[a]) || a.localeCompare(b));
  if (!names.length) return '本月已用 0 条';
  const parts = names.map((n) => `${n} ${usage.by[n]} 条`).join('、');
  return `本月已用 ${usage.total} 条（按业务员：${parts}）`;
}

// 从「N 条权益将于 YYYY-MM-DD 到期」取日期
function extractExpireDate(text) {
  const s = String(text || '');
  const m = s.match(/将于\s*(\d{4}-\d{2}-\d{2})\s*到期/) || s.match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

// 辅助：解析 CSV
function parseCsvSimple(content) {
  const lines = content.trim().split(/\r?\n/);
  if (lines.length <= 1) return [];
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cols = [];
    let cur = '';
    let inQuote = false;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '"') {
        inQuote = !inQuote;
      } else if (ch === ',' && !inQuote) {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    rows.push(cols);
  }
  return rows;
}

// ============ 质检状态自愈（2026-11-19 新增） ============
// 背景：11:00 / 16:00 轮的执行体常漏跑 spec/save_quality_state.js，导致看板任务卡回退到硬编码历史值
// （如「待运行 / 2026-10-22」）、且日检模块看不到该轮结果。此处以 evidence_<round>_<MMDD>/ 下的
// 真实明细 CSV 为准自动补写 quality_state_<round>.json，不再依赖执行者记忆。
function findEvidenceRounds() {
  const out = [];
  let entries = [];
  try { entries = fs.readdirSync(QUALITY_DIR); } catch (e) { return out; }
  for (const d of entries) {
    if (!d.startsWith('evidence_')) continue;
    const full = path.join(QUALITY_DIR, d);
    let st; try { st = fs.statSync(full); } catch (e) { continue; }
    if (!st.isDirectory()) continue;
    const mm = d.match(/^evidence_(?:(\d{2})|wk)_(\d{4})$/);
    if (!mm) continue;
    const round = mm[1] || 'wk';
    const dirDate = mm[2];
    if (!/^\d{2}$/.test(round)) continue; // 周检不参与日检自愈
    let csvs = [];
    try { csvs = fs.readdirSync(full).filter(f => new RegExp(`^(benomi|nova)_${round}_(\\d{4}|\\d{8})\\.csv$`).test(f)); } catch (e) {}
    if (!csvs.length) continue;
    const newest = csvs.map(f => ({ f, m: fs.statSync(path.join(full, f)).mtimeMs })).sort((a, b) => b.m - a.m)[0];
    out.push({ dir: full, dirName: d, dirDate, round, newestM: newest.m, newestFile: newest.f });
  }
  return out.sort((a, b) => b.newestM - a.newestM);
}

function statCsv(fp) {
  const rows = parseCsvSimple(fs.readFileSync(fp, 'utf8'));
  const cnt = v => rows.filter(r => (r[3] || '').trim() === v).length;
  return { total: rows.length, passed: cnt('合格'), failed: cnt('不合格'), pending: cnt('未判定') };
}

function selfHealQualityStates() {
  const deliverDir = path.join(QUALITY_DIR, 'deliver');
  if (!fs.existsSync(deliverDir)) return [];
  const healed = [];
  const all = findEvidenceRounds();
  for (const rr of ['11', '16']) {
    const ev = all.find(e => e.round === rr);
    if (!ev) continue;
    const stateFile = path.join(deliverDir, `quality_state_${rr}.json`);
    const stateM = fs.existsSync(stateFile) ? fs.statSync(stateFile).mtimeMs : 0;
    if (stateM >= ev.newestM) continue; // 状态已覆盖本轮明细，无需自愈

    let meta = null;
    try { meta = JSON.parse(fs.readFileSync(path.join(ev.dir, 'nodes.json'), 'utf8')); } catch (e) { meta = null; }
    if (!meta) {
      meta = {};
      for (const store of ['benomi', 'nova']) {
        try {
          const cd = JSON.parse(fs.readFileSync(path.join(ev.dir, `create_${store}.json`), 'utf8'));
          if (cd && cd.nodeId) meta[store] = { name: cd.name, url: cd.docUrl };
        } catch (e) {}
      }
    }

    const pick = store => {
      let f = null;
      try { f = fs.readdirSync(ev.dir).find(n => new RegExp(`^${store}_${rr}_(\\d{4}|\\d{8})\\.csv$`).test(n)); } catch (e) {}
      if (!f) return null;
      const fp = path.join(ev.dir, f);
      return { file: f, path: fp, stat: statCsv(fp) };
    };
    const b = pick('benomi');
    const n = pick('nova');
    if (!b && !n) continue;

    // evidence_11_1119 = 11/19 运行 → 检查日 = 11/18（日检固定查前一日）
    // dd = 运行日 MMDD；年份取北京时间当年，若构造出的日期比今天超前（跨年边界）则回退一年。
    const dd = ev.dirDate;
    const mmNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
    const runDate = new Date(mmNow.getFullYear(), parseInt(dd.slice(0, 2), 10) - 1, parseInt(dd.slice(2, 4), 10));
    if (runDate.getTime() - mmNow.getTime() > 180 * 24 * 3600 * 1000) runDate.setFullYear(runDate.getFullYear() - 1);
    if (isNaN(runDate.getTime())) { console.warn('[AutoAlign] 🩹 自愈跳过：无法解析 evidence 目录日期 ' + ev.dirName); continue; }
    runDate.setDate(runDate.getDate() - 1);
    const checkDate = `${runDate.getFullYear()}-${String(runDate.getMonth() + 1).padStart(2, '0')}-${String(runDate.getDate()).padStart(2, '0')}`;

    // updatedAt 取「本轮证据最后落地时间」（明细/表格回读/SUMMARY 的最新 mtime），而不是自愈时刻，
    // 否则任务卡的「上次运行」会显示成补写时间，与实际 11:16 之类的真实完成时刻不符。
    let endM = 0;
    try {
      for (const f of fs.readdirSync(ev.dir)) {
        try { const s2 = fs.statSync(path.join(ev.dir, f)); if (s2.isFile() && s2.mtimeMs > endM) endM = s2.mtimeMs; } catch (e) {}
      }
    } catch (e) {}
    const stamp = new Date(endM || Date.now()).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(0, 19);
    const mk = (store, c) => {
      const s = c ? c.stat : { total: 0, passed: 0, failed: 0, pending: 0 };
      const m = (meta && meta[store]) || {};
      const label = store === 'benomi' ? '贝诺美' : '诺瓦';
      return {
        total: s.total, passed: s.passed, failed: s.failed, pending: s.pending,
        passRate: s.total ? parseFloat(((s.passed / s.total) * 100).toFixed(2)) : 0,
        sheetName: m.name || m.sheetName || `${label}询盘回复质量检查（${dd.slice(0, 2)}.${dd.slice(2)}·${rr}时）`,
        sheetUrl: m.url || m.sheetUrl || '',
        csvFile: c ? c.file : '',
        csvPath: c ? c.path : ''
      };
    };
    const stateObj = {
      round: `${rr}:00`, roundNum: rr, checkDate, roundLabel: `${checkDate}（${rr}:00 轮）`,
      updatedAt: stamp, healedBy: 'auto_align_dashboard.selfHealQualityStates',
      benomi: mk('benomi', b), nova: mk('nova', n)
    };
    try {
      fs.writeFileSync(stateFile, JSON.stringify(stateObj, null, 2), 'utf8');
      healed.push(`quality_state_${rr}.json ← ${ev.dirName}/${ev.newestFile}`);
      console.warn(`[AutoAlign] 🩹 自愈：${rr} 点轮状态落后于明细，已补写 quality_state_${rr}.json（检查日 ${checkDate} ｜ 贝诺美 ${stateObj.benomi.passed}/${stateObj.benomi.total} ｜ 诺瓦 ${stateObj.nova.passed}/${stateObj.nova.total}）`);
    } catch (e) {
      console.warn('[AutoAlign] 🩹 自愈写盘失败: ' + e.message);
    }
  }
  return healed;
}

// 3. 对齐质检日检与周检数据 (全动态解析)
function alignQualityData(dashboardData) {
  const deliverDir = path.join(QUALITY_DIR, 'deliver');
  if (!fs.existsSync(deliverDir)) return false;

  // 先自愈缺失/落后的 quality_state，再进入解析（否则任务卡与日检模块会静默回退旧数据）
  selfHealQualityStates();

  const notifyFiles = fs.readdirSync(deliverDir)
    .filter(name => name.startsWith('notify') && name.endsWith('.json'))
    .map(name => ({
      name,
      path: path.join(deliverDir, name),
      mtime: fs.statSync(path.join(deliverDir, name)).mtimeMs
    }))
    .sort((a, b) => b.mtime - a.mtime);

  // 【2026-10-31 新增】轮次新鲜度守卫：
  // 若某轮次的最新明细 CSV 比对应 quality_state_<round>.json 更新，说明本轮漏执行 spec/save_quality_state.js，
  // 下面的循环会按 mtime 取到「别的轮次」的旧文件 → 看板日检模块静默回退。此处必须大声报出来。
  try {
    const csvNewest = {};
    // ⭐ 2026-11-19：扫描范围从 deliver/ 扩展到 evidence_*/，并兼容 4 位与 8 位日期命名。
    // 原实现只扫 deliver/ 且只认 4 位日期，明细落在 evidence 目录时守卫完全静默（11/18、11/19 两次漏报的根因）。
    const scanDirs = [deliverDir];
    try {
      for (const d of fs.readdirSync(QUALITY_DIR)) {
        const full = path.join(QUALITY_DIR, d);
        if (!d.startsWith('evidence_')) continue;
        try { if (fs.statSync(full).isDirectory()) scanDirs.push(full); } catch (e) {}
      }
    } catch (e) {}
    for (const dir of scanDirs) {
      let files = [];
      try { files = fs.readdirSync(dir); } catch (e) { continue; }
      for (const f of files) {
        const mm = f.match(/^(benomi|nova)_(\d{2})_(\d{4}|\d{8})\.csv$/);
        if (!mm) continue;
        const rr = mm[2];
        let st; try { st = fs.statSync(path.join(dir, f)); } catch (e) { continue; }
        if (!csvNewest[rr] || st.mtimeMs > csvNewest[rr].mtime) {
          csvNewest[rr] = { mtime: st.mtimeMs, file: f, dir: path.basename(dir) };
        }
      }
    }
    for (const rr of Object.keys(csvNewest).sort()) {
      const sf = path.join(deliverDir, `quality_state_${rr}.json`);
      const sm = fs.existsSync(sf) ? fs.statSync(sf).mtimeMs : 0;
      if (csvNewest[rr].mtime > sm) {
        console.warn('[AutoAlign] ⛔⛔ 轮次新鲜度告警：' + rr + ' 点轮最新明细 CSV（' + csvNewest[rr].dir + '/' + csvNewest[rr].file + '）比 quality_state_' + rr + '.json 更新 → 本轮漏执行 spec/save_quality_state.js，看板日检将回退到其他轮次的旧数据！');
        console.warn('[AutoAlign] ⛔ 补救：node spec/save_quality_state.js --round ' + rr + ' --date <检查日 YYYY-MM-DD> --b-csv <benomi csv> --n-csv <nova csv> --b-name <贝诺美表名> --b-url <贝诺美表链接> --n-name <诺瓦表名> --n-url <诺瓦表链接>，然后重跑本脚本。');
      }
    }
  } catch (e) { /* 守卫自身失败不影响主流程 */ }

  // A. 对齐日检
  // 【解耦架构优先】：优先直接消费本地结构化质检状态文件（quality_state_*.json），完全不依赖钉钉群通知发送与回读
  let dailyFound = false;
  // ⭐ 2026-11-19：不再单纯按 mtime 取文件——补写旧轮次（如 11 点）会把 mtime 顶到最新，
  // 反而把当天更晚的 16 点轮挤掉。改按「检查日 desc → 轮次 desc → mtime desc」排序。
  const qualityStateFiles = fs.readdirSync(deliverDir)
    .filter(name => (name.startsWith('quality_state_') || name.startsWith('quality_summary_')) && name.endsWith('.json') && !name.includes('wk'))
    .map(name => {
      const p = path.join(deliverDir, name);
      let checkDate = '';
      let roundNum = '';
      try {
        const q = JSON.parse(fs.readFileSync(p, 'utf8'));
        checkDate = q.checkDate || '';
        roundNum = String(q.roundNum || (q.round ? String(q.round).replace(':00', '') : ''));
      } catch (e) {}
      return { name, path: p, mtime: fs.statSync(p).mtimeMs, checkDate, roundNum };
    })
    .sort((a, b) => (b.checkDate.localeCompare(a.checkDate)) || (b.roundNum.localeCompare(a.roundNum)) || (b.mtime - a.mtime));

  for (const qsf of qualityStateFiles) {
    try {
      const qState = JSON.parse(fs.readFileSync(qsf.path, 'utf8'));
      if (qState && qState.checkDate && qState.benomi && qState.nova) {
        const targetDate = qState.checkDate;
        const roundNum = qState.roundNum || (qState.round ? qState.round.replace(':00', '') : '16');
        const bRound = qState.roundLabel || `${targetDate}（${roundNum}:00 轮）`;
        const dateShort = targetDate.slice(5).replace('-', '');

        let bCsvPath = qState.benomi.csvPath || path.join(deliverDir, qState.benomi.csvFile || `benomi_${roundNum}_${dateShort}.csv`);
        let nCsvPath = qState.nova.csvPath || path.join(deliverDir, qState.nova.csvFile || `nova_${roundNum}_${dateShort}.csv`);
        if (!fs.existsSync(bCsvPath)) {
          const matchB = fs.readdirSync(deliverDir).filter(f => f.startsWith('benomi_') && f.includes(dateShort) && f.endsWith('.csv') && !f.includes('wk'));
          if (matchB.length) bCsvPath = path.join(deliverDir, matchB[0]);
        }
        if (!fs.existsSync(nCsvPath)) {
          const matchN = fs.readdirSync(deliverDir).filter(f => f.startsWith('nova_') && f.includes(dateShort) && f.endsWith('.csv') && !f.includes('wk'));
          if (matchN.length) nCsvPath = path.join(deliverDir, matchN[0]);
        }

        if (fs.existsSync(bCsvPath) && fs.existsSync(nCsvPath)) {
          const bRows = parseCsvSimple(fs.readFileSync(bCsvPath, 'utf8'));
          const nRows = parseCsvSimple(fs.readFileSync(nCsvPath, 'utf8'));

          const bPassed = bRows.filter(r => (r[3] || '').trim() === '合格').length;
          const bFailed = bRows.filter(r => (r[3] || '').trim() === '不合格').length;
          const bPending = bRows.filter(r => (r[3] || '').trim() === '未判定').length;

          const nPassed = nRows.filter(r => (r[3] || '').trim() === '合格').length;
          const nFailed = nRows.filter(r => (r[3] || '').trim() === '不合格').length;
          const nPending = nRows.filter(r => (r[3] || '').trim() === '未判定').length;

          const bSamples = bRows.map(r => ({
            inquiry_time: r[0],
            buyer: r[1],
            sales: r[2],
            verdict: r[3],
            reason: r[4] || '—',
            resp_time: r[5] || '-',
            track_count: r[6] || '-',
            summary: (r[11] || '').replace(/^"|"$/g, '')
          }));

          const nSamples = nRows.map(r => ({
            inquiry_time: r[0],
            buyer: r[1],
            sales: r[2],
            verdict: r[3],
            reason: r[4] || '—',
            resp_time: r[5] || '-',
            track_count: r[6] || '-',
            summary: (r[11] || '').replace(/^"|"$/g, '')
          }));

          dashboardData.stores.benomi.daily_quality.latest_round = bRound;
          dashboardData.stores.benomi.daily_quality.target_date = targetDate;
          dashboardData.stores.benomi.daily_quality.total_checked = bRows.length;
          dashboardData.stores.benomi.daily_quality.passed = bPassed;
          dashboardData.stores.benomi.daily_quality.failed = bFailed;
          dashboardData.stores.benomi.daily_quality.pending = bPending;
          dashboardData.stores.benomi.daily_quality.pass_rate = bRows.length ? parseFloat(((bPassed / bRows.length) * 100).toFixed(2)) : 0;
          dashboardData.stores.benomi.daily_quality.sheet_name = qState.benomi.sheetName || `贝诺美询盘回复质量检查（${dateShort}·${roundNum}时）`;
          dashboardData.stores.benomi.daily_quality.sheet_url = qState.benomi.sheetUrl || '';
          dashboardData.stores.benomi.daily_quality.samples = bSamples;

          dashboardData.stores.nova.daily_quality.latest_round = bRound;
          dashboardData.stores.nova.daily_quality.target_date = targetDate;
          dashboardData.stores.nova.daily_quality.total_checked = nRows.length;
          dashboardData.stores.nova.daily_quality.passed = nPassed;
          dashboardData.stores.nova.daily_quality.failed = nFailed;
          dashboardData.stores.nova.daily_quality.pending = nPending;
          dashboardData.stores.nova.daily_quality.pass_rate = nRows.length ? parseFloat(((nPassed / nRows.length) * 100).toFixed(2)) : 0;
          dashboardData.stores.nova.daily_quality.sheet_name = qState.nova.sheetName || `诺瓦询盘回复质量检查（${dateShort}·${roundNum}时）`;
          dashboardData.stores.nova.daily_quality.sheet_url = qState.nova.sheetUrl || '';
          dashboardData.stores.nova.daily_quality.samples = nSamples;

          console.log(`[AutoAlign] 🚀 本地解耦引擎生效：直接从 ${qsf.name} 对齐日检成功！${bRound} ｜ 贝诺美: ${bPassed}/${bRows.length}, 诺瓦: ${nPassed}/${nRows.length}`);
          console.log(`[AutoAlign] 读取日检明细 CSV: ${path.basename(bCsvPath)}, ${path.basename(nCsvPath)}`);
          dailyFound = true;
          break;
        }
      }
    } catch(e) {
      console.warn('[AutoAlign] 解析本地 quality_state 失败，尝试其他来源:', e.message);
    }
  }

  // 若无本地 quality_state 文件，则兜底查找历史 notify*.json
  if (!dailyFound) {
    for (const nf of notifyFiles) {
      try {
        let content = fs.readFileSync(nf.path, 'utf8');
        if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
        const notifyJson = JSON.parse(content);
        let msgs = notifyJson.messages || [];
        if (!msgs.length && notifyJson.benomi && notifyJson.nova
            && typeof notifyJson.benomi.text === 'string' && typeof notifyJson.nova.text === 'string') {
          msgs = [{ text: notifyJson.benomi.text }, { text: notifyJson.nova.text }];
        }
        
        let benomiDailyMsg = null;
        let novaDailyMsg = null;
        for (const m of msgs) {
          if (!m.text) continue;
          if (m.text.includes('【询盘回复质量检查】') && !m.text.includes('周检')) {
            if (m.text.includes('贝诺美') && !benomiDailyMsg) benomiDailyMsg = m.text;
            if (m.text.includes('诺瓦') && !novaDailyMsg) novaDailyMsg = m.text;
          }
        }

        if (benomiDailyMsg && novaDailyMsg) {
          const bRoundMatch = benomiDailyMsg.match(/检查日期：([^\n]+)/);
          const bRound = bRoundMatch ? bRoundMatch[1].trim() : '11:00 轮 (检 2026-10-18)';
          const dateMatch = bRound.match(/(\d{4}-\d{2}-\d{2})/);
          const targetDate = dateMatch ? dateMatch[1] : '2026-10-18';
          const roundMatch = bRound.match(/(\d{1,2}):00/);
          const roundNum = roundMatch ? roundMatch[1] : '11';
          const dateShort = targetDate.slice(5).replace('-', '');

          const bSheetMatch = benomiDailyMsg.match(/\[📊 ([^\]]+)\]\((https:\/\/alidocs\.dingtalk\.com\/[^\)]+)\)/);
          const nSheetMatch = novaDailyMsg.match(/\[📊 ([^\]]+)\]\((https:\/\/alidocs\.dingtalk\.com\/[^\)]+)\)/);

          let bCsvPath = path.join(deliverDir, `benomi_${roundNum}_${dateShort}.csv`);
          let nCsvPath = path.join(deliverDir, `nova_${roundNum}_${dateShort}.csv`);

          if (!fs.existsSync(bCsvPath)) {
            const matchB = fs.readdirSync(deliverDir).filter(f => f.startsWith('benomi_') && f.includes(dateShort) && f.endsWith('.csv') && !f.includes('wk'));
            if (matchB.length) bCsvPath = path.join(deliverDir, matchB[0]);
          }
          if (!fs.existsSync(nCsvPath)) {
            const matchN = fs.readdirSync(deliverDir).filter(f => f.startsWith('nova_') && f.includes(dateShort) && f.endsWith('.csv') && !f.includes('wk'));
            if (matchN.length) nCsvPath = path.join(deliverDir, matchN[0]);
          }

          if (fs.existsSync(bCsvPath) && fs.existsSync(nCsvPath)) {
            const bRows = parseCsvSimple(fs.readFileSync(bCsvPath, 'utf8'));
            const nRows = parseCsvSimple(fs.readFileSync(nCsvPath, 'utf8'));

            const bPassed = bRows.filter(r => (r[3] || '').trim() === '合格').length;
            const bFailed = bRows.filter(r => (r[3] || '').trim() === '不合格').length;
            const bPending = bRows.filter(r => (r[3] || '').trim() === '未判定').length;

            const nPassed = nRows.filter(r => (r[3] || '').trim() === '合格').length;
            const nFailed = nRows.filter(r => (r[3] || '').trim() === '不合格').length;
            const nPending = nRows.filter(r => (r[3] || '').trim() === '未判定').length;

            const bSamples = bRows.map(r => ({
              inquiry_time: r[0],
              buyer: r[1],
              sales: r[2],
              verdict: r[3],
              reason: r[4] || '—',
              resp_time: r[5] || '-',
              track_count: r[6] || '-',
              summary: (r[11] || '').replace(/^"|"$/g, '')
            }));

            const nSamples = nRows.map(r => ({
              inquiry_time: r[0],
              buyer: r[1],
              sales: r[2],
              verdict: r[3],
              reason: r[4] || '—',
              resp_time: r[5] || '-',
              track_count: r[6] || '-',
              summary: (r[11] || '').replace(/^"|"$/g, '')
            }));

            dashboardData.stores.benomi.daily_quality.latest_round = bRound;
            dashboardData.stores.benomi.daily_quality.target_date = targetDate;
            dashboardData.stores.benomi.daily_quality.total_checked = bRows.length;
            dashboardData.stores.benomi.daily_quality.passed = bPassed;
            dashboardData.stores.benomi.daily_quality.failed = bFailed;
            dashboardData.stores.benomi.daily_quality.pending = bPending;
            dashboardData.stores.benomi.daily_quality.pass_rate = bRows.length ? parseFloat(((bPassed / bRows.length) * 100).toFixed(2)) : 0;
            dashboardData.stores.benomi.daily_quality.sheet_name = bSheetMatch ? bSheetMatch[1] : `贝诺美询盘回复质量检查（${dateShort}·${roundNum}时）`;
            dashboardData.stores.benomi.daily_quality.sheet_url = bSheetMatch ? bSheetMatch[2] : '';
            dashboardData.stores.benomi.daily_quality.samples = bSamples;

            dashboardData.stores.nova.daily_quality.latest_round = bRound;
            dashboardData.stores.nova.daily_quality.target_date = targetDate;
            dashboardData.stores.nova.daily_quality.total_checked = nRows.length;
            dashboardData.stores.nova.daily_quality.passed = nPassed;
            dashboardData.stores.nova.daily_quality.failed = nFailed;
            dashboardData.stores.nova.daily_quality.pending = nPending;
            dashboardData.stores.nova.daily_quality.pass_rate = nRows.length ? parseFloat(((nPassed / nRows.length) * 100).toFixed(2)) : 0;
            dashboardData.stores.nova.daily_quality.sheet_name = nSheetMatch ? nSheetMatch[1] : `诺瓦询盘回复质量检查（${dateShort}·${roundNum}时）`;
            dashboardData.stores.nova.daily_quality.sheet_url = nSheetMatch ? nSheetMatch[2] : '';
            dashboardData.stores.nova.daily_quality.samples = nSamples;

            console.log(`[AutoAlign] 质检日检动态对齐成功: ${bRound} ｜ 贝诺美: ${bPassed}/${bRows.length} (${dashboardData.stores.benomi.daily_quality.pass_rate}%), 诺瓦: ${nPassed}/${nRows.length} (${dashboardData.stores.nova.daily_quality.pass_rate}%)`);
            console.log(`[AutoAlign] 读取日检明细 CSV: ${path.basename(bCsvPath)}, ${path.basename(nCsvPath)}`);
            dailyFound = true;
            break;
          }
        }
      } catch (e) {
        console.warn('[AutoAlign] 解析日检通知文件跳过:', nf.name, e.message);
      }
    }
  }
      
  // B. 对齐周检
  // 【解耦架构优先】：优先直接消费本地结构化周检状态文件（quality_state_wk*.json）
  let weeklyFound = false;
  const wkStateFiles = fs.readdirSync(deliverDir)
    .filter(name => (name.startsWith('quality_state_wk') || name.startsWith('quality_summary_wk')) && name.endsWith('.json'))
    .map(name => ({
      name,
      path: path.join(deliverDir, name),
      mtime: fs.statSync(path.join(deliverDir, name)).mtimeMs
    }))
    .sort((a, b) => b.mtime - a.mtime);

  if (wkStateFiles.length > 0) {
    try {
      const wkState = JSON.parse(fs.readFileSync(wkStateFiles[0].path, 'utf8'));
      if (wkState && wkState.benomi && wkState.nova) {
        const bDateRange = wkState.checkDate || wkState.roundLabel || '2026-10-18 – 2026-10-24（7 天）';
        let bWkCsvPath = wkState.benomi.csvPath || path.join(deliverDir, wkState.benomi.csvFile || 'benomi_wk_1018.csv');
        let nWkCsvPath = wkState.nova.csvPath || path.join(deliverDir, wkState.nova.csvFile || 'nova_wk_1018.csv');

        let bFailedSamples = [];
        if (fs.existsSync(bWkCsvPath)) {
          const bRows = parseCsvSimple(fs.readFileSync(bWkCsvPath, 'utf8'));
          bFailedSamples = bRows.filter(r => (r[3] || '').trim() === '不合格').map(r => ({
            inquiry_time: r[0],
            buyer: r[1],
            sales: r[2],
            reason: r[4] || '—',
            resp_time: r[5] || '-',
            track_count: r[6] || '-',
            summary: (r[11] || '').replace(/^"|"$/g, '')
          }));
        }

        let nFailedSamples = [];
        if (fs.existsSync(nWkCsvPath)) {
          const nRows = parseCsvSimple(fs.readFileSync(nWkCsvPath, 'utf8'));
          nFailedSamples = nRows.filter(r => (r[3] || '').trim() === '不合格').map(r => ({
            inquiry_time: r[0],
            buyer: r[1],
            sales: r[2],
            reason: r[4] || '—',
            resp_time: r[5] || '-',
            track_count: r[6] || '-',
            summary: (r[11] || '').replace(/^"|"$/g, '')
          }));
        }

        dashboardData.stores.benomi.weekly_quality.date_range = bDateRange;
        dashboardData.stores.benomi.weekly_quality.total_checked = wkState.benomi.total;
        dashboardData.stores.benomi.weekly_quality.passed = wkState.benomi.passed;
        dashboardData.stores.benomi.weekly_quality.failed = wkState.benomi.failed;
        dashboardData.stores.benomi.weekly_quality.pending = wkState.benomi.pending;
        dashboardData.stores.benomi.weekly_quality.pass_rate = wkState.benomi.passRate;
        dashboardData.stores.benomi.weekly_quality.sheet_name = wkState.benomi.sheetName;
        dashboardData.stores.benomi.weekly_quality.sheet_url = wkState.benomi.sheetUrl;
        dashboardData.stores.benomi.weekly_quality.failed_samples = bFailedSamples;

        dashboardData.stores.nova.weekly_quality.date_range = bDateRange;
        dashboardData.stores.nova.weekly_quality.total_checked = wkState.nova.total;
        dashboardData.stores.nova.weekly_quality.passed = wkState.nova.passed;
        dashboardData.stores.nova.weekly_quality.failed = wkState.nova.failed;
        dashboardData.stores.nova.weekly_quality.pending = wkState.nova.pending;
        dashboardData.stores.nova.weekly_quality.pass_rate = wkState.nova.passRate;
        dashboardData.stores.nova.weekly_quality.sheet_name = wkState.nova.sheetName;
        dashboardData.stores.nova.weekly_quality.sheet_url = wkState.nova.sheetUrl;
        dashboardData.stores.nova.weekly_quality.failed_samples = nFailedSamples;

        console.log(`[AutoAlign] 🚀 本地解耦引擎生效：直接从 ${wkStateFiles[0].name} 对齐周检成功！${bDateRange} ｜ 贝诺美: ${wkState.benomi.passed}/${wkState.benomi.total}, 诺瓦: ${wkState.nova.passed}/${wkState.nova.total}`);
        weeklyFound = true;
      }
    } catch(e) {
      console.warn('[AutoAlign] 解析本地 quality_state_wk 失败，兜底历史通知:', e.message);
    }
  }

  // 若无本地周检状态文件，则兜底查找历史 notify*.json
  if (!weeklyFound) {
    for (const nf of notifyFiles) {
    try {
      let qwkContent = fs.readFileSync(nf.path, 'utf8');
      if (qwkContent.charCodeAt(0) === 0xFEFF) qwkContent = qwkContent.slice(1);
      const qwkJson = JSON.parse(qwkContent);
      const msgs = qwkJson.messages || [];

      let novaWkMsg = null;
      let benomiWkMsg = null;
      for (const m of msgs) {
        if (!m.text) continue;
        if (m.text.includes('【询盘回复质量检查·周检】') || (m.text.includes('【询盘回复质量检查】') && m.text.includes('周检'))) {
          if (m.text.includes('诺瓦') && !novaWkMsg) novaWkMsg = m;
          if (m.text.includes('贝诺美') && !benomiWkMsg) benomiWkMsg = m;
        }
      }

      if (novaWkMsg && benomiWkMsg) {
        const bRangeMatch = benomiWkMsg.text.match(/检查区间：([^\n]+)/);
        const bDateRange = bRangeMatch ? bRangeMatch[1].trim() : '2026-10-11 – 2026-10-17（7 天）';
        const bTotalMatch = benomiWkMsg.text.match(/共\s*(\d+)\s*条：合格\s*(\d+)\s*、不合格\s*(\d+)(?:、未判定\s*(\d+))?/);
        const bSheetMatch = benomiWkMsg.text.match(/\[📊? ?([^\]]+)\]\((https:\/\/alidocs\.dingtalk\.com\/[^\)]+)\)/);

        const nTotalMatch = novaWkMsg.text.match(/共\s*(\d+)\s*条：合格\s*(\d+)\s*、不合格\s*(\d+)(?:、未判定\s*(\d+))?/);
        const nSheetMatch = novaWkMsg.text.match(/\[📊? ?([^\]]+)\]\((https:\/\/alidocs\.dingtalk\.com\/[^\)]+)\)/);

        if (bTotalMatch && nTotalMatch) {
          const bTot = parseInt(bTotalMatch[1], 10);
          const bPas = parseInt(bTotalMatch[2], 10);
          const bFai = parseInt(bTotalMatch[3], 10);
          const bPen = bTotalMatch[4] ? parseInt(bTotalMatch[4], 10) : 0;

          const nTot = parseInt(nTotalMatch[1], 10);
          const nPas = parseInt(nTotalMatch[2], 10);
          const nFai = parseInt(nTotalMatch[3], 10);
          const nPen = nTotalMatch[4] ? parseInt(nTotalMatch[4], 10) : 0;

          // 寻找匹配的最新周检 CSV 文件
          const bWkCsvs = fs.readdirSync(deliverDir)
            .filter(f => f.startsWith('benomi_wk') && f.endsWith('.csv'))
            .map(f => ({ path: path.join(deliverDir, f), mtime: fs.statSync(path.join(deliverDir, f)).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime);
          const nWkCsvs = fs.readdirSync(deliverDir)
            .filter(f => f.startsWith('nova_wk') && f.endsWith('.csv'))
            .map(f => ({ path: path.join(deliverDir, f), mtime: fs.statSync(path.join(deliverDir, f)).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime);

          let bFailedSamples = [];
          if (bWkCsvs.length > 0) {
            const bRows = parseCsvSimple(fs.readFileSync(bWkCsvs[0].path, 'utf8'));
            bFailedSamples = bRows.filter(r => (r[3] || '').trim() === '不合格').map(r => ({
              inquiry_time: r[0],
              buyer: r[1],
              sales: r[2],
              reason: r[4] || '—',
              resp_time: r[5] || '-',
              track_count: r[6] || '-',
              summary: (r[11] || '').replace(/^"|"$/g, '')
            }));
          }

          let nFailedSamples = [];
          if (nWkCsvs.length > 0) {
            const nRows = parseCsvSimple(fs.readFileSync(nWkCsvs[0].path, 'utf8'));
            nFailedSamples = nRows.filter(r => (r[3] || '').trim() === '不合格').map(r => ({
              inquiry_time: r[0],
              buyer: r[1],
              sales: r[2],
              reason: r[4] || '—',
              resp_time: r[5] || '-',
              track_count: r[6] || '-',
              summary: (r[11] || '').replace(/^"|"$/g, '')
            }));
          }

          // 全局周检
          dashboardData.weekly_quality = {
            date_range: bDateRange,
            run_time: benomiWkMsg.createTime || '2026-10-19 16:24:51',
            total_inquiries: bTot + nTot,
            benomi_total: bTot,
            benomi_passed: bPas,
            benomi_failed: bFai,
            benomi_pending: bPen,
            nova_total: nTot,
            nova_passed: nPas,
            nova_failed: nFai,
            nova_pending: nPen
          };

          // 贝诺美周检
          dashboardData.stores.benomi.weekly_quality.date_range = bDateRange;
          dashboardData.stores.benomi.weekly_quality.run_time = benomiWkMsg.createTime || '2026-10-19 16:24:51';
          dashboardData.stores.benomi.weekly_quality.total = bTot;
          dashboardData.stores.benomi.weekly_quality.passed = bPas;
          dashboardData.stores.benomi.weekly_quality.failed = bFai;
          dashboardData.stores.benomi.weekly_quality.pending = bPen;
          dashboardData.stores.benomi.weekly_quality.pass_rate = bTot ? parseFloat(((bPas / bTot) * 100).toFixed(2)) : 0;
          if (bSheetMatch) {
            dashboardData.stores.benomi.weekly_quality.sheet_name = bSheetMatch[1].trim();
            dashboardData.stores.benomi.weekly_quality.sheet_url = bSheetMatch[2].trim();
          }
          if (bFailedSamples.length > 0) {
            dashboardData.stores.benomi.weekly_quality.failed_samples = bFailedSamples;
          }

          // 诺瓦周检
          dashboardData.stores.nova.weekly_quality.date_range = bDateRange;
          dashboardData.stores.nova.weekly_quality.run_time = novaWkMsg.createTime || '2026-10-19 16:24:51';
          dashboardData.stores.nova.weekly_quality.total = nTot;
          dashboardData.stores.nova.weekly_quality.passed = nPas;
          dashboardData.stores.nova.weekly_quality.failed = nFai;
          dashboardData.stores.nova.weekly_quality.pending = nPen;
          dashboardData.stores.nova.weekly_quality.pass_rate = nTot ? parseFloat(((nPas / nTot) * 100).toFixed(2)) : 0;
          if (nSheetMatch) {
            dashboardData.stores.nova.weekly_quality.sheet_name = nSheetMatch[1].trim();
            dashboardData.stores.nova.weekly_quality.sheet_url = nSheetMatch[2].trim();
          }
          if (nFailedSamples.length > 0) {
            dashboardData.stores.nova.weekly_quality.failed_samples = nFailedSamples;
          }

          console.log(`[AutoAlign] 质检周检动态对齐成功: ${bDateRange} ｜ 贝诺美: ${bPas}/${bTot}, 诺瓦: ${nPas}/${nTot}`);
          if (bWkCsvs.length > 0) console.log(`[AutoAlign] 读取周检不合格明细 CSV: ${path.basename(bWkCsvs[0].path)}, ${path.basename(nWkCsvs[0].path)}`);
          break;
        }
      }
    } catch (e) {
      console.warn('[AutoAlign] 解析周检通知跳过:', nf.name, e.message);
    }
  }
  }

  return true;
}

// 3.5. 对齐询盘统计分配数据
function alignInquirySync(dashboardData) {
  // 2026-11-02 修复：原先硬编码 inquiry_stat_1030.json + 写死 '2026-10-30 15:00 轮'，
  // 导致每次同步后询盘块都会回退到旧值。改为动态取 deliver 下 mtime 最新的 inquiry_stat_*.json，
  // 轮次优先取文件内 round 字段，其次由文件 mtime 推导；并支持 latest_assign_time。
  const dir = path.join(QUALITY_DIR, 'deliver');
  let files = [];
  try {
    files = fs.readdirSync(dir)
      .filter(f => /^inquiry_stat_\d+\.json$/.test(f))
      .map(f => ({ f, m: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.m - a.m);
  } catch (e) {
    return;
  }
  if (!files.length) return;
  const inqJson = path.join(dir, files[0].f);
  try {
    const idata = JSON.parse(fs.readFileSync(inqJson, 'utf8'));
    const mt = new Date(fs.statSync(inqJson).mtime);
    const derived = mt.getFullYear() + '-' + String(mt.getMonth() + 1).padStart(2, '0') + '-' +
      String(mt.getDate()).padStart(2, '0') + ' ' + String(mt.getHours()).padStart(2, '0') + ':' +
      String(mt.getMinutes()).padStart(2, '0') + ' 轮';
    const roundLabel = idata.round || derived;
    const applied = [];
    // 兼容两种形态：① 已解析（含 store/incremental_count）② 原始群消息抓取（只有 text）
    const parseMsg = (m) => {
      if (m.store) return m;
      const t = String(m.text || '');
      const g = (re) => { const r = t.match(re); return r ? r[1].trim() : null; };
      const store = g(/\*\*店铺\*\*[:：]\s*(\S+)/);
      if (!store) return null;
      const inc = g(/\*\*新增条数\*\*[:：]\s*(\d+)\s*条/);
      const url = g(/\*{0,2}在线表格\*{0,2}[:：].*?\((https:\/\/alidocs\.dingtalk\.com\/i\/nodes\/[^)]+)\)/);
      return {
        store,
        incremental_count: inc ? parseInt(inc, 10) : 0,
        sheet_url: url || undefined,
        sheet_name: store === '贝诺美' ? '贝诺美询盘分配与客户沉淀总表' : '诺瓦询盘分配与客户沉淀总表'
      };
    };
    (idata.messages || []).map(parseMsg).filter(Boolean).forEach(m => {
      const storeKey = m.store === '贝诺美' ? 'benomi' : 'nova';
      const s = dashboardData.stores && dashboardData.stores[storeKey] && dashboardData.stores[storeKey].inquiry_sync;
      if (!s) return;
      s.latest_round = roundLabel;
      s.incremental_count = m.incremental_count || 0;
      if (m.latest_assign_time) s.latest_assign_time = m.latest_assign_time;
      if (m.sheet_name) s.sheet_name = m.sheet_name;
      if (m.sheet_url) s.sheet_url = m.sheet_url;
      applied.push(`${storeKey} ${s.incremental_count} 条`);
    });
    console.log(`[AutoAlign] 询盘分配统计已对齐 (${roundLabel})：${applied.join('，')} ｜ 源=${files[0].f}`);
  } catch (e) {
    console.warn('[AutoAlign] 对齐询盘分配统计失败:', e.message);
  }
}

// 4. 对齐 9 大定时任务的真实执行时间、自然日与产出表 (当天动态实探引擎)
function alignCronJobsData(dashboardData) {
  if (!dashboardData.cron_jobs || !Array.isArray(dashboardData.cron_jobs)) return;

  // 确保包含全部 9 项任务
  if (!dashboardData.cron_jobs.find(j => j.id === 'cron-1792569485324-y80m6yn2')) {
    dashboardData.cron_jobs.splice(7, 0, {
      id: 'cron-1792569485324-y80m6yn2',
      name: '贝诺美询盘统计-产品主图补录',
      schedule: '30 16 * * 1-5',
      type: '产品主图补录 (工作日 16:30)',
      target: '贝诺美 (benomibeauty)',
      status: '已完成',
      last_run: '2026-10-30 16:30:00',
      next_run: '2026-11-02 16:30:00',
      sheets: [
        { store: '贝诺美', name: '贝诺美询盘统计在线表格(含G列主图)', url: 'https://alidocs.dingtalk.com/i/nodes/YQBnd5ExVErqam47T602eEwnJyeZqMmz' }
      ]
    });
  }

  // 1. 获取当前北京时间 (Asia/Shanghai)
  const beijingDate = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
  const y = beijingDate.getFullYear();
  const m = String(beijingDate.getMonth() + 1).padStart(2, '0');
  const d = String(beijingDate.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;
  const todayMMDD = `${m}${d}`;
  const dayOfWeek = beijingDate.getDay(); // 0 是周日，1 是周一...
  const curHours = beijingDate.getHours();
  const curMinutes = beijingDate.getMinutes();

  // 明天的字符串
  const tomorrowDate = new Date(beijingDate.getTime() + 24 * 60 * 60 * 1000);
  const ty = tomorrowDate.getFullYear();
  const tm = String(tomorrowDate.getMonth() + 1).padStart(2, '0');
  const td = String(tomorrowDate.getDate()).padStart(2, '0');
  const tomorrowStr = `${ty}-${tm}-${td}`;

  // 毫秒时间戳 → 北京时间字符串（YYYY-MM-DD HH:mm:ss）
  const fmtBJMs = ms => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(0, 19);

  // ================= 动态实探当天各个定时任务的真实交付产物 =================
  // 1. 动态实探今天 9 点广告快照
  // ⭐ 2026-12-14：9 点轮的工作目录按「PT 数据日期」命名（= 运行日前一天，例如 12-14 09:06 跑出的目录是 round1213-9），
  // 而这里原来只按 round<今天>-9 去找，永远找不到当天产物 → 这张任务卡长期停在「待运行 / 2026-10-22」。
  // 改为：枚举全部 round<MMDD>-9 轮次，以「目录今日有写入（mtime 落在今天）+ 两家店 build_state.json 齐全」判定当天已完成。
  const ads9RoundDirs = (() => {
    try {
      return fs.readdirSync(ADS_DIR)
        .filter(n => /^round\d{4}-9$/.test(n))
        .map(n => {
          const p = path.join(ADS_DIR, n);
          try {
            const st = fs.statSync(p);
            return { name: n, dir: p, m: st.mtimeMs, isDir: st.isDirectory() };
          } catch (e) { return null; }
        })
        .filter(x => x && x.isDir)
        .sort((a, b) => b.m - a.m);
    } catch (e) { return []; }
  })();
  const readAdsState = (dir, store) => {
    const f = path.join(dir, store, 'build_state.json');
    if (!fs.existsSync(f)) return null;
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; }
  };
  const ads9RoundReady = r => !!(r && readAdsState(r.dir, 'benomi') && readAdsState(r.dir, 'nova'));
  const ads9SheetsOf = r => {
    const bs = readAdsState(r.dir, 'benomi');
    const ns = readAdsState(r.dir, 'nova');
    return [
      { store: '贝诺美', name: bs.doc_name || `贝诺美 · 直通车消耗与转化统计（${bs.pt_date}）·9时`, url: bs.doc_url },
      { store: '诺瓦', name: ns.doc_name || `诺瓦 · 直通车消耗与转化统计（${ns.pt_date}）·9时`, url: ns.doc_url }
    ];
  };
  const dayStartMs = new Date(beijingDate.getFullYear(), beijingDate.getMonth(), beijingDate.getDate()).getTime();
  const today9AdsRound = ads9RoundDirs.find(r => r.m >= dayStartMs && ads9RoundReady(r)) || null;
  const ads9LatestRound = ads9RoundDirs.find(r => ads9RoundReady(r)) || null;
  let today9AdsCompleted = false;
  let today9AdsTime = null;
  let today9AdsSheets = [];
  if (today9AdsRound) {
    today9AdsCompleted = true;
    today9AdsTime = readAdsState(today9AdsRound.dir, 'benomi').snapshot_time || fmtBJMs(today9AdsRound.m);
    today9AdsSheets = ads9SheetsOf(today9AdsRound);
  }
  // 当天未完成时，「上次运行」取最近一次真实 9 点轮产物，不再写死 2026-10-22
  const ads9LatestRun = ads9LatestRound
    ? (readAdsState(ads9LatestRound.dir, 'benomi').snapshot_time || fmtBJMs(ads9LatestRound.m))
    : null;
  const ads9LatestSheets = ads9LatestRound ? ads9SheetsOf(ads9LatestRound) : [];

  // 2. 动态实探今天 10 点平台风险监控
  const today10RiskDir = path.join(RISK_DIR, `${y}${m}${d}`, `risk-${y}${m}${d}-1000`);
  let today10RiskCompleted = false;
  let today10RiskTime = null;
  if (fs.existsSync(today10RiskDir)) {
    today10RiskCompleted = true;
    today10RiskTime = `${todayStr} 10:00:23`;
  }

  // 3. 动态实探今天 11 点询盘质检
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
    const notify11Today = !today11QualityCompleted ? fs.readdirSync(qDeliverDir).find(f => (f.startsWith('notify11') || f.startsWith('notify_11')) && f.endsWith('.json') && f.includes(todayMMDD)) : null;
    if (notify11Today) {
      try {
        const nd = JSON.parse(fs.readFileSync(path.join(qDeliverDir, notify11Today), 'utf8'));
        today11QualityCompleted = true;
        const firstMsg = (nd.messages || [])[0];
        today11QualityTime = (firstMsg && firstMsg.createTime) || `${todayStr} 11:12:36`;
        (nd.messages || []).forEach(msg => {
          const match = (msg.text || '').match(/\[📊 ([^\]]+)\]\((https:\/\/alidocs\.dingtalk\.com\/[^\)]+)\)/);
          if (match) {
            const store = msg.text.includes('贝诺美') ? '贝诺美' : '诺瓦';
            today11QualitySheets.push({ store, name: match[1], url: match[2] });
          }
        });
      } catch (e) {}
    }
  }

  // 4. 动态实探今天 14 点广告快照
  const today14AdsDir = path.join(ADS_DIR, `round${todayMMDD}-14`);
  let today14AdsCompleted = false;
  let today14AdsTime = null;
  let today14AdsSheets = [];
  if (fs.existsSync(today14AdsDir)) {
    const bState = path.join(today14AdsDir, 'benomi', 'build_state.json');
    const nState = path.join(today14AdsDir, 'nova', 'build_state.json');
    if (fs.existsSync(bState) && fs.existsSync(nState)) {
      try {
        const bs = JSON.parse(fs.readFileSync(bState, 'utf8'));
        const ns = JSON.parse(fs.readFileSync(nState, 'utf8'));
        today14AdsCompleted = true;
        today14AdsTime = bs.snapshot_time || bs.label || `${todayStr} 14:04:00`;
        today14AdsSheets = [
          { store: '贝诺美', name: bs.doc_name || `贝诺美 · 直通车消耗与转化统计（${bs.pt_date}）`, url: bs.doc_url },
          { store: '诺瓦', name: ns.doc_name || `诺瓦 · 直通车消耗与转化统计（${ns.pt_date}）`, url: ns.doc_url }
        ];
      } catch (e) {}
    }
  }

  // 5. 动态实探今天 14:30 风险监控
  const today1430RiskDir = path.join(RISK_DIR, `${y}${m}${d}`, `risk-${y}${m}${d}-1430`);
  let today1430RiskCompleted = false;
  let today1430RiskTime = null;
  if (fs.existsSync(today1430RiskDir)) {
    today1430RiskCompleted = true;
    today1430RiskTime = `${todayStr} 14:30:17`;
  }

  // 6. 动态实探今天 16 点询盘质检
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
    const notify16Today = !today16QualityCompleted ? fs.readdirSync(qDeliverDir).find(f => (f.startsWith('notify16') || f.startsWith('notify_16')) && f.endsWith('.json') && f.includes(todayMMDD)) : null;
    if (notify16Today) {
      try {
        const nd = JSON.parse(fs.readFileSync(path.join(qDeliverDir, notify16Today), 'utf8'));
        today16QualityCompleted = true;
        today16QualityTime = `${todayStr} 16:41:00`;
        (nd.messages || []).forEach(msg => {
          const match = (msg.text || '').match(/\[📊 ([^\]]+)\]\((https:\/\/alidocs\.dingtalk\.com\/[^\)]+)\)/);
          if (match) {
            const store = msg.text.includes('贝诺美') ? '贝诺美' : '诺瓦';
            today16QualitySheets.push({ store, name: match[1], url: match[2] });
          }
        });
      } catch (e) {}
    }
  }

  // 7. 动态实探今天 15 点询盘统计
  let today15InquiryCompleted = false;
  let today15InquiryTime = null;
  let today15InquirySheets = [
    { store: '贝诺美', name: '贝诺美询盘统计在线表格', url: 'https://alidocs.dingtalk.com/i/nodes/YQBnd5ExVErqam47T602eEwnJyeZqMmz' },
    { store: '诺瓦', name: '诺瓦询盘统计在线表格', url: 'https://alidocs.dingtalk.com/i/nodes/ZgpG2NdyVX9gQO0MF7GypobKJMwvDqPk' }
  ];
  const inqFile = path.join(qDeliverDir, `inquiry_stat_${todayMMDD}.json`);
  if (!fs.existsSync(inqFile)) {
    try {
      const dwsCmd = 'C:/Users/Administrator/.accio/accounts/1771426563_410002/plugins/data/cli-tools/plugins/dingtalk-assistant/tools/dws/generations/1.0.58/muak9rmw-021b9f802ae9/prefix/dws.cmd';
      if (fs.existsSync(dwsCmd)) {
        const out = execSync(`"${dwsCmd}" chat +search-msg --group cidbg0YcfG4KQeEWQzkca09uA== --limit 12`, { env: { ...process.env, CI: 'true' }, encoding: 'utf8' });
        const parsed = JSON.parse(out);
        const inqMsgs = (parsed.messages || []).filter(m => m.createTime && m.createTime.startsWith(todayStr) && (m.text || '').includes('询盘统计在线表格'));
        if (inqMsgs.length >= 1) {
          fs.writeFileSync(inqFile, JSON.stringify({ complete: true, count: inqMsgs.length, messages: inqMsgs }, null, 2), 'utf8');
        }
      }
    } catch(e) {}
  }
  if (fs.existsSync(inqFile)) {
    try {
      const inqData = JSON.parse(fs.readFileSync(inqFile, 'utf8'));
      today15InquiryCompleted = true;
      today15InquiryTime = (inqData.messages && inqData.messages[0] && inqData.messages[0].createTime) || `${todayStr} 15:06:32`;
    } catch(e) {}
  }

  // 8. 动态实探周检 (周一 16:30)
  let todayWkCompleted = false;
  let todayWkTime = null;
  let todayWkSheets = [];
  if (fs.existsSync(qDeliverDir)) {
    // ⭐ 2026-11-19：原只认固定名 quality_state_wk.json（1 个月前的老文件），
    // 而实际每轮写的是 quality_state_wk_<MMDD>.json → 周检卡长期停在「待运行 / 10-26」。
    // 改为取最新的 quality_state_wk*.json。
    let qStateWk = path.join(qDeliverDir, 'quality_state_wk.json');
    try {
      const wkFiles = fs.readdirSync(qDeliverDir)
        .filter(f => f.startsWith('quality_state_wk') && f.endsWith('.json'))
        .map(f => ({ p: path.join(qDeliverDir, f), m: fs.statSync(path.join(qDeliverDir, f)).mtimeMs }))
        .sort((a, b) => b.m - a.m);
      if (wkFiles.length) qStateWk = wkFiles[0].p;
    } catch (e) {}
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
    const notifyWkToday = !todayWkCompleted ? fs.readdirSync(qDeliverDir).find(f => f.startsWith('notify_wk') && f.includes(todayMMDD)) : null;
    if (notifyWkToday) {
      try {
        const nd = JSON.parse(fs.readFileSync(path.join(qDeliverDir, notifyWkToday), 'utf8'));
        todayWkCompleted = true;
        const firstMsg = (nd.messages || [])[0];
        todayWkTime = (firstMsg && firstMsg.createTime) || `${todayStr} 16:46:48`;
        (nd.messages || []).forEach(msg => {
          const match = (msg.text || '').match(/\[📊 ([^\]]+)\]\((https:\/\/alidocs\.dingtalk\.com\/[^\)]+)\)/);
          if (match) {
            const store = msg.text.includes('贝诺美') ? '贝诺美' : '诺瓦';
            todayWkSheets.push({ store, name: match[1], url: match[2] });
          }
        });
      } catch (e) {}
    }
  }

  // ================= 8 大定时任务配置与最新状态裁决 =================
  // ⭐ 2026-11-19：产品主图补录无独立落盘产物，改为读取调度运行时 trace（真实执行记录）判断当日是否完成。
  // 原「纯时钟推断」会在过了 16:30 后无条件报已完成，即使当天没跑。
  const mainImgRun = (() => {
    const TRACE_DIR = 'C:/Users/Administrator/AccioWork/automation-2026-09-30-15-00-01-291-b62b053d/.scheduled-workflows/generic/traces';
    // ⭐ 2026-12-14：主图补录轮次（16:30）实质上不写 generic 调度 trace，只在本机工作区落盘取图/回读产物，
    // 原逻辑因此读不到当天运行结果、把「上次运行」永久写死在 2026-10-30。这里补一条产物兜底来源。
    const BF_DIR = 'C:/Users/Administrator/AccioWork/benomi-image-backfill';
    const cands = [];
    try {
      // 优先使用显式标记（若执行体写 deliver/mainimage_<MMDD>.json）
      const mk = path.join(QUALITY_DIR, 'deliver', `mainimage_${todayMMDD}.json`);
      if (fs.existsSync(mk)) {
        const md = JSON.parse(fs.readFileSync(mk, 'utf8'));
        if (md && md.completed) return { at: md.finishedAt || `${todayStr} 16:30:00`, date: todayStr, src: 'marker' };
      }
      if (fs.existsSync(TRACE_DIR)) {
        const traces = fs.readdirSync(TRACE_DIR).filter(f => f.endsWith('.json'))
          .map(f => ({ p: path.join(TRACE_DIR, f), m: fs.statSync(path.join(TRACE_DIR, f)).mtimeMs }))
          .sort((a, b) => b.m - a.m).slice(0, 8);
        for (const it of traces) {
          let t; try { t = JSON.parse(fs.readFileSync(it.p, 'utf8')); } catch (e) { continue; }
          // 提示词不在 request 字段里（request 只有任务摘要），特征词出现在 calls 中 → 按整份 trace 文本匹配
          let raw = '';
          try { raw = fs.readFileSync(it.p, 'utf8'); } catch (e) { continue; }
          if (!raw.includes('主图') || !raw.includes('write-image')) continue;
          if ((t.status || '') !== 'completed') continue;
          const bj = fmtBJMs(it.m);
          cands.push({ at: bj, date: bj.slice(0, 10), src: 'trace', m: it.m });
        }
      }
      // 兜底：主图补录工作区的「写入后回读」产物（gcol_after.json 在写完图之后才落盘，可视为该轮结束时刻；
      // 不采信 extract_result.json —— 它只代表取图阶段完成，写图仍可能失败）
      for (const f of ['gcol_after.json']) {
        const fp = path.join(BF_DIR, f);
        if (!fs.existsSync(fp)) continue;
        const mm = fs.statSync(fp).mtimeMs;
        const bj = fmtBJMs(mm);
        cands.push({ at: bj, date: bj.slice(0, 10), src: 'artifact', m: mm });
      }
    } catch (e) {}
    if (!cands.length) return null;
    cands.sort((a, b) => b.m - a.m);
    return cands[0];
  })();

  // ⭐ 2026-11-19：未运行时的「上次运行」不再回退到写死的 2026-10-22，改为读取该轮次最新的 quality_state，
  // 否则每天凌晨到该轮次运行前，任务卡都会把上次运行显示成 3 周前的硬编码值。
  const stateSheetHist = round => {
    try {
      const dir = path.join(QUALITY_DIR, 'deliver');
      const files = fs.readdirSync(dir)
        .filter(f => round === 'wk'
          ? (f.startsWith('quality_state_wk') && f.endsWith('.json'))
          : (f === `quality_state_${round}.json`))
        .map(f => ({ p: path.join(dir, f), m: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.m - a.m);
      if (!files.length) return null;
      const qs = JSON.parse(fs.readFileSync(files[0].p, 'utf8'));
      const sheets = [];
      if (qs.benomi && qs.benomi.sheetUrl) sheets.push({ store: '贝诺美', name: qs.benomi.sheetName, url: qs.benomi.sheetUrl });
      if (qs.nova && qs.nova.sheetUrl) sheets.push({ store: '诺瓦', name: qs.nova.sheetName, url: qs.nova.sheetUrl });
      return { updatedAt: qs.updatedAt, sheets };
    } catch (e) { return null; }
  };
  const hist11 = stateSheetHist('11');
  const hist16 = stateSheetHist('16');
  const histWk = stateSheetHist('wk');

  const jobConfig = {
    // 9点广告快照 (每天 09:00)
    'cron-1791593405507-bbdz97ef': {
      targetHour: 9, targetMin: 0,
      completedToday: today9AdsCompleted,
      runTimeToday: today9AdsTime,
      sheetsToday: today9AdsSheets,
      latestRunHistorical: ads9LatestRun || '2026-10-22 09:03:00',
      historicalSheets: ads9LatestSheets.length ? ads9LatestSheets : [
        { store: '贝诺美', name: '贝诺美 · 直通车消耗与转化统计（2026-10-21）·9时', url: 'https://alidocs.dingtalk.com/i/nodes/QG53mjyd80EKgjdeuz6rXr7mW6zbX04v' },
        { store: '诺瓦', name: '诺瓦 · 直通车消耗与转化统计（2026-10-21）·9时', url: 'https://alidocs.dingtalk.com/i/nodes/dQPGYqjpJYDYR0bjs9NQrDlyVakx1Z5N' }
      ]
    },
    // 10点平台风险监控 (每天 10:00)
    'cron-1790667065409-ywuvowg6': {
      targetHour: 10, targetMin: 0,
      completedToday: today10RiskCompleted,
      runTimeToday: today10RiskTime,
      sheetsToday: [],
      latestRunHistorical: '2026-10-22 10:00:23',
      historicalSheets: []
    },
    // 11点询盘质检 (每天 11:00)
    'cron-1791515523931-nhmiriw5': {
      targetHour: 11, targetMin: 0,
      completedToday: today11QualityCompleted,
      runTimeToday: today11QualityTime,
      sheetsToday: today11QualitySheets,
      latestRunHistorical: (hist11 && hist11.updatedAt) || '2026-10-22 11:11:00',
      historicalSheets: (hist11 && hist11.sheets.length) ? hist11.sheets : [
        { store: '贝诺美', name: '贝诺美询盘回复质量检查（10.21·11时）', url: 'https://alidocs.dingtalk.com/i/nodes/a9E05BDRVQbGeLzquZv9oK9eJ63zgkYA' },
        { store: '诺瓦', name: '诺瓦询盘回复质量检查（10.21·11时）', url: 'https://alidocs.dingtalk.com/i/nodes/kDnRL6jAJMn7NAkOsA4Okyrv8yMoPYe1' }
      ]
    },
    // 14点广告快照 (每天 14:00)
    'cron-1790664501099-3vqm6864': {
      targetHour: 14, targetMin: 0,
      completedToday: today14AdsCompleted,
      runTimeToday: today14AdsTime,
      sheetsToday: today14AdsSheets,
      latestRunHistorical: '2026-10-22 14:04:00',
      historicalSheets: [
        { store: '贝诺美', name: '贝诺美 · 直通车消耗与转化统计（2026-10-21）', url: 'https://alidocs.dingtalk.com/i/nodes/R1zknDm0WRYLzeZKSdQgnQEd8BQEx5rG' },
        { store: '诺瓦', name: '诺瓦 · 直通车消耗与转化统计（2026-10-21）', url: 'https://alidocs.dingtalk.com/i/nodes/m9bN7RYPWdaEPgB7TRP3y90LVZd1wyK0' }
      ]
    },
    // 14:30风险监控 (每天 14:30)
    'cron-1791350923907-1ap13va2': {
      targetHour: 14, targetMin: 30,
      completedToday: today1430RiskCompleted,
      runTimeToday: today1430RiskTime,
      sheetsToday: [],
      latestRunHistorical: '2026-10-22 14:30:17',
      historicalSheets: []
    },
    // 15点询盘统计 (每天 15:00)
    'cron-1789958330109-iqleqsux': {
      targetHour: 15, targetMin: 0,
      completedToday: today15InquiryCompleted,
      runTimeToday: today15InquiryTime,
      sheetsToday: today15InquirySheets,
      latestRunHistorical: '2026-10-22 15:00:00',
      historicalSheets: [
        { store: '贝诺美', name: '贝诺美询盘统计在线表格', url: 'https://alidocs.dingtalk.com/i/nodes/YQBnd5ExVErqam47T602eEwnJyeZqMmz' },
        { store: '诺瓦', name: '诺瓦询盘统计在线表格', url: 'https://alidocs.dingtalk.com/i/nodes/ZgpG2NdyVX9gQO0MF7GypobKJMwvDqPk' }
      ]
    },
    // 16点询盘回复质检 (每天 16:00)
    'cron-1791515533183-eg9uj0bw': {
      targetHour: 16, targetMin: 0,
      completedToday: today16QualityCompleted,
      runTimeToday: today16QualityTime,
      sheetsToday: today16QualitySheets,
      latestRunHistorical: (hist16 && hist16.updatedAt) || '2026-10-22 16:41:00',
      historicalSheets: (hist16 && hist16.sheets.length) ? hist16.sheets : [
        { store: '贝诺美', name: '贝诺美询盘回复质量检查（10.21·16时）', url: 'https://alidocs.dingtalk.com/i/nodes/QOG9lyrgJP0XLO25TR9r8B72JzN67Mw4' },
        { store: '诺瓦', name: '诺瓦询盘回复质量检查（10.21·16时）', url: 'https://alidocs.dingtalk.com/i/nodes/kDnRL6jAJMn7NAkOsA4Okyrv8yMoPYe1' }
      ]
    },
    // 周检 (每周一 16:30)
    'cron-1791524373299-9893ods0': {
      targetHour: 16, targetMin: 30, isWeekly: true,
      completedToday: todayWkCompleted,
      runTimeToday: todayWkTime,
      sheetsToday: todayWkSheets.length > 0 ? todayWkSheets : [
        { store: '贝诺美', name: '贝诺美询盘回复质量检查（10.18-10.24）', url: 'https://alidocs.dingtalk.com/i/nodes/R1zknDm0WRYLzeZKSdl6padl8BQEx5rG' },
        { store: '诺瓦', name: '诺瓦询盘回复质量检查（10.18-10.24）', url: 'https://alidocs.dingtalk.com/i/nodes/QG53mjyd80EKgjdeuzRMNLrdW6zbX04v' }
      ],
      latestRunHistorical: (histWk && histWk.updatedAt) || '2026-10-26 16:46:48',
      historicalSheets: (histWk && histWk.sheets.length) ? histWk.sheets : [
        { store: '贝诺美', name: '贝诺美询盘回复质量检查（10.18-10.24）', url: 'https://alidocs.dingtalk.com/i/nodes/R1zknDm0WDYLzeZKSdl6padl8BQEx5rG' },
        { store: '诺瓦', name: '诺瓦询盘回复质量检查（10.18-10.24）', url: 'https://alidocs.dingtalk.com/i/nodes/QG53mjyd80EKgjdeuzRMNLrdW6zbX04v' }
      ]
    },
    // 产品主图补录 (周一至周五 16:30)
    // ⭐ 2026-11-19：原为「纯时钟推断」——过了 16:30 就无条件报「已完成 / 今天 16:30」，即使当天根本没跑。
    // 改为读真实落盘标记 deliver/mainimage_<MMDD>.json（{"completed":true}），无标记一律按未完成处理。
    'cron-1792569485324-y80m6yn2': {
      targetHour: 16, targetMin: 30,
      completedToday: !!(mainImgRun && mainImgRun.date === todayStr),
      runTimeToday: (mainImgRun && mainImgRun.date === todayStr) ? mainImgRun.at : `${todayStr} 16:30:00`,
      sheetsToday: [
        { store: '贝诺美', name: '贝诺美询盘统计在线表格(含G列主图)', url: 'https://alidocs.dingtalk.com/i/nodes/YQBnd5ExVErqam47T602eEwnJyeZqMmz' }
      ],
      latestRunHistorical: (mainImgRun && mainImgRun.at) || '2026-10-30 16:30:00',
      historicalSheets: [
        { store: '贝诺美', name: '贝诺美询盘统计在线表格(含G列主图)', url: 'https://alidocs.dingtalk.com/i/nodes/YQBnd5ExVErqam47T602eEwnJyeZqMmz' }
      ]
    }
  };

  dashboardData.cron_jobs.forEach(job => {
    const cfg = jobConfig[job.id];
    if (!cfg) return;

    if (cfg.isWeekly) {
      // 周检
      if (dayOfWeek === 1 && (curHours > 16 || (curHours === 16 && curMinutes >= 30)) && cfg.completedToday) {
        job.status = '已完成';
        job.last_run = cfg.runTimeToday;
        job.sheets = cfg.sheetsToday;
        job.next_run = '下周一 16:30:00';
      } else {
        job.status = '待运行';
        job.last_run = cfg.latestRunHistorical;
        job.sheets = cfg.historicalSheets;
        const daysUntilMonday = (8 - dayOfWeek) % 7 || 7;
        const nextMon = new Date(beijingDate.getTime() + daysUntilMonday * 24 * 60 * 60 * 1000);
        const ny = nextMon.getFullYear();
        const nm = String(nextMon.getMonth() + 1).padStart(2, '0');
        const nd = String(nextMon.getDate()).padStart(2, '0');
        job.next_run = `${ny}-${nm}-${nd} 16:30:00`;
      }
    } else {
      // 日常任务
      const scheduledTimePassedToday = curHours > cfg.targetHour || (curHours === cfg.targetHour && curMinutes >= cfg.targetMin);

      if (cfg.completedToday) {
        // 今天已真实完成！
        job.status = '已完成';
        job.last_run = cfg.runTimeToday;
        job.sheets = cfg.sheetsToday && cfg.sheetsToday.length > 0 ? cfg.sheetsToday : cfg.historicalSheets;
        job.next_run = `${tomorrowStr} ${String(cfg.targetHour).padStart(2, '0')}:${String(cfg.targetMin).padStart(2, '0')}:00`;
      } else {
        // 今天尚未运行：0 点过后进入新的一天还没开始，或者还没到点，一律自动标为【待运行】！
        job.status = '待运行';
        job.last_run = cfg.latestRunHistorical;
        job.sheets = cfg.historicalSheets;
        if (!scheduledTimePassedToday) {
          job.next_run = `${todayStr} ${String(cfg.targetHour).padStart(2, '0')}:${String(cfg.targetMin).padStart(2, '0')}:00`;
        } else {
          job.next_run = `${tomorrowStr} ${String(cfg.targetHour).padStart(2, '0')}:${String(cfg.targetMin).padStart(2, '0')}:00`;
        }
      }
    }
  });

  console.log(`[AutoAlign] 8 大定时任务已按当天实探结果与北京时间(${todayStr})动态裁决:`);
  dashboardData.cron_jobs.forEach(j => {
    console.log(`  - ${j.name}: [${j.status}] (上次: ${j.last_run}, 下次: ${j.next_run})`);
  });
}

// ============ 看板同步完成通知：已于 2026-10-16 按用户要求整体移除 ============
// 用户原话：「最新的预览卡片发送时，还带了两条文字信息，我不想要这两条文字信息了，
//   只发送链接预览卡片就可以」。看板链接改由 cron 侧的「带预览 link 卡片」单独发送，
//   → agent-core/skills/automation/cron-notify-with-preview-link/scripts/send_dashboard_link.js
// 本脚本自此不发送任何钉钉消息（同时移除了此处明文存放的 webhook token，避免公开仓库泄露）。

// 4. 执行全流程对齐与自动构建
function main() {
  console.log('[AutoAlign] 启动看板全自动对齐引擎 (增强版)...');
  if (!fs.existsSync(DASHBOARD_DATA_PATH)) {
    console.error('[AutoAlign] 错误: 未找到 dashboard_data.json');
    return;
  }

  const data = JSON.parse(fs.readFileSync(DASHBOARD_DATA_PATH, 'utf-8'));
  alignAdsData(data);
  alignRiskData(data);
  alignInquirySync(data);
  alignQualityData(data);
  alignCronJobsData(data);

  data.last_synced_at = new Date().toLocaleString('zh-CN', { hour12: false });
  fs.writeFileSync(DASHBOARD_DATA_PATH, JSON.stringify(data, null, 2), 'utf-8');
  console.log(`[AutoAlign] 数据底座已刷新，同步时间: ${data.last_synced_at}`);

  // 看板是否成功同步（决定是否发送看板同步通知；未成功则不发，避免谎报「已同步更新」）
  let dashboardSynced = false;

  // 触发自动编译 HTML
  if (fs.existsSync(BUILD_SCRIPT_PATH)) {
    console.log('[AutoAlign] 触发看板 HTML 重新构建...');
    try {
      execSync(`node "${BUILD_SCRIPT_PATH}"`, { stdio: 'inherit', cwd: WORKSPACE_DIR });

      // 同步覆盖 GitHub Pages 默认入口 index.html
      const dashHtml = path.join(WORKSPACE_DIR, 'dashboard.html');
      const indexHtml = path.join(WORKSPACE_DIR, 'index.html');
      if (fs.existsSync(dashHtml)) {
        fs.copyFileSync(dashHtml, indexHtml);
        console.log('[AutoAlign] index.html 已同步更新');
      }

      // 自动 Git 提交并推送至 GitHub 远程仓库
      // 说明：add / commit / push 三段各自独立捕获，避免「commit 报 nothing to commit 导致 push 被整体跳过」；
      //       同步成功的判据 = push 成功 **或** 本地 HEAD 与 origin/main 一致（不能用 nothing to commit 代替，
      //       否则上一轮推送失败残留的本地领先提交会被误判为「已同步」而发出假通知）。
      console.log('[AutoAlign] 正在自动同步并推送至 GitHub 仓库...');
      try {
        execSync('git add index.html dashboard.html dashboard_data.json', { cwd: WORKSPACE_DIR });
      } catch (addErr) {
        console.warn('[AutoAlign] git add 提示:', addErr.message);
      }

      try {
        execSync('git commit -m "auto: 定时任务自动同步最新数据并更新线上看板"', { cwd: WORKSPACE_DIR });
        console.log('[AutoAlign] 已生成本地提交');
      } catch (commitErr) {
        const cmsg = (commitErr.stdout ? commitErr.stdout.toString() : '') + (commitErr.stderr ? commitErr.stderr.toString() : '') + (commitErr.message || '');
        if (cmsg.includes('nothing to commit')) {
          console.log('[AutoAlign] 无新变更需要提交');
        } else {
          console.warn('[AutoAlign] git commit 提示:', commitErr.message);
        }
      }

      try {
        execSync('git push origin main', { cwd: WORKSPACE_DIR });
        console.log('[AutoAlign] 🚀 GitHub 仓库推送成功，线上 GitHub Pages 将在 30 秒内全自动生效！');
        dashboardSynced = true;
      } catch (pushErr) {
        console.warn('[AutoAlign] Git 推送失败:', pushErr.message);
      }

      // 兜底判定：本地与远端一致即视为已同步
      if (!dashboardSynced) {
        try {
          const localHead = execSync('git rev-parse HEAD', { cwd: WORKSPACE_DIR, encoding: 'utf-8' }).trim();
          const remoteHead = execSync('git rev-parse origin/main', { cwd: WORKSPACE_DIR, encoding: 'utf-8' }).trim();
          if (localHead && localHead === remoteHead) {
            console.log('[AutoAlign] 本地 HEAD 与 origin/main 一致，看板线上版本已是最新');
            dashboardSynced = true;
          } else {
            console.warn('[AutoAlign] 本地 HEAD 领先 origin/main，推送未成功 → 判定看板未同步');
          }
        } catch (cmpErr) {
          console.warn('[AutoAlign] 无法比对远端版本:', cmpErr.message);
        }
      }

      console.log('[AutoAlign] 🎉 看板全自动对齐与重新构建完成！');

      // 看板同步通知已按用户要求移除（2026-10-16）；本脚本不再发送任何钉钉消息。
      console.log(dashboardSynced
        ? '[AutoAlign] 看板已同步（钉钉通知由 cron 的带预览链接卡片负责）'
        : '[AutoAlign] 看板未成功同步（Git 推送失败）→ 本轮卡片需带 --note 说明');
    } catch (e) {
      console.error('[AutoAlign] 构建看板 HTML 失败:', e.message);
      console.warn('[AutoAlign] 看板未成功构建，跳过看板同步通知');
    }
  }
}

main();
