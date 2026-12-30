# Change Logs

## v0.0.4

 - the color bar's cell widens to fit its labels, so long ones ( a value with its unit, e.g. `9.03k人/km²` ) are no longer cut off on the right


## v0.0.3

 - island insets ( new config `inset`, on by default, as in japanmapadv ): far-off islands are moved, rescaled, into a named frame in an empty corner - Gyeongbuk ( Ulleungdo & Dokdo ), Incheon ( Baengnyeongdo & Daecheongdo ). Islands stay in place in the 3d and cartogram modes and when zoomed in
 - frames widen to fit their names, and region names near the edge are pushed inward instead of being cut off
 - tests: `province:GB-inset-off`, `province:IC`
 - `palette` declares `inactive` rules for the editor: when regions are colored by value ( `color-by` value, or auto with a value field ) and not drawn as pies, the palette has no effect and the editor points to `heat.sequential` / `heat.diverging` instead

## v0.0.2

 - fix: a few points ( where topojson closes a tiny ring with the same point it started with ) were rescaled twice and flew off, drawing long spikes - very visible as walls in the 3d style
 - sample: per-province maps use the 시군구 rows themselves ( 읍면동 blank ) instead of summing their 동

## v0.0.1

 - init release: South Korea map ( nation: province / city, county, district; province: city, county, district / eup, myeon, dong ) ported from japanmapadv, map data from vuski/admdongkor ( based on Statistics Korea SGIS, KOGL Type 1; CC BY 4.0 ), version 2026-10-01
 - English names by Revised Romanization ( tool/roman.js ); old province names and codes ( 강원도 42, 전라북도 45, 전라남도 46, 광주광역시 29 ) still match
