const _0=256;function b0(){const a=new Uint8Array(262144),o=new Float32Array(256*256),K=new Float32Array(256*256),A=new Float32Array(256*256),P=Math.PI*2;let R=7;const U=()=>(R=Math.imul(R,1103515245)+12345&2147483647,R/2147483647),t=new Float32Array(256),y=new Float32Array(256),B=new Float32Array(256),V=new Float32Array(256);for(let i=0;i<30;i++){const u=2+15*Math.pow(i/29,1.3),S=-.5+(U()-.5)*2.6,p=Math.round(Math.cos(S)*u),W=Math.round(Math.sin(S)*u),F=Math.hypot(p,W);if(!F)continue;const M=U()*P,D=1/Math.pow(F,1.15);for(let h=0;h<256;h++){const c=h/256*P;t[h]=Math.sin(p*c+M),y[h]=Math.cos(p*c+M),B[h]=Math.sin(W*c),V[h]=Math.cos(W*c)}for(let h=0,c=0;h<256;h++)for(let n=0;n<256;n++,c++){const e=t[n]*V[h]+y[n]*B[h],l=y[n]*V[h]-t[n]*B[h],m=D*l*.16;o[c]+=D*e,K[c]+=m*p,A[c]+=m*W}}const r=9,Y=(i,u,S)=>{let p=Math.imul((i%r+r)%r,374761393)+Math.imul((u%r+r)%r,668265263)+S*144269|0;return p=Math.imul(p^p>>>13,1274126177),((p^p>>>16)>>>0)/4294967296},b=[];for(let i=0;i<r;i++)for(let u=0;u<r;u++)b.push([u+.12+.76*Y(u,i,1),i+.12+.76*Y(u,i,2)]);for(let i=0,u=0;i<256;i++)for(let S=0;S<256;S++,u++){const p=S/256*r,W=i/256*r,F=Math.floor(p),M=Math.floor(W);let D=9,h=9;for(let n=-1;n<=1;n++)for(let e=-1;e<=1;e++){const l=b[(M+n+r)%r*r+(F+e+r)%r],m=l[0]+(F+e<0?-r:F+e>=r?r:0)-p,f=l[1]+(M+n<0?-r:M+n>=r?r:0)-W,x=Math.sqrt(m*m+f*f);x<D?(h=D,D=x):x<h&&(h=x)}const c=n=>Math.max(0,Math.min(255,Math.round(n*255)));a[u*4]=c(.5+K[u]*.5),a[u*4+1]=c(.5+A[u]*.5),a[u*4+2]=c(.5+o[u]*.32),a[u*4+3]=c(Math.min(1,(h-D)*1.25))}return a}let a0=null;function N0(a){if(a0)return a0;const o=new a.Texture;return o.image={data:b0(),width:256,height:256},o.isDataTexture=!0,o.format=1023,o.type=1009,o.wrapS=o.wrapT=1e3,o.magFilter=1006,o.minFilter=1008,o.generateMipmaps=!0,o.anisotropy=4,o.flipY=!1,o.needsUpdate=!0,a0=o}const F0={tWav:{value:null},tWSky:{value:null},tWRef:{value:null},uWK:{value:{x:0,y:0,z:0,w:0,set(a,o,K,A){return this.x=a,this.y=o,this.z=K,this.w=A,this}}}},c0=`
  uniform sampler2D tWav, tWSky, tWRef; uniform highp vec4 uWK;
  uniform highp float gTime; uniform mediump float gNight; mediump float wMir = 1.0;
  highp float wHash(highp vec2 q) { highp vec3 p = fract(vec3(q.xyx) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  highp vec2 wSlope(highp vec2 p) {
    highp float t = gTime;
    mediump float gust = smoothstep(0.25, 0.75, texture2D(tWSky, p * 0.013 + t * vec2(0.0042, 0.0026)).r);
    vec2 a = texture2D(tWav, p * 0.061 + t * vec2(0.0105, 0.0065)).xy - 0.5;
    vec2 b = texture2D(tWav, mat2(0.62, 0.78, -0.78, 0.62) * p * 0.149 + t * vec2(-0.0150, 0.0120)).xy - 0.5;
    vec2 c = texture2D(tWav, mat2(-0.31, 0.95, -0.95, -0.31) * p * 0.373 + t * vec2(0.0260, -0.0220)).xy - 0.5;
    return a * 0.20 + mat2(0.62, -0.78, 0.78, 0.62) * b * (0.13 + 0.15 * gust) + mat2(-0.31, -0.95, 0.95, -0.31) * c * (0.07 + 0.20 * gust);
  }
  highp vec2 wRain(highp vec2 p, mediump float k) {
    highp vec2 o = vec2(0.0);
    for (int i = 0; i < 2; i++) {
      highp vec2 q = p * (1.9 + 0.8 * float(i)) + float(i) * 7.3, c = floor(q), f = q - c; highp float h = wHash(c + 3.1), tt = gTime * 1.15 + h * 9.0, ph = fract(tt), j = wHash(c + floor(tt) * 1.7);
      highp vec2 e = f - 0.3 - 0.4 * vec2(j, fract(j * 17.3)); highp float r = length(e), w = r - ph * 0.42;
      o += e / max(r, 0.01) * sin(w * 48.0) * exp(-w * w * 420.0) * (1.0 - ph) * (1.0 - ph) * step(0.35, h);
    }
    return o * k;
  }
  mediump vec3 wSky(highp vec3 R, highp vec2 p) {
    mediump float up = clamp(R.y, 0.02, 1.0);
    mediump vec3 c = mix(uSkyH, uSkyZ, pow(up, 0.55));
    highp vec2 q = R.xz / (up + 0.18) * 0.16 + p * 0.011 + gTime * vec2(0.0016, 0.0007);
    mediump float n = texture2D(tWSky, q).r * 0.62 + texture2D(tWSky, q * 2.3 + 0.31).g * 0.3 + texture2D(tWSky, q * 5.1 + 0.7).r * 0.14;
    mediump vec3 cl = mix(uSkyD, uSkyC, 0.85) * (1.0 - 0.35 * gNight);
    return mix(c, cl, smoothstep(0.46, 0.74, n) * 0.85 * smoothstep(0.02, 0.2, up));
  }
  mediump float wDepth(highp float d) { d = max(d, 0.0); return 0.03 + 2.2 * (1.0 - exp(-d * sqrt(d) * 0.34)); }
  mediump vec3 wBed(highp vec2 p, mediump float dep) {
    highp vec2 w = (texture2D(tWav, p * 0.19).xy - 0.5) * 0.35;
    mediump vec4 a = texture2D(tWav, p * 0.47 + w), b = texture2D(tWav, p * 0.083 + 0.37), g = texture2D(tWav, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.93 + w * 0.5);
    mediump float n = clamp(b.b * 1.5 - 0.25, 0.0, 1.0);
    mediump vec3 sand = mix(vec3(0.86, 0.75, 0.53), vec3(0.68, 0.57, 0.39), n);
    sand *= 0.94 + 0.09 * sin(p.x * 8.0 + p.y * 3.5 + (b.b - 0.5) * 14.0) + (g.b - 0.5) * 0.18;
    mediump float fld = smoothstep(0.46, 0.66, b.b + (a.b - 0.5) * 0.2), big = smoothstep(0.50, 0.60, a.a) * fld, small = smoothstep(0.44, 0.56, g.a) * smoothstep(0.40, 0.62, texture2D(tWav, p * 0.21 + 0.71).b);
    mediump vec3 peb = mix(vec3(0.56, 0.51, 0.42), vec3(0.88, 0.82, 0.70), clamp(g.b * 1.8 - 0.4, 0.0, 1.0)), rock = mix(vec3(0.46, 0.44, 0.40), vec3(0.74, 0.69, 0.60), clamp(a.b * 1.5 - 0.25, 0.0, 1.0)) * (0.82 + 0.3 * smoothstep(0.55, 0.95, a.a));
    sand *= 1.0 - 0.22 * smoothstep(0.34, 0.5, a.a) * fld; mediump vec3 c = mix(mix(sand, peb, small * 0.75), rock, big);
    return mix(c, vec3(0.30, 0.40, 0.20), smoothstep(0.35, 1.5, dep) * clamp(b.b * 1.5 - 0.1, 0.0, 1.0) * 0.6);
  }
  mediump float wCaus(highp vec2 p) {
    highp vec2 w = (texture2D(tWav, p * 0.07 + gTime * 0.008).xy - 0.5) * 0.12;
    mediump float a = texture2D(tWav, p * 0.17 + w + gTime * vec2(0.013, 0.008)).a, b = texture2D(tWav, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.148 - w - gTime * vec2(0.010, 0.014)).a;
    mediump float k = 1.0 - smoothstep(0.0, 0.34, min(a + 0.07, b + 0.07) + 0.22 * max(a, b)); return k * k;
  }
  mediump vec3 wAmbL() { return uLK > 0.5 ? mix(uLGnd, uLSky, 0.86) : vec3(0.5, 0.54, 0.6); }
  mediump vec3 wSunL() { return uLK > 0.5 ? uLSun : vec3(0.66, 0.6, 0.48) * (1.0 - 0.8 * gNight); }
  highp vec3 wSunD() { return uLK > 0.5 ? uLDir : vec3(0.43, 0.75, 0.5); }
  mediump vec3 wBody(mediump vec3 L) { return vec3(0.030, 0.262, 0.345) * L; }
  mediump vec3 wShade(highp vec3 wp, highp float d, highp vec2 slope, mediump float foamK) {
    highp vec3 V = normalize(uLCam - wp), N = normalize(vec3(-slope.x, 1.0, -slope.y));
    mediump vec3 amb = wAmbL(), sunC = wSunL(); highp vec3 sd = wSunD();
    mediump vec3 lamp = uLK > 0.5 ? lLamps(wp, vec3(0.0, 1.0, 0.0)) : vec3(0.0);
    highp vec3 T = refract(-V, normalize(vec3(-slope.x * 0.9, 1.0, -slope.y * 0.9)), 0.752);
    highp vec2 par = T.xz / max(-T.y, 0.3);
    mediump float dep = wDepth(d); highp vec2 bp = wp.xz + par * dep;
    highp float d2 = shoreD(bp); dep = wDepth(mix(d, max(d2, 0.0), 0.65)); bp = wp.xz + par * dep;
    mediump float sh = uLK > 0.5 ? lShadow(wp + vec3(slope.x, 0.0, slope.y) * 1.5 + vec3(0.0, uLSh.y, 0.0)) * lCloud(wp.xz) : 1.0;
    mediump float L = dep * (1.0 / max(-T.y, 0.4) + 1.0);
    mediump vec3 tr = exp(-vec3(0.98, 0.36, 0.33) * L);
    mediump vec3 sunW = sunC * (max(sd.y, 0.0) * sh), lit = amb * 0.85 + sunW * 1.25;
    mediump float ca = uWK.x > 0.5 ? wCaus(bp) * smoothstep(0.05, 0.35, dep) * exp(-dep * 0.4) : 0.2;
    mediump vec3 bed = wBed(bp, dep) * (amb * 0.8 + sunW * (0.7 + 2.0 * ca) + lamp);
    mediump vec3 c = bed * tr + wBody(lit + lamp * 0.8) * (1.0 - tr);
    mediump float nv = clamp(dot(N, V), 0.0, 1.0), F = clamp(0.06 + 0.94 * pow(1.0 - nv, 2.0), 0.0, 0.92);
    highp vec3 R = reflect(-V, N); R.y = abs(R.y);
    mediump vec3 sky = wSky(R, wp.xz);
    if (uWK.y > 0.5) {
      highp vec2 ru = gl_FragCoord.xy * uGInvRes; ru.x = 1.0 - ru.x; mediump float rk = smoothstep(0.0, 0.6, d) * 0.9 + 0.1;
      ru += vec2(-dot(slope, normalize(uLRx.xz)), dot(slope, normalize(uLRz.xz))) * vec2(0.22, 0.42) * rk / max(1.0, uWK.z);
      mediump vec4 rf = texture2D(tWRef, clamp(ru, 0.002, 0.998)); sky = mix(sky, rf.rgb, rf.a * wMir);
    }
    c = mix(c, sky, F);
    highp vec3 Hn = normalize(V + sd); highp vec2 hs = Hn.xz / Hn.y + slope * 2.6; highp float h2 = dot(hs, hs);
    c += sunC * sh * (1.9 * exp(-h2 * 260.0) + 0.16 * exp(-h2 * 26.0) + 0.06 * exp(-h2 * 5.0));
    if (foamK > 0.0) {
      mediump vec4 fn = texture2D(tWav, wp.xz * 0.55 + gTime * vec2(0.012, -0.009));
      highp float lap = 0.035 + 0.025 * sin(gTime * 0.8 + texture2D(tWav, wp.xz * 0.05).b * 20.0), e = d - lap * (0.5 + fn.b);
      mediump float fo = (1.0 - smoothstep(-0.02, 0.05, e)) * (0.25 + 0.5 * fn.b) + exp(-max(e, 0.0) * 14.0) * (1.0 - smoothstep(0.02, 0.25, fn.a)) * 0.22;
      c *= 0.62 + 0.38 * smoothstep(-0.02, 0.22, d);
      c = mix(c, vec3(0.90, 0.95, 0.95) * (amb * 1.05 + sunC * (0.6 * sh) + lamp), clamp(fo * foamK, 0.0, 0.7));
    }
    return c;
  }
`,K0=`
  highp vec2 wp2 = vWp; highp float sd0 = shoreD(wp2);
  mediump float wv = 0.4 + 0.6 * smoothstep(0.0, 1.6, sd0);
  highp vec2 slope = wSlope(wp2) * wv;
  if (uLK > 0.5 && uLWet > 0.01) slope += wRain(wp2, 0.16 * uLWet);
  highp vec3 wP3 = vec3(wp2.x, WATER_Y, wp2.y);
  mediump vec3 wc = wShade(wP3, sd0, slope, 1.0);
  if (uSea.w < 0.98) wPads(wp2, wc);
  if (uSea.w > 0.02) wIce(wp2, sd0, wc);
  diffuseColor.rgb = wc;
`,R0=`
  void wPads(highp vec2 p, inout mediump vec3 c) {
    highp vec2 lc = floor(p / 1.25); highp float lh = wHash(lc * 1.7 + 3.1);
    if (lh < 0.45 || wHash(floor(lc / 3.0) + 9.2) < 0.42) return;
    highp float big = step(0.75, lh), lr = (0.26 + 0.14 * big) * (1.0 - uSea.w);
    highp vec2 lo = lc * 1.25 + 0.45 + vec2(wHash(lc + 1.3), wHash(lc + 4.9)) * 0.35; highp float cd = shoreD(lo); if (cd < 0.6 || cd > 2.8) return;
    highp vec2 ld = p - lo - 0.03 * vec2(sin(gTime * 0.5 + lh * 40.0), cos(gTime * 0.43 + lh * 23.0)); highp float ll = length(ld), w = max(fwidth(ll), 0.004);
    highp float la = wHash(lc + 7.7) * 6.28 + 0.1 * sin(gTime * 0.3 + lh * 9.0), an = atan(ld.y, ld.x) - la; an = abs(mod(an + 3.14159, 6.28318) - 3.14159);
    highp float notch = (an - 0.26) * ll, e = max(ll - lr * (1.0 + 0.03 * sin(an * 9.0)), -notch);
    c *= 1.0 - 0.45 * (1.0 - smoothstep(-0.02, 0.09, e));
    mediump float a = clamp(0.5 - e / w, 0.0, 1.0); if (a <= 0.0) return;
    mediump vec3 amb = wAmbL(), sunC = wSunL(); mediump float sh = uLK > 0.5 ? lShadow(vec3(p.x, WATER_Y + uLSh.y, p.y)) * lCloud(p) : 1.0;
    mediump vec3 L = amb + sunC * (sh * max(wSunD().y, 0.0)) + (uLK > 0.5 ? lLamps(vec3(p.x, WATER_Y, p.y), vec3(0.0, 1.0, 0.0)) : vec3(0.0));
    mediump float vein = 1.0 - smoothstep(0.0, 0.10, abs(sin(an * 5.5)) * ll / lr), rim = smoothstep(lr * 0.8, lr, ll);
    mediump vec3 g = mix(vec3(0.25, 0.47, 0.16), vec3(0.42, 0.62, 0.22), clamp(0.5 + 0.5 * sin(lh * 60.0), 0.0, 1.0)); g = g * (0.86 + 0.2 * ll / lr) + vein * vec3(0.05, 0.07, 0.02); g = mix(g, vec3(0.50, 0.40, 0.18), rim * 0.35);
    g += uSea.z * vec3(0.16, -0.04, -0.04);
    if (big > 0.5 && wHash(lc + 2.2) > 0.45 && uSea.z < 0.6) {
      highp float pr = 0.17 * (0.8 + 0.2 * cos((an + lh * 5.0) * 8.0)); mediump float pe = clamp(0.5 - (ll - pr) / w, 0.0, 1.0);
      g = mix(g, mix(vec3(1.0, 0.93, 0.95), vec3(0.96, 0.60, 0.74), smoothstep(0.04, 0.17, ll)) * (0.84 + 0.16 * cos(an * 8.0)), pe); g = mix(g, vec3(1.0, 0.80, 0.28), clamp(0.5 - (ll - 0.045) / w, 0.0, 1.0));
    }
    c = mix(c, g * L, a);
  }
  void wIce(highp vec2 p, highp float d, inout mediump vec3 c) {
    mediump float k = uSea.w, n = texture2D(tWav, p * 0.09).b - 0.5, m = texture2D(tWav, p * 0.36).b - 0.5;
    highp float e = d - k * (0.62 + 0.9 * n) - 0.12 * m; if (e > 0.05) return;
    mediump vec3 amb = wAmbL(), sunC = wSunL(); mediump float sh = uLK > 0.5 ? lShadow(vec3(p.x, WATER_Y + uLSh.y, p.y)) * lCloud(p) : 1.0;
    mediump vec3 L = amb * 1.05 + sunC * (0.62 * sh) + (uLK > 0.5 ? lLamps(vec3(p.x, WATER_Y, p.y), vec3(0.0, 1.0, 0.0)) : vec3(0.0));
    mediump float crack = 1.0 - smoothstep(0.0, 0.035, texture2D(tWav, p * 0.13 + 0.2).a), in0 = smoothstep(0.0, 0.5, -e);
    mediump vec3 ic = mix(vec3(0.62, 0.80, 0.90), vec3(0.95, 0.98, 1.0), clamp(in0 + m * 0.8, 0.0, 1.0)) + crack * 0.1;
    c = mix(c, mix(c * 0.5, ic * L, 0.55 + 0.4 * in0), smoothstep(0.03, -0.02, e));
    c = mix(c, vec3(1.0) * L, (1.0 - smoothstep(0.0, 0.03, abs(e))) * 0.5);
  }
`,n0=8.6,u0=1.15,f0=-.42,o0=1.84,Z=30,S0=Array.from({length:Z+1},(a,o)=>o<4?f0*(1-o/4):o0*Math.pow((o-4)/(Z-4),1.15));function v0(a){const o=t=>Math.round(t.x*512)+","+Math.round(t.z*512),K=new Map,A=new Set,P=[];for(const t of a)K.set(o(t[0]),t),A.add(o(t[1]));const R=new Set,U=t=>{const y=[];let B=!1;for(;t&&!R.has(t);)R.add(t),y.push(t),t=K.get(o(t[1]));t&&t===y[0]&&(B=!0),P.push({segs:y,loop:B})};for(const t of a)A.has(o(t[0]))||U(t);for(const t of a)R.has(t)||U(t);return P}const W0=`
  attribute highp vec4 aRim; attribute highp vec4 aFall; attribute highp vec3 aEdge;
  uniform highp float uFT, gTime; varying highp vec4 vF; varying highp vec3 vFw; varying highp vec3 vFn; varying highp vec2 vFt;
`,T0=`
  highp float fT = aFall.x, fS = aFall.y, fEd = mix(aEdge.y, aEdge.x, smoothstep(0.0, 0.7, uFT - aEdge.z));
  highp float tp = max(fT, 0.0), thick = smoothstep(0.0, 0.55, fEd) * (0.05 + 0.13 * smoothstep(0.0, 0.5, tp)) * (1.0 + 0.35 * tp);
  highp vec2 fN = aRim.xy, fTan = vec2(-fN.y, fN.x);
  highp float sway = sin(gTime * 1.3 + aFall.z * 0.9 - tp * 5.0) * 0.06 * tp * tp;
  highp vec2 vel = vec2(${u0.toFixed(2)}, -${n0.toFixed(2)} * tp); highp vec2 nrm = normalize(vec2(-vel.y, vel.x));
  highp float lump = (sin(aFall.z * 5.1 + 1.3) * 0.5 + sin(aFall.z * 11.7) * 0.3) * 0.05 * smoothstep(0.1, 0.8, tp);
  highp float offN = (fS > 0.0 ? thick + lump : -0.25 * thick) * smoothstep(-0.02, 0.25, fT);
  highp float out2 = fT * ${u0.toFixed(2)} + nrm.x * offN, yy = -0.5 * ${n0.toFixed(2)} * tp * tp + nrm.y * offN;
  vec3 transformed = vec3(position.x + fN.x * out2 + fTan.x * sway, WATER_Y + 0.006 + yy, position.z + fN.y * out2 + fTan.y * sway);
  vF = vec4(fT, fS, aFall.z, fEd); vFw = transformed; vFt = aRim.zw; vFn = normalize(vec3(fN.x * nrm.x, nrm.y, fN.y * nrm.x) * sign(fS));
`,k0=`
  varying highp vec4 vF; varying highp vec3 vFw; varying highp vec3 vFn; varying highp vec2 vFt; uniform highp float uFT;
  highp float shoreD(highp vec2 p) { return clamp(vF.w, 0.0, 5.0); }
`,L0=`
  highp float fT = vF.x, tp = max(fT, 0.0), u = vF.z, ed = vF.w, age = uFT - vFt.x, end = uFT - vFt.y;
  highp float flow = fT - gTime;
  mediump vec4 s1 = texture2D(tWav, vec2(u * 0.33, flow * 0.36)), s2 = texture2D(tWav, vec2(u * 0.71 + 0.31, flow * 0.62 + 0.17)), s3 = texture2D(tWav, vec2(u * 1.9 + 0.11, flow * 0.95));
  mediump float str = s1.b * 0.46 + s2.b * 0.34 + s3.b * 0.2, rag = (s2.b - 0.5) * 0.5 + (s3.b - 0.5) * 0.3;
  mediump float live = smoothstep(0.0, 0.10, age - fT + rag * 0.5) * smoothstep(0.0, 0.10, fT - end + rag * 0.5);
  if (live <= 0.0) discard;
  mediump float white = smoothstep(0.10, 0.95, tp) * 0.55 + smoothstep(0.44, 0.74, str) * smoothstep(0.0, 0.5, fT) * 0.65, head = 1.0 - smoothstep(0.0, 0.35, age - fT);
  white = clamp(white + head * 0.5 * step(0.0, fT) + (1.0 - smoothstep(0.0, 0.22, ed)) * 0.55 * smoothstep(-0.15, 0.1, fT), 0.0, 1.0);
  mediump vec3 N = normalize(vFn + vec3((s1.r - 0.5) * 0.8, 0.0, (s2.r - 0.5) * 0.8)); highp vec3 V = normalize(uLCam - vFw);
  mediump vec3 amb = wAmbL(), sunC = wSunL(); highp vec3 sd = wSunD();
  mediump float sh = uLK > 0.5 ? lShadow(vFw + vFn * 0.2) * lCloud(vFw.xz) : 1.0;
  mediump float wrap = clamp(dot(N, sd) * 0.6 + 0.4, 0.0, 1.0), thru = pow(max(dot(-V, sd), 0.0), 3.0) * 0.5;
  mediump vec3 lamp = uLK > 0.5 ? lLamps(vFw, N) : vec3(0.0);
  mediump vec3 sunW = mix(sunC, vec3(dot(sunC, vec3(0.3, 0.55, 0.15))), 0.6);
  mediump vec3 foamC = vec3(0.90, 0.965, 1.0) * (amb * 1.0 + sunW * ((wrap + thru) * sh * 0.72) + lamp) * (0.78 + 0.36 * smoothstep(0.3, 0.7, str));
  mediump float bend = smoothstep(-0.12, 0.34, fT), nv = clamp(dot(N, V), 0.0, 1.0), Fr = 0.06 + 0.94 * pow(1.0 - nv, 2.6);
  highp vec3 R = reflect(-V, N); R.y = abs(R.y); highp vec3 hv = normalize(V + sd);
  mediump vec3 sheet = wBody(amb * 1.0 + sunC * ((0.35 + wrap + thru) * sh * 1.1) + lamp) * (1.05 + 0.5 * str) + vec3(0.05, 0.10, 0.11) * (amb + sunW * (sh * wrap));
  sheet = mix(sheet, wSky(R, vFw.xz), Fr * 0.75) + sunC * (sh * 0.7 * pow(max(dot(N, hv), 0.0), 90.0));
  mediump vec3 clear = sheet;
  if (bend < 0.99) { wMir = 1.0 - smoothstep(-0.1, 0.05, fT); clear = mix(wShade(vec3(vFw.x, WATER_Y, vFw.z), max(ed, 0.3) + 0.2, wSlope(vFw.xz), 0.0), sheet, bend); }
  mediump vec3 fc = mix(clear, foamC, white);
  mediump float lipA = smoothstep(${(f0+.02).toFixed(2)}, -0.04, fT);
  mediump float body = mix(1.0, smoothstep(0.30, 0.62, str + 0.34 - 0.26 * tp), smoothstep(0.35, 1.2, tp));
  mediump float al = body * live * smoothstep(0.0, 0.10, ed + rag * 0.10 * tp) * (1.0 - smoothstep(1.0, ${o0.toFixed(2)}, tp + rag * 0.5));
  al *= fT < 0.0 ? lipA * clamp(0.25 + white * 1.6, 0.0, 1.0) : 1.0;
  al *= vF.y > 0.0 ? 0.96 : 0.8;
  if (al < 0.01) discard;
  diffuseColor = vec4(fc, al);
`,A0=`
  attribute highp vec4 aFill; attribute highp vec2 aCut; attribute highp vec4 aSink; uniform highp float uFT; varying highp vec4 vFl; varying highp vec2 vWp, vCut; varying highp vec4 vSide; varying highp float vSk;
`,M0=`
  vFl = aFill; vCut = aCut; vWp = position.xz; highp float mk = aSink.z; vSide = vec4(mod(mk, 2.0), mod(floor(mk / 2.0), 2.0), mod(floor(mk / 4.0), 2.0), floor(mk / 8.0));
  vSk = clamp((uFT - aSink.w) / aSink.y, 0.0, 1.0); vec3 transformed = vec3(position.x, mix(aSink.x, WATER_Y, vSk * vSk * (3.0 - 2.0 * vSk)) + 0.012, position.z);
`,D0=`
  highp float a = (uFT - vFl.z) / vFl.w; if (a >= 1.0 || vFl.z < -50.0 || vSk <= 0.0) discard;
  highp vec2 kc = (vWp - vFl.xy) * vCut - 0.125; if (vCut.x != 0.0 && min(kc.x, kc.y) > 0.0 && length(kc) > 0.375) discard;
  mediump vec4 n = texture2D(tWav, vWp * 0.23), n2 = texture2D(tWav, vWp * 0.8 + gTime * 0.03), n3 = texture2D(tWav, vWp * 1.3);
  highp vec2 q = vWp - vFl.xy; highp float r = 9.0;
  if (vSide.x > 0.5) r = min(r, q.x + 0.5); if (vSide.y > 0.5) r = min(r, 0.5 - q.x); if (vSide.z > 0.5) r = min(r, q.y + 0.5); if (vSide.w > 0.5) r = min(r, 0.5 - q.y);
  if (r > 8.0) r = length(q) * 1.25;
  highp float fr = a <= 0.0 ? -1.0 : (a * (2.0 - a)) * 1.62 - 0.12 - r + (n.b - 0.5) * 0.30 + (n2.b - 0.5) * 0.10;
  mediump vec3 L = wAmbL() + wSunL() * ((uLK > 0.5 ? lShadow(vec3(vWp.x, WATER_Y + uLSh.y, vWp.y)) * lCloud(vWp) : 1.0) * max(wSunD().y, 0.0));
  mediump float dug = smoothstep(0.0, 0.09, vSk * 1.0 - max(abs(q.x), abs(q.y)) * 1.45 - (n3.b - 0.5) * 0.30 * (1.0 - vSk) - 0.10);
  mediump float mud = dug * (1.0 - smoothstep(0.0, 0.42, fr)), wet = smoothstep(-0.30, -0.02, fr);
  mediump float foam = exp(-abs(fr - 0.03) * 22.0) * (0.35 + 0.5 * n2.b) + (1.0 - smoothstep(0.02, 0.5, fr)) * smoothstep(0.0, 0.04, fr) * (1.0 - smoothstep(0.04, 0.3, n2.a)) * 0.35;
  mediump vec3 c = mix(vec3(0.40, 0.27, 0.16), vec3(0.22, 0.16, 0.10), wet) * (0.72 + 0.5 * n3.b) * L; c = mix(c, vec3(0.16, 0.30, 0.30) * L, smoothstep(0.0, 0.25, fr) * 0.7);
  foam = clamp(foam, 0.0, 0.8) * (1.0 - smoothstep(0.75, 1.0, a)) * step(0.0, a); c = mix(c, vec3(0.92, 0.96, 0.98) * L, foam);
  mediump float al = max(mud, foam * dug) * (1.0 - smoothstep(0.85, 1.0, a));
  if (al < 0.01) discard; diffuseColor = vec4(c, al);
`,z0=[[-1,0],[1,0],[0,-1],[0,1]],E=256,d0=.8,C0=.42;function B0({THREE:a,root:o,waterY:K,grade:A,waterU:P,waterNight:R,seaU:U}){const t={value:0},y=e=>e.replace(/WATER_Y/g,K.toFixed(3)),B=e=>{Object.assign(e.uniforms,F0),e.uniforms.gTime=P,e.uniforms.gNight=R,e.uniforms.uSea=U,e.uniforms.uFT=t},V=new a.MeshBasicMaterial({color:16777215,transparent:!0,depthWrite:!1,side:a.DoubleSide});V.onBeforeCompile=e=>{B(e),e.vertexShader=W0+e.vertexShader.replace("#include <begin_vertex>",y(T0)),e.fragmentShader=k0+y(c0)+e.fragmentShader.replace("#include <map_fragment>",y(L0)),A(e,"water")},V.customProgramCacheKey=()=>"ppfall1";const r=new a.MeshBasicMaterial({color:16777215,transparent:!0,depthWrite:!1});r.onBeforeCompile=e=>{B(e),e.vertexShader=A0+e.vertexShader.replace("#include <begin_vertex>",y(M0)),e.fragmentShader=`varying highp vec4 vFl; varying highp vec2 vWp, vCut; varying highp vec4 vSide; varying highp float vSk; uniform highp float uFT; highp float shoreD(highp vec2 p) { return 1.0; }
`+y(c0)+e.fragmentShader.replace("#include <map_fragment>",y(D0)),A(e,"water")},r.customProgramCacheKey=()=>"ppfill2";const Y=new a.Group;o.add(Y);let b=null,i=null,u=0,S=0;const p=new Map,W=new Map,F=new Map,M=[];function D(){b&&(Y.remove(b),b.geometry.dispose(),b=null)}function h(e){D();let l=0;for(const g of e)l+=g.segs.length+1;if(!l)return;const m=Z+1,f=l*m*2,x=new Float32Array(f*3),z=new Float32Array(f*4),s=new Float32Array(f*3),d=new Float32Array(f*3),C=[],T=[];let k=0;const _=t.value,w=new Map(W);W.clear();for(const{segs:g,loop:q}of e){const I=g.map(v=>({...v[0],k:v[0].k})),g0=g[g.length-1][1];I.push({...g0,k:g[g.length-1][0].k});let H=0;I.forEach((v,N)=>{N&&(H+=Math.hypot(v.x-I[N-1].x,v.z-I[N-1].z)),v.u=H});let i0=0;for(const v of I){const N=w.get(Math.round(v.x*64)+","+Math.round(v.z*64));if(N){i0=N[3]-v.u;break}}I.forEach((v,N)=>{const J=p.get(v.k),p0=N?p.get(I[N-1].k):J,x0=Math.min(J.t0,p0.t0),w0=Math.max(J.t1,p0.t1),m0=Math.round(v.x*64)+","+Math.round(v.z*64),Q=q?9:Math.min(v.u,H-v.u),G=w.get(m0),y0=G?G[0]:0,r0=G&&Math.abs(G[0]-Q)<.01,l0=r0?G[2]:_,s0=r0?G[1]:y0,h0=v.u+i0;W.set(m0,[Q,s0,l0,h0]);for(let j=0;j<2;j++)for(let O=0;O<m;O++,k++)x.set([v.x,0,v.z],k*3),z.set([v.nx,v.nz,x0,w0],k*4),s.set([S0[O],j?-1:1,h0],k*3),d.set([Q,s0,l0],k*3);if(N){const j=k-m*4,O=k-m*2;for(let $=1;$>=0;$--)for(let X=0;X<Z;X++){const e0=j+$*m+X,t0=O+$*m+X;($?C:T).push(e0,e0+1,t0+1,e0,t0+1,t0)}}})}for(const g of T)C.push(g);const L=new a.BufferGeometry;L.setAttribute("position",new a.BufferAttribute(x,3)),L.setAttribute("aRim",new a.BufferAttribute(z,4)),L.setAttribute("aFall",new a.BufferAttribute(s,3)),L.setAttribute("aEdge",new a.BufferAttribute(d,3)),L.setIndex(new a.BufferAttribute(f>65535?Uint32Array.from(C):Uint16Array.from(C),1)),b=new a.Mesh(L,V),b.frustumCulled=!1,b.name="fx:fall",b.userData.noCast=!0,b.raycast=()=>{},b.renderOrder=1,Y.add(b)}let c=[],n=0;return{mats:[V,r],group:Y,tiles:p,get busy(){return n>0},clear(){D(),p.clear(),W.clear(),c=[],n=0},sync(e,l){const m=t.value,f=new Set(e.map(s=>s[0].k)),x=[];for(const s of f){const d=p.get(s),C=F.get(s),T=l?-100:C?Math.max(m,C.t+C0):m+.1;d?d.t1<1e5&&(d.t0=T,d.t1=1e6):p.set(s,{t0:T,t1:1e6})}for(const[s,d]of p)f.has(s)||(l?p.delete(s):d.t1>1e5&&(d.t1=m));const z=new Set(e.map(s=>s[0].k));for(const s of c)!z.has(s[0].k)&&p.has(s[0].k)&&x.push(s);c=[...e,...x],n=0;for(const s of p.values())s.t1<1e5&&n++;h(v0(c))},fill(e,l,m,f,x,z){if(!i){const w=new a.BufferGeometry,L=new Uint16Array(E*6);for(let g=0;g<E;g++)L.set([0,1,2,0,2,3].map(q=>q+g*4),g*6);for(const[g,q,I]of[["position",3,0],["aFill",4,-99],["aCut",2,0],["aSink",4,1]])w.setAttribute(g,new a.BufferAttribute(new Float32Array(E*4*q).fill(I),q));w.setIndex(new a.BufferAttribute(L,1)),i=new a.Mesh(w,r),i.frustumCulled=!1,i.name="fx:fill",i.userData.noCast=!0,i.raycast=()=>{},Y.add(i)}this.unfill(e,l);const s=i.geometry.attributes,d=u++%E,C=e+","+l;let T=t.value+f,k=1e9;z0.forEach(([w,L],g)=>{if(x>>g&1){const q=F.get(e+w+","+(l+L));k=Math.min(k,q?q.t+.3:0)}}),x&&(T=Math.min(Math.max(T,k),T+1.2)),F.delete(M[d]),M[d]=C,F.set(C,{i:d,t:T});const _=.012;s.position.array.set([e-_,0,l-_,e-_,0,l+1+_,e+1+_,0,l+1+_,e+1+_,0,l-_],d*12);for(let w=0;w<4;w++)s.aFill.array.set([e+.5,l+.5,T,d0],(d*4+w)*4),s.aCut.array.set(z||[0,0],(d*4+w)*2),s.aSink.array.set([m,f,x,t.value],(d*4+w)*4);for(const w of["position","aFill","aCut","aSink"])s[w].needsUpdate=!0;S=Math.max(S,T+d0),i.visible=!0},unfill(e,l){const m=e+","+l,f=F.get(m);if(!f)return;F.delete(m),M[f.i]=null;const x=i.geometry.attributes.aFill;for(let z=0;z<4;z++)x.array[(f.i*4+z)*4+2]=-99;x.needsUpdate=!0},step(e){if(t.value=e,i&&i.visible&&e>S&&(i.visible=!1),n){let l=!1;for(const[m,f]of p)f.t1<1e5&&e-f.t1>o0+.2&&(p.delete(m),l=!0);if(l){c=c.filter(m=>p.has(m[0].k)),n=0;for(const m of p.values())m.t1<1e5&&n++;h(v0(c))}}}}}export{R0 as LAKE_EXTRA,K0 as LAKE_MAIN,c0 as WATER_GLSL,F0 as WATER_U,v0 as chainSegs,B0 as createWaterFx,N0 as waveTex};