# koreamapadv 的 test case ( @makechart/viewer 的 mctest )
# 資料大多來自範例資料 ( dist/sample/nation.json ), 跟 mod.sample 一樣: 全國取市郡區的列, 市道圖取該市道읍면동欄有值的列.
# 以 suite.data 給 ( 不在 steps 裡載入 ), playground 選了 case 就有資料. data 的 function 是同步的, 所以用同步的 XHR
nation = null
load = ->
  if nation => return nation
  x = new XMLHttpRequest!
  x.open \GET, "/assets/lib/#{mctest.info.name}/main/sample/nation.json", false
  x.send!
  if x.status != 200 => throw new Error("範例資料載入失敗: #{x.status}")
  nation := JSON.parse x.responseText

# pref: 市道名 ( 只取該市道的市郡區與邑面洞 ), fn: 改資料
sample = (pref, {fn} = {}) -> ->
  {head, units, rows} = load!
  if !pref =>
    rows = rows.filter((r) -> !r.2).map (r) -> [r.0, r.1] ++ r.slice 3
    head = [head.0, head.1] ++ head.slice 3
  else
    rows = rows.filter((r) -> r.0 == pref and r.1 and r.2).map (r) -> r.slice 1
    head = head.slice 1
  d =
    raw: rows.map (r) -> Object.fromEntries head.map (h, i) -> [h, r[i]]
    binding: {
      town: {key: head.0}
      village: {key: head.1}
      value: {key: \지수}
      size: {key: \지수}
      cat: {key: \유형}
    }
  if fn => fn d
  d

# 用地圖上的單位造資料 ( 名稱以外的寫法 ), 值用固定種子的亂數. 預設用下層, upper 時用上層
from-geo = (key, seed = 1, upper = false) -> (c) ->
  r = mctest.random seed
  list = if c.geo.villages.length and !upper => c.geo.villages else c.geo.towns
  raw = list.map (f) -> {key: key(f), val: Math.round(r! * 1000) / 10}
  c.set-raw raw, {town: {key: \key}, value: {key: \val, unit: \%}}

# parse 之後對到幾個單位 ( 名稱比對 )
matched = (n) -> (c) ->
  k = [k for k of c.rec].length
  if k < n => throw new Error("只對到 #k 個單位, 應有 #n 個以上")

# 資料 ( 名稱 ) -> 對到的代碼
match-is = (raw, binding, want) -> [
  (c) -> c.set-raw raw, binding
  (c) ->
    got = Object.fromEntries [[code, r.value] for code, r of c.rec when !r.agg]
    if JSON.stringify(got) != JSON.stringify(want) => throw new Error("對到 #{JSON.stringify got}, 應為 #{JSON.stringify want}")
]

# 點上層的單位 ( 代碼 )
click = (code, shift = false) -> (c, ctx) ->
  n = c.node[code].top
  n.dispatchEvent new MouseEvent(\click, {bubbles: true, shift-key: shift})

click-village = (idx) -> (c, ctx) ->
  n = ctx.root.querySelectorAll('g.unit.village:not([style*=none]) path.top')[idx]
  n.dispatchEvent new MouseEvent(\click, {bubbles: true})

interactions-is = (want) -> (c) ->
  got = JSON.stringify c.interactions!
  if got != JSON.stringify(want) => throw new Error("interactions: #got, 應為 #{JSON.stringify want}")

# 樣式預設集 ( mod.styles ): 直接拿 mod 裡的 config 套, 跟網站一樣只合併部分設定
style = (id) -> (c) ->
  c.config c.mod.styles.find(-> it.id == id).config
  c.resize!
  c.render!

