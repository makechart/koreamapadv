#!/usr/bin/env node
// 產生範例資料 src/sample/nation.json ( build 時複製到 dist/sample/, 圖表執行時才載入 ):
//
//   node tool/sample.js
//
// 只用地圖檔裡的資料 ( 要先跑 tool/map.js ): 面積與市郡區、邑面洞的類型 ( 依名稱 ), 加上虛構的「지수」: 常態分布的亂數 ( 固定種子 ),
// 市道、市郡區、邑面洞各加一層, 相鄰的單位比較接近. 市郡區的指數是它的邑面洞的平均.
// 每個市郡區一列 ( 읍면동欄空白 ) 加上它的每個邑面洞一列; 每個市道一列 ( 시군구、읍면동欄空白 ).
// 欄名與名稱用韓文. 全國圖取市郡區的列, 市道圖取該市道읍면동欄有值的列 ( src/index.ls 的 sample )
const fs = require('fs');
const path = require('path');
const { feature } = require('topojson-client');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'src', 'map');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json')));

// 固定種子的亂數 ( mulberry32 ) 與常態分布 ( Box-Muller )
let seed = 20261217;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const normal = (sd) => sd * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const round = (v) => Math.round(Math.max(v, 10) * 10) / 10;
const sum = (ps) => Math.round(ps.reduce((a, p) => a + p.area, 0) * 100) / 100;

const sidoType = (p) => /특별자치/.test(p.name) ? (/시$/.test(p.name) ? '특별자치시' : '특별자치도') : /통합특별시$/.test(p.name) ? '통합특별시' : /특별시$/.test(p.name) ? '특별시' : /광역시$/.test(p.name) ? '광역시' : '도';
const sggType = (c) => c.gu ? '시 ( 일반구 )' : (c.name.match(/[시군구]$/) || ['기타'])[0];
const dongType = (d) => (d.name.match(/[읍면동]$/) || ['기타'])[0];

const rows = [];
for (const prov of index.provinces) {
  const topo = JSON.parse(fs.readFileSync(path.join(dir, 'province', `${prov.code}.json`)));
  const read = (k) => feature(topo, topo.objects[k]).features.map((f) => f.properties);
  const sggs = read('sigungu');
  const dongs = read('dong');
  const pv = 100 + normal(12);
  const at = rows.push([prov.name, '', '', 0, sum(sggs), sidoType(prov)]) - 1;
  const means = [];
  for (const c of sggs) {
    const fv = pv + normal(10);
    const ws = dongs.filter((d) => d.sgg === c.code).map((d) => [prov.name, c.name, d.name, round(fv + normal(8)), d.area, dongType(d)]);
    const v = ws.reduce((a, r) => a + r[3], 0) / ws.length;
    rows.push([prov.name, c.name, '', round(v), c.area, sggType(c)], ...ws);
    means.push(v);
  }
  rows[at][3] = round(means.reduce((a, b) => a + b, 0) / means.length);
}
const out = path.join(root, 'src', 'sample', 'nation.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ head: ['시도', '시군구', '읍면동', '지수', '면적', '유형'], units: { 면적: 'km²' }, rows }));
console.log(`${rows.length} rows, ${(fs.statSync(out).size / 1024).toFixed(0)}KB`);
