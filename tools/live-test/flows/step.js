// asks the throwaway server for the next scripted step, and keeps its answer
var r = http.get('http://localhost:8788/' + STEP);
if (!r.ok) throw new Error(STEP + ' -> ' + r.body);
output.last = json(r.body);
if (output.last.code) output.code = output.last.code;
if (output.last.key) output.key = output.last.key;
console.log(STEP + ' ' + r.body);
if (typeof WANT !== 'undefined' && WANT) {
  // e.g. "sharing=0,positions=0": what the server must hold, given a little time
  var ok = false, last = output.last, tries = typeof TRIES !== 'undefined' && TRIES ? Number(TRIES) : 12;
  for (var i = 0; i < tries && !ok; i++) {
    ok = WANT.split(',').every(function (w) { var m = /^(\w+)(>=|<=|=)(.*)$/.exec(w); var v = last[m[1]]; return m[2] === '=' ? (m[3] === 'person' ? /^(walk|p[a-z]\d+)$/.test(String(v)) : String(v) === m[3]) : v != null && (m[2] === '>=' ? v >= Number(m[3]) : v <= Number(m[3])); });
    if (!ok) { var t = new Date().getTime(); while (new Date().getTime() - t < 2500) {} last = json(http.get('http://localhost:8788/' + STEP).body); }
  }
  console.log('WANT ' + WANT + ': ' + JSON.stringify(last));
  if (!ok && !(typeof EITHER !== 'undefined' && EITHER)) throw new Error('server check failed: wanted ' + WANT + ', got ' + JSON.stringify(last));
}
