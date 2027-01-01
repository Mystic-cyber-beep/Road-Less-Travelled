// 37-cool-drive.yaml: what its pages said, compared; and where the made-up car goes
var here = 'http://localhost:8788/', say = function (s) { console.log('Cool: ' + s); };
var ask = function (r, what) { if (!r.ok) throw new Error(what + ': ' + r.body); return json(r.body); };
var post = function (to, body) { return ask(http.post(here + to, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), to); };
var num = function (re, s, what) { var m = re.exec(s); if (!m) throw new Error('no ' + what + ' in: ' + s); return Number(m[1].replace(/,/g, '')); };
if (WHAT === 'ready') output.course = json(SAID.replace(/^Long drive ready /, ''));
else if (WHAT === 'words') output.words = SAID; // "41 km, about 40 min"
else if (WHAT === 'before' || WHAT === 'after') {
  var far = num(/^([\d,]+) (?:km|mi),/, output.words, 'distance'), n = num(/in (\d+) pieces/, SAID, 'number of pieces');
  say(WHAT + ' the stop is shown: ' + output.words + ', ' + n + ' pieces');
  if (WHAT === 'before') { output.far = far; if (n !== 3) throw new Error('it should begin in 3 pieces, not ' + n); }
  else { if (n !== 2) throw new Error('with the stop shown it should be in 2 pieces, not ' + n); if (far < output.far + 2) throw new Error('with the stop shown it should be longer: ' + output.far + ', now ' + far); }
} else if (WHAT === 'sent') { // what the share sheet was handed: for the computer to open, and to be the same drive as on the page
  var message = decodeURIComponent(SAID.replace(/^Passed on ?/, ''));
  output.link = post('cool', { message: message }).link;
  var said = num(/: ([\d,]+) (?:km|mi) to follow/, message, 'distance'), page = num(/^([\d,]+)/, output.words, 'distance');
  if (said !== page) throw new Error('the page said ' + page + ', the message ' + said);
  say('a link of ' + output.link.length + ' letters');
} else if (WHAT === 'opened') { if (SAID !== output.words) throw new Error('sent "' + output.words + '", opened "' + SAID + '"'); say('opened by ' + HOW + ': ' + SAID); }
else if (WHAT === 'stand') { var p = output.course.stand, at = p[1] + ',' + p[0]; ask(http.get(here + 'me?from=' + at + '&to=' + at + '&hop=1'), 'stand'); }
else if (WHAT === 'go') { var leg = output.course[LEG]; post('walk-along?speed=20', { line: leg.concat([leg[leg.length - 1]]) }); } // the server wants two points at least
else if (WHAT === 'kept') { // 6.1 km up to where it was let go of, and 800 m after that
  var t = json(SAID.replace(/^Last trip /, '')); say('the trip that was recorded: ' + JSON.stringify(t));
  if (t.role !== 'driver' || t.open !== 0) throw new Error('not one finished drive: ' + JSON.stringify(t));
  if (t.metres < 6400 || t.metres > 7500) throw new Error('the recording should go on after following ends, to about 6900 m: ' + t.metres);
} else throw new Error('what is ' + WHAT + '?');
