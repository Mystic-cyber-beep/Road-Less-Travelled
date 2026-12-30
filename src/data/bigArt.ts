import type { MarkerId } from '../core/vehicleMarkers';

/** The little people and vehicles, big, for the first screens and empty pages (tools/markers/render.cjs <repo> big). People: standing, then the left and right step. */
export const BIG: Record<Exclude<MarkerId, 'dot'>, number[]> = {
  car: [require('../../assets/people/car.png')],
  convertible: [require('../../assets/people/convertible.png')],
  '4wd': [require('../../assets/people/fourwd.png')],
  motorbike: [require('../../assets/people/motorbike.png')],
  campervan: [require('../../assets/people/campervan.png')],
  caravan: [require('../../assets/people/caravan.png')],
  truck: [require('../../assets/people/truck.png')],
  bicycle: [require('../../assets/people/bicycle.png')],
  walk: [require('../../assets/people/walk-0.png'), require('../../assets/people/walk-1.png'), require('../../assets/people/walk-2.png')],
  walkhat: [require('../../assets/people/walkhat-0.png'), require('../../assets/people/walkhat-1.png'), require('../../assets/people/walkhat-2.png')],
  walkumbrella: [require('../../assets/people/walkumbrella-0.png'), require('../../assets/people/walkumbrella-1.png'), require('../../assets/people/walkumbrella-2.png')],
  walkdog: [require('../../assets/people/walkdog-0.png'), require('../../assets/people/walkdog-1.png'), require('../../assets/people/walkdog-2.png')],
};
