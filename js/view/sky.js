import{clamp01 as w,sstep as P,lerpN as f}from"./gfx.js";const g=128,N=(c,e,l)=>[f(c[0],e[0],l),f(c[1],e[1],l),f(c[2],e[2],l)],b={day:{zen:[.24,.47,.86],hor:[.74,.85,.95],glow:[1,.93,.8],sun:[1.9,1.84,1.7],lit:[1,.99,.97],sh:[.6,.68,.82],gap:[.42,.53,.72],cir:.55},gold:{zen:[.34,.5,.8],hor:[1,.84,.64],glow:[1,.68,.36],sun:[2,1.55,.95],lit:[1,.85,.64],sh:[.6,.52,.58],gap:[.42,.38,.5],cir:.75},dusk:{zen:[.22,.22,.5],hor:[.98,.58,.46],glow:[1,.46,.24],sun:[1.9,.9,.45],lit:[1,.64,.5],sh:[.44,.37,.56],gap:[.26,.24,.42],cir:.9},night:{zen:[.05,.075,.25],hor:[.27,.3,.58],glow:[.5,.46,.8],sun:[0,0,0],lit:[.5,.56,.88],sh:[.2,.22,.48],gap:[.1,.12,.32],cir:.3}};function B(c){const e=()=>new c.Vector3,l=()=>({x:0,y:0,z:0,w:0,set(r,A,M,z){return this.x=r,this.y=A,this.z=M,this.w=z,this}});return{uSkyA:{value:l()},uSkyS:{value:l()},uSkyM:{value:l()},uSkyP:{value:l()},uSkyK:{value:l()},uSkyF:{value:0},uSkyR:{value:0},uSkyZ:{value:e()},uSkyH:{value:e()},uSkyG:{value:e()},uSkySun:{value:e()},uSkyC:{value:e()},uSkyD:{value:e()},uSkyGap:{value:e()}}}const O=`
  uniform highp vec4 uSkyA, uSkyS, uSkyM, uSkyP, uSkyK; uniform highp float uSkyF, uSkyR;
  uniform mediump vec3 uSkyZ, uSkyH, uSkyG, uSkySun, uSkyC, uSkyD, uSkyGap;
  float gFog = 0.0, gLamp = 0.0;
  mediump vec3 skyHaze(highp vec2 uv) {
    highp float el = (uv.y - uSkyA.x) * uSkyA.y;
    highp vec2 dd = vec2((uv.x - uSkyS.x) * uSkyA.z, uv.y - uSkyS.y) * uSkyA.y;
    highp float th = length(dd);
    mediump float up = 1.0 - exp(-max(el, 0.0) / 15.0);
    mediump vec3 c = mix(uSkyH, uSkyZ, pow(up, 0.8)) + uSkyH * (0.14 * exp(-abs(el) / 2.2));
    mediump float dn = 1.0 - exp(min(el, 0.0) / 11.0);
    c = mix(c, mix(uSkyC, uSkyD, 0.45) * 0.92, dn);
    mediump float g = uSkyS.w, lift = exp(-max(el - uSkyS.z, 0.0) / 24.0);
    c += uSkyG * (g * (0.62 * exp(-th / 8.0) + 0.3 * exp(-th / 28.0)) * (0.55 + 0.45 * lift) * (1.0 - 0.55 * dn));
    c += uSkyG * (g * uSkyK.y * 0.42 * exp(-abs(el) / 6.5) * exp(-abs(dd.x) / 70.0));
    mediump float anti = uSkyK.w * smoothstep(95.0, 150.0, th) * (1.0 - dn);
    c = mix(c, c * vec3(0.78, 0.8, 0.95), anti * exp(-max(el, 0.0) / 3.5));
    c += vec3(0.32, 0.12, 0.16) * (anti * exp(-abs(el - 8.0) / 5.0));
    return c;
  }
`,W=`
  uniform sampler2D tSkyN;
  uniform highp vec3 uLCam, uLRx, uLRy, uLRz, uLDir;
  mediump float seaD(highp vec2 q, mediump float fp) {
    mediump vec2 w = texture(tSkyN, q * 0.37 + 0.13).ba - 0.5;
    mediump float m = texture(tSkyN, q * 0.19 + 0.61).r - 0.5;
    q += w * 0.16;
    mediump float k0 = 1.0 - smoothstep(0.02, 0.08, fp), k1 = 1.0 - smoothstep(0.012, 0.045, fp), k2 = 1.0 - smoothstep(0.004, 0.016, fp);
    highp vec2 q2 = mat2(0.8, -0.6, 0.6, 0.8) * q * 2.03 + 0.37, q3 = mat2(0.28, 0.96, -0.96, 0.28) * q * 4.11 + 0.71;
    return mix(0.3086, texture(tSkyN, q).g * 0.58, k0) + mix(0.1436, texture(tSkyN, q2).g * 0.27, k1) + mix(0.075, texture(tSkyN, q3).r * 0.15, k2) + m * 0.34;
  }
  highp vec3 skyHash(highp vec2 p) {
    highp vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
  }
  void main() {
    highp vec2 uv = gl_FragCoord.xy * uGInvRes;
    highp float el = (uv.y - uSkyA.x) * uSkyA.y, ppd = 1.0 / (uGInvRes.y * uSkyA.y);
    highp vec2 dd = vec2((uv.x - uSkyS.x) * uSkyA.z, uv.y - uSkyS.y) * uSkyA.y;
    highp float th = length(dd);
    mediump vec3 c = skyHaze(uv);
    highp float azd = uSkyP.x + (uv.x - 0.5) * uSkyA.z * uSkyA.y, az = radians(azd);
    highp vec2 hd = vec2(sin(az), cos(az));
    mediump float night = uSkyK.x;
    if (night > 0.02 && el > -2.0) {
      highp vec2 sc = vec2(azd, el) / 0.62, ci = floor(sc), f = fract(sc);
      highp vec3 h = skyHash(ci + 17.0);
      mediump float band = exp(-pow((el - 13.0 - 9.0 * sin(radians(azd * 1.3 + 30.0))) / 7.5, 2.0));
      if (h.x > 0.962 - 0.035 * band) {
        highp vec2 o = 0.2 + 0.6 * h.yz, dp = (f - o) * 0.62 * ppd;
        mediump float b = pow(fract(h.x * 31.7), 4.0) * 1.7 + 0.26, r = 0.7 + 0.95 * b;
        mediump float tw = 0.75 + 0.25 * sin(uSkyP.y * (1.3 + 2.7 * h.z) + h.y * 40.0);
        mediump vec3 sk = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.9, 0.76), fract(h.z * 7.3));
        c += sk * (b * tw * exp(-dot(dp, dp) / (r * r)) * night * smoothstep(-1.0, 6.0, el));
      }
      highp vec2 mp = vec2(azd / 72.0, el * 0.02);
      mediump vec2 nw = texture(tSkyN, mp * 0.6 + 0.4).ba - 0.5;
      mediump float neb = texture(tSkyN, mp + nw * 0.1).r * 0.55 + texture(tSkyN, mat2(0.8, -0.6, 0.6, 0.8) * mp * 2.0 + nw * 0.16).r * 0.3 + texture(tSkyN, mat2(0.6, 0.8, -0.8, 0.6) * mp * 5.0 + nw * 0.2).r * 0.15;
      mediump float mw = band * night * smoothstep(0.0, 8.0, el);
      c += mix(vec3(0.1, 0.09, 0.27), vec3(0.26, 0.2, 0.36), smoothstep(0.5, 0.85, neb)) * (mw * smoothstep(0.25, 0.75, neb));
      c += vec3(0.17, 0.06, 0.13) * (night * exp(-max(el, 0.0) / 9.0) * smoothstep(-2.0, 1.0, el));
      for (int i = 0; i < 3; i++) {
        if (uSkyF <= 0.0) break;
        highp float fi = float(i), mt = uSkyP.y / (1.9 + 0.7 * fi) + fi * 0.37, ph = fract(mt) / 0.3;
        highp vec3 mh = skyHash(vec2(floor(mt), 3.1 + fi * 7.7));
        if (mh.x > uSkyF || ph >= 1.0) continue;
        highp float ang = radians(205.0 + 130.0 * fract(mh.x * 13.1)), len = 9.0 + 9.0 * fract(mh.y * 17.3);
        highp vec2 dir = normalize(vec2(cos(ang), -abs(sin(ang)) - 0.35));
        highp vec2 head = vec2(mh.y * 360.0, 15.0 + 17.0 * mh.z) + dir * (len * ph);
        highp vec2 rp = vec2(mod(azd - head.x + 180.0, 360.0) - 180.0, el - head.y);
        highp float along = -dot(rp, dir), tail = len * 0.5 * min(1.0, ph * 3.0) + 0.01, perp = abs(rp.x * dir.y - rp.y * dir.x) * ppd;
        if (along > -0.4 && along < tail) {
          mediump float fd = 1.0 - along / tail, env = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.65, 1.0, ph));
          c += vec3(1.0, 0.92, 0.78) * (exp(-perp * perp / 1.3) * fd * fd * env * 1.6 * night * smoothstep(0.0, 4.0, el));
        }
      }
    }
    if (uSkyM.w > 0.0) {
      highp vec2 md = vec2((uv.x - uSkyM.x) * uSkyA.z, uv.y - uSkyM.y) * uSkyA.y;
      highp float mr = length(md);
      const float MR = 2.5;
      c += vec3(0.62, 0.62, 0.86) * (uSkyM.w * (0.3 * exp(-mr / 3.6) + 0.16 * exp(-mr / 13.0)));
      if (mr < MR + 0.2) {
        highp vec3 n = vec3(md / MR, 0.0); n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
        highp vec3 ls = normalize(vec3(sin(uSkyM.z), 0.18, cos(uSkyM.z)));
        mediump float lit = smoothstep(-0.06, 0.1, dot(n, ls));
        mediump float mar = texture(tSkyN, md * 0.061 + 0.2).g * 0.6 + texture(tSkyN, md * 0.156 + 0.6).r * 0.4;
        mediump vec3 mc = vec3(1.0, 0.97, 0.87) * (0.66 + 0.34 * smoothstep(0.3, 0.7, mar)) * (0.82 + 0.18 * n.z);
        mediump float edge = smoothstep(MR + 0.12, MR - 0.12, mr);
        c = mix(c, mc * (lit * 1.25) + c * 0.85 + vec3(0.02, 0.025, 0.04), edge * uSkyM.w);
      }
    }
    mediump float vis = uSkyS.w;
    if (vis > 0.0) {
      mediump float lowS = 1.0 - smoothstep(0.0, 9.0, uSkyS.z);
      highp vec2 sd = dd * vec2(1.0, 1.0 + 0.3 * lowS);
      mediump float sr = 1.2 * (1.0 + 0.25 * lowS), ds = length(sd);
      mediump float disc = smoothstep(sr + 0.12, sr - 0.12, ds), lim = sqrt(max(0.0, 1.0 - min(ds / sr, 1.0)));
      c += uSkySun * (vis * (disc * (0.55 + 0.45 * lim) * 1.6 + 0.55 * exp(-ds / 0.9) + 0.22 * exp(-ds / 3.2)));
      mediump float ra = atan(dd.y, dd.x) * 0.15915 + 0.5;
      mediump float rn = textureLod(tSkyN, vec2(ra * 3.0, 0.37 + uSkyP.y * 0.004), 0.0).r * 0.6 + textureLod(tSkyN, vec2(ra * 7.0, 0.71 - uSkyP.y * 0.003), 0.0).g * 0.4;
      mediump float ry = smoothstep(0.42, 0.78, rn) * exp(-th / 26.0) * smoothstep(1.2, 5.0, th) * (0.35 + 0.65 * lowS) * smoothstep(-1.0, 4.0, el);
      c += uSkyG * (vis * ry * 0.3);
    }
    if (uSkyR > 0.0 && el > 0.0) {
      highp float rdA = mod((uv.x - uSkyS.x) * uSkyA.z * uSkyA.y, 360.0) - 180.0;
      highp float rr = length(vec2(rdA * cos(radians(el * 0.5)), el + uSkyS.z)), rx = (rr - 40.6) / 1.9;
      mediump float rh = (1.0 - clamp(rx, 0.0, 1.0)) * 0.75;
      mediump vec3 rb = clamp(vec3(abs(rh * 6.0 - 3.0) - 1.0, 2.0 - abs(rh * 6.0 - 2.0), 2.0 - abs(rh * 6.0 - 4.0)), 0.0, 1.0);
      mediump float rk = uSkyR * smoothstep(1.0, 5.0, uSkyS.z) * smoothstep(0.0, 6.0, el) * (1.0 - 0.4 * smoothstep(8.0, 40.0, el));
      c += rb * (rk * 0.2 * smoothstep(-0.2, 0.12, rx) * (1.0 - smoothstep(0.88, 1.2, rx)));
      c += vec3(0.95, 0.97, 1.0) * (rk * 0.045 * (1.0 - smoothstep(28.0, 40.5, rr)));
      c += rb.zyx * (rk * 0.05 * smoothstep(-0.2, 0.15, (rr - 50.4) / 2.6) * (1.0 - smoothstep(0.85, 1.2, (rr - 50.4) / 2.6)));
    }
    if (el > 0.0) {
      highp float hh = 1.0 / tan(radians(max(el, 0.35)));
      highp vec2 cp = hd * hh * 1.5 + vec2(0.012, 0.0045) * uSkyP.y;
      highp vec2 cf = fwidth(cp);
      mediump float n0 = texture(tSkyN, cp * vec2(0.05, 0.13)).r, n1 = mix(0.532, texture(tSkyN, cp * vec2(0.17, 0.4) + 0.3).g, 1.0 - smoothstep(0.03, 0.1, length(cf * vec2(0.17, 0.4)))), n2 = mix(0.5, texture(tSkyN, cp * vec2(0.5, 1.1) + 0.7).r, 1.0 - smoothstep(0.02, 0.07, length(cf * vec2(0.5, 1.1))));
      mediump float ov = uSkyK.z, d = smoothstep(0.5 - 0.46 * ov, 0.86 - 0.24 * ov, n0 * 0.62 + n1 * 0.32 + n2 * 0.16) * (1.0 - exp(-el / 2.5)) * mix(uSkyP.w, 1.0, ov);
      mediump vec3 cc = mix(uSkyH, vec3(1.0), 0.35) * (0.62 + 0.38 * (1.0 - night)) + uSkyG * (vis * (1.6 * exp(-th / 12.0) + 0.5 * uSkyK.y));
      cc = mix(cc, mix(uSkyD, uSkyC, 0.2 + 0.6 * n1) * (0.94 - 0.4 * night), ov);
      c = mix(c, cc, d * mix(0.72, 0.96, ov));
    }
    if (el < 0.6) {
      highp float se = min(el, -0.3);
      highp vec2 nd = uv * 2.0 - 1.0;
      highp vec2 fH = normalize(uLRz.xz + vec2(0.0, 0.0001)), rH = normalize(uLRx.xz + vec2(0.0001, 0.0));
      highp float tv = tan(radians(uSkyA.y * 0.5)), pv = atan(max(2.0 * uSkyA.x - 1.0, 0.02) * tv), cv = cos(pv), sv = sin(pv);
      highp vec3 rd = vec3(fH.x * cv, -sv, fH.y * cv) + vec3(rH.x, 0.0, rH.y) * (nd.x * uSkyA.z * tv) + vec3(fH.x * sv, cv, fH.y * sv) * (nd.y * tv);
      highp float hv = max(uLCam.y + 70.0, 4.0);
      highp vec2 cv0 = uLCam.xz + uLRz.xz * (hv / max(-uLRz.y, 0.05)) - fH * (hv * cv / sv);
      highp float tH = min(hv / max(-rd.y, 0.0001), 9000.0 / length(rd)), dist = tH * length(rd);
      highp vec2 pp = (cv0 + rd.xz * tH) * 0.004 + uSkyP.y * vec2(0.0006, 0.0009);
      highp vec2 ls = normalize(uLDir.xz + vec2(0.0001, 0.0));
      mediump float fp = length(fwidth(pp)) / max(fwidth(uv.y) * 720.0, 1e-5), b0 = seaD(pp, fp), b1 = seaD(pp - ls * 0.05, fp);
      mediump float eW = 0.26 * smoothstep(0.006, 0.05, fp), cov = smoothstep(0.34 - eW, 0.58 + eW, b0), lit = clamp(0.52 + (b0 - b1) * 4.2 * (1.0 - smoothstep(0.008, 0.05, fp)), 0.0, 1.0);
      mediump float tops = smoothstep(0.55, 0.85, b0);
      mediump vec3 sea = mix(uSkyGap, mix(uSkyD, uSkyC, lit), cov) * (0.92 + 0.12 * tops);
      sea += uSkyG * (vis * (0.35 * lit + 0.12) * exp(-th / 22.0) * cov);
      sea += uSkyC * (0.25 * smoothstep(0.42, 0.3, b0) * cov * lit * vis);
      sea = mix(mix(uSkyGap, uSkyD, 0.55), sea, 1.0 - 0.5 * night);
      sea = mix(sea, c, 0.7 * smoothstep(200.0, 3200.0, dist));
      mediump float hz = exp(se / 6.0);
      sea = mix(sea, c, hz);
      c = mix(c, sea, smoothstep(0.6, -0.4, el));
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;function Y(){const c=new Uint8Array(g*g*4),e=(t,a,s)=>{let u=Math.imul(t,374761393)+Math.imul(a,668265263)+Math.imul(s,1442695041)|0;return u=Math.imul(u^u>>>13,1274126177),((u^u>>>16)>>>0)/4294967296},l=(t,a)=>(t%a+a)%a,r=new Map,A=(t,a,s)=>{let u=r.get(a);if(u)return u;r.set(a,u=new Float64Array(t*t*2));for(let o=0;o<t;o++)for(let i=0;i<t;i++)u.set(s(i,o),(o*t+i)*2);return u},M=t=>t*t*t*(t*(t*6-15)+10),z=(t,a,s,u)=>{const o=Math.floor(t),i=Math.floor(a),k=t-o,y=a-i,h=A(s,u,(p,S)=>{const d=e(p,S,u)*Math.PI*2;return[Math.cos(d),Math.sin(d)]}),n=(p,S)=>{const d=(l(i+S,s)*s+l(o+p,s))*2;return h[d]*(k-p)+h[d+1]*(y-S)},m=M(k),v=M(y);return f(f(n(0,0),n(1,0),m),f(n(0,1),n(1,1),m),v)},x=(t,a,s,u)=>{const o=A(s,u,(h,n)=>[.7*e(h,n,u),.7*e(h,n,u+7)]),i=Math.floor(t),k=Math.floor(a);let y=1e9;for(let h=-1;h<=1;h++)for(let n=-1;n<=1;n++){const m=i+n,v=k+h,p=(l(v,s)*s+l(m,s))*2,S=m+.15+o[p]-t,d=v+.15+o[p+1]-a,q=S*S+d*d;q<y&&(y=q)}return Math.sqrt(y)};for(let t=0;t<g;t++)for(let a=0;a<g;a++){const s=a/g,u=t/g,o=(t*g+a)*4,i=.5+.62*(z(s*8,u*8,8,1)*.66+z(s*16,u*16,16,2)*.34),k=Math.pow(w(1-x(s*6,u*6,6,3)*1.05),1.35)*.72+Math.pow(w(1-x(s*12,u*12,12,4)*1.1),1.5)*.28;c[o]=Math.round(w(i)*255),c[o+1]=Math.round(w(k*1.15)*255),c[o+2]=Math.round(w(.5+.7*z(s*4,u*4,4,5))*255),c[o+3]=Math.round(w(.5+.7*z(s*4,u*4,4,6))*255)}return c}let G=null;const Z=()=>G||(G=Y());function T({THREE:c,U:e,frag:l}){const r=new c.Texture;r.image={data:Z(),width:g,height:g},r.isDataTexture=!0,r.format=1023,r.type=1009,r.wrapS=r.wrapT=1e3,r.magFilter=1006,r.minFilter=1008,r.generateMipmaps=!0,r.flipY=!1,r.needsUpdate=!0;const A={...e,tSkyN:{value:r}},M=new c.BufferGeometry;M.setAttribute("position",new c.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));const z=new c.ShaderMaterial({uniforms:A,vertexShader:"void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }",fragmentShader:l+W,depthWrite:!1,depthTest:!0,fog:!1}),x=new c.Mesh(M,z);x.frustumCulled=!1,x.renderOrder=1e9,x.raycast=()=>{},x.userData.noCast=!0,x.matrixAutoUpdate=!1;const t=(o,i)=>o.value.set(i[0],i[1],i[2]);let a="";function s(o,i,k,y){const h=Math.round(o*400)+"|"+Math.round(i*400)+"|"+Math.round(y*50);if(h===a)return;a=h;const n=w(i*1.6)*(1-o),m={};for(const v of["zen","hor","glow","sun","lit","sh","gap"]){let p=N(b.day[v],b.night[v],o);if(p=N(p,b.gold[v],n),p=N(p,b.dusk[v],k*(1-o*.6)),y>0){const S=(p[0]+p[1]+p[2])/3*(v==="sun"||v==="glow"?1:.9),d=y*.85;p=[f(p[0],S*.97,d),f(p[1],S,d),f(p[2],S*1.07,d)]}m[v]=p}y>0&&(m.zen=N(m.zen,m.hor,y*.55)),t(e.uSkyZ,m.zen),t(e.uSkyH,m.hor),t(e.uSkyG,m.glow),t(e.uSkySun,m.sun),t(e.uSkyC,m.lit),t(e.uSkyD,m.sh),t(e.uSkyGap,m.gap),e.uSkyP.value.w=f(f(b.day.cir,b.night.cir,o),b.gold.cir,n)*(1+.6*y)}function u({on:o,n:i,gold:k,w:y,rain:h,meteors:n=0,rainbow:m=0,sunEl:v,sunU:p,sunV:S,sunVis:d,hor:q,aspect:H,yaw:L,time:C,panX:D,moonU:R,moonV:F,moonVis:K,moonPh:_}){x.visible=o,s(i,k,y,h),e.uSkyA.value.set(1-q,80,H,o?1:0),e.uSkyS.value.set(p,S,v,d*(1-.85*h)),e.uSkyM.value.set(R,F,_,K*(1-.8*h)),e.uSkyP.value.x=-L,e.uSkyP.value.y=C,e.uSkyP.value.z=D,e.uSkyF.value=n*(1-h),e.uSkyR.value=m*(1-h),e.uSkyK.value.set(P(.3,.85,i),w(k*1.6)*(1-i),h,y*(1-i)*.8)}return{mesh:x,update:u,tex:r}}export{b as SKYC,W as SKY_FS,O as SKY_GLSL,T as createSky,Z as skyNoise,B as skyUniforms};