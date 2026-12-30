const {chromium}=require('playwright'),fs=require('fs');
const js=fs.readFileSync('node_modules/maplibre-gl/dist/maplibre-gl.js','utf8');
const LOOKS={
 red:{land:'#C9482C',wood:'#B53C24',urban:'#D45A3A',sea:'#0F3B47',minor:'#DB7350',major:'#F3B08A',txt:'#FFF1DC',halo:'#A83720'},
 gulf:{land:'#F3E2BD',wood:'#A9CDA6',urban:'#EBD2A0',sea:'#0B7F8C',minor:'#FFF6E1',major:'#E3B66A',txt:'#123B3F',halo:'#F8ECD0'},
 dark:{land:'#14332B',wood:'#0F2A24',urban:'#1A3D34',sea:'#061D26',minor:'#26493F',major:'#4A7466',txt:'#DDEBDD',halo:'#0C221C'}};
const style=(k,v2)=>{const c=LOOKS[k],z=(...a)=>['interpolate',['exponential',1.5],['zoom'],...a];
 const road=(id,cl,col,w)=>({id,type:'line',source:'o','source-layer':'transportation',filter:['in',['get','class'],['literal',cl]],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':col,'line-width':w}});
 return {version:8,glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',sources:{o:{type:'vector',url:'https://tiles.openfreemap.org/planet'}},layers:[
 {id:'b',type:'background',paint:{'background-color':c.land}},
 {id:'u',type:'fill',source:'o','source-layer':'landuse',filter:['==',['get','class'],'residential'],paint:{'fill-color':c.urban,'fill-opacity':.7}},
 {id:'w',type:'fill',source:'o','source-layer':'landcover',filter:['in',['get','class'],['literal',['wood','grass']]],paint:{'fill-color':c.wood,'fill-opacity':.75}},
 {id:'p',type:'fill',source:'o','source-layer':'park',paint:{'fill-color':c.wood,'fill-opacity':.8}},
 {id:'s',type:'fill',source:'o','source-layer':'water',paint:{'fill-color':c.sea}},
 road('r1',['minor','service','track','tertiary'],c.minor,z(9,.4,12,1.1,14,3.2)),
 road('r2',['secondary','primary'],c.major,z(9,1,12,2.2,14,5)),road('r3',['trunk','motorway'],c.major,z(9,1.6,12,3.4,14,7)),
 {id:'t',type:'symbol',source:'o','source-layer':'place',filter:['in',['get','class'],['literal',['city','town','village','suburb']]],layout:{'text-field':['coalesce',['get','name:en'],['get','name']],'text-font':['Noto Sans Bold'],'text-size':['match',['get','class'],'city',23,'town',15,12.5],'text-padding':16,'symbol-sort-key':['get','rank']},paint:{'text-color':c.txt,'text-halo-color':c.halo,'text-halo-width':1.6}}]}};
const V={ // name: centre, zoom, w,h, routes [[pts]]
 main:{c:[138.62,-35.15],z:9.95,w:1100,h:1500,r:[
  [[138.4750,-35.1190],[138.4670,-35.15],[138.48,-35.223],[138.465,-35.266],[138.454,-35.281],[138.448,-35.33]],
  [[138.5120,-34.98],[138.515,-35.017],[138.5170,-35.033]],
  [[138.6820,-34.915],[138.7240,-34.9235]],[[138.7065,-34.9925],[138.7085,-34.978],[138.726,-34.959]],
  [[138.6007,-34.9285],[138.5120,-34.98]],[[138.6007,-34.9285],[138.6820,-34.915]],[[138.517,-35.033],[138.4750,-35.1190]],
  [[138.7240,-34.9235],[138.726,-34.959]],[[138.7065,-34.9925],[138.6550,-35.0900],[138.5560,-35.2180]],[[138.5560,-35.2180],[138.465,-35.266]]]},
 willunga:{c:[138.4625,-35.268],z:12.9,w:620,h:1100,r:[[[138.4850,-35.2550],[138.4660,-35.2620],[138.4500,-35.2745],[138.4485,-35.2950]]]},
 rapid:{c:[138.200,-35.540],z:12.3,w:620,h:1100,r:[[[138.2480,-35.5600],[138.2330,-35.55],[138.1870,-35.5244]]]},
 brighton:{c:[138.5150,-35.005],z:12.7,w:620,h:1100,r:[[[138.5120,-34.98],[138.515,-35.017],[138.517,-35.033]]]},
 sellicks:{c:[138.4550,-35.315],z:12.6,w:620,h:1100,r:[[[138.4660,-35.262],[138.4500,-35.2745],[138.4485,-35.295],[138.4490,-35.3330]]]},
 tautuku:{c:[169.42,-46.585],z:11.2,w:620,h:1100,r:[[[169.4660,-46.5620],[169.3700,-46.6050]]]}};
(async()=>{const b=await chromium.launch({proxy:process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY,bypass:'localhost'}:undefined,args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
 const p=await b.newPage({viewport:{width:620,height:1100},deviceScaleFactor:process.argv[2]==='main'?3:2,ignoreHTTPSErrors:false});p.on('pageerror',e=>console.log(String(e).slice(0,200)));p.on('requestfailed',r=>console.log('F',r.url().slice(0,90),r.failure()?.errorText));
 await p.setContent('<body style="margin:0"><div id=m style="width:620px;height:1100px"></div></body>');await p.addScriptTag({content:js});
 const out={};const only=process.argv[2];
 if(process.argv[3]==='pic')V.main.pic=1;
 for(const [n,v] of Object.entries(V)){ if(only&&n!==only)continue;
  await p.setViewportSize({width:v.w,height:v.h});await p.evaluate(v=>{document.getElementById('m').style.cssText=`width:${v.w}px;height:${v.h}px`},v);
  for(const k of Object.keys(LOOKS)){
   const r=await p.evaluate(async({v,st,first})=>{window.M?.remove();const m=window.M=new maplibregl.Map({container:'m',style:st,center:v.c,zoom:v.z,attributionControl:false,preserveDrawingBuffer:true,fadeDuration:0});
    await new Promise(r=>m.once('idle',r)); if(!first)return null;
    const B=m.getBounds();
    // gather real roads at closer zoom
    const N=new Map(),nk=c=>Math.round(c[0]*4500)+','+Math.round(c[1]*5000),D=(a,b)=>Math.hypot((a[0]-b[0])*Math.cos(a[1]*Math.PI/180),a[1]-b[1])*111320;
    const F={motorway:.6,trunk:.65,primary:.7,secondary:.75,tertiary:.85,minor:1.15,service:3,track:4,path:9};
    const add=(a,b,f)=>{const x=nk(a),y=nk(b);if(x===y)return;if(!N.has(x))N.set(x,{c:a,e:[]});if(!N.has(y))N.set(y,{c:b,e:[]});const w=D(a,b)*f;N.get(x).e.push([y,w]);N.get(y).e.push([x,w])};
    const pts=v.r.flat(),x0=Math.min(...pts.map(q=>q[0]))-.02,x1=Math.max(...pts.map(q=>q[0]))+.02,y0=Math.min(...pts.map(q=>q[1]))-.02,y1=Math.max(...pts.map(q=>q[1]))+.02;
    for(let x=x0;x<=x1+.04;x+=.08)for(let y=y0;y<=y1+.06;y+=.12){m.jumpTo({center:[x,y],zoom:12.2});await new Promise(r=>m.once('idle',r));
     for(const f of m.querySourceFeatures('o',{sourceLayer:'transportation'})){const q=F[f.properties.class];if(!q||q>5)continue;const L=f.geometry.type==='LineString'?[f.geometry.coordinates]:f.geometry.type==='MultiLineString'?f.geometry.coordinates:[];for(const l of L)for(let i=1;i<l.length;i++){const a=l[i-1],b=l[i],n=Math.max(1,Math.ceil(D(a,b)/14));for(let j=0;j<n;j++)add([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n],[a[0]+(b[0]-a[0])*(j+1)/n,a[1]+(b[1]-a[1])*(j+1)/n],q)}}}
    m.jumpTo({center:v.c,zoom:v.z});await new Promise(r=>m.once('idle',r));
    // keep largest connected piece for snapping
    const comp=new Map();let best=0,bc=-1,ci=0;for(const s of N.keys()){if(comp.has(s))continue;let n=0,q=[s];comp.set(s,ci);while(q.length){const a=q.pop();n++;for(const [t] of N.get(a).e)if(!comp.has(t)){comp.set(t,ci);q.push(t)}}if(n>best){best=n;bc=ci}ci++}
    const near=c=>{let d=1e9,k;for(const [n,o] of N){if(comp.get(n)!==bc)continue;const e=D(o.c,c);if(e<d){d=e;k=n}}return[k,d]};
    const path=(a,b)=>{const d=new Map([[a,0]]),pr=new Map(),H=[[0,a]];const push=x=>{H.push(x);let i=H.length-1;while(i){const j=(i-1)>>1;if(H[j][0]<=H[i][0])break;[H[i],H[j]]=[H[j],H[i]];i=j}},pop=()=>{const t=H[0],l=H.pop();if(H.length){H[0]=l;let i=0;for(;;){let j=2*i+1;if(j>=H.length)break;if(j+1<H.length&&H[j+1][0]<H[j][0])j++;if(H[i][0]<=H[j][0])break;[H[i],H[j]]=[H[j],H[i]];i=j}}return t};
     while(H.length){const [w,u]=pop();if(u===b)break;if(w>d.get(u))continue;for(const [t,e] of N.get(u).e){const z=w+e;if(z<(d.get(t)??1e12)){d.set(t,z);pr.set(t,u);push([z,t])}}}const o=[b];while(o[0]!==a&&pr.has(o[0]))o.unshift(pr.get(o[0]));return o};
    const R=v.r.map(q=>{let c=[];const sn=q.map(near);for(let i=1;i<sn.length;i++)c.push(...path(sn[i-1][0],sn[i][0]).slice(i>1?1:0));const cs=c.map(k=>N.get(k).c);let km=0;for(let i=1;i<cs.length;i++)km+=D(cs[i-1],cs[i])/1000;return{km:+km.toFixed(1),snap:sn.map(s=>Math.round(s[1])),px:cs.map(c=>{const g=m.project(c);return[+g.x.toFixed(1),+g.y.toFixed(1)]})}});
    return{nodes:N.size,R}},{v,st:(()=>{const t=style(k);if(v.pic)t.layers=t.layers.filter(l=>l.type!=='symbol');return t})(),first:!out[n]&&process.argv[3]!=='pic'});
   if(r){out[n]=r.R;console.log(n,r.nodes,r.R.map(x=>[x.km,x.px.length,x.snap.join('/')].join(' ')).join(' | '))}
   await p.screenshot({path:`${n}-${k}.jpg`,type:'jpeg',quality:72});
  }}
 if(process.argv[3]!=='pic')fs.writeFileSync('routes'+(only?'-'+only:'')+'.json',JSON.stringify(out));await b.close()})()
