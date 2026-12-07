const fs = require('fs');
const path = require('path');
const dir = 'C:/Users/Administrator/AccioWork/automation-2026-10-09-11-40-30-647-ed157fa9/deliver';
const files = fs.readdirSync(dir);
files.forEach(f => {
  const p = path.join(dir, f);
  try {
    let txt = fs.readFileSync(p, 'utf8');
    if (txt.charCodeAt(0) === 0xFEFF) txt = txt.slice(1);
    if (txt.includes('10-14') || txt.includes('10.14') || txt.includes('10-15') || txt.includes('10.15')) {
      const data = JSON.parse(txt);
      const msgs = Array.isArray(data) ? data : (data.messages || [data]);
      msgs.forEach(m => {
        const text = m.text || (m.body && m.body.content) || '';
        if (text.includes('alidocs.dingtalk.com')) {
          console.log('FILE:', f);
          console.log(text);
          console.log('------------------------------------');
        }
      });
    }
  } catch(e){}
});
