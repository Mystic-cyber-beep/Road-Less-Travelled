// what the app kept of a trip made at one steady speed (test-server?last=1)
var t = json(SAID.replace(/^Last trip /, '')), v = t.metres / Math.max(1, t.seconds), wrong = [];
console.log('Last trip ' + JSON.stringify(t) + ', ' + v.toFixed(1) + ' m/s');
if (t.role !== 'passenger') wrong.push('it was a passenger trip');
if (t.seconds < 45 || t.points < t.seconds / 6) wrong.push('too few points');
if (t.gap > 20) wrong.push('a gap of ' + t.gap + ' s');
if (t.back) wrong.push('points out of order');
if (Math.abs(v / Number(SPEED) - 1) > 0.1) wrong.push('the distance is wrong');
if (t.open || t.status === 'recording' || t.status === 'paused') wrong.push('something is still recording');
if (wrong.length) throw new Error('The trip was not kept properly: ' + wrong.join(', '));
