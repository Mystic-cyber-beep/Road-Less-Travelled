document.addEventListener('DOMContentLoaded', function () {
  var p = hashParams();
  var code = (p.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (code) $('code').textContent = code; else show('code-card', false);
  // carry a self-hosted server's public details along, as the app's own link does
  var q = 'code=' + encodeURIComponent(code) +
    (p.url && p.key ? '&url=' + encodeURIComponent(p.url) + '&key=' + encodeURIComponent(p.key) : '');
  // not installed? come back here, scrolled to the install steps (the code stays in the link)
  var fallback = location.origin + location.pathname + '#code=' + code + '&install=1';
  $('open').href = /Android/i.test(navigator.userAgent) ? appLink('join?' + q, fallback) : '#install';
  if (p.install) setTimeout(function () { $('install').scrollIntoView(); }, 50);
});
