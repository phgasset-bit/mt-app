# Genera www/js/tanger.js a partir de un extracto de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL):
# el trazado real de calles y plazas entre el Zoco Grande y el puerto de Tánger, como rejilla de celdas libres.
# Uso: python3 tools/osm_tanger.py extracto.osm
import sys, math, json, base64, xml.etree.ElementTree as ET
LAT0, LON0, CX, CZ = 35.7861, -5.8119, 90.0, 120.0
C, X0, Z0, NX, NZ = 2.0, -150.0, -256.0, 150, 262
def real(lat, lon): return ((lon - LON0) * math.cos(math.radians(LAT0)) * 111320, -(lat - LAT0) * 110950)  # x este, z sur
def mundo(lat, lon):  # el eje Zoco Grande → puerto (oeste → este) pasa a ser el avance del jugador (hacia -z)
    x, z = real(lat, lon); return (z - CZ, -(x - CX))
r = ET.parse(sys.argv[1]).getroot()
N = {n.get('id'): mundo(float(n.get('lat')), float(n.get('lon'))) for n in r.findall('node')}
libre = [[0] * NZ for _ in range(NX)]
def celda(x, z): return int((x - X0) // C), int((z - Z0) // C)
def disco(x, z, rad):
    i0, j0 = celda(x - rad, z - rad); i1, j1 = celda(x + rad, z + rad)
    for i in range(max(0, i0), min(NX - 1, i1) + 1):
        for j in range(max(0, j0), min(NZ - 1, j1) + 1):
            if (X0 + (i + .5) * C - x) ** 2 + (Z0 + (j + .5) * C - z) ** 2 <= rad * rad: libre[i][j] = 1
def tramo(a, b, rad):
    n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.8))
    for k in range(n + 1): disco(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, rad)
def relleno(ps):
    zs = [p[1] for p in ps]
    for j in range(max(0, celda(0, min(zs))[1]), min(NZ - 1, celda(0, max(zs))[1]) + 1):
        z = Z0 + (j + .5) * C; xs = []
        for k in range(len(ps)):
            a, b = ps[k], ps[(k + 1) % len(ps)]
            if (a[1] <= z) != (b[1] <= z): xs.append(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0]))
        xs.sort()
        for k in range(0, len(xs) - 1, 2):
            for i in range(max(0, celda(xs[k], 0)[0]), min(NX - 1, celda(xs[k + 1], 0)[0]) + 1): libre[i][j] = 1
ANCHO = {'pedestrian': 3.6, 'residential': 3.8, 'living_street': 3.2, 'service': 2.6, 'footway': 2.3, 'steps': 2.3, 'path': 2.0, 'tertiary': 5, 'secondary': 6, 'primary': 6, 'unclassified': 3.8}
nombres, plaza9 = [], []
for w in r.findall('way'):
    t = {x.get('k'): x.get('v') for x in w.findall('tag')}; ps = [N[nd.get('ref')] for nd in w.findall('nd') if nd.get('ref') in N]
    if 'highway' not in t or len(ps) < 2: continue
    for a, b in zip(ps, ps[1:]): tramo(a, b, ANCHO.get(t['highway'], 2.3))
    nom = t.get('name:es') or t.get('name')
    if nom == 'Place du 9 Avril': plaza9 += ps
    if (t.get('area') == 'yes' or t['highway'] == 'pedestrian') and ps[0] == ps[-1] and len(ps) > 3: relleno(ps[:-1])
    if nom:
        m = ps[len(ps) // 2]
        if abs(m[0]) < 146 and -250 < m[1] < 258 and all(math.hypot(m[0] - q[0], m[1] - q[1]) > 22 or q[2] != nom for q in nombres): nombres.append([round(m[0]), round(m[1]), nom])
if plaza9:  # el Zoco Grande es una plaza abierta: se rellena el contorno de sus calzadas
    cx = sum(p[0] for p in plaza9) / len(plaza9); cz = sum(p[1] for p in plaza9) / len(plaza9)
    relleno(sorted(set(plaza9), key=lambda p: math.atan2(p[1] - cz, p[0] - cx)))
lugares = []
for n in r.findall('node'):
    t = {x.get('k'): x.get('v') for x in n.findall('tag')}
    if t.get('historic') == 'city_gate' and t.get('name'):
        p = N[n.get('id')]
        if abs(p[0]) < 146 and -250 < p[1] < 258: lugares.append([round(p[0]), round(p[1]), t['name']])
bits = bytearray((NX * NZ + 7) // 8)
for i in range(NX):
    for j in range(NZ):
        if libre[i][j]: bits[(i * NZ + j) >> 3] |= 1 << ((i * NZ + j) & 7)
out = {'c': C, 'x0': X0, 'z0': Z0, 'nx': NX, 'nz': NZ, 'libre': base64.b64encode(bytes(bits)).decode(), 'calles': nombres, 'puertas': lugares, 'fuente': '© colaboradores de OpenStreetMap (ODbL)'}
open('www/js/tanger.js', 'w').write('// Generado por tools/osm_tanger.py. Datos de mapa: © colaboradores de OpenStreetMap, licencia ODbL.\nwindow.TANGER = ' + json.dumps(out, ensure_ascii=False) + ';\n')
print('libres', sum(map(sum, libre)), 'de', NX * NZ, '| calles', len(nombres), '| puertas', lugares)
# vista previa en texto
for j in range(0, NZ, 4): print(''.join('.' if libre[i][j] else '#' for i in range(0, NX, 2)))
