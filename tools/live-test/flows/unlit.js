// 26-unlit-road.yaml: where to stand, the way to walk, and what the app said it showed (test-server?unlit=log)
var say = function (s) { console.log('Unlit: ' + s); };
if (WHAT === 'stand') {
  output.at = /ready at (\S+)/.exec(SAID)[1];
  if (!http.get('http://localhost:8788/me?from=' + output.at + '&to=' + output.at + '&hop=1').ok) throw new Error('could not stand there');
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
    // from its row on Home the road is known already; by its link the page may first have to find it, and says so
    var link = typeof ROW === 'undefined' || ROW !== '1', first = link && says[0] === 'finding' ? says[1] : says[0];
    if (first !== 'dark') wrong.push('it opened on "' + says.slice(0, 2).join(', ') + '", not on the road');
    if (says.indexOf('nothing') >= 0) wrong.push('it said there was no road today, and there was one');
    var press = lines.filter(function (l) { return l.what === 'unlit-press'; }).pop();
    if (press && page[0]) say('opening: on the screen ' + after(press, page[0]) + ' ms after the press');
  }
  if (WHAT === 'lighting') {
    if (says.indexOf('lit now') < 0 || says[says.length - 1] !== 'lit day') wrong.push('it never lit up');
    var frames = lines.filter(function (l) { return l.what === 'frames'; });
    frames.forEach(function (l) { say(l.v.what + ': ' + l.v.fps + ' pictures a second, half within ' + l.v.half + ' ms, 95 in 100 within ' + l.v.p95 + ' ms, longest ' + l.v.worst + ' ms, ' + l.v.over50 + ' of ' + l.v.n + ' over 50 ms'); });
    // every time it played, the one with everything else still going just after Save too. A pretend phone draws without a graphics chip, so how even it
    // looks isn't asked: only a floor well under the 5 to 8 a second it manages, that the app never stands still under it, and that it ends
    ['light-up'].forEach(function (w) {
      var all = frames.filter(function (l) { return l.v.what === w; });
      if (!all.length) wrong.push('the ' + w + ' was never drawn (is the phone asking for less movement?)');
      all.forEach(function (f) {
        if (f.v.worst > 700) wrong.push('the ' + w + ' was held up for ' + f.v.worst + ' ms');
        if (f.v.n < 10) wrong.push('the ' + w + ' was too few pictures to be seen: ' + f.v.n);
        if (f.v.fps < 3) wrong.push('the ' + w + ' was only ' + f.v.fps + ' pictures a second');
      });
    });
    if (frames.some(function (l) { return l.v.what === 'daybreak'; })) wrong.push('the day broke: it is night to the end');
    ['unlit-page', 'lit-page'].forEach(function (what) {
      var on = lines.filter(function (l) { return l.what === what; });
      on.forEach(function (l, i) { if (/^(lit )?now$/.test(l.v.says) && !(on[i + 1] && /^(lit )?day$/.test(on[i + 1].v.says))) wrong.push('it did not end by itself'); });
    });
    // a trip's own light-up (app/lit/[id].tsx) leaves the streets round about out when they take too long: now and then is right, every time isn't
    var drawn = lines.filter(function (l) { return l.what === 'lit-page' && l.v.says === 'now' && l.v.streets; }).map(function (l) { return l.v.streets; });
    if (drawn.length) say('the streets round about: ' + drawn.join(', '));
    if (drawn.indexOf('given up') >= 0 && drawn.indexOf('there') < 0) wrong.push('the streets round about were given up every time');
    say('how smooth it looks can only be judged on a real phone');
  }
  if (WHAT === 'late') {
    var order = says.join(','), ok = /^dark saving,dark roads,lit( now)?(,lit now)?(,lit day)+$/.test(order);
    if (!ok) wrong.push('it should wait while saving, then for the roads, and only then light up');
  }
  lines.filter(function (l) { return l.what === 'stall'; }).forEach(function (l) { say(WHAT + ': held up for ' + l.v.ms + ' ms'); });
  if (wrong.length) throw new Error(WHAT + ': ' + wrong.join('; '));
}
