/**
 * After `expo prebuild`, point the release build at our own keystore so every APK is signed
 * with the same key (Android only installs an update over an existing app if the key matches).
 * Reads RLT_KEYSTORE_PATH, RLT_KEYSTORE_PASSWORD, RLT_KEY_ALIAS, RLT_KEY_PASSWORD.
 * Without them the release APK stays signed with the debug key (still installable).
 */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
let gradle = fs.readFileSync(file, 'utf8');
const { RLT_KEYSTORE_PATH, RLT_KEYSTORE_PASSWORD, RLT_KEY_ALIAS, RLT_KEY_PASSWORD } = process.env;

if (!RLT_KEYSTORE_PATH || !fs.existsSync(RLT_KEYSTORE_PATH)) {
  console.log('No release keystore provided: release APK will use the debug signing key.');
  process.exit(0);
}
if (gradle.includes('signingConfigs.rltRelease')) {
  console.log('Signing already configured.');
  process.exit(0);
}
const config = `
        rltRelease {
            storeFile file(${JSON.stringify(RLT_KEYSTORE_PATH)})
            storePassword ${JSON.stringify(RLT_KEYSTORE_PASSWORD)}
            keyAlias ${JSON.stringify(RLT_KEY_ALIAS)}
            keyPassword ${JSON.stringify(RLT_KEY_PASSWORD || RLT_KEYSTORE_PASSWORD)}
        }`;
gradle = gradle.replace(/signingConfigs\s*\{/, (m) => m + config);
// in the release buildType, swap the debug signing config for ours
gradle = gradle.replace(/(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.rltRelease');
if (!gradle.includes('signingConfig signingConfigs.rltRelease')) {
  console.error('Could not patch build.gradle signing config');
  process.exit(1);
}
fs.writeFileSync(file, gradle);
console.log('Release signing configured.');
