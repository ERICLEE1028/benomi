const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, 'auto_align_dashboard.js');
let code = fs.readFileSync(file, 'utf8');

// 1. 将 notifyFiles 提到 alignQualityData 开头
code = code.replace(
  `function alignQualityData(dashboardData) {
  const deliverDir = path.join(QUALITY_DIR, 'deliver');
  if (!fs.existsSync(deliverDir)) return false;

  // A. 对齐日检`,
  `function alignQualityData(dashboardData) {
  const deliverDir = path.join(QUALITY_DIR, 'deliver');
  if (!fs.existsSync(deliverDir)) return false;

  const notifyFiles = fs.readdirSync(deliverDir)
    .filter(name => name.startsWith('notify') && name.endsWith('.json'))
    .map(name => ({
      name,
      path: path.join(deliverDir, name),
      mtime: fs.statSync(path.join(deliverDir, name)).mtimeMs
    }))
    .sort((a, b) => b.mtime - a.mtime);

  // A. 对齐日检`
);

// 2. 移除 if (!dailyFound) 里面的重复 const notifyFiles 定义
code = code.replace(
  `  // 若无本地 quality_state 文件，则兜底查找历史 notify*.json
  if (!dailyFound) {
    const notifyFiles = fs.readdirSync(deliverDir)
      .filter(name => name.startsWith('notify') && name.endsWith('.json'))
      .map(name => ({
        name,
        path: path.join(deliverDir, name),
        mtime: fs.statSync(path.join(deliverDir, name)).mtimeMs
      }))
      .sort((a, b) => b.mtime - a.mtime);

    for (const nf of notifyFiles) {`,
  `  // 若无本地 quality_state 文件，则兜底查找历史 notify*.json
  if (!dailyFound) {
    for (const nf of notifyFiles) {`
);

// 3. 周检也优先支持读取 quality_state_wk*.json
code = code.replace(
  `  // B. 对齐周检 (全动态扫描 notify*.json)
  for (const nf of notifyFiles) {`,
  `  // B. 对齐周检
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

        console.log(\`[AutoAlign] 🚀 本地解耦引擎生效：直接从 \${wkStateFiles[0].name} 对齐周检成功！\${bDateRange} ｜ 贝诺美: \${wkState.benomi.passed}/\${wkState.benomi.total}, 诺瓦: \${wkState.nova.passed}/\${wkState.nova.total}\`);
        weeklyFound = true;
      }
    } catch(e) {
      console.warn('[AutoAlign] 解析本地 quality_state_wk 失败，兜底历史通知:', e.message);
    }
  }

  // 若无本地周检状态文件，则兜底查找历史 notify*.json
  if (!weeklyFound) {
    for (const nf of notifyFiles) {`
);

// 4. 周检循环结束补一个闭合大括号
code = code.replace(
  `          console.log(\`[AutoAlign] 质检周检动态对齐成功: \${bDateRange} ｜ 贝诺美: \${bPas}/\${bTot}, 诺瓦: \${nPas}/\${nTot}\`);
          break;
        }
      }
    } catch (e) {
      console.warn('[AutoAlign] 解析周检通知文件跳过:', nf.name, e.message);
    }
  }`,
  `          console.log(\`[AutoAlign] 质检周检动态对齐成功: \${bDateRange} ｜ 贝诺美: \${bPas}/\${bTot}, 诺瓦: \${nPas}/\${nTot}\`);
          break;
        }
      }
    } catch (e) {
      console.warn('[AutoAlign] 解析周检通知文件跳过:', nf.name, e.message);
    }
  }
  }`
);

fs.writeFileSync(file, code, 'utf8');
console.log('auto_align_dashboard.js 重构脚本应用完成');
