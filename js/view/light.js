import{clamp01 as Ne,sstep as I,lerpN as ve}from"./gfx.js";import{WIND as Ce,WIND_GLSL as Qe}from"../models.js";import{Q_COR as Xe,Q_SW as Ye,Q_LIFT as $e}from"./veg-batch.js";const ie=Math.PI/180,q=(u,p,K)=>[ve(u[0],p[0],K),ve(u[1],p[1],K),ve(u[2],p[2],K)],L={day:{sun:[.7,.62,.46],sky:[.45,.51,.61],gnd:[.42,.42,.38]},gold:{sun:[1.3,.86,.4],sky:[.46,.46,.6],gnd:[.46,.4,.36]},dusk:{sun:[1.1,.56,.34],sky:[.5,.45,.66],gnd:[.42,.36,.46]},moon:{sun:[.33,.42,.66],sky:[.3,.36,.63],gnd:[.28,.275,.5]}},Ze=(()=>{const u=47*ie,p=300*ie;return[Math.sin(p)*Math.cos(u),Math.sin(u),Math.cos(p)*Math.cos(u)]})(),ot=`
  uniform highp sampler2DShadow tLSh; uniform sampler2D tLamp;
  uniform highp mat4 uLVP; uniform highp vec3 uLDir; uniform highp vec4 uLSh, uLamp; uniform highp vec3 uLCl;
  uniform mediump vec3 uLSun, uLSky, uLGnd; uniform mediump vec2 uLampK; uniform mediump float uLK, uLMist;
  mediump float lMN(highp vec2 p) {
    highp vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    highp vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7)))) * 43758.5453);
    return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
  }
  mediump vec3 lMist(mediump vec3 c, highp vec3 wp) {
    if (uLMist <= 0.0) return c;
    highp vec2 q = wp.xz * 0.09 + uSkyP.y * vec2(0.021, 0.008);
    mediump float n = lMN(q) * 0.65 + lMN(q * 2.7 + 5.3) * 0.35;
    mediump float m = (1.0 - smoothstep(-0.3, 0.45 + 1.3 * n, wp.y)) * smoothstep(0.34, 0.8, n);
    return mix(c, uLSky * 0.95 + uLSun * 0.3, clamp(m * uLMist * 0.55, 0.0, 0.5));
  }
  mediump float lCloud(highp vec2 p) {
    if (uLCl.z <= 0.0) return 1.0;
    highp vec2 q = p - uLCl.xy;
    mediump float n = sin(q.x * 0.19 + 1.3) * sin(q.y * 0.23) + 0.6 * sin((q.x + q.y * 1.7) * 0.13 + 4.0) + 0.35 * sin(q.x * 0.41 - q.y * 0.37);
    return 1.0 - smoothstep(0.35, 1.0, n) * uLCl.z;
  }
  mediump float lShadow(highp vec3 wp) {
    if (uLSh.z <= 0.0) return 1.0;
    highp vec3 q = (uLVP * vec4(wp, 1.0)).xyz;
    mediump vec2 e = abs(q.xy * 2.0 - 1.0); mediump float f = max(e.x, e.y);
    if (f >= 1.0 || q.z >= 1.0) return 1.0;
    highp float S = uLSh.x, t = 1.0 / S; highp vec2 uv = q.xy * S, b = floor(uv + 0.5), s = uv + 0.5 - b; b = (b - 0.5) * t;
    mediump float o;
    if (uLSh.w > 0.5) {
      highp vec2 w0 = 4.0 - 3.0 * s, w2 = 1.0 + 3.0 * s, a = ((3.0 - 2.0 * s) / w0 - 2.0) * t, c = ((3.0 + s) / 7.0) * t, d = (s / w2 + 2.0) * t;
      o = w0.x * w0.y * textureLod(tLSh, vec3(b + a, q.z), 0.0) + 7.0 * w0.y * textureLod(tLSh, vec3(b + vec2(c.x, a.y), q.z), 0.0) + w2.x * w0.y * textureLod(tLSh, vec3(b + vec2(d.x, a.y), q.z), 0.0);
      o += w0.x * 7.0 * textureLod(tLSh, vec3(b + vec2(a.x, c.y), q.z), 0.0) + 49.0 * textureLod(tLSh, vec3(b + c, q.z), 0.0) + w2.x * 7.0 * textureLod(tLSh, vec3(b + vec2(d.x, c.y), q.z), 0.0);
      o += w0.x * w2.y * textureLod(tLSh, vec3(b + vec2(a.x, d.y), q.z), 0.0) + 7.0 * w2.y * textureLod(tLSh, vec3(b + vec2(c.x, d.y), q.z), 0.0) + w2.x * w2.y * textureLod(tLSh, vec3(b + d, q.z), 0.0);
      o /= 144.0;
    } else {
      highp vec2 w0 = 3.0 - 2.0 * s, w1 = 1.0 + 2.0 * s, a = ((2.0 - s) / w0 - 1.0) * t, c = (s / w1 + 1.0) * t;
      o = (w0.x * w0.y * textureLod(tLSh, vec3(b + a, q.z), 0.0) + w1.x * w0.y * textureLod(tLSh, vec3(b + vec2(c.x, a.y), q.z), 0.0)
        + w0.x * w1.y * textureLod(tLSh, vec3(b + vec2(a.x, c.y), q.z), 0.0) + w1.x * w1.y * textureLod(tLSh, vec3(b + c, q.z), 0.0)) / 16.0;
    }
    return 1.0 - (1.0 - o) * uLSh.z * (1.0 - smoothstep(0.9, 1.0, f));
  }
  mediump vec3 lLamps(highp vec3 wp, mediump vec3 N) {
    if (uLampK.x <= 0.0) return vec3(0.0);
    mediump vec4 f = textureLod(tLamp, (wp.xz + N.xz * 0.5 - uLamp.xy) * uLamp.zw, 0.0);
    mediump float hi = smoothstep(0.9, 2.4, wp.y) * 0.82, top = smoothstep(0.25, 1.1, wp.y) * max(N.y, 0.0) * 0.86;
    mediump vec3 lc = f.rgb * f.rgb * (2.4 * uLampK.x * (1.0 + uLampK.y * f.a) * (1.0 - hi) * (1.0 - top));
    gLamp = clamp(lc.r * 1.6, 0.0, 1.0);
    return lc;
  }
  mediump vec3 lAmb(mediump vec3 N) { return mix(uLGnd, uLSky, N.y * 0.5 + 0.5); }
  mediump vec3 lSoft(mediump vec3 c) { mediump float m = max(c.r, max(c.g, c.b)), x = m - 0.8; return x > 0.0 ? c * ((0.8 + x / (1.0 + x * 2.2)) / m) : c; }
`,at=`
  const mediump vec3 VEG_L = vec3(-0.4494, 0.799, 0.3995);
  uniform highp vec3 uLCam, uLRx, uLRy, uLRz;
  highp vec3 lWorld() { highp vec2 n = gl_FragCoord.xy * uGInvRes * 2.0 - 1.0; return uLCam + (uLRz + uLRx * n.x + uLRy * n.y) / gl_FragCoord.w; }
  uniform mediump float uLWet, uLFrost, uLSnow;
  mediump vec3 lFrost(highp vec3 wp, mediump vec3 c, mediump vec3 b) {
    if (uLFrost + uLSnow <= 0.0) return c;
    highp vec2 ti = floor(wp.xz * 8.0);
    highp float h = fract(sin(dot(ti, vec2(41.31, 17.77))) * 43758.5453), ph = fract(uSkyP.y * 0.3 + h * 11.0);
    mediump float gr = smoothstep(0.0, 0.06, b.g - max(b.r, b.b)), mx = max(b.r, max(b.g, b.b));
    mediump float sn = uLSnow * smoothstep(0.6, 0.78, mx) * (1.0 - smoothstep(0.1, 0.2, (mx - min(b.r, min(b.g, b.b))) / max(mx, 0.01)));
    if (uLFrost > 0.0) c = mix(c, vec3(0.8, 0.87, 0.96) * (dot(c, vec3(0.3, 0.55, 0.15)) * 1.3 + 0.05), uLFrost * gr * (0.3 + 0.25 * fract(h * 3.17)));
    if (sn <= 0.0) return c;
    mediump float f = step(0.955, fract(h * 7.31)) * smoothstep(0.0, 0.2, ph) * (1.0 - smoothstep(0.2, 0.6, ph)) * smoothstep(0.5, 0.8, dot(c, vec3(0.3, 0.55, 0.15)));
    if (f <= 0.0) return c;
    highp vec3 V = normalize(vec3((ti.x + 0.5) * 0.125, wp.y, (ti.y + 0.5) * 0.125) - uLCam);
    mediump float sp = 0.6 + 1.4 * pow(max(dot(reflect(V, vec3(0.0, 1.0, 0.0)), uLDir), 0.0), 4.0);
    return c + vec3(1.0, 0.98, 0.93) * (f * sn * (0.14 + 0.36 * smoothstep(0.6, 2.0, sp)));
  }
  mediump vec3 lWet(highp vec3 wp, mediump vec3 N, mediump vec3 c, mediump float pud) {
    mediump float wt = uLWet * uSkyA.w;
    if (wt <= 0.0) return c;
    mediump float up = smoothstep(0.55, 0.95, N.y);
    c *= 1.0 - 0.14 * wt * (0.4 + 0.6 * up);
    if (pud < 0.5) c += mix(uSkyH, uSkyZ, 0.4) * (0.07 * wt * up);
    c += lLamps(wp, N) * (0.22 * wt * up);
    if (pud > 0.0) {
      highp vec2 ti = floor(wp.xz * 8.0), q = (ti + 0.5) * 0.125;
      mediump float n = sin(q.x * 1.9 + sin(q.y * 0.7) * 2.0) * sin(q.y * 1.6 + 0.8) + 0.45 * sin((q.x + q.y) * 3.1 + 1.7);
      mediump float pd = step(0.9, n) * step(0.8, up) * step(c.g * 1.04, c.r) * smoothstep(0.35, 0.9, wt);
      if (pd > 0.0) {
        mediump vec3 sk = mix(uSkyH, uSkyZ, 0.25) * vec3(0.94, 0.98, 1.06);
        highp float h = fract(sin(dot(ti, vec2(12.9898, 78.233))) * 43758.5453), ph = fract(uSkyP.y * 0.7 + h * 7.0);
        mediump float rp = step(0.7, fract(h * 13.7)) * smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.05, 0.3, ph));
        mediump vec3 pw = n > 0.99 ? mix(c * 0.5, sk, 0.68) + sk * (0.28 * rp) : c * 0.6;
        c = mix(c, pw, pd);
      }
    }
    return c;
  }
  mediump vec3 lMacro(highp vec3 wp, mediump vec3 c) {
    highp vec2 q = wp.xz * 0.13;
    mediump float m = sin(q.x * 1.7 + sin(q.y * 1.1) * 1.4) * sin(q.y * 1.3 + 0.6) * 0.6 + 0.4 * sin((q.x - q.y) * 2.3 + 2.1);
    mediump float gr = smoothstep(0.0, 0.08, c.g - max(c.r, c.b));
    return c * mix(vec3(1.0), m > 0.0 ? vec3(1.06, 1.03, 0.9) : vec3(0.9, 0.96, 0.95), abs(m) * gr * 0.75);
  }
  mediump vec3 lNormal(highp vec3 wp) { highp vec3 n = normalize(cross(dFdx(wp), dFdy(wp))); return dot(n, wp - uLCam) > 0.0 ? -n : n; }
  mediump vec3 lFace(highp vec3 wp, mediump vec3 N, mediump float wrap) {
    mediump float d = (dot(N, uLDir) + wrap) / (1.0 + wrap), s = d > 0.0 ? lShadow(wp + N * uLSh.y) * lCloud(wp.xz) : 0.0;
    return lAmb(N) + uLSun * (max(d, 0.0) * s) + lLamps(wp, N);
  }
  mediump vec3 lSurf(highp vec3 wp, mediump vec3 N, mediump vec3 G, mediump vec3 A, mediump float gl, mediump float me, mediump float ao) {
    mediump float nl = dot(N, uLDir), gd = dot(G, uLDir), s = nl > 0.0 && gd > -0.12 ? lShadow(wp + G * uLSh.y) * lCloud(wp.xz) * smoothstep(-0.12, 0.12, gd) : 0.0;
    gl = mix(gl, 0.85, uLWet * uSkyA.w * 0.55);
    highp vec3 V = normalize(uLCam - wp), H = normalize(V + uLDir);
    mediump float nv = max(dot(N, V), 0.0), f5 = pow(1.0 - nv, 5.0), pw = exp2(1.5 + gl * 6.5), sp = pow(max(dot(N, H), 0.0), pw) * (pw + 8.0) * 0.04 * s * max(nl, 0.0);
    mediump vec3 F0 = mix(vec3(0.04), A, me), F = F0 + (max(vec3(gl), F0) - F0) * f5, R = reflect(-V, N);
    mediump vec3 env = mix(uLGnd * 0.45, mix(uSkyH, uSkyZ, clamp(R.y, 0.0, 1.0)) * (uLSky * 0.8 + 0.3 * uLSun), smoothstep(-0.25, 0.3, R.y));
    env = mix(env, vec3(dot(env, vec3(0.36, 0.44, 0.2))) * vec3(1.5, 1.42, 1.3), me * 0.8);
    mediump vec3 d = A * (1.0 - 0.45 * me) * (lAmb(N) * (1.14 * ao) + uLSun * (max(nl, 0.0) * s * mix(1.0, ao, 0.3)) + lLamps(wp, N) * mix(1.0, ao, 0.5));
    return d + env * F * (ao * gl * (0.6 + me * 0.9)) + min(uLSun * F * sp, vec3(0.9));
  }
  mediump float lBake(mediump vec3 N, mediump vec4 sd) {
    mediump vec2 a = abs(N.xz); mediump float t = a.x + a.y;
    if (t < 0.02) return 1.0;
    mediump float s = (a.x * (N.x > 0.0 ? sd.y : sd.w) + a.y * (N.z > 0.0 ? sd.z : sd.x)) / t;
    return mix(s, 1.0, max(N.y, 0.0) * max(N.y, 0.0));
  }
`,it=`
  uniform highp vec3 uLDir;
  varying highp vec4 vLP, vLQ;
  void lCard(highp vec3 foot, highp float h, highp float own) {
    vLP = vec4(foot + vec3(0.0, 0.12 + h * 0.5, 0.0) + uLDir * own, 0.34 + 0.62 * uLDir.y); vLQ = vec4(foot.x, foot.y + h, foot.z, 0.0);
  }
  void lCrown(highp vec3 p, highp vec3 foot) {
    highp vec2 r = p.xz - foot.xz; highp vec3 N = normalize(vec3(r.x, 0.55 + 0.25 * length(r), r.y));
    vLP = vec4(p + uLDir * 0.75 + vec3(0.0, 0.1, 0.0), 0.34 + 0.76 * max(0.35 + 0.65 * dot(N, uLDir), 0.0)); vLQ = vec4(p, 0.3);
  }
`,rt=`
  varying highp vec4 vLP, vLQ;
  mediump vec3 lCardLitT(mediump float tr) {
    mediump float s = lShadow(vLP.xyz) * lCloud(vLQ.xz);
    mediump float bl = tr > 0.0 ? tr * s * pow(max(dot(normalize(vLQ.xyz - cameraPosition), uLDir), 0.0), 3.0) : 0.0;
    return mix(uLGnd, uLSky, 0.81) + uLSun * (vLP.w * mix(vLQ.w, 1.0, s) + bl) + lLamps(vLQ.xyz, vec3(uLDir.x, 0.0, uLDir.z) * 0.2);
  }
  mediump vec3 lCardLit() { return lCardLitT(0.0); }
`,Je={model:"highp vec3 lP = lWorld(); if (vMm.z > 0.5) { mN = normalize(mN + uLDir * 0.7); mNg = mN; mAl *= 1.25; } gl_FragColor.rgb = lWet(lP, mNg, lSoft(lSurf(lP, mN, mNg, mAl, mGl, mMe, mAo)), 0.0);",cliff:"highp vec3 lP = lWorld(); mediump vec3 lN = lNormal(lP); gl_FragColor.rgb = lSoft(gl_FragColor.rgb / lBake(lN, vec4(0.55, 0.62, 0.78, 0.82)) * lFace(lP, lN, 0.1));",wall:"highp vec3 lP = lWorld(); mediump vec3 lN = lNormal(lP); gl_FragColor.rgb = lSoft(gl_FragColor.rgb / lBake(lN, vec4(1.0, 0.8, 0.72, 0.92)) * lFace(lP, lN, 0.1));",ground:"highp vec3 lP = lWorld(); mediump vec3 lN = lNormal(lP); gl_FragColor.rgb = lWet(lP, lN, lFrost(lP, lSoft(lMacro(lP, gl_FragColor.rgb) * lFace(lP, lN, 0.0)), gl_FragColor.rgb), 1.0);",water:"highp vec3 lP = lWorld(); gl_FragColor.rgb = lSoft(gl_FragColor.rgb);",up:"highp vec3 lP = lWorld(); gl_FragColor.rgb = lSoft(gl_FragColor.rgb * lFace(lP, vec3(0.0, 1.0, 0.0), 0.0));"},ut=u=>"if (uLK > 0.5) { "+Je[u]+` gl_FragColor.rgb = lMist(gl_FragColor.rgb, lP); }
`,De="void main() { gl_FragColor = vec4(1.0); }",Pe="uniform sampler2D map; varying vec2 vUv; void main() { if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(1.0); }",_e=u=>`attribute vec2 corner; attribute float sway; attribute vec4 vc; attribute vec3 grow;
  uniform float uGrow, uGDur, uGrassK, uGT; uniform vec3 uRight; ${u?"varying vec2 vUv;":""}
  ${Qe}
  void main() {
    ${u?"vUv = uv;":""}
    float g = 1.0; if (grow.z > 0.5) g = clamp((uGrow - grow.z) / uGDur, 0.02, 1.0);
    vec3 ft = vec3(grow.x, 0.0, grow.y), p = grow.z > 0.5 ? ft + (position - ft) * g : position; vec2 cr = corner * ${Xe.toFixed(1)} * g;
    float swv = sway * ${Ye.toFixed(1)}, h = cr.y + vc.w * ${$e.toFixed(1)} * g;
    p += uRight * cr.x; p.y += cr.y;
    if (swv > 0.0) {
      vec2 fp = (grow.z > 0.5 || grow.x != 0.0 || grow.y != 0.0) ? grow.xy : position.xz;
      float amp = windAmp(position.xz, uWindT), ph = fract(sin(dot(fp, vec2(0.1291, 0.7833))) * 4.0) * 6.2832, wave = 0.5 + 0.5 * sin(dot(position.xz, WDIR) * 0.9 - uGT * 2.3 + ph * 0.3);
      p.xz += WDIR * (min(swv, 1.0) * h * 0.16 * uGrassK * (max(amp - 0.3, 0.0) * (0.6 + 0.4 * wave) + 0.3 * sin(uGT * 1.9 + ph)));
    }
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;function lt({THREE:u,renderer:p,scene:K,camera:re,GRASS:he,grow:fe}){const h=(e=0,t=0,o=0)=>new u.Vector3(e,t,o),g=new u.Texture;g.image={data:new Uint8Array(4),width:1,height:1},g.isDataTexture=!0,g.format=1023,g.type=1009,g.generateMipmaps=!1,g.minFilter=g.magFilter=1006,g.flipY=!1,g.needsUpdate=!0;const l={tLSh:{value:null},tLamp:{value:g},uLVP:{value:re.projectionMatrix.clone()},uLDir:{value:h(0,1,0)},uLSh:{value:[4,.03,0,0]},uLamp:{value:[0,0,1,1]},uLCl:{value:h()},uLSun:{value:h()},uLSky:{value:h(1,1,1)},uLGnd:{value:h(1,1,1)},uLampK:{value:new u.Vector2(0,0)},uLK:{value:0},uLWet:{value:0},uLFrost:{value:0},uLSnow:{value:0},uLMist:{value:0},uLCam:{value:h()},uLRx:{value:h()},uLRy:{value:h()},uLRz:{value:h()},uLBlob:{value:1}};let w=null,R=0,U=!1,ue=0;function ge(e){if(w&&R===e)return;w&&(w.depthTexture.dispose(),w.dispose());const t=new u.Texture;t.isDepthTexture=!0,t.image={width:e,height:e},t.format=1026,t.type=1014,t.minFilter=t.magFilter=1006,t.generateMipmaps=!1,t.flipY=!1,w=new u.WebGLRenderTarget(e,e,{minFilter:1003,magFilter:1003,format:1028,depthBuffer:!0,stencilBuffer:!1,generateMipmaps:!1}),w.depthTexture=t,w.texture.generateMipmaps=!1,R=e,U=!1,ue=0,l.tLSh.value=t,l.uLSh.value[0]=e}function xe(){const e=p.getContext(),t=p.properties.get(w.depthTexture).__webglTexture;if(t){p.state.bindTexture(e.TEXTURE_2D,t);for(const[o,i]of[[e.TEXTURE_COMPARE_MODE,e.COMPARE_REF_TO_TEXTURE],[e.TEXTURE_COMPARE_FUNC,e.LEQUAL],[e.TEXTURE_MIN_FILTER,e.LINEAR],[e.TEXTURE_MAG_FILTER,e.LINEAR]])e.texParameteri(e.TEXTURE_2D,o,i);U=!0}}const le={value:h(1,0,0)},B={polygonOffset:!0,polygonOffsetFactor:1.6,polygonOffsetUnits:4},me=new u.ShaderMaterial({...B,side:u.DoubleSide,vertexShader:"void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:De}),Le=e=>({map:{value:e},uRight:le,uGrow:fe.t,uGDur:fe.dur,uGrassK:he.k,uGT:he.t,uWindT:Ce.time,uWindK:Ce.k}),we=new u.ShaderMaterial({...B,side:u.DoubleSide,uniforms:Le(null),vertexShader:_e(!1),fragmentShader:De}),ye=new Map,Se=e=>{let t=ye.get(e);return t||ye.set(e,t=new u.ShaderMaterial({...B,side:u.DoubleSide,uniforms:Le(e),vertexShader:_e(!0),fragmentShader:Pe})),t},Z=new u.ShaderMaterial({...B,side:u.DoubleSide,uniforms:{map:{value:null}},vertexShader:"varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:Pe}),ne=new u.PlaneGeometry(1,1),se=new u.Scene;se.autoUpdate=!1;const v=new u.OrthographicCamera(-1,1,1,-1,1,170),J=[];let O=0;const Me=()=>{let e=J[O];return e||(e=new u.Mesh(ne,me),e.matrixAutoUpdate=!1,e.userData.own=e.matrixWorld,J.push(e),se.add(e)),O++,e.visible=!0,e};function ke(e){const t=e.material;if(!t.map||t.userData.screen||t.userData.noGrade||t.opacity<.4||!t.depthTest)return;const o=e.matrixWorld.elements,i=Math.hypot(o[0],o[1],o[2]),s=Math.hypot(o[4],o[5],o[6]),r=Me(),n=le.value,a=r.userData.own.elements,f=(.5-e.center.x)*i,d=(.5-e.center.y)*s;a[0]=n.x*i,a[1]=0,a[2]=n.z*i,a[4]=0,a[5]=s,a[6]=0,a[8]=-n.z,a[9]=0,a[10]=n.x,a[12]=o[12]+n.x*f,a[13]=o[13]+d,a[14]=o[14]+n.z*f,r.matrixWorld=r.userData.own,r.geometry=ne,r.material=Z,r.frustumCulled=!0,r.userData.map=t.map,r.onBeforeRender=qe}function qe(){Z.uniforms.map.value=this.userData.map,Z.uniformsNeedUpdate=!0}const H=new u.ShaderMaterial({...B,side:u.DoubleSide,uniforms:{uTop:{value:0}},vertexShader:"varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }",fragmentShader:"uniform float uTop; varying float vY; void main() { if (vY > uTop) discard; gl_FragColor = vec4(1.0); }"});function We(){H.uniforms.uTop.value=this.userData.top,H.uniformsNeedUpdate=!0}const Te=()=>{},ce=e=>{const t=e.userData.cast;return!t||e.opacity<.2?null:t==="solid"?me:t==="veg"?we:t==="card"?Se(e.uniforms.map.value):null},ze=new Map;function Ge(e){const t=e.material;let o;if(Array.isArray(t)){if(o=ze.get(t[1]),o===void 0){const s=ce(t[0]),r=ce(t[1]);ze.set(t[1],o=s&&r?[s,r]:null)}}else o=ce(t);if(!o)return;const i=Me();i.geometry=e.geometry.userData.cast||e.geometry,i.material=o,i.matrixWorld=e.matrixWorld,i.frustumCulled=e.frustumCulled,i.onBeforeRender=Te,t.clippingPlanes&&t.clippingPlanes.length&&(i.material=H,i.userData.top=t.clippingPlanes[0].constant,i.onBeforeRender=We)}function be(e){if(!e.visible||e.userData.noCast)return;e.layers.mask&1&&(e.isMesh?Ge(e):e.isSprite&&ke(e));const t=e.children;for(let o=0;o<t.length;o++)be(t[o])}const b=[],E=[],j=h();function ee(e,t,o){E.length=0;for(let i=0;i<b.length;i++){const s=b[i],r=b[(i+1)%b.length],n=o*(s[e]-t),a=o*(r[e]-t);if(n>=0&&E.push(s),n>=0!=a>=0){const f=n/(n-a);E.push([s[0]+(r[0]-s[0])*f,s[1]+(r[1]-s[1])*f])}}b.length=0,b.push(...E)}let W=0;const F=[0,0];function Ae(e,t){const o=l.uLCam.value,i=l.uLRx.value,s=l.uLRy.value,r=l.uLRz.value;b.length=0;for(const[c,M]of[[-1,-1],[1,-1],[1,1],[-1,1]]){j.copy(r).addScaledVector(i,c*1.06).addScaledVector(s,M*1.06);const C=j.y<-.001?Math.min(t,-(o.y+2)/j.y):t;b.push([o.x+j.x*C,o.z+j.z*C])}if(ee(0,e[0]-1.5,1),ee(0,e[2]+1.5,-1),ee(1,e[1]-1.5,1),ee(1,e[3]+1.5,-1),b.length<3)return!1;let n=1e9,a=-1e9,f=1e9,d=-1e9;for(const[c,M]of b)n=Math.min(n,c),a=Math.max(a,c),f=Math.min(f,M),d=Math.max(d,M);F[0]=(n+a)/2,F[1]=(f+d)/2;let m=0;for(const[c,M]of b)m=Math.max(m,Math.hypot(c-F[0],M-F[1]));return m+=1.5,(m>W||m<W*.72)&&(W=Math.pow(1.14,Math.ceil(Math.log(m)/Math.log(1.14)))),!0}const T=h(),Q=h(),Re=h(0,1,0),pe=h();function Ue(){const e=l.uLDir.value;T.crossVectors(Re,e).normalize(),Q.crossVectors(e,T),le.value.copy(T);const t=2*W/R,o=Math.round((F[0]*T.x+F[1]*T.z)/t)*t,i=Math.round((F[0]*Q.x+F[1]*Q.z)/t)*t;pe.set(0,0,0).addScaledVector(T,o).addScaledVector(Q,i).addScaledVector(e,F[0]*e.x+F[1]*e.z+80),v.left=v.bottom=-W,v.right=v.top=W,v.updateProjectionMatrix(),v.position.copy(pe),v.matrix.makeBasis(T,Q,e).setPosition(pe),v.matrixAutoUpdate=!1,v.matrixWorld.copy(v.matrix),v.matrixWorldInverse.copy(v.matrixWorld).invert();const s=l.uLVP.value.multiplyMatrices(v.projectionMatrix,v.matrixWorldInverse),r=s.elements;for(let n=0;n<4;n++)for(let a=0;a<3;a++)r[n*4+a]=r[n*4+a]*.5+r[n*4+3]*.5;l.uLSh.value[1]=t*1.6+.012}const X={on:!1,strength:0,casts:0};function Ve({sunT:e,sunEl:t,night:o,gold:i,yaw:s,rain:r,wet:n=r,frost:a=0,snow:f=0,mist:d=0,cloud:m,time:c,lampK:M,calm:C}){const D=l.uLDir.value,P=I(0,9,t),G=I(.75,1,o)*(P>0?0:1),V=Ne(e),Y=I(0,1,V);let y,S,N,x;if(P>0||G<=0){const k=(13+47*Math.pow(Math.sin(Math.PI*V),.9))*ie,A=(180+s+48+264*Y)*ie;D.set(Math.sin(A)*Math.cos(k),Math.sin(k),Math.cos(A)*Math.cos(k));const $=Ne(i*1.6),de=Math.sin(Math.min(1,o)*Math.PI);y=q(q(L.day.sun,L.gold.sun,$),L.dusk.sun,de),S=q(q(L.day.sky,L.gold.sky,$),L.dusk.sky,de),N=q(q(L.day.gnd,L.gold.gnd,$),L.dusk.gnd,de),x=P;const je=(1-x)*.55*D.y;for(let ae=0;ae<3;ae++)S[ae]+=y[ae]*je*.7}else D.set(...Ze),y=L.moon.sun,S=L.dusk.sky,N=L.dusk.gnd,x=G;const _=I(.35,1,o);S=q(S,L.moon.sky,_),N=q(N,L.moon.gnd,_);const oe=1-.85*r;if(r>0){const k=r*.62*x*D.y,A=(y[0]+y[1]+y[2])/3;S=[S[0]+A*k,S[1]+A*k*1.02,S[2]+A*k*1.06],N=N.map($=>$+A*k*.7)}X.strength=x*oe,l.uLWet.value=n,l.uLFrost.value=a*(1-.5*r),l.uLMist.value=d*(1-.6*r),l.uLSnow.value=C?0:I(.05,1,f)*P*(1-r)*(1-o),l.uLSun.value.set(y[0]*x*oe,y[1]*x*oe,y[2]*x*oe),l.uLSky.value.set(...S),l.uLGnd.value.set(...N),l.uLCl.value.set(c*.42%1e5,c*.17%1e5,m*.62),l.uLampK.value.set(M,C?0:.5*Math.sin(c*11)+.35*Math.sin(c*17.3+1)+.15*Math.sin(c*31));const z=re.matrixWorld.elements,Fe=re.projectionMatrix.elements;l.uLCam.value.set(z[12],z[13],z[14]),l.uLRx.value.set(z[0],z[1],z[2]).multiplyScalar(1/Fe[0]),l.uLRy.value.set(z[4],z[5],z[6]).multiplyScalar(1/Fe[5]),l.uLRz.value.set(-z[8],-z[9],-z[10]),l.uLBlob.value=1-.55*X.strength}function Ie(e,t,o){ge(e.size),l.uLSh.value[3]=e.taps,l.uLK.value=1;const i=X.strength>.01&&Ae(t,o);if(l.uLSh.value[2]=i?1:0,!i&&U){ue=0;return}if(!(i&&U&&e.every>1&&ue++%e.every)){if(i&&Ue(),O=0,i)for(const s of K.children)be(s);for(let s=O;s<J.length;s++)J[s].visible=!1;X.casts=O,p.setRenderTarget(w),p.setClearColor(16777215,1),p.clear(),p.render(se,v),p.setRenderTarget(null),p.setClearColor(0,0),U||xe()}}function Ke(){l.uLK.value=0,l.uLBlob.value=1,R!==4&&(ge(4),p.setRenderTarget(w),p.clear(),p.setRenderTarget(null),xe())}let te=g;function Be(e,t){if(te!==g&&(te.dispose(),te=g),l.tLamp.value=g,!e.length)return;const o=Math.min(4,480/(Math.max(t[2]-t[0],t[3]-t[1])+12)),i=t[0]-6,s=t[1]-6,r=Math.min(1024,Math.ceil((t[2]-t[0]+12)*o)),n=Math.min(1024,Math.ceil((t[3]-t[1]+12)*o)),a=new Float32Array(r*n*4),f=new Uint8Array(r*n*4);for(const m of e){const c=m.r,M=(m.x-i)*o,C=(m.z-s)*o,D=Math.ceil(c*o);for(let P=Math.max(0,Math.floor(C-D));P<=Math.min(n-1,Math.ceil(C+D));P++)for(let G=Math.max(0,Math.floor(M-D));G<=Math.min(r-1,Math.ceil(M+D));G++){const V=(G+.5-M)/o,Y=(P+.5-C)/o,y=V*V+Y*Y,S=Math.sqrt(y);if(S>=c)continue;const N=1-y/(c*c);let x=m.s*N*N/(1+1.6*y);(m.nx||m.nz)&&(x*=I(-.35,.75,(V*m.nx+Y*m.nz+.12)/(S+.25)));const _=(P*r+G)*4;a[_]+=x*m.c[0],a[_+1]+=x*m.c[1],a[_+2]+=x*m.c[2],m.fire&&(a[_+3]=Math.max(a[_+3],x))}}for(let m=0;m<a.length;m+=4)if(!(!a[m]&&!a[m+1]&&!a[m+2]&&!a[m+3])){for(let c=0;c<3;c++)f[m+c]=Math.round(255*Math.sqrt(Math.min(1,a[m+c]/2.4)));f[m+3]=Math.round(255*Math.min(1,a[m+3]))}const d=new u.Texture;d.image={data:f,width:r,height:n},d.isDataTexture=!0,d.format=1023,d.type=1009,d.minFilter=d.magFilter=1006,d.generateMipmaps=!1,d.flipY=!1,d.needsUpdate=!0,te=d,l.tLamp.value=d,l.uLamp.value=[i,s,o/r,o/n]}function Oe(e){const t=new u.Scene,o=[me,we,Z,H,Se(e)].map(i=>new u.Mesh(ne,i));t.add(...o),p.compile(t,v),t.remove(...o)}return{U:l,frame:Ve,draw:Ie,off:Ke,setLamps:Be,lost:()=>{w&&(w.dispose(),w=null,R=0),U=!1},state:X,warm:Oe,get size(){return R},get radius(){return W}}}export{L as LIGHTS,rt as LIT_CARD,at as LIT_FS,ot as LIT_GLSL,it as LIT_VS,lt as createLight,ut as litLine};