import { StaticMapImageManager } from '@maplibre/maplibre-react-native';

/**
 * The map library's picture maker, for the files that only want it when a picture is really made: they load this file,
 * never the library, with require(). The library has one copy for `import` and another for require(), and Android stops
 * the app the moment both have been loaded ("Tried to register two views with the same name").
 */
export const mapPicture: typeof StaticMapImageManager.createImage = (options) => StaticMapImageManager.createImage(options);
