/** A reviewed real photo bundled with the app (see tools/curate-photos.mjs). */
export interface CuratedAsset {
  image: number; // require()d image
  file: string; // Commons file title
  author: string;
  licence: string;
  licenceUrl: string;
  page: string; // Commons file page
  width: number;
  height: number;
}
