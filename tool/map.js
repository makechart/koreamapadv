#!/usr/bin/env node
// 由 admdongkor 的行政洞界線 ( tool/fetch.js 下載, 已有就不重抓 ) 產生地圖檔 ( topojson, 已投影成平面座標 ):
//
//   node --max-old-space-size=8192 tool/map.js
//
//   src/map/nation.json           全國: objects.sido ( 市道 ) / objects.sigungu ( 市郡區, 有一般區的市整個一塊 )
//   src/map/province/<代碼>.json   各市道: objects.sigungu ( 市郡區 ) / objects.dong ( 邑面洞 )
//   src/map/index.json            市道清單, 圖表用它解析 level 與比對名稱
//
// 只用行政洞的形狀, 市郡區與市道由它合成 ( topojson mergeArcs ), 上下層共用 arc, 界線才對得上. 代碼:
//  - 市道 2 碼、市郡區 5 碼 ( 행정표준코드 ), 行政洞 10 碼 ( adm_cd2; 統計廳的 8 碼 adm_cd 放在 alt )
//  - 有一般區的市 ( 수원시장안구 等 ): 區合成市, 代碼是區的個位捨去 ( 수원시 41110, 화성시 41590 )
//  - 獨島在울릉군울릉읍裡 ( 依實際管轄 ), 小島過濾時留著
// 名稱是韓文, 英文由 tool/roman.js 依羅馬字表記法轉寫 ( 市道是固定的寫法 )
const fs = require('fs');
const path = require('path');
const mapshaper = require('mapshaper');
const { topology } = require('topojson-server');
const { mergeArcs, quantize, feature } = require('topojson-client');
const { presimplify, simplify, filter, filterAttachedWeight } = require('topojson-simplify');
const fetch = require('./fetch');
const roman = require('./roman');

const out = path.join(__dirname, '..', 'src', 'map');
// 簡化門檻: 寬 1000 的畫面上, 小於這個面積 ( 平方單位 ) 的轉折點拿掉 ( 同 chinamapadv )
const MIN_AREA = 0.05;
const QUANT = 1e5;
const R = 6371.0088;
// 獨島 ( 經緯度範圍 ): 不到 0.2km², 小島過濾時留著
const DOKDO = [[131.85, 37.23], [131.88, 37.25]];
// 市道: 簡稱、英文、ISO 3166-2 ( 跟這裡的代碼不同 ), 與舊名稱、舊代碼 ( 資料裡可能還在用 )
const SIDO = {
  11: { short: '서울', en: 'Seoul', iso: 'KR-11' },
  12: { short: '전남광주', en: 'Jeonnam-Gwangju', iso: 'KR-46', alias: ['전라남도', '전남', '광주광역시', '광주', 'Jeollanam-do', 'South Jeolla', 'Jeonnam', 'Gwangju', 'KR-29'], old: ['29', '46'] },
  26: { short: '부산', en: 'Busan', iso: 'KR-26' },
  27: { short: '대구', en: 'Daegu', iso: 'KR-27' },
  28: { short: '인천', en: 'Incheon', iso: 'KR-28' },
  30: { short: '대전', en: 'Daejeon', iso: 'KR-30' },
  31: { short: '울산', en: 'Ulsan', iso: 'KR-31' },
  36: { short: '세종', en: 'Sejong', iso: 'KR-50' },
  41: { short: '경기', en: 'Gyeonggi', iso: 'KR-41' },
  43: { short: '충북', en: 'Chungbuk', iso: 'KR-43', alias: ['Chungcheongbuk-do', 'North Chungcheong'] },
  44: { short: '충남', en: 'Chungnam', iso: 'KR-44', alias: ['Chungcheongnam-do', 'South Chungcheong'] },
  47: { short: '경북', en: 'Gyeongbuk', iso: 'KR-47', alias: ['Gyeongsangbuk-do', 'North Gyeongsang'] },
  48: { short: '경남', en: 'Gyeongnam', iso: 'KR-48', alias: ['Gyeongsangnam-do', 'South Gyeongsang'] },
  50: { short: '제주', en: 'Jeju', iso: 'KR-49', alias: ['제주도'] },
  51: { short: '강원', en: 'Gangwon', iso: 'KR-42', alias: ['강원도'], old: ['42'] },
  52: { short: '전북', en: 'Jeonbuk', iso: 'KR-45', alias: ['전라북도', 'Jeollabuk-do', 'North Jeolla'], old: ['45'] }
};
// 舊的光州廣域市的區 ( 2026 年併入전남광주통합특별시, 代碼改了 )
const OLD_SGG = { 29110: '12210', 29140: '12240', 29155: '12270', 29170: '12300', 29200: '12330' };