mctest.suite do
  size: [600, 400]
  normalize: [[/tmap-grad-[a-z0-9]+/g, "tmap-grad-x"], [/tmap-clip-[a-z0-9]+/g, "tmap-clip-x"]]
  # 沒指定 data 的 case 是空的 ( 在 steps 裡自己給資料 )
  data:
    empty: {raw: [], binding: {}}
    nation: sample!
    SE: sample \서울특별시
    GG: sample \경기도
    GB: sample \경상북도
    IC: sample \인천광역시
    JN: sample \전남광주통합특별시
    JJ: sample \제주특별자치도
  cases:
    # ---- 全國 ( 預設 level: nation ): 市道 > 市郡區
    * name: "nation", data: \nation
    * name: "nation:cat", config: {color-by: \cat}, data: \nation
    * name: "nation:log", config: {heat: {scale: \log}}, data: \nation
    * name: "nation:short", config: {label: {script: \short}}, data: \nation
    * name: "nation:en", config: {label: {script: \en}}, data: \nation
    * name: "nation:sigungu", config: {village: {mode: \all}, border: {village: {width: 0.2}}}, data: \nation
    * name: "nation:cartogram", config: {mode: \cartogram}, data: \nation
    * name: "nation:extrude", config: {extrude: {enabled: true, rotate: \none}}, data: \nation
    * name: "nation:bubble", config: {mode: \bubble}, data: \nation
    * name: "nation:click", data: \nation, steps: [click('41')]
    * name: "nation:zoom", config: {village: {zoom: true}}, data: \nation, steps: [click('47')]
    * name: "nation:interactions", config: {filter-level: \village}, data: \nation, steps: [interactions-is {click: <[town village]>}]
    # 市道名寫法: 簡稱 / 英文 / 代碼 ( 5 碼、補 0 的 10 碼 )
    * name: "nation:short-names", steps: [from-geo((-> it.names.short or it.names.name), 2, true), matched(16)]
    * name: "nation:en-names", steps: [from-geo((-> it.names.en), 2, true), matched(16)]
    * name: "nation:codes", steps: [from-geo((-> it.code), 3), matched(230)]
    * name: "nation:codes-10", steps: [from-geo((-> "#{it.code}00000"), 3), matched(230)]
    * name: "nation:codes-number", steps: [from-geo((-> +it.code), 3), matched(230)]
    # 只有一欄市郡區的英文名: 全國不重複的就認得 ( 중구、동구 這種重複的不算 )
    * name: "nation:en-sigungu", steps: [from-geo((-> it.vnames.en), 5), matched(150)]
    # 只有一欄市郡區名 ( 沒綁市道 ): 全國不重複的就認得
    * name: "nation:sigungu-only", steps: [from-geo((-> it.vnames.name), 4), matched(180)]
    # 簡稱、舊名稱、英文、帶上層名稱、舊代碼
    * name: "nation:names"
      steps: match-is do
        [{p: \서울, c: \종로구, v: 1}, {p: \경기, c: \수원, v: 2}, {p: \Gyeonggi, c: \Seongnam-si, v: 3}, {p: \강원도, c: \춘천시, v: 4}, {p: \전라남도, c: \목포시, v: 5}, {p: '서울특별시 강남구', c: '', v: 6}, {p: \서울시, c: 'Jung-gu', v: 7}]
        {town: {key: \p}, village: {key: \c}, value: {key: \v}}
        {"11110": 1, "41110": 2, "41130": 3, "51110": 4, "12110": 5, "11680": 6, "11140": 7}
    * name: "nation:old-codes"
      steps: match-is do
        [{c: \42110, v: 1}, {c: \45130, v: 2}, {c: \46110, v: 3}, {c: \29200, v: 4}]
        {town: {key: \c}, value: {key: \v}}
        {"51110": 1, "52130": 2, "12110": 3, "12330": 4}

    * name: "nation:no-attribution", config: {attribution: false}, data: \nation

    # ---- 各市道: 市郡區 > 邑面洞
    * name: "province:SE", block: {level: 'province/서울'}, data: \SE, steps: [matched(400)]
    * name: "province:SE-all", block: {level: 'province/11'}, config: {village: {mode: \all}}, data: \SE
    * name: "province:GG", block: {level: 'province/KR-41'}, data: \GG
    * name: "province:GB-dokdo", block: {level: 'province/Gyeongbuk'}, config: {village: {mode: \all}}, data: \GB
    * name: "province:GB-inset-off", block: {level: 'province/Gyeongbuk'}, config: {inset: false}, data: \GB
    * name: "province:IC", block: {level: 'province/인천'}, data: \IC
    * name: "province:JN-bubble", block: {level: 'province/전라남도'}, config: {mode: \bubble}, data: \JN
    * name: "province:JJ", block: {level: 'province/제주도'}, config: {village: {mode: \all}, label: {village: true}}, data: \JJ
    * name: "province:click", block: {level: 'province/11'}, data: \SE, steps: [click('11110')]
    # 邑面洞的代碼: 10 碼 ( 행정동코드 ) 與統計廳的 8 碼
    * name: "province:codes", block: {level: 'province/11'}, steps: [from-geo((-> it.code), 3), matched(420)]
    * name: "province:codes-8", block: {level: 'province/11'}, steps: [from-geo((-> it.alt), 3), matched(420)]
    * name: "province:en-names", block: {level: 'province/11'}, steps: [from-geo((-> it.vnames.en), 3), matched(350)]
    # 只有一個市郡區
    * name: "province:city", block: {level: 'province/41/수원시'}, config: {village: {mode: \all}}, data: \GG
    # 樣式: 全國與單一市道各一份
    * name: "style:default", data: \nation, steps: [style('default')]
    * name: "style:classes", data: \nation, steps: [style('classes')]
    * name: "style:diverging", data: \nation, steps: [style('diverging')]
    * name: "style:cartogram", data: \nation, steps: [style('cartogram')]
    * name: "style:bubble", data: \nation, steps: [style('bubble')]
    * name: "style:3d", data: \nation, steps: [style('3d')]
    * name: "style:SE-default", block: {level: 'province/11'}, data: \SE, steps: [style('default')]
    * name: "style:SE-cartogram", block: {level: 'province/11'}, data: \SE, steps: [style('cartogram')]
    * name: "style:SE-bubble", block: {level: 'province/11'}, data: \SE, steps: [style('bubble')]
    # 網站產縮圖時依序套各樣式 ( 同一張圖 ), 全國市郡區全開
    * name: "style:sigungu-sequence", data: \nation, config: {village: {mode: \all}}
      steps: <[default classes diverging cartogram bubble 3d]>.map(style)
