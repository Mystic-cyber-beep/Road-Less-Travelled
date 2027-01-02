import { StaticMapImageManager } from '@maplibre/maplibre-react-native';

type Ask = Parameters<typeof StaticMapImageManager.createImage>[0];
/** `attribution` is our own addition to the library (patches/): without it a grey box of credits is drawn into the picture, and into each strip of a tall one. */
const PLAIN = { logo: false, attribution: false };

/**
 * The map library's picture maker, for the files that only want it when a picture is really made: they load this file,
 * never the library, with require(). The library has one copy for `import` and another for require(), and Android stops
 * the app the moment both have been loaded ("Tried to register two views with the same name").
 * Nothing is written on a picture, so whatever shows one says whose map it is (components/PictureCredit.tsx, or PICTURE_CREDIT right under it).
 */
export const mapPicture = (options: Ask): Promise<string> => StaticMapImageManager.createImage({ ...options, ...PLAIN } as Ask);
