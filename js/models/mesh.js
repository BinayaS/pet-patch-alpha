import{paintMats as ot,MAT as S,TN as D,TPU as nt}from"./mats.js";const mt=new Set(["wood","end","paint","bark","stone","rock","clay","tile","straw","iron","marble","dirt"].map(t=>S[t]));let X=null;function it(){if(X)return X;const{A:t,B:u,D:a}=ot(),v=o=>{const r=new THREE.Texture;return r.image={data:o,width:D,height:D,depth:a},r.isDataTexture2DArray=!0,r.format=1023,r.type=1009,r.wrapS=r.wrapT=r.wrapR=1e3,r.magFilter=1006,r.minFilter=1008,r.generateMipmaps=!0,r.flipY=!1,r.unpackAlignment=1,r.anisotropy=4,r.needsUpdate=!0,r};return X={a:v(t),b:v(u),bytes:t.length*8/3}}function yt(t,u=!1){if(!t.length)return null;const a=[1e9,1e9,1e9],v=[-1e9,-1e9,-1e9],o=[];for(const n of t){const f=n.m,T=[0,1,2].map(s=>Math.abs(f[s])*n.hx+Math.abs(f[3+s])*n.hy+Math.abs(f[6+s])*n.hz),M=[0,1,2].map(s=>f[9+s]-T[s]),E=[0,1,2].map(s=>f[9+s]+T[s]);for(let s=0;s<3;s++)a[s]=Math.min(a[s],M[s]),v[s]=Math.max(v[s],E[s]);o.push([n,M,E])}const r=a.map(n=>Math.floor(n)-4),l=v.map((n,f)=>Math.ceil(n)+4-r[f]),[p,c,m]=l,d=p*c*m,e=new Float32Array(d),i=p,g=p*c,y=.22;for(const[n,f,T]of o){const M=n.m,E=n.cyl,s=n.hx+y,F=n.hy+y,B=n.hz+y;for(let L=Math.floor(f[2]);L<T[2]+.5;L++)for(let N=Math.floor(f[1]);N<T[1]+.5;N++)for(let x=Math.floor(f[0]);x<T[0]+.5;x++){const P=x+.5-M[9],H=N+.5-M[10],I=L+.5-M[11],U=P*M[3]+H*M[4]+I*M[5];if(U>F||U<-F)continue;const _=P*M[0]+H*M[1]+I*M[2],C=P*M[6]+H*M[7]+I*M[8];if(E){let W=0;const $=U+n.hy+n.y0;for(let G=0;G+1<E.length;G++){const z=E[G],R=E[G+1],k=Math.min(z[1],R[1]),Y=Math.max(z[1],R[1]);if($>=k-.3&&$<=Y+.3){const rt=Y-k<1e-4?0:Math.max(0,Math.min(1,($-z[1])/(R[1]-z[1])));W=Math.max(W,Y-k<1e-4?Math.max(z[0],R[0]):z[0]+(R[0]-z[0])*rt)}}if(_*_+C*C>(W+y)*(W+y))continue}else if(_>s||_<-s||C>B||C<-B)continue;const q=x-r[0],K=N-r[1],O=L-r[2];q>=0&&K>=0&&O>=0&&q<p&&K<c&&O<m&&(e[q+i*K+g*O]=1)}}if(!u)for(let n=0;n<m;n++)for(let f=0;f<c&&f+r[1]<0;f++)e.fill(1,i*f+g*n,i*f+g*n+p);let A=e,w=new Float32Array(d);const b=(n,f,T,M,E,s)=>{for(let F=0;F<T;F++)for(let B=0;B<E;B++){const L=F*M+B*s;let N=0;for(let x=0;x<3&&x<n;x++)N+=A[L+x*f];for(let x=0;x<n;x++)x+3<n&&(N+=A[L+(x+3)*f]),x-4>=0&&(N-=A[L+(x-4)*f]),w[L+x*f]=N/7}[A,w]=[w,A]};b(p,1,c,i,m,g),b(c,i,p,1,m,g),b(m,g,p,1,c,i);const V=new Uint8Array(d);for(let n=0;n<d;n++)V[n]=Math.min(255,A[n]*255+.5);const h=new THREE.Texture;return h.image={data:V,width:p,height:c,depth:m},h.isDataTexture3D=!0,h.format=1024,h.type=1009,h.magFilter=h.minFilter=1006,h.generateMipmaps=!1,h.flipY=!1,h.unpackAlignment=1,h.needsUpdate=!0,{tex:h,org:r,dim:l,bytes:d}}let j=null;const ut=()=>j||(j=(()=>{const t=new THREE.Texture;return t.image={data:new Uint8Array(1),width:1,height:1,depth:1},t.isDataTexture3D=!0,t.format=1024,t.magFilter=t.minFilter=1006,t.generateMipmaps=!1,t.flipY=!1,t.unpackAlignment=1,t.needsUpdate=!0,{tex:t,org:[0,0,0],dim:[1,1,1]}})()),J={time:{value:0},k:{value:1}},lt=`
  uniform float uWindT, uWindK;
  const vec2 WDIR = vec2(0.894, 0.447);
  float windAmp(vec2 p, float t) {
    float ph = dot(p, WDIR);
    float w = 0.5 + 0.5 * sin(ph * 0.35 - t * 0.9 + sin(p.x * 0.11 - p.y * 0.07) * 1.2);
    float g = max(0.0, sin(ph * 0.13 - t * 0.5)); g = g * g * g;
    float f = 0.5 + 0.5 * sin(t * 2.3 + p.x * 0.8 + p.y * 0.6);
    return uWindK * (0.3 + 0.55 * w + 0.15 * f * w + 1.2 * g * (0.4 + 0.6 * w));
  }`,Q=2.6,ct=4.4;function st(t,u){const a=new Float32Array(t*4),v=[];for(let o=0;o<t;o++)a.set(u,o*4),v.push({get x(){return a[o*4]},get y(){return a[o*4+1]},get z(){return a[o*4+2]},get w(){return a[o*4+3]},set(r,l,p,c){return a[o*4]=r,a[o*4+1]=l,a[o*4+2]=p,a[o*4+3]=c,this}});return{value:a,e:v}}const tt={k:{value:1},pk:st(4,[0,0,-99,0])},et={uLit:{value:0},uCap:{value:0}},ft=`
  uniform float uLanK; uniform vec4 uLanP[4];
  float lanKick(vec2 xz, float t) {
    float a = 0.0;
    for (int i = 0; i < 4; i++) { vec4 q = uLanP[i]; float age = t - q.z;
      if (q.w != 0.0 && age >= 0.0 && age < ${Q.toFixed(1)} && abs(xz.x - q.x) < 0.02 && abs(xz.y - q.y) < 0.02) { float k = 1.0 - age / ${Q.toFixed(1)}; a += q.w * k * k * sin(age * ${ct.toFixed(1)}); } }
    return a;
  }
  vec3 lanternSway(vec3 p, vec4 pv, float t) {
    if (pv.w < 0.5) return p;
    float ph = fract(sin(dot(pv.xz, vec2(0.1291, 0.7833))) * 4.0) * 6.2832, amp = windAmp(pv.xz, t);
    float a = uLanK * (0.03 + 0.038 * amp + (0.028 + 0.012 * amp) * sin(t * 1.7 + ph) + 0.01 * sin(t * 2.9 + ph * 2.3)) + lanKick(pv.xz, t);
    vec3 r = p - pv.xyz; float al = dot(r.xz, WDIR), c = cos(a), s = sin(a), al2 = al * c - r.y * s, y2 = r.y * c + al * s;
    return pv.xyz + vec3(r.x + WDIR.x * (al2 - al), y2, r.z + WDIR.y * (al2 - al));
  }`;let Z=null;function At(t){Z=t}const pt=`
attribute vec4 aN, aT, aC; attribute vec2 aUv; attribute vec4 aM; varying highp vec3 vMp; varying highp vec2 vMuv; varying mediump vec3 vMn, vMt, vMon; varying mediump float vMh; varying mediump vec4 vMc; flat varying mediump vec4 vMm;`,dt=`#include <begin_vertex>
  vMp = position * 8.0; vMuv = aUv; vMc = aC; vMm = vec4(aM.x, aM.y / 255.0, aM.z, aM.w / 255.0); vMon = aN.xyz; vMn = mat3(modelMatrix) * aN.xyz; vMt = mat3(modelMatrix) * aT.xyz; vMh = aT.w;`,vt=`
  uniform mediump sampler2DArray tMA, tMB; uniform mediump sampler3D tMV; uniform highp vec3 uMVo, uMVd; uniform mediump float uMVk, uLit, uCap; uniform highp float uWindT;
  varying highp vec3 vMp; varying highp vec2 vMuv; varying mediump vec3 vMn, vMt, vMon; varying mediump float vMh; varying mediump vec4 vMc; flat varying mediump vec4 vMm;
  highp float mHash(highp vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`,gt=`
  highp vec2 mP = vMuv * ${nt.toFixed(1)};
  mediump float mLay = floor(vMm.x + 0.5);
  if (mLay == WATER_L) mP += vec2(uWindT * 1.3, sin(uWindT * 0.8) * 1.5);
  highp vec2 mdx = dFdx(mP), mdy = dFdy(mP), mfl = floor(mP), mg = mP - mfl, mfw = NOAA_V;
  highp vec2 mc = (mfl + 0.5 + clamp(mg / mfw, 0.0, 0.5) - clamp((1.0 - mg) / mfw, 0.0, 0.5)) / ${D.toFixed(1)};
  mdx /= ${D.toFixed(1)}; mdy /= ${D.toFixed(1)};
  mediump vec4 mA = textureGrad(tMA, vec3(mc, mLay), mdx, mdy), mB = textureGrad(tMB, vec3(mc, mLay), mdx, mdy);
  mediump float mEd = smoothstep(0.05, 0.24, 1.0 - length(vMn)) * clamp(1.45 - 1.1 * max(mfw.x, mfw.y), 0.4, 1.0);
  mediump vec3 mNg = normalize(vMn), mTg = normalize(vMt - mNg * dot(vMt, mNg)), mBg = cross(mNg, mTg) * (vMh < 0.0 ? -1.0 : 1.0);
  if (!gl_FrontFacing) { mNg = -mNg; }
  mediump vec2 mNt = mB.xy * 2.0 - 1.0;
  mediump vec3 mN = normalize(mTg * mNt.x + mBg * mNt.y + mNg * sqrt(max(0.05, 1.0 - dot(mNt, mNt))));
  mediump float mGl = mB.z, mMe = vMm.y * smoothstep(0.2, 0.4, mB.z), mAo = 1.0;
  mediump vec3 mAl = mA.rgb * mix(vec3(1.0), vMc.rgb * 1.06, mA.a);
  if (mLay == GLASS_L) mAl = mA.rgb;
  if (uMVk > 0.0) {
    mediump vec3 oN = normalize(vMon); highp vec3 vq = vMp - uMVo;
    mediump float o1 = texture(tMV, (vq + oN * 0.7) / uMVd).r, o2 = texture(tMV, (vq + oN * 3.0) / uMVd).r;
    mAo = (1.0 - 0.5 * smoothstep(0.44, 0.92, o1)) * (1.0 - 0.26 * smoothstep(0.08, 0.7, o2));
    mediump float gr = clamp(1.0 - vMp.y / 3.0, 0.0, 1.0) * (1.0 - abs(oN.y)) * step(0.5, uMVk);
    if (vMm.z > 0.5) mAo = mix(1.0, mAo, 0.35);
    else if (gr > 0.0 && mLay != GLASS_L && mLay != WATER_L) mAl *= mix(vec3(1.0), vec3(0.84, 0.8, 0.72), gr * gr);
  }
  mAo *= mix(1.0, clamp(mB.w * 2.0, 0.55, 1.12), 0.4);
  if (vMm.z < 0.5 && mLay != GLASS_L && mLay != WATER_L) mAl = min(mAl * (1.0 + 0.34 * mEd) + 0.035 * mEd, vec3(1.0));
  if (uCap > 0.0 && mLay == LEAF_L) mAl = mix(mAl, vec3(dot(mAl, vec3(0.3, 0.55, 0.15))) * vec3(0.94, 1.0, 0.9), 0.45 * uCap);
  if (uCap > 0.0 && vMm.w > 0.0) {
    highp vec3 sq = floor(vMp * 2.0) * 0.5;
    mediump float sn = sin(sq.x * 0.8 + sin(sq.z * 0.6) * 1.4) * sin(sq.z * 0.75 + sq.y * 0.6 + 1.0), sc = smoothstep(0.68, 0.8, mNg.y * vMm.w + sn * 0.13 + (mHash(floor(mP * 0.5)) - 0.5) * 0.16 + (uCap - 1.0) * 0.9);
    if (sc > 0.0 && uMVk > 0.0) { highp vec3 sv = vMp - uMVo; sc *= 1.0 - smoothstep(0.06, 0.2, max(texture(tMV, (sv + vec3(0.0, 5.5, 0.0)) / uMVd).r, max(texture(tMV, (sv + vec3(0.0, 8.5, 0.0)) / uMVd).r, texture(tMV, (sv + vec3(0.0, 12.0, 0.0)) / uMVd).r))); }
    mAl = mix(mAl, vec3(0.9, 0.94, 0.99), sc); mGl = mix(mGl, 0.2, sc); mMe *= 1.0 - sc; mN = normalize(mix(mN, mNg, sc * 0.8));
  }
  mediump float mEm = 0.0; mediump vec3 mEc = vec3(0.0);
  if (vMc.a > 0.0) {
    if (mLay == GLASS_L) { mEm = uLit * vMc.a; mEc = vMc.rgb * (0.72 + 0.5 * mA.a); }
    else { mEm = vMc.a > 0.75 ? 1.0 : uLit * 1.4 * min(1.0, vMc.a * 2.0); mEc = mA.rgb * vMc.rgb; }
  }
  mAl *= diffuseColor.rgb; mediump vec3 mSd = abs(mN);
  diffuseColor.rgb = mAl * mAo * mix((mSd.x * (mN.x > 0.0 ? 0.72 : 0.84) + mSd.z * (mN.z > 0.0 ? 0.9 : 0.66)) / max(mSd.x + mSd.z, 0.01), 1.04, max(mN.y, 0.0) * max(mN.y, 0.0));
`;let Mt=!1;function bt(t,u){const a=new THREE.MeshBasicMaterial;a.userData.cast="solid";const v=gt.replaceAll("WATER_L",S.water.toFixed(1)).replaceAll("GLASS_L",S.glass.toFixed(1)).replace("LEAF_L",S.leaf.toFixed(1)).replace("NOAA_V",Mt?"vec2(1e-3)":"max(abs(mdx) + abs(mdy), vec2(1e-3))");return a.onBeforeCompile=o=>{const r=it(),l=o.uniforms,p=t||ut();l.tMA={value:r.a},l.tMB={value:r.b},l.tMV={value:p.tex},l.uMVo={value:p.org},l.uMVd={value:p.dim},l.uMVk={value:t?1:0},l.uLit=et.uLit,l.uCap=et.uCap,l.uWindT=J.time,o.vertexShader=o.vertexShader.replace("#include <common>","#include <common>"+pt+(u?`
attribute vec4 aPv;`+lt+ft:"")).replace("#include <begin_vertex>",dt+(u?`
 transformed = lanternSway(transformed, aPv, uWindT);`:"")),u&&(l.uWindK=J.k,l.uLanK=tt.k,l.uLanP=tt.pk),o.fragmentShader=o.fragmentShader.replace("#include <common>","#include <common>"+vt).replace("#include <map_fragment>",v),Z&&Z(o),o.fragmentShader=o.fragmentShader.replace("gl_FragColor.rgb = applyWorldGrade(gl_FragColor.rgb);",`gl_FragColor.rgb = applyWorldGrade(gl_FragColor.rgb);
  if (mEm > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, mEc, mEm * (1.0 - gFog));`)},a.customProgramCacheKey=()=>u?"mdl6s":"mdl6",a}const xt=.16;function at(t,u){const a=new THREE.BufferGeometry;return a.setAttribute("position",t.attributes.position),a.setIndex(t.index),a.setDrawRange(0,u),a.boundingSphere=t.boundingSphere,a.boundingBox=t.boundingBox,t.userData.cast=a,t.addEventListener("dispose",()=>a.dispose()),t}function wt(t){let u=0,a=0,v=0;for(const{g:m}of t)u+=m.attributes.position.count,a+=m.userData.cast.drawRange.count,v+=m.index.count-m.userData.cast.drawRange.count;const o=new THREE.BufferGeometry,r=new(u>65535?Uint32Array:Uint16Array)(a+v);for(const m of Object.keys(t[0].g.attributes)){const d=t[0].g.attributes[m],e=new d.array.constructor(u*d.itemSize);let i=0;for(const{g,x:y,z:A}of t){const w=g.attributes[m].array;if(e.set(w,i),m==="position"||m==="aPv")for(let b=i;b<i+w.length;b+=d.itemSize)e[b]+=y,e[b+2]+=A;i+=w.length}o.setAttribute(m,new THREE.BufferAttribute(e,d.itemSize,d.normalized))}let l=0,p=0,c=a;for(const{g:m}of t){const d=m.index.array,e=m.userData.cast.drawRange.count;for(let i=0;i<e;i++)r[p++]=d[i]+l;for(let i=e;i<d.length;i++)r[c++]=d[i]+l;l+=m.attributes.position.count}return o.setIndex(new THREE.BufferAttribute(r,1)),o.computeBoundingSphere(),o.computeBoundingBox(),at(o,a)}function Et(t){const u=new THREE.BufferGeometry,a=t.n,v=e=>{const i=new Int8Array(e.length);for(let g=0;g<i.length;g++)i[g]=Math.max(-127,Math.min(127,Math.round(e[g]*127)));return i},o=new Uint8Array(a*4);for(let e=0;e<o.length;e++)o[e]=Math.max(0,Math.min(255,Math.round(t.C[e]*255)));const r=new Uint8Array(a*4);for(let e=0;e<a;e++)r[e*4]=t.M[e*2],r[e*4+1]=Math.round(t.M[e*2+1]%2*255),r[e*4+2]=t.M[e*2+1]>=2?1:0,r[e*4+3]=t.dry?0:mt.has(t.M[e*2])?255:t.M[e*2]===S.leaf||t.M[e*2]===S.grass||t.M[e*2]===S.cloth?208:0;u.setAttribute("position",new THREE.BufferAttribute(new Float32Array(t.P),3)),u.setAttribute("aN",new THREE.BufferAttribute(v(t.N),4,!0)),u.setAttribute("aT",new THREE.BufferAttribute(v(t.T),4,!0)),u.setAttribute("aUv",new THREE.BufferAttribute(new Float32Array(t.UV),2)),u.setAttribute("aC",new THREE.BufferAttribute(o,4,!0)),u.setAttribute("aM",new THREE.BufferAttribute(r,4)),t.PV&&u.setAttribute("aPv",new THREE.BufferAttribute(new Float32Array(t.PV),4));const l=[],p=[],c=t.P,m=t.I;for(let e=0;e<m.length;e+=3){const i=m[e]*3,g=m[e+1]*3,y=m[e+2]*3,A=c[g]-c[i],w=c[g+1]-c[i+1],b=c[g+2]-c[i+2],V=c[y]-c[i],h=c[y+1]-c[i+1],n=c[y+2]-c[i+2];(Math.hypot(w*n-b*h,b*V-A*n,A*h-w*V)*32<xt?p:l).push(m[e],m[e+1],m[e+2])}const d=l.concat(p);return u.setIndex(new THREE.BufferAttribute(a>65535?new Uint32Array(d):new Uint16Array(d),1)),u.computeBoundingSphere(),u.computeBoundingBox(),at(u,l.length)}export{tt as LANTERN,Q as LAN_RING,ct as LAN_W,et as MODEL_U,ft as SWING_GLSL,J as WIND,lt as WIND_GLSL,wt as copyGeometry,yt as makeVolume,it as matTextures,bt as modelMaterial,At as setModelGrade,Et as toGeometry,st as vec4Array};