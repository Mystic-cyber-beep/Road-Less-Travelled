import { LonLat } from '../core/geo';

/** Last map viewport, remembered across tab switches and used for "download this area". */
export const mapState: { center: LonLat; zoom: number; bounds: [number, number, number, number] | null; userPos: LonLat | null } = {
  center: [138.6007, -34.9285], // Adelaide
  zoom: 10.5,
  bounds: null,
  userPos: null,
};
