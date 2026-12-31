// 26-unlit-road.yaml: where to stand, the way to walk, and what the app said it showed (test-server?unlit=log)
var say = function (s) { console.log('Unlit: ' + s); };
if (WHAT === 'stand') {
  output.at = /ready at (\S+)/.exec(SAID)[1];
  if (!http.get('http://localhost:8788/me?from=' + output.at + '&to=' + output.at).ok) throw new Error('could not stand there');
} else if (WHAT === 'walk') {
  var way = json(SAID.replace(/^Unlit way /, ''));
  if (!way) throw new Error('no road was picked');
  if (way.mode !== 'walk') throw new Error('it is a drive, in the middle of the day');
  var r = http.post('http://localhost:8788/walk-along?speed=2.2', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ line: way.line }) });
  if (!r.ok) throw new Error(r.body);
  output.metres = way.metres;
  say('a walk of ' + Math.round(way.metres) + ' m down ' + way.name);
} else {
  var wrong = [], lines = SAID.replace(/^Unlit log /, '').split(' ; ').map(function (l) { var m = /^(\S+) (\{.*\})$/.exec(l); return m ? { what: m[1], v: json(m[2]) } : null; }).filter(Boolean);
  var secs = function (l) { return Number(l.v.at.slice(0, 2)) + Number(l.v.at.slice(3)) / 1000; }, after = function (a, b) { return Math.round(((secs(b) - secs(a) + 60) % 60) * 1000); };
  var page = lines.filter(function (l) { return l.what === 'unlit-page'; }), says = page.map(function (l) { return l.v.says; });
  say(WHAT + ': the page showed ' + (says.join(', ') || 'nothing'));
  if (WHAT === 'opening') {
    if (says[0] !== 'dark') wrong.push('it opened on "' + says[0] + '", not on the road');
    var press = lines.filter(function (l) { return l.what === 'unlit-press'; }).pop();
    if (press && page[0]) say('opening: on the screen ' + after(press, page[0]) + ' ms after the press');
  }
  if (WHAT === 'lighting') {
    if (says.indexOf('lit now') < 0 || says[says.length - 1] !== 'lit day') wrong.push('it never lit up');
    var frames = lines.filter(function (l) { return l.what === 'frames'; });
    frames.forEach(function (l) { say(l.v.what + ': ' + l.v.fps + ' pictures a second, half within ' + l.v.half + ' ms, 95 in 100 within ' + l.v.p95 + ' ms, longest ' + l.v.worst + ' ms, ' + l.v.over50 + ' of ' + l.v.n + ' over 50 ms'); });
    // the last time is the one with nothing filming it. A pretend phone draws without a graphics chip, so this only catches something badly wrong
    ['light-up', 'daybreak'].forEach(function (w) {
      var f = frames.filter(function (l) { return l.v.what === w; }).pop();
      if (!f) wrong.push('the ' + w + ' was never drawn (is the phone asking for less movement?)');
      else if (f.v.fps < 12 || f.v.worst > 700) wrong.push('the ' + w + ' was not smooth');
    });
  }
  if (WHAT === 'late') {
    var order = says.join(','), ok = /^dark saving,dark roads,lit( now)?(,lit now)?,lit day$/.test(order);
    if (!ok) wrong.push('it should wait while saving, then for the roads, and only then light up');
  }
  lines.filter(function (l) { return l.what === 'stall'; }).forEach(function (l) { say(WHAT + ': held up for ' + l.v.ms + ' ms'); });
  if (wrong.length) throw new Error(WHAT + ': ' + wrong.join('; '));
}
