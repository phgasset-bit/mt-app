// Sierra: valle de montaña procedural para el combate aéreo de 2027.
// Terreno con ruido por capas y erosión, río en un cañón, pinos instanciados, cielo con dispersión aproximada,
// nubes volumétricas, agua con reflejo planar, partículas en GPU, caza con postcombustión y postproceso final.
// Todo se genera en código: no hay imágenes externas.
const Sierra = (() => {
  const C = THREE, V3 = C.Vector3;
  const GN = 192, GS = 4000, CEL = GS / GN, AGUA = 0;
  const SOL = new V3(-0.45, 0.27, -0.85).normalize(), TAN_SOL = SOL.y / Math.hypot(SOL.x, SOL.z);
  let on = false, HM = null, semilla = 1, E = null; // E: estado de la misión en curso
  const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  function h2(x, z, s) { const v = Math.sin(x * 127.1 + z * 311.7 + (s + semilla) * 74.7) * 43758.5453; return v - Math.floor(v); }
  function vn(x, z, s) {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = h2(xi, zi, s), b = h2(xi + 1, zi, s), c = h2(xi, zi + 1, s), d = h2(xi + 1, zi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function rng(s) { let a = (s * 1e4) >>> 0 || 7; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rioX = z => -205 + Math.sin(z * 0.0042 + 0.6) * 46 + Math.sin(z * 0.0113 + 2.1) * 16;

  // ---------- mapa de alturas: ruido crestado por capas, cauce del río y erosión hidráulica por gotas ----------
  function bruto(x, z, out) {
    const rx = rioX(z), az = Math.abs(z);
    const este = lerp(250, rx + 75, sst(420, 1000, az)); // al norte y al sur la pared este se cierra sobre el río: garganta
    const mk = Math.max(sst(este, este + 300, x), sst(rx - 38, rx - 260, x));
    const wx = x + (vn(x * 0.0016 + 3, z * 0.0016, 1) - 0.5) * 520, wz = z + (vn(x * 0.0016, z * 0.0016 + 9, 2) - 0.5) * 520;
    let s = 0, a = 1, f = 0.0011, t = 0, w = 1;
    for (let o = 0; o < 5; o++) { let r = 1 - Math.abs(vn(wx * f, wz * f, 10 + o) * 2 - 1); r *= r; s += r * a * w; w = Math.min(1, r * 1.6); t += a; a *= 0.5; f *= 2.1; }
    const mont = (60 + 420 * (s / t)) * (0.55 + 0.75 * vn(x * 0.0007 + 5, z * 0.0007, 3));
    let h = 9 + (vn(x * 0.012, z * 0.012, 4) - 0.5) * 3 + mk * mont;
    const c = sst(58, 30, Math.abs(x - rx)); h = lerp(h, -5, c);
    if (out) { out.mk = mk; out.c = c; }
    return h;
  }
  function genera(sem) {
    semilla = sem; const n = GN + 1, h = new Float32Array(n * n), pre = new Float32Array(n * n), mk = new Float32Array(n * n), cc = new Float32Array(n * n), o = {};
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; pre[k] = bruto(-GS / 2 + i * CEL, -GS / 2 + j * CEL, o); mk[k] = o.mk; cc[k] = o.c; h[k] = pre[k] / CEL; }
    // erosión: cada gota baja por la pendiente, arranca material donde corre y lo deja donde se frena
    const R = rng(sem + 3.3);
    for (let g = 0; g < 70000; g++) {
      let px = 1 + R() * (GN - 2), pz = 1 + R() * (GN - 2), dx = 0, dz = 0, vel = 1, agua = 1, sed = 0;
      for (let st = 0; st < 40; st++) {
        const xi = px | 0, zi = pz | 0, u = px - xi, v = pz - zi, k = zi * n + xi;
        const h00 = h[k], h10 = h[k + 1], h01 = h[k + n], h11 = h[k + n + 1];
        const gx = (h10 - h00) * (1 - v) + (h11 - h01) * v, gz = (h01 - h00) * (1 - u) + (h11 - h10) * u, h0 = h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
        dx = dx * 0.1 - gx * 0.9; dz = dz * 0.1 - gz * 0.9; const L = Math.hypot(dx, dz); if (L < 1e-6) break; dx /= L; dz /= L;
        px += dx; pz += dz; if (px < 1 || pz < 1 || px >= GN - 1 || pz >= GN - 1) break;
        const x2 = px | 0, z2 = pz | 0, u2 = px - x2, v2 = pz - z2, k2 = z2 * n + x2;
        const h1 = h[k2] * (1 - u2) * (1 - v2) + h[k2 + 1] * u2 * (1 - v2) + h[k2 + n] * (1 - u2) * v2 + h[k2 + n + 1] * u2 * v2, dh = h1 - h0;
        const cap = Math.max(-dh * vel * agua * 5, 0.01);
        let d; if (sed > cap || dh > 0) { d = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.3; sed -= d; } else { d = -Math.min((cap - sed) * 0.3, -dh); sed -= d; }
        h[k] += d * (1 - u) * (1 - v); h[k + 1] += d * u * (1 - v); h[k + n] += d * (1 - u) * v; h[k + n + 1] += d * u * v;
        vel = Math.sqrt(Math.max(0, vel * vel - dh * 4)); agua *= 0.98;
      }
    }
    // el fondo del valle y el cauce no se tocan: ahí van la pista, la base y el río
    const fin = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i;
      let e = h[k] * CEL; if (i > 0 && j > 0 && i < GN && j < GN) e = e * 0.6 + (h[k - 1] + h[k + 1] + h[k - n] + h[k + n]) * CEL * 0.1;
      e = lerp(pre[k], e, sst(0.02, 0.3, mk[k])); fin[k] = Math.min(e, lerp(e, -5, cc[k])); }
    HM = fin;
  }
  function alto0(x, z) {
    const fx = Math.min(GN - 0.001, Math.max(0, (x + GS / 2) / CEL)), fz = Math.min(GN - 0.001, Math.max(0, (z + GS / 2) / CEL)), xi = fx | 0, zi = fz | 0, u = fx - xi, v = fz - zi, k = zi * (GN + 1) + xi;
    return HM[k] * (1 - u) * (1 - v) + HM[k + 1] * u * (1 - v) + HM[k + GN + 1] * (1 - u) * v + HM[k + GN + 2] * u * v;
  }
  function alto(x, z) { if (!HM) return 0; const h = alto0(x, z), d = Math.min(1, Math.max(0, (h - 16) / 50)); return d ? h + d * ((vn(x * 0.03, z * 0.03, 20) - 0.5) * 7 + (vn(x * 0.11, z * 0.11, 21) - 0.5) * 2) : h; }
  // sombra larga de las montañas con el sol bajo: se cuece por vértice, no hay mapa de sombras del terreno
  function luz(x, z) {
    const y = alto0(x, z) + 1.5, hx = SOL.x / Math.hypot(SOL.x, SOL.z), hz = SOL.z / Math.hypot(SOL.x, SOL.z); let m = 1;
    for (let d = 24; d < 2000; d += 24 + d * 0.06) { const yr = y + d * TAN_SOL; if (yr > 560) break; const q = (yr - alto0(x + hx * d, z + hz * d)) / (d * 0.05); if (q < m) { m = q; if (m <= 0) return 0; } }
    return Math.min(1, m);
  }

  // ---------- GLSL común: ruido y color del cielo según el ángulo con el sol ----------
  const RUIDO = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.; a*=.5; } return s; }`;
  const CIELO = `
uniform vec3 uSol,uZen,uHor,uCal,uSolCol;
#define SOLCOL uSolCol
vec3 cielo(vec3 d){ float mu=max(dot(d,uSol),0.), y=max(d.y,0.);
  vec3 zen=uZen, hor=uHor, cal=uCal;
  hor=mix(hor,cal,pow(mu,3.)*0.85);
  vec3 c=mix(hor,zen,pow(y,0.42));
  c+=cal*pow(mu,14.)*0.4*(1.-y);
  return c; }`;
  const FIN = '\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n';
  const U = { uSol: { value: SOL.clone() }, uT: { value: 0 }, uFuego: { value: new C.Vector4(0, 0, 0, 0) }, uZen: { value: new V3(0.10, 0.26, 0.62) }, uHor: { value: new V3(0.56, 0.69, 0.84) }, uCal: { value: new V3(1, 0.58, 0.28) }, uSolCol: { value: new V3(1, 0.74, 0.48) } }; // uniformes compartidos
  const UC = () => ({ uSol: U.uSol, uZen: U.uZen, uHor: U.uHor, uCal: U.uCal, uSolCol: U.uSolCol });

  // ---------- terreno: roca, pasto y nieve generados en el shader, con relieve fino por derivadas ----------
  function matTerreno() {
    return new C.ShaderMaterial({ uniforms: Object.assign(UC(), { uFuego: U.uFuego }), vertexColors: true, extensions: { derivatives: true },
      vertexShader: 'varying vec3 vW; varying vec3 vN; varying float vL; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; vL=color.r; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'varying vec3 vW; varying vec3 vN; varying float vL; uniform vec4 uFuego;' + RUIDO + CIELO + `
void main(){ vec3 N=normalize(vN); float d=length(vW-cameraPosition), cerca=1.-smoothstep(120.,700.,d);
  float n1=fbm(vW.xz*0.03), n2=mix(.5,fbm(vW.xz*0.55),cerca);
  float pend=1.-N.y;
  float estr=vn(vec2(vW.y*0.55+n1*5.,(vW.x+vW.z)*0.05)); // estratos de la roca
  float roca=smoothstep(.20,.40,pend+(n1-.5)*.18);
  float nieve=smoothstep(300.,350.,vW.y+(n1-.5)*70.)*smoothstep(.55,.32,pend);
  float orilla=smoothstep(5.,1.,vW.y);
  float alt=smoothstep(40.,170.,vW.y), mato=smoothstep(.50,.62,fbm(vW.xz*.011+31.));
  vec3 seco=mix(vec3(.20,.16,.075),vec3(.13,.15,.055),n1), verde=mix(vec3(.04,.10,.035),vec3(.10,.17,.06),n1);
  vec3 pasto=mix(mix(seco,verde,alt),vec3(.035,.075,.03),mato*.75)*(.75+.5*n2); // abajo, pasto seco y tierra ocre; arriba, más verde; manchas de matorral
  vec3 piedra=mix(vec3(.30,.19,.12),vec3(.44,.42,.38),smoothstep(.25,.6,estr))*(.8+.4*n2); // caliza clara con vetas rojizas
  vec3 alb=mix(pasto,piedra,roca); alb=mix(alb,vec3(.40,.37,.31)*(.7+.6*n2),orilla); // grava clara del cauce alb=mix(alb,vec3(.86,.90,.98),nieve);
  float rug=mix(mix(.95,.78,roca),.45,nieve);
  // relieve: se perturba la normal con las derivadas en pantalla de una altura de detalle
  float hb=(roca*(estr*1.4+n2)+(1.-roca)*n2*.35)*(1.-nieve*.8)*cerca;
  vec3 dx=dFdx(vW), dy=dFdy(vW); vec3 r1=cross(dy,N), r2=cross(N,dx); float det=dot(dx,r1);
  vec3 g=(dFdx(hb)*r1+dFdy(hb)*r2)*sign(det); N=normalize(abs(det)*N-g*1.3);
  float dif=max(dot(N,uSol),0.)*vL;
  vec3 V=normalize(cameraPosition-vW), H=normalize(V+uSol);
  float esp=pow(max(dot(N,H),0.),mix(6.,70.,1.-rug))*(1.-rug)*.5*dif;
  vec3 amb=mix(vec3(.10,.09,.07),cielo(vec3(0.,1.,0.))*.9,N.y*.5+.5)*.55;
  vec3 c=alb*(SOLCOL*2.3*dif+amb)+SOLCOL*esp;
  vec3 df=uFuego.xyz-vW; c+=alb*vec3(1.,.5,.18)*uFuego.w/(1.+dot(df,df)*.0006);
  gl_FragColor=vec4(c,1.);` + FIN + '}' });
  }

  // ---------- cielo ----------
  function boveda() {
    const m = new C.Mesh(new C.SphereGeometry(6000, 32, 16), new C.ShaderMaterial({ uniforms: Object.assign(UC(), { uDisco: { value: 1 } }), side: C.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 vD; uniform float uDisco;' + CIELO + `
void main(){ vec3 d=normalize(vD); vec3 c=cielo(d); float mu=max(dot(d,uSol),0.);
  c=mix(c,uHor*.9,smoothstep(0.,-.12,d.y));
  c+=vec3(1.,.9,.7)*(smoothstep(.9994,.9998,mu)*14.+pow(mu,260.)*1.2)*uDisco; // disco y halo del sol
  gl_FragColor=vec4(c,1.);` + FIN + '}' }));
    m.frustumCulled = false; m.renderOrder = -10; return m;
  }

  // ---------- terreno lejano en losas (se recortan las que quedan fuera de la vista; las de fuera llevan la mitad de detalle) ----------
  function losas(scn, mat) {
    const T = 8, cel = GN / T, grupo = [];
    for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
      const lejos = ti < 2 || ti > 5 || tj < 2 || tj > 5, paso = lejos ? 2 : 1, nn = cel / paso, P = [], K = [], I = [], w = nn + 1;
      const v = (i, j, baja) => { const x = -GS / 2 + (ti * cel + i * paso) * CEL, z = -GS / 2 + (tj * cel + j * paso) * CEL, y = alto(x, z), l = luz(x, z);
        P.push(x, (Math.abs(x) < 318 && Math.abs(z) < 318 ? y - 4 : y) - (baja ? 60 : 0), z); K.push(l, l, l); };
      for (let j = 0; j <= nn; j++) for (let i = 0; i <= nn; i++) v(i, j);
      for (let j = 0; j < nn; j++) for (let i = 0; i < nn; i++) { const a = j * w + i; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
      const g = new C.BufferGeometry(); g.setAttribute('position', new C.Float32BufferAttribute(P, 3)); g.setAttribute('color', new C.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals();
      // faldón por el borde, para tapar las rendijas entre losas de distinto detalle
      const nor = g.attributes.normal, P2 = Array.from(g.attributes.position.array), K2 = K.slice(), N2 = Array.from(nor.array); let base = P2.length / 3;
      const borde = []; for (let i = 0; i <= nn; i++) borde.push(i); for (let j = 1; j <= nn; j++) borde.push(j * w + nn); for (let i = nn - 1; i >= 0; i--) borde.push(nn * w + i); for (let j = nn - 1; j >= 0; j--) borde.push(j * w);
      for (let b = 0; b < borde.length; b++) { const a = borde[b]; P2.push(P2[a * 3], P2[a * 3 + 1] - 60, P2[a * 3 + 2]); K2.push(K[a * 3], K[a * 3], K[a * 3]); N2.push(N2[a * 3], N2[a * 3 + 1], N2[a * 3 + 2]); }
      for (let b = 0; b < borde.length - 1; b++) { const a = borde[b], c = borde[b + 1]; I.push(a, base + b, c, c, base + b, base + b + 1, a, c, base + b, c, base + b + 1, base + b); }
      const g2 = new C.BufferGeometry(); g2.setAttribute('position', new C.Float32BufferAttribute(P2, 3)); g2.setAttribute('color', new C.Float32BufferAttribute(K2, 3)); g2.setAttribute('normal', new C.Float32BufferAttribute(N2, 3)); g2.setIndex(I); g2.computeBoundingSphere();
      const m = new C.Mesh(g2, mat); scn.add(m); grupo.push(m);
    }
    return grupo;
  }

  // ---------- pinos: miles de instancias con semilla fija, solo donde la pendiente es suave ----------
  function pinos(scn, m, n, encina) {
    const P = [], K = [], I = []; let b = 0;
    const cono = (r, y0, y1, c0, c1) => { for (let k = 0; k < 6; k++) { const a = k / 6 * 6.2832; P.push(Math.cos(a) * r, y0, Math.sin(a) * r); K.push(c0[0], c0[1], c0[2]); } P.push(0, y1, 0); K.push(c1[0], c1[1], c1[2]); for (let k = 0; k < 6; k++) I.push(b + k, b + 6, b + (k + 1) % 6); b += 7; };
    if (encina) { // copa redonda y baja sobre un tronco corto
      cono(0.14, 0, 1.3, [0.11, 0.08, 0.06], [0.11, 0.08, 0.06]);
      const ico = new C.IcosahedronGeometry(1, 0).toNonIndexed(), ip = ico.attributes.position;
      for (let i = 0; i < ip.count; i++) { const y = ip.getY(i); P.push(ip.getX(i) * 1.5, 2.1 + y * 0.95, ip.getZ(i) * 1.5); const k = 0.55 + 0.45 * (y * 0.5 + 0.5); K.push(0.07 * k, 0.115 * k, 0.05 * k); I.push(b++); }
    } else { // conífera de pisos: cedro y pinsapo del Rif
      cono(0.16, 0, 1.4, [0.10, 0.07, 0.05], [0.10, 0.07, 0.05]); cono(1.35, 0.9, 2.7, [0.018, 0.06, 0.035], [0.05, 0.12, 0.06]); cono(1.0, 2.1, 4.0, [0.02, 0.065, 0.04], [0.055, 0.13, 0.065]); cono(0.62, 3.3, 5.6, [0.025, 0.07, 0.045], [0.07, 0.15, 0.075]);
    }
    const base = new C.BufferGeometry(); base.setAttribute('position', new C.Float32BufferAttribute(P, 3)); base.setAttribute('color', new C.Float32BufferAttribute(K, 3)); base.setIndex(I); base.computeVertexNormals();
    const mat = new C.MeshLambertMaterial({ vertexColors: true }), R = rng(m.seed + (encina ? 4.1 : 7.7)), o = new C.Object3D(), col = new C.Color(), celdas = new Map();
    const libres = (m.fases || []).map(f => [f.x, f.z, 75]); if (m.pista) for (let z = Math.min(m.pista.z0, m.pista.z1) - 40; z <= Math.max(m.pista.z0, m.pista.z1) + 60; z += 30) libres.push([m.pista.x, z, 46]);
    let puestos = 0, intentos = 0;
    while (puestos < n && intentos++ < n * 30) {
      const x = (R() - 0.5) * 3000, z = (R() - 0.5) * 3600; if (vn(x * 0.006, z * 0.006, encina ? 33 : 30) < (encina ? 0.45 : 0.4) + 0.25 * R()) continue;
      const y = alto(x, z); if (y < 5.5) continue; if (encina ? y > 110 + R() * 40 : (y < 45 + R() * 50 || y > 290)) continue; // encinas y lentiscos abajo; cedros y pinsapos en la ladera, hasta el límite del bosque
      const pe = Math.hypot(alto(x + 3, z) - alto(x - 3, z), alto(x, z + 3) - alto(x, z - 3)) / 6; if (pe > 0.55) continue;
      if (libres.some(q => Math.hypot(x - q[0], z - q[1]) < q[2])) continue;
      const k = Math.floor((x + 1500) / 500) + ',' + Math.floor((z + 1800) / 500); let l = celdas.get(k); if (!l) celdas.set(k, l = []); l.push([x, y, z, 1.1 + R() * 1.5, R() * 6.28, 0.35 + 0.65 * luz(x, z), 0.8 + R() * 0.4]); puestos++;
    }
    celdas.forEach(l => { // una malla por celda de 500 m, con su esfera envolvente, para que se recorte lo que no se ve
      const g = new C.BufferGeometry(); g.attributes = base.attributes; g.index = base.index; let cx = 0, cy = 0, cz = 0; l.forEach(q => { cx += q[0]; cy += q[1]; cz += q[2]; }); cx /= l.length; cy /= l.length; cz /= l.length;
      g.boundingSphere = new C.Sphere(new V3(cx, cy, cz), 440);
      const im = new C.InstancedMesh(g, mat, l.length);
      l.forEach((q, i) => { o.position.set(q[0], q[1] - 0.2, q[2]); o.rotation.set(0, q[4], 0); o.scale.set(q[3] * (encina ? 0.9 : 1.15), q[3] * (encina ? 0.75 : 1.2) * (0.9 + q[6] * 0.35), q[3] * (encina ? 0.9 : 1.15)); o.updateMatrix(); im.setMatrixAt(i, o.matrix); col.setRGB(q[5] * q[6], q[5] * q[6], q[5]); im.setColorAt(i, col); });
      im.userData.pino = true; scn.add(im);
    });
    return puestos;
  }

  // ---------- río: reflejo planar deformado por olas, Fresnel, brillo del sol y orilla más clara ----------
  function rio(scn) {
    const P = [], D = [], I = [], nz = 200, nx = 8;
    if (HM) for (let j = 0; j <= nz; j++) { const z = -GS / 2 + j * GS / nz, rx = rioX(z); for (let i = 0; i <= nx; i++) { const x = rx - 76 + i * 19; P.push(x, AGUA, z); D.push(AGUA - alto(x, z)); } }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; I.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    const g = new C.BufferGeometry(); g.setAttribute('position', new C.Float32BufferAttribute(P, 3)); g.setAttribute('aProf', new C.Float32BufferAttribute(D, 1)); g.setIndex(I); g.computeBoundingSphere();
    const mat = new C.ShaderMaterial({ uniforms: Object.assign(UC(), { uT: U.uT, uFuego: U.uFuego, tRefl: { value: null }, uTexM: { value: new C.Matrix4() }, uRefl: { value: 0 } }), toneMapped: false,
      vertexShader: 'attribute float aProf; uniform mat4 uTexM; varying vec3 vW; varying vec4 vR; varying float vP; void main(){ vW=position; vP=aProf; vR=uTexM*vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 vW; varying vec4 vR; varying float vP; uniform sampler2D tRefl; uniform float uT,uRefl; uniform vec4 uFuego;' + RUIDO + CIELO + `
vec2 ola(vec2 p,vec2 d,float f,float v,float a){ return d*cos(dot(p,d)*f+uT*v)*a; }
void main(){ vec2 p=vW.xz; float dist=length(vW-cameraPosition), at=1./(1.+dist*.004);
  vec2 g=ola(p,vec2(.2,.98),.11,.9,.05)+ola(p,vec2(-.5,.86),.23,1.3,.045)+ola(p,vec2(.7,.7),.57,2.1,.035)*at+ola(p,vec2(-.8,.6),1.3,3.,.03)*at; // olas de varios tamaños
  float e=.35; float n0=vn(p*.9+vec2(uT*.25,uT*.4)); g+=vec2(vn(p*.9+vec2(e,0.)+vec2(uT*.25,uT*.4))-n0,vn(p*.9+vec2(0.,e)+vec2(uT*.25,uT*.4))-n0)*.35*at;
  vec3 N=normalize(vec3(-g.x,1.,-g.y)), V=normalize(cameraPosition-vW);
  float fr=.02+.98*pow(1.-max(dot(N,V),0.),5.); // refleja más cuando se mira de lado
  vec3 refl=uRefl>.5? texture2DProj(tRefl,vR+vec4(N.xz*vR.w*.6,0.,0.)).rgb : cielo(reflect(-V,N))*.85;
  vec3 fondo=mix(vec3(.12,.30,.27),vec3(.012,.06,.09),smoothstep(0.,4.2,vP)); // más claro junto a la orilla
  vec3 c=mix(fondo,refl,fr);
  vec3 H=normalize(V+uSol); c+=SOLCOL*min(pow(max(dot(N,H),0.),420.)*5.,.85); // brillo del sol en las olas
  c+=vec3(.75)*smoothstep(.5,0.,vP)*(.3+.7*n0)*.5; // espuma de orilla
  vec3 rf=reflect(-V,N), lf=uFuego.xyz-vW; c+=vec3(1.,.5,.18)*uFuego.w*.02*pow(max(dot(rf,normalize(lf)),0.),30.)/(1.+length(lf)*.004);
  gl_FragColor=vec4(c,1.);` + FIN + '}' });
    const m = new C.Mesh(g, mat); m.frustumCulled = false; scn.add(m); return m;
  }
  function mar(scn, a, alto) { // lámina de agua rectangular con el mismo material del río: mar abierto y puerto
    const nx = 48, nz = 24, P = [], D = [], I = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = lerp(a.x0, a.x1, i / nx), z = lerp(a.z0, a.z1, j / nz); P.push(x, a.y, z); D.push(a.fondo ? Math.max(-1, a.y - alto(x, z)) : 6); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * (nx + 1) + i; I.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2); }
    const r = rio(scn), g = new C.BufferGeometry(); g.setAttribute('position', new C.Float32BufferAttribute(P, 3)); g.setAttribute('aProf', new C.Float32BufferAttribute(D, 1)); g.setIndex(I); r.geometry.dispose(); r.geometry = g; return r;
  }

  // ---------- texturas 3D de ruido para las nubes (se calculan una vez) ----------
  let tex3 = null;
  function ruido3D() {
    if (tex3) return tex3;
    const hh = (x, y, z, s) => { const v = Math.sin(x * 127.1 + y * 269.5 + z * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
    const perlin = (x, y, z, per, s) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = x - xi, v = y - yi, w = z - zi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w);
      const q = (i, j, k) => hh((xi + i) % per, (yi + j) % per, (zi + k) % per, s);
      return lerp(lerp(lerp(q(0, 0, 0), q(1, 0, 0), a), lerp(q(0, 1, 0), q(1, 1, 0), a), b), lerp(lerp(q(0, 0, 1), q(1, 0, 1), a), lerp(q(0, 1, 1), q(1, 1, 1), a), b), c); };
    const worley = (x, y, z, per, s) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let m = 9;
      for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = xi + i, cy = yi + j, cz = zi + k, mx = ((cx % per) + per) % per, my = ((cy % per) + per) % per, mz = ((cz % per) + per) % per;
        const dx = cx + hh(mx, my, mz, s) - x, dy = cy + hh(mx, my, mz, s + 1) - y, dz = cz + hh(mx, my, mz, s + 2) - z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; }
      return 1 - Math.min(1, Math.sqrt(m)); };
    const hace = (n, fn) => { const d = new Uint8Array(n * n * n * 4); let k = 0; for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = fn(x / n, y / n, z / n); d[k++] = Math.max(0, Math.min(255, v * 255)); d[k++] = 0; d[k++] = 0; d[k++] = 255; }
      const t = new C.DataTexture3D(d, n, n, n); t.format = C.RGBAFormat; t.type = C.UnsignedByteType; t.minFilter = t.magFilter = C.LinearFilter; t.wrapS = t.wrapT = t.wrapR = C.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
    // forma: Perlin de tres octavas «inflado» con Worley (Perlin-Worley); bordes: Worley fino de dos octavas
    const forma = hace(48, (x, y, z) => { const p = perlin(x * 4, y * 4, z * 4, 4, 1) * 0.55 + perlin(x * 8, y * 8, z * 8, 8, 2) * 0.3 + perlin(x * 16, y * 16, z * 16, 16, 3) * 0.15, w = worley(x * 4, y * 4, z * 4, 4, 5) * 0.65 + worley(x * 8, y * 8, z * 8, 8, 9) * 0.35; return Math.min(1, Math.max(0, (p - (1 - w) * 0.45) / (1 - (1 - w) * 0.45) * 1.25)); });
    const fino = hace(32, (x, y, z) => worley(x * 5, y * 5, z * 5, 5, 13) * 0.6 + worley(x * 10, y * 10, z * 10, 10, 17) * 0.4);
    return tex3 = { forma, fino };
  }

  // ---------- postproceso ----------
  const VQ = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
  const PROF = `uniform sampler2D tProf; uniform vec2 uNF; uniform mat4 uInvP,uCamW;
float viewZ(vec2 uv){ float z=texture2D(tProf,uv).x*2.-1.; return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x)); }
vec3 rayo(vec2 uv,out float k){ vec4 v=uInvP*vec4(uv*2.-1.,1.,1.); vec3 d=v.xyz/v.w; k=length(d)/-d.z; return normalize((uCamW*vec4(d,0.)).xyz); }`;
  let post = null;
  function creaPost(renderer) {
    if (post) return post;
    const gl2 = renderer.capabilities.isWebGL2; if (!gl2) return post = { ok: false };
    const gl = renderer.getContext(), flot = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    const rt = (prof) => { const t = new C.WebGLRenderTarget(4, 4, { minFilter: C.LinearFilter, magFilter: C.LinearFilter, format: C.RGBAFormat, type: flot ? C.HalfFloatType : C.UnsignedByteType, depthBuffer: !!prof, stencilBuffer: false });
      if (prof === 2) { t.depthTexture = new C.DepthTexture(4, 4); t.depthTexture.type = C.UnsignedIntType; t.depthTexture.minFilter = t.depthTexture.magFilter = C.NearestFilter; } return t; };
    const quad = new C.Mesh(new C.PlaneGeometry(2, 2), null), esc = new C.Scene(), camQ = new C.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; esc.add(quad);
    const comun = () => ({ tProf: { value: null }, uNF: { value: new C.Vector2(0.4, 9000) }, uInvP: { value: new C.Matrix4() }, uCamW: { value: new C.Matrix4() } });
    const t3 = ruido3D();
    const mNub = new C.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: Object.assign(comun(), UC(), { uT: U.uT, uFuego: U.uFuego, tF: { value: t3.forma }, tD: { value: t3.fino }, uCam: { value: new V3() }, uPasos: { value: 14 }, uRes: { value: new C.Vector2(1, 1) } }),
      vertexShader: VQ, fragmentShader: 'precision highp sampler3D; varying vec2 vUv; uniform sampler3D tF,tD; uniform vec3 uCam; uniform float uT,uPasos; uniform vec4 uFuego; uniform vec2 uRes;' + PROF + RUIDO + CIELO + `
float dens(vec3 p,float capa,bool fino){
  float y0=capa<.5?24.:420., y1=capa<.5?118.:620., hh=(p.y-y0)/(y1-y0);
  float perfil=smoothstep(0.,.2,hh)*smoothstep(1.,.5,hh);
  vec3 q=p*(capa<.5?.0026:.0012)+vec3(uT*.004,0.,uT*.002);
  float cob=capa<.5? .47+smoothstep(50.,300.,abs(p.x+205.-sin(p.z*.0042+.6)*46.))*.5 : .58; // la capa baja se pega al río, dentro del valle
  float d=(texture(tF,q).r-cob)*perfil; if(d<=0.) return 0.;
  if(fino) d-=texture(tD,p*.019+vec3(0.,uT*.008,0.)).r*.10*(1.-min(d*3.,1.)); // la textura fina come los bordes
  return max(d,0.)*(capa<.5?1.1:3.2); }
void marcha(float capa,vec3 ro,vec3 rd,float tmax,float jit,inout vec3 L,inout float T){
  float y0=capa<.5?24.:420., y1=capa<.5?118.:620.;
  float ta=(y0-ro.y)/rd.y, tb=(y1-ro.y)/rd.y; float t0=max(min(ta,tb),0.), t1=min(max(ta,tb),tmax);
  if(abs(rd.y)<1e-4){ if(ro.y<y0||ro.y>y1) return; t0=0.; t1=tmax; }
  t1=min(t1,t0+1700.); if(t1<=t0||T<.03) return;
  float n=uPasos, dt=(t1-t0)/n, mu=dot(rd,uSol);
  float fase=mix(.6,1.5,pow(max(mu,0.),6.))+ .3*pow(max(-mu,0.),2.);
  vec3 amb=cielo(vec3(0.,1.,0.))*.75+vec3(.10,.10,.11);
  for(float i=0.;i<n;i++){ vec3 p=ro+rd*(t0+dt*(i+jit)); float d=dens(p,capa,true);
    if(d>0.){ float s=0., pl=capa<.5?16.:30.; for(int k=1;k<=3;k++) s+=dens(p+uSol*pl*float(k),capa,false); // varios pasos hacia el sol: lado claro y lado oscuro
      float luz=exp(-s*pl*.045)*(1.-exp(-d*8.-.25)*.55);
      vec3 c=SOLCOL*1.5*luz*fase+amb*(.5+.4*luz);
      vec3 lf=uFuego.xyz-p; c+=vec3(1.,.5,.18)*uFuego.w*.9/(1.+dot(lf,lf)*.0005);
      float a=1.-exp(-d*dt*.035); L+=T*a*c; T*=1.-a; if(T<.03) break; } } }
void main(){ float k; vec3 rd=rayo(vUv,k); float z=texture2D(tProf,vUv).x; float tmax=z>=.99999? 1e5 : viewZ(vUv)*k;
  vec3 L=vec3(0.); float T=1.; float jit=h21(vUv*uRes+fract(uT)*7.);
  if(uCam.y<270.){ marcha(0.,uCam,rd,tmax,jit,L,T); marcha(1.,uCam,rd,tmax,jit,L,T); } else { marcha(1.,uCam,rd,tmax,jit,L,T); marcha(0.,uCam,rd,tmax,jit,L,T); }
  gl_FragColor=vec4(L,T);` + FIN + '}' });
    const mBri = new C.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, uPx: { value: new C.Vector2() } }, vertexShader: VQ,
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; void main(){ vec3 c=vec3(0.); for(int j=0;j<2;j++) for(int i=0;i<2;i++) c+=max(texture2D(t,vUv+(vec2(float(i),float(j))-.5)*uPx*2.).rgb-1.05,0.); gl_FragColor=vec4(c*.25,1.); }' });
    const mBlur = new C.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, uD: { value: new C.Vector2() } }, vertexShader: VQ,
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 uD; void main(){ vec3 c=texture2D(t,vUv).rgb*.227; c+=(texture2D(t,vUv+uD*1.38).rgb+texture2D(t,vUv-uD*1.38).rgb)*.316; c+=(texture2D(t,vUv+uD*3.23).rgb+texture2D(t,vUv-uD*3.23).rgb)*.070; gl_FragColor=vec4(c,1.); }' });
    const mFin = new C.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: Object.assign(comun(), UC(), { uBruma: { value: new C.Vector2(0.00038, 0.93) }, uT: U.uT, tEsc: { value: null }, tNub: { value: null }, tBloom: { value: null }, uVel: { value: 0 }, uCentro: { value: new C.Vector2(0.5, 0.5) }, uRes: { value: new C.Vector2(1, 1) }, uNubes: { value: 1 }, uBloom: { value: 1 } }),
      vertexShader: VQ, fragmentShader: 'varying vec2 vUv; uniform sampler2D tEsc,tNub,tBloom; uniform float uVel,uT,uNubes,uBloom; uniform vec2 uCentro,uRes,uBruma;' + PROF + RUIDO + CIELO + `
void main(){ vec2 uv=vUv; float z=texture2D(tProf,uv).x, vz=viewZ(uv); float asp=uRes.x/uRes.y;
  // desenfoque de movimiento desde el punto de fuga: fuerte en los bordes, nada en el centro ni sobre el caza (lo cercano queda nítido)
  vec2 dir=uv-uCentro; float r=length(dir*vec2(asp,1.));
  float f=uVel*smoothstep(.16,.95,r)*smoothstep(45.,120.,vz);
  vec3 c0=texture2D(tEsc,uv).rgb, c=c0;
  if(f>.002){ for(int i=1;i<6;i++){ vec2 u=uv-dir*f*.042*(float(i)+h21(uv*uRes)-.5)/5.; c+= viewZ(u)<60.? c0 : texture2D(tEsc,u).rgb; } c/=6.; }
  // perspectiva aérea: lo lejano pierde contraste y se tiñe con el color del cielo en esa dirección
  if(z<.99999&&uBruma.y>0.){ float k; vec3 rd=rayo(uv,k); float d=vz*k; float t=1.-exp(-d*uBruma.x);
    vec3 bruma=cielo(normalize(vec3(rd.x,.05,rd.z)))*.82; c=mix(c,bruma,t*uBruma.y); }
  if(uNubes>.5){ vec2 px=1.5/uRes; vec4 n=(texture2D(tNub,uv+px)+texture2D(tNub,uv-px)+texture2D(tNub,uv+vec2(px.x,-px.y))+texture2D(tNub,uv+vec2(-px.x,px.y)))*.25; c=c*n.a+n.rgb; }
  if(uBloom>.5) c+=texture2D(tBloom,uv).rgb*1.1;
  c=min(c,vec3(1.))+ (1.-exp(-max(c-1.,0.)))*.35; // lo que pasa de 1 (llamas) satura suave
  // etalonaje: sombras azules, luces cálidas, algo de contraste
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(c*vec3(.90,.98,1.12),c*vec3(1.09,1.,.89),smoothstep(.12,.7,l));
  c=mix(c,c*c*(3.-2.*c),.22);
  vec2 q=uv-.5; c*=1.-dot(q,q)*.55; // viñeta suave
  c+=(h21(uv*uRes+fract(uT)*91.)-.5)*.028; // grano
  gl_FragColor=vec4(max(c,0.),1.);
  #include <encodings_fragment>
}` });
    return post = { ok: true, flot, quad, esc, camQ, A: rt(2), N: rt(0), B1: rt(0), B2: rt(0), R: rt(1), mNub, mBri, mBlur, mFin, w: 0, h: 0, camR: new C.PerspectiveCamera(), cal: '' };
  }
  const _m = new C.Matrix4(), _v = new V3(), _v2 = new V3(), _q = new C.Vector4(), _pl = new C.Plane(), _cp = new C.Vector4(), _sz = new C.Vector2();
  const OPC = { nubes: true, reflejo: true, bloom: true, blur: true, baja: false }; // interruptores: sirven para medir qué cuesta cada cosa
  function reflejo(renderer, scn, cam) { // dibuja la escena con la cámara reflejada bajo el agua (plano y = AGUA)
    const Pp = post, v = Pp.camR, n = _v2.set(0, 1, 0);
    const AG = E.aguaY; cam.getWorldPosition(_v); _v.y = 2 * AG - _v.y; v.position.copy(_v);
    _m.extractRotation(cam.matrixWorld); const la = new V3(0, 0, -1).applyMatrix4(_m).add(cam.getWorldPosition(new V3())); la.y = 2 * AG - la.y;
    v.up.set(0, 1, 0).applyMatrix4(_m).reflect(n); v.lookAt(la); v.near = cam.near; v.far = cam.far; v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert(); v.projectionMatrix.copy(cam.projectionMatrix);
    E.rio.material.uniforms.uTexM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // plano de recorte oblicuo: nada de lo que queda bajo el agua entra en el reflejo
    _pl.setFromNormalAndCoplanarPoint(n, _v.set(0, AG + 0.05, 0)); _pl.applyMatrix4(v.matrixWorldInverse); _cp.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
    const pm = v.projectionMatrix.elements; _q.x = (Math.sign(_cp.x) + pm[8]) / pm[0]; _q.y = (Math.sign(_cp.y) + pm[9]) / pm[5]; _q.z = -1; _q.w = (1 + pm[10]) / pm[14];
    _cp.multiplyScalar(2 / _cp.dot(_q)); pm[2] = _cp.x; pm[6] = _cp.y; pm[10] = _cp.z + 1; pm[14] = _cp.w;
    const sa = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; E.rio.visible = false; E.part.visible = false; if (OPC.baja && E.ocultaPinos) E.ocultaPinos(true);
    renderer.setRenderTarget(Pp.R); renderer.clear(); renderer.render(scn, v);
    renderer.shadowMap.autoUpdate = sa; E.rio.visible = true; E.part.visible = true; if (OPC.baja && E.ocultaPinos) E.ocultaPinos(false);
  }
  function render(renderer, scn, cam, dt, vel) {
    const Pp = creaPost(renderer); U.uT.value += dt; if (E) { E.cielo.position.copy(cam.position); avanza(dt, cam); }
    if (!Pp.ok || !E) { renderer.setRenderTarget(null); renderer.render(scn, cam); return; }
    renderer.getDrawingBufferSize(_sz); const w = _sz.x, h = _sz.y, cal = OPC.baja ? 'b' : 'a';
    if (w !== Pp.w || h !== Pp.h || cal !== Pp.cal) { Pp.w = w; Pp.h = h; Pp.cal = cal; const k = OPC.baja ? 3 : 2; // nubes y reflejo a media resolución (a un tercio en modo rendimiento)
      Pp.A.setSize(w, h); Pp.N.setSize(Math.ceil(w / k), Math.ceil(h / k)); Pp.R.setSize(Math.ceil(w / k), Math.ceil(h / k)); Pp.B1.setSize(Math.ceil(w / 4), Math.ceil(h / 4)); Pp.B2.setSize(Math.ceil(w / 4), Math.ceil(h / 4)); }
    if (E.rio) { const rm = E.rio.material.uniforms, A = E.zona; // el reflejo solo se dibuja con el agua cerca; en tierra, además, solo con gráficos altos
      let veRio = OPC.reflejo && cam.position.y < 700;
      if (A && veRio) { const dx = Math.min(A.x1, Math.max(A.x0, cam.position.x)) - cam.position.x, dz = Math.min(A.z1, Math.max(A.z0, cam.position.z)) - cam.position.z, d = Math.hypot(dx, dz); cam.getWorldDirection(_v); // a pie: agua a menos de 150 m y delante de la cámara
        veRio = !OPC.baja && cam.position.y > E.aguaY + 0.3 && d < 150 && (d < 4 || (dx * _v.x + dz * _v.z) / d > 0.25); }
      if (veRio) { reflejo(renderer, scn, cam); rm.tRefl.value = Pp.R.texture; rm.uRefl.value = 1; } else rm.uRefl.value = 0; }
    renderer.setRenderTarget(Pp.A); renderer.clear(); renderer.render(scn, cam);
    const pasa = (mat, dest) => { Pp.quad.material = mat; renderer.setRenderTarget(dest); renderer.render(Pp.esc, Pp.camQ); };
    const pone = u => { u.tProf.value = Pp.A.depthTexture; u.uNF.value.set(cam.near, cam.far); u.uInvP.value.copy(cam.projectionMatrixInverse); u.uCamW.value.copy(cam.matrixWorld); };
    const nub = OPC.nubes && E.nubes;
    if (nub) { const u = Pp.mNub.uniforms; pone(u); u.uCam.value.copy(cam.position); u.uPasos.value = OPC.baja ? 9 : 14; u.uRes.value.set(Pp.N.width, Pp.N.height); pasa(Pp.mNub, Pp.N); }
    const bl = OPC.bloom && Pp.flot && !(OPC.baja && !E.nubes);
    if (bl) { Pp.mBri.uniforms.t.value = Pp.A.texture; Pp.mBri.uniforms.uPx.value.set(1 / w, 1 / h); pasa(Pp.mBri, Pp.B1);
      Pp.mBlur.uniforms.t.value = Pp.B1.texture; Pp.mBlur.uniforms.uD.value.set(4 / w, 0); pasa(Pp.mBlur, Pp.B2); Pp.mBlur.uniforms.t.value = Pp.B2.texture; Pp.mBlur.uniforms.uD.value.set(0, 4 / h); pasa(Pp.mBlur, Pp.B1); }
    const u = Pp.mFin.uniforms; pone(u); u.tEsc.value = Pp.A.texture; u.tNub.value = Pp.N.texture; u.tBloom.value = Pp.B1.texture; u.uNubes.value = nub ? 1 : 0; u.uBruma.value.copy(E.bruma); u.uBloom.value = bl ? 1 : 0; u.uRes.value.set(w, h);
    u.uVel.value = OPC.blur ? Math.min(1, Math.max(0, vel || 0)) : 0; if (E.fuga) u.uCentro.value.copy(E.fuga);
    pasa(Pp.mFin, null);
  }

  // ---------- partículas en GPU: humo, fuego, chispas y pedazos; la posición se calcula en el shader ----------
  const NP = 6000;
  function particulas(scn) {
    const g = new C.BufferGeometry(), pos = new Float32Array(NP * 3), vel = new Float32Array(NP * 3), dat = new Float32Array(NP * 4), col = new Float32Array(NP * 4);
    for (let i = 0; i < NP; i++) dat[i * 4] = -1e4, dat[i * 4 + 1] = 1;
    g.setAttribute('position', new C.BufferAttribute(pos, 3)); g.setAttribute('aVel', new C.BufferAttribute(vel, 3)); g.setAttribute('aDat', new C.BufferAttribute(dat, 4)); g.setAttribute('aCol', new C.BufferAttribute(col, 4));
    const mat = new C.ShaderMaterial({ uniforms: { uT: U.uT, uEsc: { value: 600 } }, transparent: true, depthWrite: false, toneMapped: false, blending: C.CustomBlending, blendSrc: C.OneFactor, blendDst: C.OneMinusSrcAlphaFactor, blendSrcAlpha: C.OneFactor, blendDstAlpha: C.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 aVel; attribute vec4 aDat,aCol; uniform float uT,uEsc; varying vec4 vC; varying float vE,vTipo,vGiro;
void main(){ float t=uT-aDat.x, e=t/aDat.y; vE=e; vTipo=aDat.w; vC=aCol;
  if(e<0.||e>=1.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; return; }
  vec3 p=position; float tam=aDat.z;
  if(aDat.w<1.5||aDat.w>3.5){ p+=aVel*(1.-exp(-1.4*t))/1.4; tam*=1.+aCol.a*e; } // humo y fuego: se frenan y crecen
  else { p+=aVel*t; p.y-=4.9*t*t; if(aDat.w<2.5) tam*=1.-e*.7; } // chispas y pedazos: caen con la gravedad
  vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(tam*uEsc/max(-mv.z,.1),0.,300.);
  vGiro=t*(3.+fract(aDat.x*7.31)*9.); }`,
      fragmentShader: 'varying vec4 vC; varying float vE,vTipo,vGiro;' + RUIDO + `
void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); vec4 o;
  if(vTipo<.5){ if(r>1.) discard; float n=vn(q*2.2+vC.rg*31.+vE); float a=(1.-r)*(1.-r)*(.5+.5*n)*smoothstep(0.,.06,vE)*(1.-vE)*.7;
    o=vec4(vC.rgb*(.6-.4*q.y)*vec3(1.05,.95,.85)*a,a); } // humo que crece y se deshace
  else if(vTipo<1.5){ if(r>1.) discard; float n=vn(q*2.6+vC.rg*17.-vE*2.), fo=(1.-r)*(.55+.45*n);
    vec3 c=vE<.22? mix(vec3(7.,5.5,2.4),vec3(4.5,1.7,.3),vE/.22) : mix(vec3(4.5,1.7,.3),vec3(.06,.05,.05),smoothstep(.22,.6,vE)); // amarillo → naranja → humo oscuro
    float hu=smoothstep(.25,.6,vE), a=fo*fo*(1.-vE*vE); o=vec4(c*a*mix(1.,.8,hu),a*hu*.85); }
  else if(vTipo>3.5){ float fo=max(0.,1.-r); o=vec4(vC.rgb*2.6*fo*fo*(1.-vE),0.); } // destello de color: fogonazos
  else if(vTipo<2.5){ float fo=max(0.,1.-r); o=vec4(vec3(6.,3.,.9)*fo*fo*(1.-vE),0.); } // chispas
  else { float cg=cos(vGiro),sg=sin(vGiro); vec2 u=vec2(q.x*cg-q.y*sg,q.x*sg+q.y*cg); if(abs(u.x)>.62||abs(u.y)>.3*abs(cos(vGiro*.7))+.08) discard;
    float a=1.-smoothstep(.8,1.,vE); o=vec4(vC.rgb*(.6+.5*u.y)*a,a); } // pedazos que giran
  gl_FragColor=o; }` });
    const pts = new C.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 6; scn.add(pts); pts.userData.i = 0; return pts;
  }
  function emite(x, y, z, vx, vy, vz, vida, tam, tipo, r, g, b, crece) {
    if (!E) return; const pt = E.part, a = pt.geometry.attributes, i = pt.userData.i; pt.userData.i = (i + 1) % NP; pt.userData.sucio = true;
    a.position.array.set([x, y, z], i * 3); a.aVel.array.set([vx, vy, vz], i * 3); a.aDat.array.set([U.uT.value, vida, tam, tipo], i * 4); a.aCol.array.set([r, g, b, crece || 0], i * 4);
  }
  const _c = new C.Color(), rnd = (a, b) => a + Math.random() * (b - a);
  // sustituye a los «sprites» del resto del juego: mismo aspecto de llamada, pero va al búfer de la GPU
  function particula(pos, color, tam, vida, crece, vy, aditivo) { _c.set(color).convertSRGBToLinear(); const dest = aditivo && vida < 0.45; emite(pos.x, pos.y, pos.z, dest ? 0 : rnd(-0.4, 0.4), (vy || 0) + (dest ? 0 : rnd(0, 0.4)), dest ? 0 : rnd(-0.4, 0.4), vida * (dest ? 1 : aditivo ? 1.6 : 1.5), tam, dest ? 4 : aditivo ? 1 : 0, _c.r, _c.g, _c.b, crece || 1); }
  function estela(p, n) { for (let i = 0; i < (n || 1); i++) emite(p.x + rnd(-0.3, 0.3), p.y + rnd(-0.3, 0.3), p.z + rnd(-0.3, 0.3), rnd(-0.8, 0.8), rnd(0.1, 1), rnd(-0.8, 0.8), rnd(2.2, 3.6), rnd(1.6, 2.4), 0, 0.82, 0.8, 0.76, 3.4); }
  function explota(p, r) { // bola de fuego, chispas con gravedad, pedazos que giran y humo; además ilumina nubes, agua y caza
    if (!E) return; const k = OPC.baja ? 0.5 : 1;
    for (let i = 0; i < 16 * k; i++) { const a = rnd(0, 6.28), e = rnd(-0.3, 1.2), v = rnd(2, 9) * r * 0.35; emite(p.x, p.y + 0.5, p.z, Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + r * 0.5, Math.sin(a) * Math.cos(e) * v, rnd(1.4, 2.6), r * rnd(1.2, 2.2), 1, Math.random(), Math.random(), 0, 1.8); }
    for (let i = 0; i < 46 * k; i++) { const a = rnd(0, 6.28), e = rnd(0.05, 1.4), v = rnd(8, 34); emite(p.x, p.y + 0.5, p.z, Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v, rnd(0.9, 2.2), rnd(0.25, 0.55), 2, 0, 0, 0, 0); }
    for (let i = 0; i < 18 * k; i++) { const a = rnd(0, 6.28), e = rnd(0.2, 1.3), v = rnd(7, 22), g = rnd(0.05, 0.2); emite(p.x, p.y + 0.5, p.z, Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v, rnd(1.6, 3), rnd(0.5, 1.3), 3, g, g * 0.9, g * 0.8, 0); }
    for (let i = 0; i < 10 * k; i++) emite(p.x + rnd(-r, r) * 0.4, p.y + rnd(0, r) * 0.5, p.z + rnd(-r, r) * 0.4, rnd(-2, 2), rnd(2, 6), rnd(-2, 2), rnd(3.5, 6.5), r * rnd(1.2, 2), 0, 0.09, 0.08, 0.075, 2.6);
    if (r * 9 > E.fuego.w) E.fuego.set(p.x, p.y + 2, p.z, r * 9);
  }

  // ---------- caza: fuselaje torneado, dos alas, dos derivas inclinadas y dos toberas con postcombustión ----------
  function matCaza(col, osc) {
    const m = new C.MeshStandardMaterial({ color: new C.Color(col).convertSRGBToLinear(), metalness: 0.32, roughness: 0.46 });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPO=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPO; float gL,gR,gH;' + RUIDO)
        .replace('#include <color_fragment>', `#include <color_fragment>
  { vec3 q=vPO; float lz=abs(fract(q.z*.62)-.5), lx=abs(fract(q.x*.9+.5)-.5);
    gL=1.-min(smoothstep(0.,.02,lz),smoothstep(0.,.026,lx)); // líneas de panel
    float rem=smoothstep(.022,.008,abs(lz-.07))*smoothstep(.3,.18,abs(fract(q.x*7.)-.5))+smoothstep(.026,.01,abs(lx-.08))*smoothstep(.3,.18,abs(fract(q.z*6.)-.5)); // remaches
    gR=smoothstep(.80,.96,vn(vec2(q.x*46.+q.y*19.,q.z*1.1))); // rayones finos, a lo largo
    gH=smoothstep(3.4,6.2,q.z)*(.5+.5*vn(q.xz*3.+q.y*5.)); // hollín hacia las toberas
    diffuseColor.rgb*=(1.-gL*.5)*(1.-rem*.35)*(.9+.2*vn(q.xz*1.7)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.45+.03,gR*.4); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025),gH*.85); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+gL*.3-gR*.22+gH*.4,.08,1.);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=clamp(metalnessFactor+gR*.45-gH*.3,0.,1.);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.16,.22,.32)*pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),3.)*(1.-gH);'); // algo de cielo reflejado al rasante
    };
    if (osc) m.color.multiplyScalar(0.72);
    return m;
  }
  function caza(col) {
    const g = new C.Group(), M = matCaza(col), M2 = matCaza(col, true), osc = new C.MeshStandardMaterial({ color: 0x0b0c0d, metalness: 0.5, roughness: 0.55, side: C.DoubleSide }), blanco = new C.MeshLambertMaterial({ color: new C.Color(0xdadcd8).convertSRGBToLinear() });
    const pon = (geo, mat, x, y, z, rx, ry, rz, sx, sy, sz) => { const o = new C.Object3D(); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); o.scale.set(sx || 1, sy || 1, sz || 1); o.updateMatrix(); geo.applyMatrix4(o.matrix); const m = new C.Mesh(geo, mat); m.castShadow = true; g.add(m); return m; };
    const placa = (pts, grosor) => { const sh = new C.Shape(); pts.forEach((q, k) => k ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1])); return new C.ExtrudeGeometry(sh, { depth: grosor, bevelEnabled: true, bevelThickness: grosor * 0.5, bevelSize: grosor * 1.1, bevelSegments: 2 }).translate(0, 0, -grosor / 2); };
    // fuselaje: perfil torneado, aplastado, con lomo y morro afilado
    const perfil = [[0.001, -8.6], [0.1, -8.3], [0.3, -7.2], [0.52, -5.8], [0.72, -4.2], [0.86, -2.2], [0.92, 0.4], [0.92, 3.6], [0.84, 5.3], [0.72, 6.3]].map(q => new C.Vector2(q[0], q[1]));
    pon(new C.LatheGeometry(perfil, 20).rotateX(Math.PI / 2), M, 0, 0, 0, 0, 0, 0, 1.08, 0.84, 1);
    pon(new C.SphereGeometry(0.5, 12, 8), M, 0, 0.5, 0.6, 0, 0, 0, 0.8, 0.62, 7.4);
    const cab = new C.Mesh(new C.SphereGeometry(0.52, 16, 10), new C.MeshPhongMaterial({ color: new C.Color(0x8fb6c8).convertSRGBToLinear(), shininess: 180, specular: 0xffffff, transparent: true, opacity: 0.55 })); cab.scale.set(0.84, 0.82, 2.7); cab.position.set(0, 0.55, -4.3); g.add(cab);
    pon(new C.TorusGeometry(0.43, 0.035, 6, 14, Math.PI), osc, 0, 0.55, -3.7);
    for (const l of [-1, 1]) {
      const X = p => p.map(q => [q[0] * l, q[1]]);
      pon(placa(X([[0.7, -5.6], [1.55, -1.9], [0.7, -1.0]]), 0.07).rotateX(Math.PI / 2), M, 0, 0.1, 0); // extensión de raíz
      pon(placa(X([[0.95, -2.0], [5.9, 1.05], [5.9, 2.35], [0.95, 3.3]]), 0.12).rotateX(Math.PI / 2), M, 0, 0.08, 0, 0, 0, l * -0.035); // ala
      pon(placa(X([[1.2, 3.32], [5.6, 2.42], [5.6, 2.85], [1.2, 3.85]]), 0.05).rotateX(Math.PI / 2), M2, 0, 0.04, 0, 0, 0, l * -0.035); // flap y alerón
      pon(placa(X([[0.85, 4.5], [3.35, 5.95], [3.35, 6.95], [0.85, 6.8]]), 0.07).rotateX(Math.PI / 2), M, 0, -0.05, 0, 0, 0, l * 0.07); // estabilizador
      pon(placa([[2.3, 0], [4.5, 3.0], [5.35, 3.0], [5.7, 0]], 0.09).rotateY(-Math.PI / 2), M, l * 0.78, 0.5, 0, 0, 0, l * -0.34); // deriva inclinada hacia fuera
      pon(new C.BoxGeometry(0.82, 0.78, 4.4), M, l * 1.08, -0.3, -0.5); // toma de aire lateral
      pon(new C.BoxGeometry(0.7, 0.64, 0.06), osc, l * 1.08, -0.3, -2.73);
      pon(new C.CylinderGeometry(0.085, 0.085, 2.7, 8).rotateX(Math.PI / 2), M2, l * 5.95, 0.02, 1.7); // raíl de punta
      pon(new C.CylinderGeometry(0.5, 0.4, 1.3, 16, 1, true).rotateX(Math.PI / 2), osc, l * 0.5, 0, 6.75); // tobera
      for (let k = 0; k < 4; k++) { const mi = new C.Mesh(new C.CylinderGeometry(0.07, 0.07, 2.4, 6).rotateX(Math.PI / 2), blanco); mi.name = 'cohete'; mi.position.set(l * (1.9 + k * 1.0), -0.28, 0.9 + k * 0.5); g.add(mi); const al = new C.Mesh(new C.BoxGeometry(0.36, 0.02, 0.3), osc); al.position.z = 1; mi.add(al); const al2 = al.clone(); al2.rotation.z = Math.PI / 2; mi.add(al2); }
    }
    // postcombustión: dos llamas en HDR con rombos de choque que laten
    const mLl = new C.ShaderMaterial({ uniforms: { uT: U.uT, uGas: { value: 0.15 } }, transparent: true, depthWrite: false, blending: C.AdditiveBlending, toneMapped: false, side: C.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying vec3 vNv; varying vec3 vVp; void main(){ vUv=uv; vNv=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vVp=-mv.xyz; gl_Position=projectionMatrix*mv; }',
      fragmentShader: `varying vec2 vUv; varying vec3 vNv; varying vec3 vVp; uniform float uT,uGas;
void main(){ float s=vUv.y, lat=.82+.18*sin(uT*41.+s*8.);
  float romb=pow(abs(sin(s*17.-uT*3.)),5.)*(1.-s)*(.65+.35*sin(uT*23.)); // rombos de choque
  float nuc=pow(1.-s,1.7);
  vec3 c=mix(vec3(1.,.42,.10),vec3(.62,.72,1.),nuc*.7);
  float borde=pow(abs(dot(normalize(vNv),normalize(vVp))),1.3);
  float I=(nuc*2.6+romb*4.2)*uGas*lat*borde*smoothstep(1.,.85,s);
  gl_FragColor=vec4(c*I+vec3(1.,.9,.7)*romb*uGas*borde*1.6,1.); }` });
    const llamas = [];
    for (const l of [-1, 1]) { const f = new C.Mesh(new C.ConeGeometry(0.36, 6.4, 14, 10, true).rotateX(Math.PI / 2), mLl); f.position.set(l * 0.5, 0, 7.4 + 3.2); f.renderOrder = 5; g.add(f); llamas.push(f);
      const nuc = new C.Mesh(new C.CircleGeometry(0.34, 12), new C.MeshBasicMaterial({ color: new C.Color(3, 2.2, 1.2), toneMapped: false })); nuc.position.set(l * 0.5, 0, 6.9); g.add(nuc); llamas.push(nuc); }
    // tren de aterrizaje
    const tren = new C.Group(), pata = (x, z, h) => { const p = new C.Mesh(new C.CylinderGeometry(0.07, 0.07, h, 6), osc); p.position.set(x, -0.6 - h / 2, z); tren.add(p); const r = new C.Mesh(new C.CylinderGeometry(0.3, 0.3, 0.2, 12).rotateZ(Math.PI / 2), osc); r.position.set(x, -0.6 - h, z); tren.add(r); };
    pata(0, -5.2, 1.0); pata(-1.3, 1.2, 1.0); pata(1.3, 1.2, 1.0); g.add(tren);
    // estelas de vapor en las puntas de las alas
    const NV = 22, vg = new C.BufferGeometry(); vg.setAttribute('position', new C.BufferAttribute(new Float32Array(NV * 2 * 2 * 3), 3)); vg.setAttribute('aA', new C.BufferAttribute(new Float32Array(NV * 2 * 2), 1));
    const vi = []; for (const o of [0, NV * 2]) for (let i = 0; i < NV - 1; i++) { const a = o + i * 2; vi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } vg.setIndex(vi);
    const vapor = new C.Mesh(vg, new C.ShaderMaterial({ transparent: true, depthWrite: false, side: C.DoubleSide, toneMapped: false, vertexShader: 'attribute float aA; varying float vA; void main(){ vA=aA; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(vec3(.95,.97,1.)*vA,vA); }', blending: C.CustomBlending, blendSrc: C.OneFactor, blendDst: C.OneMinusSrcAlphaFactor })); vapor.frustumCulled = false; vapor.renderOrder = 4;
    g.userData = { tren, llamas, mLl, vapor, NV, pts: [[], []], sierra: true };
    return g;
  }
  const _a = new V3(), _b = new V3(), _r = new V3();
  function actualizaCaza(g, scn, dt, gas, alabeo, cam) {
    const ud = g.userData; if (!ud.sierra) return;
    ud.mLl.uniforms.uGas.value += (gas - ud.mLl.uniforms.uGas.value) * Math.min(1, dt * 3); const k = ud.mLl.uniforms.uGas.value;
    ud.llamas[0].scale.set(1, 1, 0.25 + 0.75 * Math.min(1, k)); ud.llamas[2].scale.copy(ud.llamas[0].scale); ud.llamas[0].position.z = ud.llamas[2].position.z = 7.4 + 3.2 * ud.llamas[0].scale.z;
    if (!ud.vapor.parent) scn.add(ud.vapor);
    // el vapor aparece cuando el caza se inclina y se deshace en medio segundo
    const fuerza = Math.min(1, Math.max(0, (Math.abs(alabeo) - 0.28) * 2.4)), P = ud.vapor.geometry.attributes.position, A = ud.vapor.geometry.attributes.aA; g.updateMatrixWorld();
    cam.getWorldPosition(_r);
    for (let s = 0; s < 2; s++) { const L = ud.pts[s]; _a.set(s ? 5.95 : -5.95, 0.05, 2.9).applyMatrix4(g.matrixWorld); L.unshift({ p: _a.clone(), t: 0, f: fuerza }); if (L.length > ud.NV) L.pop();
      for (let i = 0; i < ud.NV; i++) { const q = L[Math.min(i, L.length - 1)]; if (i < L.length && i) q.t += dt; const o = (s * ud.NV + i) * 2;
        _b.copy(q.p).sub(_r).cross(_a.set(0, 1, 0)).normalize().multiplyScalar(0.12 + q.t * 0.9); // cinta de cara a la cámara, que se ensancha
        P.setXYZ(o, q.p.x - _b.x, q.p.y - 0.1 - _b.y * 0.2, q.p.z - _b.z); P.setXYZ(o + 1, q.p.x + _b.x, q.p.y + 0.1, q.p.z + _b.z);
        const a = i < L.length ? q.f * Math.max(0, 1 - q.t / 0.5) * 0.55 : 0; A.setX(o, a); A.setX(o + 1, a); } }
    P.needsUpdate = true; A.needsUpdate = true;
  }

  // ---------- montaje de la misión ----------
  function prepara(m) { on = !!m.sierra; E = null; if (on) genera(m.seed); else HM = null; }
  function viste(scn, m, refs, baja) {
    OPC.baja = !!baja;
    const mat = matTerreno(); refs.terr.material = mat;
    { const g = refs.terr.geometry, p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { const l = luz(p.getX(i), p.getZ(i)); c.setXYZ(i, l, l, l); } c.needsUpdate = true; }
    losas(scn, mat);
    const cielo = boveda(); scn.add(cielo);
    const nPinos = pinos(scn, m, baja ? 2000 : 3800) + pinos(scn, m, baja ? 1400 : 2600, true);
    const r = rio(scn), part = particulas(scn);
    U.uSol.value.copy(SOL); U.uZen.value.set(0.10, 0.26, 0.62); U.uHor.value.set(0.56, 0.69, 0.84); U.uCal.value.set(1, 0.58, 0.28); U.uSolCol.value.set(1, 0.74, 0.48);
    refs.sun.color.setRGB(1.0, 0.74, 0.48); refs.sun.intensity = 2.6; refs.solDir.copy(SOL); refs.hemi.color.setRGB(0.42, 0.58, 0.9); refs.hemi.groundColor.setRGB(0.2, 0.18, 0.12); refs.hemi.intensity = 0.75;
    E = { nubes: true, bruma: new C.Vector2(0.00038, 0.93), aguaY: AGUA, cielo, rio: r, part, fuego: U.uFuego.value, flare: refs.flare, nPinos, fuga: new C.Vector2(0.5, 0.5), ocultaPinos: v => scn.children.forEach(o => { if (o.userData.pino) o.visible = !v; }) };
    E.fuego.set(0, 0, 0, 0);
    return E;
  }
  // misiones de tierra: el mismo cielo, las mismas partículas, la misma bruma y el mismo etalonaje, sin nubes volumétricas
  function tierra(scn, m, refs, o, baja) {
    OPC.baja = !!baja; const lin = h => new C.Color(h).convertSRGBToLinear(), z = lin(o.top), h = lin(o.cielo);
    U.uSol.value.copy(refs.solDir); U.uZen.value.set(z.r, z.g, z.b); U.uHor.value.set(h.r, h.g, h.b);
    if (o.noche) U.uCal.value.set(h.r * 1.6, h.g * 1.6, h.b * 1.7); else if (o.siroco) U.uCal.value.set(h.r * 1.1, h.g * 1.05, h.b); else if (o.tarde) U.uCal.value.set(1, 0.5, 0.2); else U.uCal.value.set(1, 0.88, 0.66);
    U.uSolCol.value.set(refs.sun.color.r, refs.sun.color.g, refs.sun.color.b); if (o.noche) U.uSolCol.value.multiplyScalar(0.25);
    if (o.domo) scn.remove(o.domo);
    const cielo = boveda(); cielo.scale.setScalar(0.128); cielo.material.uniforms.uDisco.value = 0; scn.add(cielo);
    const part = particulas(scn); let r = null;
    if (o.agua) { r = mar(scn, o.agua, o.alto); scn.remove(o.agua.malla); }
    E = { nubes: false, bruma: new C.Vector2(o.noche || o.siroco ? 0 : m.mapa ? 0.0022 : 0.0016, o.noche || o.siroco ? 0 : 0.42), aguaY: o.agua ? o.agua.y : 0, zona: o.agua, cielo, rio: r, part, fuego: U.uFuego.value, flare: refs.flare, fuga: new C.Vector2(0.5, 0.5) };
    E.fuego.set(0, 0, 0, 0);
    return E;
  }
  // suelo de las misiones de tierra: material PBR con el color por vértice de siempre y, encima, detalle generado en el shader
  // (manchas a varias escalas, guijarros y relieve fino cerca de la cámara)
  function matSuelo(mapa, ciudad) {
    const mt = new C.MeshStandardMaterial({ vertexColors: true, map: mapa, roughness: 0.96, metalness: 0 });
    mt.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; float gHs,gPi;' + RUIDO)
        .replace('#include <color_fragment>', `#include <color_fragment>
  { float d=length(vWp-cameraPosition), ce=1.-smoothstep(22.,130.,d);
    float n1=fbm(vWp.xz*.06), n2=fbm(vWp.xz*.85), n3=vn(vWp.xz*7.);
    gPi=smoothstep(.60,.70,n2)*ce*${ciudad ? '0.' : '1.'}; // guijarros y piedra suelta
    diffuseColor.rgb*=(.84+.32*n1)*(1.+(n3-.5)*.16*ce);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.66,.64,.62),gPi*.65);
    gHs=((n2*.7+n3*.3)*${ciudad ? '.35' : '1.'}+gPi*.6)*ce; }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor-gPi*.22,.3,1.);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { vec3 dpx=dFdx(-vViewPosition), dpy=dFdy(-vViewPosition), r1=cross(dpy,normal), r2=cross(normal,dpx); float det=dot(dpx,r1);
    normal=normalize(abs(det)*normal-sign(det)*(dFdx(gHs)*r1+dFdy(gHs)*r2)*.05); }`);
    };
    return mt;
  }
  function avanza(dt, cam) {
    const pt = E.part; if (pt.userData.sucio) { const a = pt.geometry.attributes; a.position.needsUpdate = a.aVel.needsUpdate = a.aDat.needsUpdate = a.aCol.needsUpdate = true; pt.userData.sucio = false; }
    pt.material.uniforms.uEsc.value = (post && post.h ? post.h : 700) / (2 * Math.tan(cam.fov * Math.PI / 360));
    E.fuego.w *= Math.exp(-dt * 3.2); if (E.fuego.w < 0.02) E.fuego.w = 0;
    if (E.fuego.w > 0.05) { if (!E.fMio) { E.fMio = true; E.fCol = E.flare.color.clone(); E.fDist = E.flare.distance; } E.flare.position.set(E.fuego.x, E.fuego.y, E.fuego.z); E.flare.color.setRGB(1, 0.5, 0.2); E.flare.intensity = E.fuego.w * (E.nubes ? 0.6 : 0.22); E.flare.distance = E.nubes ? 700 : 90; }
    else if (E.fMio) { E.fMio = false; E.flare.intensity = 0; E.flare.color.copy(E.fCol); E.flare.distance = E.fDist; } // el fogonazo alumbra un instante y devuelve la luz a quien la usaba (bengalas)
  }
  return { get on() { return on; }, get estado() { return E; }, get post() { return post; }, OPC, AGUA, SOL, prepara, viste, tierra, matSuelo, alto, luz, rioX, matTerreno, render, particula, estela, explota, emite, caza, actualizaCaza };
})();
