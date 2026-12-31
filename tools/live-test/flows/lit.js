// 27-light-up.yaml: where to stand, which way to go, and what the light-up page said it showed (test-server?unlit=log)
var say = function (s) { console.log('Lit: ' + s); }, here = 'http://localhost:8788/';
var go = function (line, speed) { var r = http.post(here + 'walk-along?speed=' + speed, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ line: line }) }); if (!r.ok) throw new Error(r.body); };
if (WHAT === 'stand') { // on the corner of two of the made-up streets: one every 0.002 degrees
  var p = /ready at (\S+),(\S+)/.exec(SAID), lat = Math.round(Number(p[1]) * 500) / 500, lon = Math.round(Number(p[2]) * 500) / 500;
  output.at = lat.toFixed(5) + ',' + lon.toFixed(5); output.lat = lat; output.lon = lon;
  if (!http.get(here + 'me?from=' + output.at + '&to=' + output.at + '&hop=1').ok) throw new Error('could not stand there');
} else if (WHAT === 'drive') { // 9.0 km round a block, back to the same corner, and 2.9 km on. Its far side has to be over 3 km away: less, and what is hidden round both ends can leave no map for a postcard, as which way that lies is different on every phone
  var a = output.lat, o = output.lon;
  go([[o, a], [o, a + 0.03], [o + 0.012, a + 0.03], [o + 0.012, a], [o - 0.03, a]], 20);
} else if (WHAT === 'back') { // to where the saved trip ended, and stand there
  output.end = json(SAID.replace(/^Last trip /, '')).end;
  var e = output.end.map(function (x) { return x.toFixed(6); }).join(',');
  if (!http.get(here + 'me?from=' + e + '&to=' + e + '&hop=1').ok) throw new Error('could not go back');
} else if (WHAT === 'walk') { // about 450 m, from where the drive ended and the phone was last put: to the nearest corner, a street north, a street east
  var x = Math.round(output.end[1] * 500) / 500, y = Math.round(output.end[0] * 500) / 500;
  go([[output.end[1], output.end[0]], [x, y], [x, y + 0.002], [x + 0.002, y + 0.002]], 2.2);
} else {
  var wrong = [], lines = SAID.replace(/^Unlit log /, '').split(' ; ').map(function (l) { var m = /^(\S+) (\{.*\})$/.exec(l); return m ? { what: m[1], v: json(m[2]) } : null; }).filter(Boolean);
  var secs = function (l) { return Number(l.v.at.slice(0, 2)) + Number(l.v.at.slice(3)) / 1000; }, after = function (a, b) { return Math.round(((secs(b) - secs(a) + 60) % 60) * 1000); };
  var page = lines.filter(function (l) { return l.what === 'lit-page'; }), says = page.map(function (l) { return l.v.says; }), last = page[page.length - 1], day = says.indexOf('day');
  say(WHAT + ': the page showed ' + (says.join(', ') || 'nothing'));
  if (WHAT === 'moving') { if (page.length) wrong.push('it opened while the car was going'); }
  else {
    if (day < 0 || says.indexOf('now') < 0 || last.v.says !== 'day') wrong.push('it never lit up to the end');
    if (says.indexOf('nothing') >= 0 || says.indexOf('locked') >= 0) wrong.push('it said there was nothing to light up, or that they were driving');
    if (last && last.v.news) say(WHAT + ': good news said on the page: ' + last.v.news);
    var dark = WHAT === 'skipped';
    if (last && (last.v.by !== (dark ? 'save' : 'itself') || !!last.v.dark !== dark)) wrong.push('it opened the wrong way, or with the wrong app colours');
    var frames = lines.filter(function (l) { return l.what === 'frames'; });
    frames.forEach(function (l) { say(WHAT + ', ' + l.v.what + ': ' + l.v.fps + ' pictures a second, half within ' + l.v.half + ' ms, 95 in 100 within ' + l.v.p95 + ' ms, longest ' + l.v.worst + ' ms, ' + l.v.over50 + ' of ' + l.v.n + ' over 50 ms'); });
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
    page.forEach(function (l, i) { if (l.v.says === 'now' && !(page[i + 1] && page[i + 1].v.says === 'day')) wrong.push('it did not end'); });
    // a trip's own light-up (app/lit/[id].tsx) leaves the streets round about out when they take too long: now and then is right, every time isn't
    var plays = lines.filter(function (l) { return l.what === 'lit-page' && l.v.says === 'now' && l.v.streets; }), drawn = plays.map(function (l) { return l.v.streets; });
    if (drawn.length) say('the streets round about: ' + plays.map(function (l) { return l.v.streets + (l.v.streets === 'there' ? ' (' + l.v.drawn + ')' : ''); }).join(', '));
    if (drawn.indexOf('given up') >= 0 && drawn.indexOf('there') < 0) wrong.push('the streets round about were given up every time');
    // the walk is among the made-up streets, and this phone has them: they are found, and really drawn
    if (dark && !plays.some(function (l) { return l.v.streets === 'there' && l.v.drawn > 0; })) wrong.push('the walk never had its streets round it');
    say('how smooth it looks can only be judged on a real phone');
    if (frames.some(function (l) { return l.v.what === 'daybreak'; })) wrong.push('the day broke: it is night to the end, whatever the app\u2019s colours');
    if (dark) {
      var skips = lines.map(function (l, i) { return l.what === 'lit-skip' ? { from: l, to: lines.slice(i).filter(function (x) { return x.what === 'lit-page'; })[0] } : null; }).filter(Boolean);
      if (!skips.length) wrong.push('it was over before the tool could press Skip, twice');
      skips.forEach(function (x) { if (!x.to || x.to.v.says !== 'day') wrong.push('one tap did not end it'); else say('skipped: over ' + after(x.from, x.to) + ' ms after the tap'); });
    }
  }
  lines.filter(function (l) { return l.what === 'stall'; }).forEach(function (l) { say(WHAT + ': held up for ' + l.v.ms + ' ms'); });
  if (wrong.length) throw new Error(WHAT + ': ' + wrong.join('; '));
}
