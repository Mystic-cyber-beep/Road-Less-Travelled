// The drive is in the part of the link after '#', which the browser never sends to the web server. It is handed to the app as it is.
document.addEventListener('DOMContentLoaded', function () {
  var d = hashParams().d || '', ok = /^[A-Za-z0-9_-]{12,24000}$/.test(d);
  show('broken', !ok); show('open', ok);
  if (ok) $('open').href = openAppLink('rlt/drive?d=' + d, location.origin + location.pathname + '#install');
});
