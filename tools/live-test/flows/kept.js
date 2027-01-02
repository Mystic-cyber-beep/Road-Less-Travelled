// the trip the app kept (test-server?last=1) against what the made-up car really drove (tools/live-test/server.ts)
var t = json(SAID.replace(/^Last trip /, '')), d = json(http.get('http://localhost:8788/nav').body), wrong = [];
console.log('Last trip ' + JSON.stringify(t) + ', the car drove ' + d.driven + ' m');
if (t.role !== 'driver') wrong.push('it was a drive');
if (Math.abs(t.metres / d.driven - 1) > 0.07) wrong.push('it says ' + t.metres + ' m, the car drove ' + d.driven + ' m');
if (t.points < t.seconds / 6) wrong.push('too few points');
// the Mac that gives the iPhone its places once stood still for 33 s itself (run 124): a gap as long as that is not the app's, one longer is
if (t.gap > Math.max(20, (d.unfed || 0) + 5)) wrong.push('a gap of ' + t.gap + ' s, ' + t.gapAt + ' s after it began (the computer itself once gave no place for ' + d.unfed + ' s)');
if (t.back) wrong.push('points out of order');
if (t.open || t.status === 'recording' || t.status === 'paused') wrong.push('something is still recording');
if (wrong.length) throw new Error('The trip was not kept properly: ' + wrong.join(', '));
