const { withPodfile } = require('expo/config-plugins');

/**
 * iPhone: the store purchase library (react-native-purchases). CocoaPods no longer takes new versions, so the
 * two parts it needs come from their maker's own repositories, at the exact versions it asks for. When
 * react-native-purchases is updated, update these too (src/__tests__/billingConfig.test.ts checks).
 */
const HYBRID = '22.4.0'; // in node_modules/react-native-purchases/RNPurchases.podspec
const REVENUECAT = '5.115.1'; // in PurchasesHybridCommon.podspec at that version

module.exports = (config) => withPodfile(config, (c) => {
  if (c.modResults.contents.includes("pod 'PurchasesHybridCommon'")) return c;
  const at = /use_expo_modules!(\(.*\))?\n/;
  if (!at.test(c.modResults.contents)) throw new Error('withPurchasesPods: the Podfile has changed shape');
  c.modResults.contents = c.modResults.contents.replace(at, (m) => `${m}
  pod 'PurchasesHybridCommon', :git => 'https://github.com/RevenueCat/purchases-hybrid-common.git', :tag => '${HYBRID}'
  pod 'RevenueCat', :git => 'https://github.com/RevenueCat/purchases-ios.git', :tag => '${REVENUECAT}'
`);
  return c;
});
module.exports.HYBRID = HYBRID;
