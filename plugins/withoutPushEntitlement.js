// The app only uses local notifications (the "Are you driving?" prompt on Android), never push.
// expo-notifications adds the iOS push entitlement anyway, which a free Apple ID can't sign,
// so it is removed here to keep private iPhone installs possible without a paid account.
const { withEntitlementsPlist } = require('expo/config-plugins');
module.exports = function withoutPushEntitlement(config) {
  return withEntitlementsPlist(config, (c) => {
    delete c.modResults['aps-environment'];
    return c;
  });
};
