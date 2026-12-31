// what the storage holds (test-server?left=, src/services/testDeleting.ts), against what this person had (30-deleted.yaml)
var p = json(SAID.replace(/^Left /, '')), wrong = [], same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
console.log('Left (' + WHOSE + ', ' + WANT + '): ' + JSON.stringify(p));
output.had = output.had || {};
if (p.signedIn && p.server !== SERVER) wrong.push('it is signed in somewhere else than the throwaway server');
if (p.waiting) wrong.push('a deletion is still waiting');
if (p.open) wrong.push('something is still recording');
if (WANT === 'made') {
  if (!p.trips.length || !p.points) wrong.push('the drive was not kept');
  if (p.pins.indexOf(PIN) < 0) wrong.push('the place was not kept');
  if (ONLY_IT === '1' && (p.trips.length !== 1 || p.pins.length !== 1)) wrong.push('there is more than the one drive and the one place: ' + p.trips.length + ' and ' + p.pins.length);
  output.had[WHOSE] = { trips: p.trips, pins: p.pins, all: p.all };
} else if (WANT.indexOf('nothing') === 0) {
  if (p.trips.length || p.points) wrong.push(p.trips.length + ' trips and ' + p.points + ' points are there');
  if (p.pins.length) wrong.push('places are there: ' + p.pins.join(', '));
  if (WANT === 'nothing at all') Object.keys(p.all).forEach(function (k) { if (p.all[k]) wrong.push(p.all[k] + ' of ' + k + ' are still in the storage'); });
} else {
  var had = output.had[WHOSE] || { trips: ['?'], pins: ['?'] };
  if (!same(p.trips, had.trips) || !p.points) wrong.push('the trips were ' + had.trips.join(', ') + ', now ' + p.trips.join(', ') + ' with ' + p.points + ' points');
  if (!same(p.pins, had.pins)) wrong.push('the places were ' + had.pins.join(', ') + ', now ' + p.pins.join(', '));
  if (WANT === 'the same and nobody else' && (p.all.journeys !== p.trips.length || p.all.points !== p.points || p.all.pins !== p.pins.length)) wrong.push('something of somebody else is still in the storage');
}
if (wrong.length) throw new Error('Delete everything (' + WHOSE + ', ' + WANT + '): ' + wrong.join('; '));
