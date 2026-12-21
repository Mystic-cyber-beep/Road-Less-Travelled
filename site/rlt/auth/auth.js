document.addEventListener('DOMContentLoaded', function () {
  var p = hashParams();
  // remove the sign-in details from the address bar and history straight away
  if (location.hash) history.replaceState(null, '', location.pathname);
  var home = openAppLink('', BASE + '/');
  if (p.error || p.error_description) {
    show('ok', false); show('err', true);
    $('open2').href = home;
    return;
  }
  // hand the one-time sign-in details to the app on this phone (they never leave the phone)
  if (p.access_token && p.refresh_token) {
    $('open').href = openAppLink('rlt/auth?access_token=' + encodeURIComponent(p.access_token) +
      '&refresh_token=' + encodeURIComponent(p.refresh_token), BASE + '/');
  } else {
    $('open').href = home;
  }
});
