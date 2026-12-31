// one saved place as the storage holds it (test-server?pins=): there, once, and the same as when it was saved (29-pins-stay.yaml)
var p = json(SAID.replace(/^Pins /, '')), wrong = [], same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
console.log('Pin ' + WHEN + ': ' + JSON.stringify(p));
output.pinned = output.pinned || {};
if (p.n !== 1) wrong.push('it is there ' + p.n + ' times');
else {
  if (WHEN === 'first') output.pinned[PLACE] = p;
  var was = output.pinned[PLACE] || {};
  if (p.place !== PLACE) wrong.push('it is another place: ' + p.place);
  if (!p.credit || !p.source) wrong.push('nobody is named for its photo, or not where it is from');
  if (WAY === '1' && !p.entrance) wrong.push('its way in is gone');
  ['place', 'at', 'entrance', 'credit', 'source'].forEach(function (k) { if (!same(p[k], was[k])) wrong.push('its ' + k + ' was ' + JSON.stringify(was[k]) + ', now ' + JSON.stringify(p[k])); });
  if (p.boards !== Number(BOARDS)) wrong.push('it is on ' + p.boards + ' boards, not ' + BOARDS);
}
if (wrong.length) throw new Error('The pin did not stay (' + WHEN + '): ' + wrong.join(', '));
