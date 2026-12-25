#!/usr/bin/env node
// 下載地圖的原始資料到 .cache/ ( 已有就不重抓 ). tool/map.js 會先呼叫它
//
//   node tool/fetch.js
//
//  - .cache/adm/   admdongkor ( vuski/admdongkor ) 的行政洞界線 GeoJSON. 原資料是統計廳 SGIS ( 공공누리 제1유형 ),
//                  admdongkor 修正並以 CC BY 4.0 發佈. 一筆一個行政洞 ( 邑面洞 ), 有市道、市郡區名與代碼
const fs = require('fs');
const path = require('path');

const VER = '20261001';
const URL = `https://raw.githubusercontent.com/vuski/admdongkor/master/ver${VER}/HangJeongDong_ver${VER}.geojson`;
const cache = path.join(__dirname, '..', '.cache', 'adm');

const run = async () => {
  const file = path.join(cache, `HangJeongDong_ver${VER}.geojson`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(cache, { recursive: true });
    console.log(`download ${URL} ...`);
    const r = await fetch(URL);
    if (!r.ok) throw new Error(`${r.status} ${URL}`);
    fs.writeFileSync(file + '.part', Buffer.from(await r.arrayBuffer()));
    fs.renameSync(file + '.part', file);
  }
  return { file, version: VER };
};

module.exports = run;
if (require.main === module) run().catch((e) => { console.error(e); process.exit(1); });
