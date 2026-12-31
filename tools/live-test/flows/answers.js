// did the app answer all through the drive, and Finish and Save when pressed? (test-server?answers=read)
var a = json(SAID.replace(/^Answers /, '')), wrong = [], ANSWER = 1000, SAVED = 2000;
console.log('Answers (' + WHAT + ') ' + JSON.stringify(a) + (typeof HEARD !== 'undefined' ? '; road server ' + HEARD : ''));
var finish = a['rec-finish'], save = a['rec-save-drive'];
if (a.watched < Number(FOR) || a.ticks < a.watched * 2) wrong.push('it wasn’t watched for long enough to say (' + a.watched + ' s, ' + a.ticks + ' looks)');
// opening the app, up to the moment the trip is recording, and the drive itself: told apart, and the same limit for both
if (!a.driving) wrong.push('the app never said the trip was recording, so opening and driving can’t be told apart');
if (a.before > ANSWER) wrong.push('it didn’t answer for ' + a.before + ' ms on opening the app, before the trip was recording');
if (a.longest > ANSWER) wrong.push('it didn’t answer for ' + a.longest + ' ms during the drive');
// coming back after minutes behind another app: counted from the moment the app is in front, so the phone's sleep between positions isn't in it
// (`asleep` has the whole of it). The long wait once seen there was Google's own box over the app, which it no longer opens by itself (googleBox.test)
if (a.opening > 3000) wrong.push('it didn’t answer for ' + a.opening + ' ms on being opened again');
if (finish == null) wrong.push('Finish never answered'); else if (finish > ANSWER) wrong.push('Finish took ' + finish + ' ms to answer');
if (save == null) wrong.push('Save never answered'); else if (save > SAVED) wrong.push('Save took ' + save + ' ms');
if (a.unsure) wrong.push('the phone didn’t say when the finger went down, so the wait before the app heard isn’t known');
if (wrong.length) throw new Error(WHAT + ': ' + wrong.join('; '));
