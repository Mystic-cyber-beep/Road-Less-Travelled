// Our map on the car's own screen (docs/CAR_SCREEN.md). OFF unless a build is made with EXPO_PUBLIC_CAR=1, and then only where directions are
// on and never in a version for the stores (the same rule as CAR in src/config/release.ts). Off, this hands the settings back untouched, so the
// app is made exactly as if this file weren't here. CarPlay only so far: Android's part comes next.
//
// Apple has to say yes before an app on a real iPhone may carry the entitlement below: an app signed with it before then can't be
// installed. Practice iPhones on a Mac don't ask for that.
const fs = require('fs');
const path = require('path');
const { IOSConfig, withEntitlementsPlist, withInfoPlist, withXcodeProject } = require('expo/config-plugins');

const ENTITLEMENT = 'com.apple.developer.carplay-maps', ROLE = 'CPTemplateApplicationSceneSessionRoleApplication';
/** from → its name in the app */
const FILES = {
  'plugins/car/RLTCarScene.swift': 'RLTCarScene.swift',
  'plugins/car/day.json': 'rlt-car-day.json',
  'plugins/car/night.json': 'rlt-car-night.json',
};
const carOn = (env = process.env) => env.EXPO_PUBLIC_CAR === '1' && env.EXPO_PUBLIC_NAVIGATION === '1' && env.EXPO_PUBLIC_STORE !== '1';

const withScene = (config) => withInfoPlist(config, (c) => {
  const scenes = c.modResults.UIApplicationSceneManifest;
  // the phone's own scene is Expo's: without it there would be a car screen and no app
  if (!scenes?.UISceneConfigurations?.UIWindowSceneSessionRoleApplication) throw new Error('withCar: the app’s own scene isn’t in Info.plist any more');
  scenes.UIApplicationSupportsMultipleScenes = true;
  scenes.UISceneConfigurations[ROLE] = [{ UISceneClassName: 'CPTemplateApplicationScene', UISceneConfigurationName: 'Car', UISceneDelegateClassName: 'RLTCarScene' }];
  return c;
});

const withFiles = (config) => withXcodeProject(config, (c) => {
  const name = IOSConfig.XcodeUtils.getProjectName(c.modRequest.projectRoot);
  const targetUuid = IOSConfig.XcodeUtils.getApplicationNativeTarget({ project: c.modResults, projectName: name }).uuid;
  for (const [from, as] of Object.entries(FILES)) {
    const filepath = `${name}/${as}`;
    fs.copyFileSync(path.join(c.modRequest.projectRoot, from), path.join(c.modRequest.platformProjectRoot, filepath));
    if (c.modResults.hasFile(filepath)) continue;
    const add = { filepath, groupName: name, project: c.modResults, targetUuid };
    if (as.endsWith('.swift')) IOSConfig.XcodeUtils.addBuildSourceFileToGroup(add);
    else IOSConfig.XcodeUtils.addResourceFileToGroup({ ...add, isBuildFile: true });
  }
  return c;
});

module.exports = (config) => (carOn() ? withFiles(withScene(withEntitlementsPlist(config, (c) => { c.modResults[ENTITLEMENT] = true; return c; }))) : config);
Object.assign(module.exports, { carOn, ENTITLEMENT, ROLE, FILES });
