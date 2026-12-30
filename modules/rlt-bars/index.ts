/**
 * The colour of Android's own buttons at the bottom of the screen (see android/…/BarsModule.kt). On iPhone,
 * which picks this by itself, in tests, or in a build without the module, it does nothing.
 */
type Native = { setButtons(dark: boolean): void };
let native: Native | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  native = require('expo-modules-core').requireOptionalNativeModule('RltBars') as Native | null;
} catch {
  native = null;
}
/** Dark buttons for a light screen, light ones for a dark screen. */
export function setSystemButtons(dark: boolean): void { try { native?.setButtons(dark); } catch { /* the phone's own choice stands */ } }
