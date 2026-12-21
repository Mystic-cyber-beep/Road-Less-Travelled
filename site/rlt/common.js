// Runs only in the visitor's browser. Nothing is sent anywhere: the invite code and sign-in
// details are in the part of the link after '#', which browsers never send to the web server.
var APP_PACKAGE = 'app.roadlesstravelled';
var BASE = location.origin + '/rlt';
var APK_URL = 'https://github.com/Mystic-cyber-beep/mystic-cyber-beep.github.io/releases/latest/download/RoadLessTravelled.apk';

function hashParams() {
  var out = {};
  location.hash.replace(/^#/, '').split('&').forEach(function (part) {
    var i = part.indexOf('=');
    if (i > 0) try { out[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1).replace(/\+/g, ' ')); } catch (e) {}
  });
  return out;
}
// Opens the installed app at `path?query`; if it isn't installed, Chrome goes to `fallback`.
function appLink(pathAndQuery, fallback) {
  return 'intent://' + pathAndQuery + '#Intent;scheme=roadlesstravelled;package=' + APP_PACKAGE +
    ';S.browser_fallback_url=' + encodeURIComponent(fallback) + ';end';
}
function $(id) { return document.getElementById(id); }
function show(id, on) { $(id).classList.toggle('hidden', !on); }
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('a[data-apk]').forEach(function (a) { a.href = APK_URL; });
  if (!/Android/i.test(navigator.userAgent) && $('not-android')) show('not-android', true);
});
