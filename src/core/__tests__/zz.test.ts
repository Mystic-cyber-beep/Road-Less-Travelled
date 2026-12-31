import { minutes } from '../bigFeed'; import { legEstimate, fmtDuration } from '../outings'; import { arrivalFor } from '../../services/curation.ts';
import * as cp from '../../data/curatedPlaces';
it('x',()=>{const all:any[]=(Object.values(cp).find((v)=>Array.isArray(v)&&(v as any)[0]?.lonlat) as any)??[];let n=0,a=0,b=0;const ex:string[]=[];
for(const h of [[138.6035,-34.9545],[138.6007,-34.9285],[138.4945,-34.92],[138.55,-35.55]] as any)for(const p of all){const w=arrivalFor(p as any)?.lonlat;const d=Math.max(5,Math.ceil(legEstimate(h,(w??p.lonlat) as any).min/5)*5);if(d>180)continue;n++;const f=minutes(1,p.lonlat,h);if(f!==d){a++;ex.push(p.name+' '+d+'/'+f)}if(fmtDuration(legEstimate(h,p.lonlat).min)!==fmtDuration(d))b++}
console.log('N',all.length,n,'feed differs',a,'planner differs',b,ex.slice(0,8).join('; '))});