// ---------------------------------------------------------------- 幾何
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const ringArea = (r) => {
  let a = 0;
  for (let i = 0, n = r.length - 1; i < n; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a / 2;
};
// d3 的方向: 外框順時針 ( 經緯度上有號面積為負 ), 洞逆時針
const rewind = (g) => {
  const fix = (p) => p.map((r, i) => ((ringArea(r) < 0) === (i === 0) ? r : r.slice().reverse()));
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: fix(g.coordinates) };
  return { type: 'MultiPolygon', coordinates: g.coordinates.map(fix) };
};
const projectGeom = (g, p) => {
  const ring = (r) => r.map((c) => p(c));
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates.map(ring) };
  return { type: 'MultiPolygon', coordinates: g.coordinates.map((s) => s.map(ring)) };
};
const eachCoord = (g, cb) => { for (const poly of polysOf(g)) for (const r of poly) for (const c of r) cb(c); };

// ---------------------------------------------------------------- 地圖檔 ( 同 japanmapadv )
// 縮放到寬 1000, 回傳同樣的轉換 ( 給 keep 的範圍用 )
const scale1000 = (fc) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of fc.features) eachCoord(f.geometry, ([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
  const k = 1000 / (x1 - x0);
  for (const f of fc.features) eachCoord(f.geometry, (c) => { c[0] = (c[0] - x0) * k; c[1] = (c[1] - y0) * k; });
  return ([x, y]) => [(x - x0) * k, (y - y0) * k];
};
// features ( 已投影 ) 為下層 lower, 依 group(props) 合成上層 upper, 上層的 properties 由 upperProps(code, props[]) 給.
// keep: 已投影的範圍 [[x0, y0], [x1, y1]], 起點在裡面的環不被小島過濾拿掉. 回傳檔案大小與投影座標 -> 檔案座標 ( tf )
const build = ({ features, lower, upper, group, upperProps, keep, file }) => {
  const fc = { type: 'FeatureCollection', features };
  const tf = scale1000(fc);
  let topo = topology({ [lower]: fc });
  topo = presimplify(topo);
  topo = simplify(topo, MIN_AREA);
  const box = keep && keep.map(tf);
  const inBox = ([x, y]) => box && x >= Math.min(box[0][0], box[1][0]) && x <= Math.max(box[0][0], box[1][0]) && y >= Math.min(box[0][1], box[1][1]) && y <= Math.max(box[0][1], box[1][1]);
  const weight = filterAttachedWeight(topo, MIN_AREA * 4);
  topo = filter(topo, (ring, interior) => inBox(topo.arcs[ring[0] < 0 ? ~ring[0] : ring[0]][0]) || weight(ring, interior));
  topo = quantize(topo, QUANT);
  const geoms = topo.objects[lower].geometries;
  const gone = (g) => !g.type || !g.arcs || !g.arcs.length;
  const lost = geoms.filter(gone).map((g) => `${g.properties.code} ${g.properties.name}`);
  if (lost.length) throw new Error(`${file}: lost in simplification: ${lost.join(', ')}`);
  const by = {};
  for (const g of geoms) (by[group(g.properties)] = by[group(g.properties)] || []).push(g);
  topo.objects[upper] = {
    type: 'GeometryCollection',
    geometries: Object.entries(by).map(([code, gs]) => ({ ...mergeArcs(topo, gs), properties: upperProps(code, gs.map((g) => g.properties)) }))
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(topo));
  return { size: fs.statSync(file).size, tf };
};

const sum = (a, k) => a.reduce((s, p) => s + (p[k] || 0), 0);
// 市郡區、邑面洞的簡稱: 去掉시、군、구、읍、면、동 ( 剩兩個字以上才算 )
const short = (s) => { const t = s.replace(/[시군구읍면동]$/, ''); return t !== s && t.length >= 2 && !/[0-9가]$/.test(t) ? { short: t } : {}; };

(async () => {
  const d3 = await import('d3-geo');
  const src = await fetch();
  // 先簡化一次 ( 只是為了讓後面跑得動, 最後的簡化在 build )
  const tmp = path.join(path.dirname(src.file), 'simplified.json');
  if (!fs.existsSync(tmp)) {
    console.log('simplify ...');
    await mapshaper.runCommands(`-i ${src.file} -simplify 25% keep-shapes -o ${tmp} format=geojson`);
  }
  const raw = JSON.parse(fs.readFileSync(tmp)).features.filter((f) => f.geometry);
  const garea = (g) => Math.round(d3.geoArea(g) * R * R * 100) / 100;

  // 邑面洞. 一般區 ( 市名後接區名, 不在特別市、廣域市 ) 併進市
  const sggs = {};
  const dongs = raw.map((f) => {
    const p = f.properties;
    const name = p.adm_nm.split(' ').slice(2).join(' ');
    const m = /^(.+시)(.+구)$/.exec(p.sggnm);
    const sgg = m ? String(Math.floor(+p.sgg / 10) * 10) : p.sgg;
    if (!sggs[sgg]) sggs[sgg] = { code: sgg, name: m ? m[1] : p.sggnm, sido: p.sido, sidoName: p.sidonm, gu: [] };
    if (m && !sggs[sgg].gu.some((g) => g.code === p.sgg)) sggs[sgg].gu.push({ code: p.sgg, name: m[2] });
    const geom = rewind(f.geometry);
    return { code: p.adm_cd2, alt: p.adm_cd, name, sgg, sido: p.sido, gu: m ? p.sgg : null, geom, area: garea(geom) };
  });
  const dup = {};
  for (const u of dongs) (dup[u.code] = dup[u.code] || []).push(u);
  for (const [c, us] of Object.entries(dup)) if (us.length > 1) throw new Error(`duplicated code ${c}: ${us.map((u) => u.name).join(' / ')}`);
  for (const s of Object.values(sggs)) if (s.gu.length && dongs.some((u) => u.sgg === s.code && !u.gu)) throw new Error(`city code collides: ${s.code}`);

  const sidos = {};
  for (const s of Object.values(sggs)) if (!sidos[s.sido]) {
    const t = SIDO[s.sido];
    if (!t) throw new Error(`unknown sido ${s.sido} ${s.sidoName}`);
    // 特別市、廣域市、特別自治市也常寫成 <簡稱>시 ( 서울시 )
    const alias = [...(/(특별|광역|특별자치)시$/.test(s.sidoName) ? [`${t.short}시`] : []), ...(t.alias || [])];
    sidos[s.sido] = { code: s.sido, iso: t.iso, name: s.sidoName, short: t.short, en: t.en, ...(alias.length ? { alias } : {}), ...(t.old ? { old: t.old } : {}) };
  }
  const sggProps = (code, ps) => {
    const s = sggs[code];
    return { code, name: s.name, ...short(s.name), en: roman(s.name), sido: s.sido, ...(s.gu.length ? { gu: s.gu.map((g) => g.code) } : {}), area: Math.round(sum(ps, 'area')) };
  };
  const dongProps = (u) => ({ code: u.code, alt: u.alt, name: u.name, ...short(u.name), en: roman(u.name), sgg: u.sgg, sido: u.sido, ...(u.gu ? { gu: u.gu } : {}), area: u.area });
  const sizes = {};

  // 全國: 市郡區由邑面洞合成 ( 先投影、簡化, 再合成市道 ). 市郡區用 build 的上層再拿來當全國圖的下層會多簡化一次,
  // 所以這裡把邑面洞當下層建一次 ( 不寫檔 ) 取市郡區的形狀
  const albers = d3.geoConicEqualArea().rotate([-127.8, 0]).center([0, 36]).parallels([34, 38]).scale(1000).translate([0, 0]);
  const dt = topology({ d: { type: 'FeatureCollection', features: dongs.map((u) => ({ type: 'Feature', properties: { sgg: u.sgg, area: u.area }, geometry: u.geom })) } });
  const by = {};
  for (const g of dt.objects.d.geometries) (by[g.properties.sgg] = by[g.properties.sgg] || []).push(g);
  const sggFeatures = Object.entries(by).map(([code, gs]) => ({
    type: 'Feature', properties: sggProps(code, gs.map((g) => g.properties)), geometry: feature(dt, mergeArcs(dt, gs)).geometry
  }));
  sizes.nation = build({
    features: sggFeatures.map((f) => ({ ...f, geometry: projectGeom(f.geometry, albers) })),
    lower: 'sigungu', upper: 'sido', group: (p) => p.sido,
    upperProps: (code, ps) => ({ ...sidos[code], area: Math.round(sum(ps, 'area')) }),
    keep: DOKDO.map(albers),
    file: path.join(out, 'nation.json')
  }).size;

  // 離島框 ( 圖表的 inset 設定, 預設開 ): 經緯度範圍 box [西, 南, 東, 北] 內的島整塊移過去, 左上角對到 to [經, 緯], 放大 k 倍 ( 選填 ).
  // 沒有 to 的: 開啟時不移、也不框進地圖範圍 ( 會被裁掉 ). name / en: 框左上角的名稱. 存檔案座標
  // proj: 投影, tf: 投影座標 -> 檔案座標 ( build 回傳的 )
  const insetOf = (proj, tf, list) => list.map(({ box: [l0, b0, l1, b1], to, k, name, en }) => {
    const ps = [[l0, b0], [l1, b0], [l0, b1], [l1, b1], [(l0 + l1) / 2, b0], [(l0 + l1) / 2, b1]].map((q) => tf(proj(q)));
    const r = (v) => Math.round(v * 100) / 100;
    const xs = ps.map((q) => q[0]), ys = ps.map((q) => q[1]);
    return { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(r), ...(to ? { to: tf(proj(to)).map(r) } : {}), ...(k ? { k } : {}), ...(name ? { name, en } : {}) };
  });
  // 市道圖的離島框. 慶尚北道: 鬱陵島與獨島縮成 0.6 倍, 放到蔚珍東邊的海上, 本土可以畫大.
  // 仁川: 甕津郡的白翎島、大青島、小青島 ( 西北 120km ) 縮成 0.7 倍, 放到延坪島西南的海上
  const PROV_INSET = {
    28: [
      { box: [124.5, 37.6, 125.1, 38.1], to: [125.5, 37.55], k: 0.7, name: '백령도·대청도', en: 'Baengnyeongdo & Daecheongdo' }
    ],
    47: [
      { box: [130.6, 37.1, 132, 37.7], to: [129.55, 37.1], k: 0.6, name: '울릉도·독도', en: 'Ulleungdo & Dokdo' }
    ]
  };

  // 各市道: 等積圓錐, 標準緯線取範圍的 1/6 與 5/6
  const index = [];
  for (const p of Object.values(sidos)) {
    const us = dongs.filter((u) => u.sido === p.code);
    let [a0, b0, a1, b1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const u of us) eachCoord(u.geom, ([x, y]) => { a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); });
    const lc = (a0 + a1) / 2, pc = (b0 + b1) / 2, d = b1 - b0;
    const proj = d3.geoConicEqualArea().rotate([-lc, 0]).center([0, pc]).parallels([b0 + d / 6, b1 - d / 6]).scale(1000).translate([0, 0]);
    const built = build({
      features: us.map((u) => ({ type: 'Feature', properties: dongProps(u), geometry: projectGeom(u.geom, proj) })),
      lower: 'dong', upper: 'sigungu', group: (q) => q.sgg, upperProps: sggProps,
      keep: DOKDO.map(proj),
      file: path.join(out, 'province', `${p.code}.json`)
    });
    sizes[p.code] = built.size;
    if (PROV_INSET[p.code]) p.inset = insetOf(proj, built.tf, PROV_INSET[p.code]);
    index.push(p);
  }
  index.sort((a, b) => a.code.localeCompare(b.code));
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({
    source: '통계청 SGIS ( 공공누리 제1유형 ), vuski/admdongkor ( CC BY 4.0 )',
    license: 'CC BY 4.0',
    date: `${src.version.slice(0, 4)}-${src.version.slice(4, 6)}-${src.version.slice(6)}`,
    oldSgg: OLD_SGG,
    provinces: index
  }));

  const kb = (n) => `${(n / 1024).toFixed(0)}KB`;
  const total = Object.values(sizes).reduce((a, b) => a + b, 0);
  const top = Object.entries(sizes).filter(([k]) => k !== 'nation').sort((a, b) => b[1] - a[1]).slice(0, 3);
  console.log(`${dongs.length} dongs, ${Object.keys(sggs).length} sigungu ( ${Object.values(sggs).filter((s) => s.gu.length).length} with gu ); nation ${kb(sizes.nation)}; ${index.length} provinces, largest ${top.map(([k, v]) => `${k} ${kb(v)}`).join(', ')}; total ${kb(total)}`);
})().catch((e) => { console.error(e); process.exit(1); });
