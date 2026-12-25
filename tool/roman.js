// 韓文地名的英文寫法: 國語的羅馬字表記法 ( Revised Romanization, 2000 ), 只做地名用得到的部分:
//  - 音節間的同化 ( 종로 Jongno、신라 Silla、백령 Baengnyeong、울릉 Ulleung ), 收尾音移到下一個母音前 ( 밀양 Miryang )
//  - 行政單位前加連字號, 單位本身不同化 ( 종로구 Jongno-gu、중구 Jung-gu )
//  - 數字照寫, 前面空一格 ( 창신1동 Changsin 1-dong、종로1·2·3·4가동 Jongno 1.2.3.4ga-dong )
// 不處理口蓋音化、硬音化等 ( 地名的官方英文名大多也不寫 ), 少數官方寫法不同的照抄不了.
const INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const VOWEL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
// 收尾音 ( 0 是沒有 ): 在子音前 / 字尾的音 ( k t p l m n ng ), 與接母音時移過去的音
const FINAL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
const LINK = ['', 'g', 'kk', 'ks', 'n', 'nj', 'n', 'd', 'r', 'lg', 'lm', 'lb', 'ls', 'lt', 'lp', 'r', 'm', 'b', 'ps', 's', 'ss', 'ng', 'j', 'ch', 'k', 't', 'p', ''];
const UNITS = ['특별자치시', '특별자치도', '특별시', '광역시', '시', '도', '군', '구', '읍', '면', '동', '리', '가'];
const UNIT_EN = { 특별자치시: 'si', 특별자치도: 'do', 특별시: 'si', 광역시: 'si' };

const parse = (s) => [...s].map((ch) => {
  const c = ch.charCodeAt(0) - 0xac00;
  if (c < 0 || c > 11171) return null;
  return { i: Math.floor(c / 588), v: Math.floor((c % 588) / 28), f: c % 28 };
});

// 一串韓文 ( 不含單位 ) -> 羅馬字
const word = (s) => {
  const ss = parse(s);
  let out = '';
  for (let k = 0; k < ss.length; k++) {
    const a = ss[k], b = ss[k + 1];
    let ini = INITIAL[a.i];
    // 前一個音節已經處理了這個音節的開頭 ( 同化 )
    if (a.ini != null) ini = a.ini;
    let fin = FINAL[a.f];
    if (b) {
      const bi = b.i;
      if (bi === 11) {
        // 接母音: 收尾音移過去 ( ㅇ 不移, ㅎ 不發音 )
        if (a.f === 21) fin = 'ng';
        else { fin = ''; b.ini = LINK[a.f]; if (a.f === 27) b.ini = ''; }
      } else if (bi === 2 || bi === 6) {
        // 接 ㄴ / ㅁ: 鼻音化, ㄹ+ㄴ -> ll
        if (fin === 'k') fin = 'ng';
        else if (fin === 't') fin = 'n';
        else if (fin === 'p') fin = 'm';
        else if (fin === 'l' && bi === 2) b.ini = 'l';
      } else if (bi === 5) {
        // 接 ㄹ: ㄴ+ㄹ / ㄹ+ㄹ -> ll, 其他的 ㄹ 變 n
        if (fin === 'n' || fin === 'l') { fin = 'l'; b.ini = 'l'; }
        else if (fin) {
          b.ini = 'n';
          if (fin === 'k') fin = 'ng';
          else if (fin === 't') fin = 'n';
          else if (fin === 'p') fin = 'm';
        }
      } else if (a.f === 27 && (bi === 0 || bi === 3 || bi === 12)) {
        // ㅎ + ㄱ ㄷ ㅈ: 送氣
        fin = ''; b.ini = { 0: 'k', 3: 't', 12: 'ch' }[bi];
      }
    }
    out += ini + VOWEL[a.v] + fin;
  }
  return out;
};

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// 地名 -> 英文. 行政單位 ( 最後的 시、군、구、동... ) 加連字號; 只有一個字的不拆 ( 中 + 구 -> Jung-gu )
const roman = (name) => {
  let unit = '';
  for (const u of UNITS) if (name.endsWith(u) && name.length > u.length) { unit = u; break; }
  let stem = unit ? name.slice(0, -unit.length) : name;
  // 數字與 가: 1·2·3·4가 -> 1.2.3.4ga
  const parts = stem.match(/[0-9·.,]+가?|[가-힣]+|[^0-9·.,가-힣]+/g) || [];
  const body = parts.map((p) => /^[0-9]/.test(p) ? p.replace(/[·,]/g, '.').replace(/가$/, 'ga') : /^[가-힣]/.test(p) ? word(p) : p);
  let s = '';
  for (const p of body) s += (s && /^[0-9]/.test(p) ? ' ' : '') + p;
  s = cap(s);
  if (!unit) return s;
  const ue = UNIT_EN[unit] || word(unit);
  return s ? `${s}-${ue}` : cap(ue);
};

module.exports = roman;
if (require.main === module) for (const s of process.argv.slice(2)) console.log(s, roman(s));
