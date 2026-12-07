const fs = require('fs');
const path = require('path');
const dir = 'C:/Users/Administrator/AccioWork/automation-2026-10-09-11-40-30-647-ed157fa9/deliver';
const files = fs.readdirSync(dir);
files.forEach(f => {
  if (f.endsWith('.json') || f.endsWith('.txt')) {
    const txt = fs.readFileSync(path.join(dir, f), 'utf8');
    const regex = /https:\/\/alidocs\.dingtalk\.com\/i\/nodes\/[a-zA-Z0-9]+/g;
    const matches = txt.match(regex);
    if (matches) {
      console.log('FILE: ' + f);
      matches.forEach(u => console.log('  ' + u));
    }
  }
});
