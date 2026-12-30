import json,math
M='../mk/'
g=lambda n:json.load(open(f'{M}routes-{n}.json'))[n]
def thin(p,d=1.2):
    o=[p[0]]
    for q in p[1:]:
        if math.dist(o[-1],q)>=d:o.append(q)
    return o
def smooth(p,k):
    return [[round(sum(q[j] for q in p[max(0,i-k):i+k+1])/len(p[max(0,i-k):i+k+1]),1) for j in(0,1)] for i in range(len(p))]
m=[r['px'] for r in g('main')]
S=1404.06
def proj(lon,lat,c=(138.62,-35.15),z=9.95,w=1100,h=1500):
    s=512*2**z; y=lambda a:(1-math.log(math.tan(math.radians(a))+1/math.cos(math.radians(a)))/math.pi)/2*s
    return [round(w/2+(lon-c[0])/360*s,1),round(h/2+y(lat)-y(c[1]),1)]
film=m[5]+m[2]+m[7]+m[3][::-1]+m[8]+m[9]
c=m[0]; e=film[-1]; i=min(range(len(c)),key=lambda k:math.dist(c[k],e)); film+=c[i:]
film=smooth(thin(film,1),3)
main=[smooth(thin(r,1.5),1) for r in m]
V=dict(willunga=((138.4625,-35.268),12.9,(138.4612,-35.2612)),rapid=((138.2,-35.54),12.3,(138.1868,-35.5222)),brighton=((138.515,-35.005),12.7,(138.5135,-35.0178)),sellicks=((138.455,-35.315),12.6,(138.4478,-35.3325)),tautuku=((169.42,-46.585),11.2,(169.425,-46.592)))
R={n:dict(r=smooth(thin(g(n)[0]['px'],2),2),pin=proj(*v[2],v[0],v[1],620,1100)) for n,v in V.items()}
D=dict(film=film,main=main,R=R,at=dict(lofty=proj(138.7085,-34.976),brighton=proj(138.5135,-35.0178),willunga=proj(138.4612,-35.2612),sellicks=proj(138.4478,-35.3325)))
print(D['at'],{n:R[n]['pin'] for n in R},len(film))
open('index.html','w').write(open('src.html').read().replace('/*DATA*/','const D='+json.dumps(D,separators=(',',':'))+';'))
