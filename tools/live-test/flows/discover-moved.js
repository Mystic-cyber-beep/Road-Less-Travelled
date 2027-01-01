// 38-discover-map.yaml on the iPhone (Android: discover-check.py): what Discover's map said of itself (test-server?report=, PostcardMap.tsx): a tap opened the
// place that was pressed; the map moved under a finger that began on a photo, as far as the finger went, and nothing opened by it; then the button brought it back
var lines = ((output.said ? output.said + ' ; ' : '') + SAID.replace(/^Timings /, '')).split(' ; ').map(function (l) { var m = /^(map-\S+) (\{.*\})$/.exec(l); return m ? { what: m[1], v: json(m[2]) } : null; }).filter(Boolean);
var maps = lines.filter(function (l) { return l.what === 'map-discover'; }), picks = lines.filter(function (l) { return l.what === 'map-pick'; }), wrong = [], n = -1;
maps.forEach(function (l, i) { if (n < 0 && l.v.hand) n = i; });
console.log('Discover map: ' + JSON.stringify(maps.map(function (l) { return l.v; })) + ' picks ' + JSON.stringify(picks.map(function (l) { return l.v; })));
var far = function (a, b, z) { // points on the screen between two middles of the map
  var w = 512 * Math.pow(2, z), y = function (p) { return Math.log(Math.tan(Math.PI / 4 + (p.lat * Math.PI) / 360)) / (2 * Math.PI); };
  return { x: ((b.lon - a.lon) / 360) * w, y: (y(b) - y(a)) * w };
};
if (picks.length !== 1 || picks[0].v.id === picks[0].v.was || picks[0].v.id !== output.pressed || lines.indexOf(picks[0]) > lines.indexOf(maps[n])) wrong.push('one tap should open the place that was pressed, and the drag none: ' + JSON.stringify(picks.map(function (l) { return l.v.id; })) + ', pressed ' + output.pressed);
if (n < 1) wrong.push('no finger ever moved the map');
else {
  var was = maps[n - 1].v, now = maps[n].v, went = far(was, now, was.zoom), end = maps[maps.length - 1].v, back = far(was, end, was.zoom);
  if (went.y > -80) wrong.push('a finger drawn up the map from a photo should move it by more than 80 points, as it did not: ' + Math.round(went.y));
  if (Math.abs(now.zoom - was.zoom) > 0.2) wrong.push('one finger zoomed it: ' + was.zoom + ' to ' + now.zoom);
  var hands = maps.filter(function (l) { return l.v.hand; }), last = hands[hands.length - 1], after = maps[maps.indexOf(last) + 1], sec = function (l) { return Number(l.v.at.slice(0, 2)) + Number(l.v.at.slice(3)) / 1000; };
  // (said again in the same place: only the map's height changed with the words under it)
  var slid = after ? far(last.v, after.v, last.v.zoom) : { x: 0, y: 0 };
  if (after && (sec(after) - sec(last) + 60) % 60 < 5 && (Math.abs(slid.x) > 20 || Math.abs(slid.y) > 20 || Math.abs(after.v.zoom - last.v.zoom) > 0.1)) wrong.push('it moved by itself after the finger');
  if (end.hand || Math.abs(end.zoom - was.zoom) > 2 || Math.abs(back.x) > 250 || Math.abs(back.y) > 250) wrong.push('the button should bring it back: it was ' + JSON.stringify(was) + ', it ended at ' + JSON.stringify(end));
}
if (wrong.length) throw new Error('Discover’s map: ' + wrong.join('; '));
