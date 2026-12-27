// Two jobs. #code=…: open the app. #view=…: a read-only look at one shared journey for someone
// without the app: the link plus a 6-digit number, once, in this browser tab only. The key is kept
// in this tab's memory for as long as it is open and nowhere else. Nothing about the viewer is sent.
var SERVER = 'https://sbskjaijjgebbcnrrhgy.supabase.co';
var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNic2tqYWlqamdlYmJjbnJyaGd5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4NTUyOTksImV4cCI6MjExMzQzMTI5OX0.BKTIcJy1B6TaA4FZxdqplsVNU1vgdTIKasvuLB0BQzs';
function rpc(fn, args) {
  return fetch(SERVER + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args), cache: 'no-store', referrerPolicy: 'no-referrer' })
    .then(function (r) { if (!r.ok) throw new Error(r.status >= 500 ? 'network' : 'no'); return r.text(); }).then(function (t) { return t ? JSON.parse(t) : null; });
}
document.addEventListener('DOMContentLoaded', function () {
  var p = hashParams(), clean = function (s) { return (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16); };
  if (p.view) return watch(clean(p.view));
  var code = clean(p.code);
  if (code) $('code').textContent = code.replace(/(.{4})(?=.)/g, '$1 '); else show('code-card', false);
  $('open').href = openAppLink('live/join?code=' + encodeURIComponent(code), location.origin + '/rlt/');
});
function watch(code) {
  show('app', false); show('pin', true);
  history.replaceState(null, '', location.pathname); // the code doesn't stay in the address bar or history
  $('go').onclick = function () {
    var n = $('number').value.replace(/\D/g, '');
    if (n.length !== 6) { $('wrong').textContent = 'It has 6 digits.'; return; }
    $('go').disabled = true; $('wrong').textContent = '';
    rpc('live_web_open', { p_code: code, p_pin: n }).then(function (key) {
      if (!key) throw new Error('no');
      show('pin', false); show('view', true); follow(key);
    }).catch(function (e) { $('go').disabled = false; $('wrong').textContent = e.message === 'no' ? 'That didn’t open. The number may be wrong, or the link has been used or has run out.' : 'No answer. Check your connection and try again.'; });
  };
}
function follow(key) {
  maplibregl.setWorkerUrl('maplibre-gl-csp-worker.js');
  var map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: [138.6, -34.93], zoom: 3, attributionControl: { compact: true } });
  var mark = null, el = null, last = null, timer = null, skew = 0;
  function done(text) { clearInterval(timer); if (mark) mark.remove(); mark = null; last = null; $('state').textContent = text; $('ends').textContent = 'Nobody can see their location any more.'; show('find', false); }
  function line() {
    if (!last || !last.pos) { $('state').textContent = 'Waiting for their location'; return; }
    var s = Math.max(0, Math.round((Date.now() - skew - last.pos.at) / 1000)), old = s >= 300;
    var when = s < 15 ? 'just now' : s < 60 ? s + ' sec ago' : s < 3600 ? Math.floor(s / 60) + ' min ago' : 'over an hour ago';
    $('state').textContent = (old ? 'Last seen here' : last.pos.moving ? (s < 45 ? 'On the move' : 'Was moving') : 'Stopped') + ' · ' + when + (last.pos.acc ? ' · within about ' + Math.max(5, Math.round(last.pos.acc)) + ' m' : '');
    if (el) el.className = 'me' + (old ? ' old' : '');
  }
  function read() {
    rpc('live_web_read', { p_viewer: key }).then(function (r) {
      if (!r) return done('This has ended');
      skew = Date.now() - r.now; var first = !last || !last.pos; last = r;
      $('name').textContent = r.name; $('dot').style.background = /^#[0-9A-Fa-f]{6}$/.test(r.color) ? r.color : '#3A86FF';
      $('ends').textContent = 'Ends by ' + new Date(r.ends_at + skew).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' at the latest';
      if (r.pos) {
        var at = [r.pos.lon, r.pos.lat];
        if (!mark) { el = document.createElement('div'); el.style.background = $('dot').style.background; mark = new maplibregl.Marker({ element: el }).setLngLat(at).addTo(map); }
        mark.setLngLat(at);
        if (first) map.jumpTo({ center: at, zoom: 14 });
      } else if (mark) { mark.remove(); mark = null; }
      line();
    }).catch(function () { line(); $('ends').textContent = 'No connection just now: this is the last thing we heard.'; });
  }
  $('find').onclick = function () { if (last && last.pos) map.easeTo({ center: [last.pos.lon, last.pos.lat], zoom: 15 }); };
  timer = setInterval(function () { if (document.visibilityState === 'visible') read(); }, 6000);
  read();
}
