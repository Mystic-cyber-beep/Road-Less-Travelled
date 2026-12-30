/**
 * Android: draws a planned film (src/core/tripFilm.ts) and writes it as an MP4 on the phone (see android/…/Encoder.kt).
 * On iPhone, in tests, or in a build without the module, `filmModule` is null and nothing is offered.
 */
export interface FilmModule {
  make(plan: string): Promise<string>;
  progress(): number;
  cancel(): void;
  /** Movies/Road Less Travelled in the phone's gallery. False: this Android needs the share sheet instead. */
  keep(file: string, name: string): Promise<boolean>;
}
let native: FilmModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  native = require('expo-modules-core').requireOptionalNativeModule('RltFilm') as FilmModule | null;
} catch {
  native = null;
}
export const filmModule = native;
