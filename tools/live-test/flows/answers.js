// did the app answer all through the drive, and Finish and Save when pressed? (test-server?answers=read)
var a = json(SAID.replace(/^Answers /, '')), wrong = [], ANSWER = 1000, SAVED = 2000;
console.log('Answers (' + WHAT + ') ' + JSON.stringify(a) + (typeof HEARD !== 'undefined' ? '; road server ' + HEARD : ''));
var finish = a['rec-finish'], save = a['rec-save-drive'];
if (a.watched < Number(FOR) || a.ticks < a.watched * 2) wrong.push('it wasn’t watched for long enough to say (' + a.watched + ' s, ' + a.ticks + ' looks)');
if (a.longest > ANSWER) wrong.push('it didn’t answer for ' + a.longest + ' ms during the drive');
// coming back after minutes behind another app: up to 4 s of the wait is the phone sleeping between positions. A drive that was never
// away has only the app's own cold start in it, years of roads being drawn while a link opens: said above, and too long after 10 s
if (a.opening > (AWAY === 'no' ? 10000 : 5000)) wrong.push('it didn’t answer for ' + a.opening + ' ms on being opened again');
if (finish == null) wrong.push('Finish never answered'); else if (finish > ANSWER) wrong.push('Finish took ' + finish + ' ms to answer');
if (save == null) wrong.push('Save never answered'); else if (save > SAVED) wrong.push('Save took ' + save + ' ms');
if (a.unsure) wrong.push('the phone didn’t say when the finger went down, so the wait before the app heard isn’t known');
if (wrong.length) throw new Error(WHAT + ': ' + wrong.join('; '));
