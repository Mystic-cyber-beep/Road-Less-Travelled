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
// iPhone has no intent:// links: the app's own roadlesstravelled:// link opens it if installed
var IS_ANDROID = /Android/i.test(navigator.userAgent);
var IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
function openAppLink(pathAndQuery, fallback) {
  if (IS_ANDROID) return appLink(pathAndQuery, fallback);
  if (IS_IOS) return 'roadlesstravelled://' + pathAndQuery;
  return fallback;
}
function $(id) { return document.getElementById(id); }
function show(id, on) { $(id).classList.toggle('hidden', !on); }
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('a[data-apk]').forEach(function (a) { a.href = APK_URL; });
  if (!IS_ANDROID && !IS_IOS && $('not-phone')) show('not-phone', true);
  // show the install steps for this kind of phone
  document.querySelectorAll('[data-os]').forEach(function (el) {
    var os = el.getAttribute('data-os');
    el.classList.toggle('hidden', (os === 'ios' && !IS_IOS) || (os === 'android' && IS_IOS));
  });
});
