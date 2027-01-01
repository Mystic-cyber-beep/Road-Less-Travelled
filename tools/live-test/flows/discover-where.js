// 38-discover-map.yaml on the iPhone: where a photo is that isn't open, and one to drag from, from what the app last said of its map (as
// pinch-where.py on Android). Each reading empties the app's list, so what was said is kept for discover-moved.js
output.said = (output.said ? output.said + ' ; ' : '') + SAID.replace(/^Timings /, '');
var last = {};
output.said.split(' ; ').forEach(function (l) { var m = /^(map-\S+) (\{.*\})$/.exec(l); if (m) last[m[1]] = json(m[2]); });
var at = last['map-discover'], box = last['map-box'], all = last['map-photos'];
if (!at || !box || !all) throw new Error('the map has said nothing of itself');
if (at.zoom < 6 || Math.abs(at.lat + 34.97) > 1.5 || Math.abs(at.lon - 138.72) > 1.5) throw new Error('not the places near them: ' + JSON.stringify(at));
var w = 512 * Math.pow(2, at.zoom), xy = function (lon, lat) { return [((lon + 180) / 360) * w, (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * w]; }, c = xy(at.lon, at.lat), opened = null;
var on = all.where.split(' ').filter(Boolean).map(function (p) { var a = p.split(','), q = xy(Number(a[1]), Number(a[2])), r = { id: a[0], x: box.x + box.w / 2 + q[0] - c[0], y: box.y + box.h / 2 + q[1] - c[1] - 42 }; if (r.id === all.open) opened = r; return r; })
  .filter(function (p) { return p.x > box.x + 24 && p.x < box.x + box.w - 24 && p.y > box.y + 24 && p.y < box.y + box.h - box.foot - 24; });
var far = function (p) { return opened ? Math.sqrt(Math.pow(p.x - opened.x, 2) + Math.pow(p.y - opened.y, 2)) : 0; }, best = function (l, f) { return l.slice().sort(function (a, b) { return f(b) - f(a); })[0]; };
var tap = best(on.filter(function (p) { return p.id !== all.open; }), far), drag = best(on, function (p) { return p.y; });
if (!tap || !drag) throw new Error('no photo to press on the map');
var part = function (x, y) { return Math.round((x / box.W) * 100) + '%, ' + Math.round((y / box.H) * 100) + '%'; };
output.pressed = decodeURIComponent(tap.id); output.tap = part(tap.x, tap.y); output.from = part(drag.x, drag.y); output.to = part(drag.x, Math.max(drag.y - 200, 60));
console.log('press ' + output.pressed + ' at ' + output.tap + ', drag from ' + output.from + ' to ' + output.to);
