import{paintMats as re,MAT as V,TN as D,TPU as me}from"./mats.js";const oe=new Set(["wood","end","paint","bark","stone","rock","clay","tile","straw","iron","marble","dirt"].map(e=>V[e]));let X=null;function ne(){if(X)return X;const{A:e,B:o,D:n}=re(),g=m=>{const r=new THREE.Texture;return r.image={data:m,width:D,height:D,depth:n},r.isDataTexture2DArray=!0,r.format=1023,r.type=1009,r.wrapS=r.wrapT=r.wrapR=THREE.RepeatWrapping,r.magFilter=1006,r.minFilter=1008,r.generateMipmaps=!0,r.flipY=!1,r.unpackAlignment=1,r.anisotropy=4,r.needsUpdate=!0,r};return X={a:g(e),b:g(o),bytes:e.length*8/3}}function he(e,o=!1){if(!e.length)return null;const n=[1e9,1e9,1e9],g=[-1e9,-1e9,-1e9],m=[];for(const a of e){const i=a.m,N=[0,1,2].map(u=>Math.abs(i[u])*a.hx+Math.abs(i[3+u])*a.hy+Math.abs(i[6+u])*a.hz),f=[0,1,2].map(u=>i[9+u]-N[u]),A=[0,1,2].map(u=>i[9+u]+N[u]);for(let u=0;u<3;u++)n[u]=Math.min(n[u],f[u]),g[u]=Math.max(g[u],A[u]);m.push([a,f,A])}const r=n.map(a=>Math.floor(a)-4),c=g.map((a,i)=>Math.ceil(a)+4-r[i]),[p,l,d]=c,E=p*l*d,h=new Float32Array(E),t=p,s=p*l,M=.22;for(const[a,i,N]of m){const f=a.m,A=a.cyl,u=a.hx+M,F=a.hy+M,S=a.hz+M;for(let b=Math.floor(i[2]);b<N[2]+.5;b++)for(let w=Math.floor(i[1]);w<N[1]+.5;w++)for(let v=Math.floor(i[0]);v<N[0]+.5;v++){const G=v+.5-f[9],H=w+.5-f[10],q=b+.5-f[11],I=G*f[3]+H*f[4]+q*f[5];if(I>F||I<-F)continue;const _=G*f[0]+H*f[1]+q*f[2],C=G*f[6]+H*f[7]+q*f[8];if(A){let W=0;const $=I+a.hy+a.y0;for(let P=0;P+1<A.length;P++){const L=A[P],R=A[P+1],k=Math.min(L[1],R[1]),Y=Math.max(L[1],R[1]);if($>=k-.3&&$<=Y+.3){const ae=Y-k<1e-4?0:Math.max(0,Math.min(1,($-L[1])/(R[1]-L[1])));W=Math.max(W,Y-k<1e-4?Math.max(L[0],R[0]):L[0]+(R[0]-L[0])*ae)}}if(_*_+C*C>(W+M)*(W+M))continue}else if(_>u||_<-u||C>S||C<-S)continue;const U=v-r[0],K=w-r[1],O=b-r[2];U>=0&&K>=0&&O>=0&&U<p&&K<l&&O<d&&(h[U+t*K+s*O]=1)}}if(!o)for(let a=0;a<d;a++)for(let i=0;i<l&&i+r[1]<0;i++)h.fill(1,t*i+s*a,t*i+s*a+p);let y=h,T=new Float32Array(E);const z=(a,i,N,f,A,u)=>{for(let F=0;F<N;F++)for(let S=0;S<A;S++){const b=F*f+S*u;let w=0;for(let v=0;v<3&&v<a;v++)w+=y[b+v*i];for(let v=0;v<a;v++)v+3<a&&(w+=y[b+(v+3)*i]),v-4>=0&&(w-=y[b+(v-4)*i]),T[b+v*i]=w/7}[y,T]=[T,y]};z(p,1,l,t,d,s),z(l,t,p,1,d,s),z(d,s,p,1,l,t);const B=new Uint8Array(E);for(let a=0;a<E;a++)B[a]=Math.min(255,y[a]*255+.5);const x=new THREE.Texture;return x.image={data:B,width:p,height:l,depth:d},x.isDataTexture3D=!0,x.format=1024,x.type=1009,x.magFilter=x.minFilter=1006,x.generateMipmaps=!1,x.flipY=!1,x.unpackAlignment=1,x.needsUpdate=!0,{tex:x,org:r,dim:c,bytes:E}}let j=null;const ie=()=>j||(j=(()=>{const e=new THREE.Texture;return e.image={data:new Uint8Array(1),width:1,height:1,depth:1},e.isDataTexture3D=!0,e.format=1024,e.magFilter=e.minFilter=1006,e.generateMipmaps=!1,e.flipY=!1,e.unpackAlignment=1,e.needsUpdate=!0,{tex:e,org:[0,0,0],dim:[1,1,1]}})()),J={time:{value:0},k:{value:1}},le=`
  uniform float uWindT, uWindK;
  const vec2 WDIR = vec2(0.894, 0.447);
  float windAmp(vec2 p, float t) {
    float ph = dot(p, WDIR);
    float w = 0.5 + 0.5 * sin(ph * 0.35 - t * 0.9 + sin(p.x * 0.11 - p.y * 0.07) * 1.2);
    float g = max(0.0, sin(ph * 0.13 - t * 0.5)); g = g * g * g;
    float f = 0.5 + 0.5 * sin(t * 2.3 + p.x * 0.8 + p.y * 0.6);
    return uWindK * (0.3 + 0.55 * w + 0.15 * f * w + 1.2 * g * (0.4 + 0.6 * w));
  }`,Q=2.6,ue=4.4;function ce(e,o){const n=new Float32Array(e*4),g=[];for(let m=0;m<e;m++)n.set(o,m*4),g.push({get x(){return n[m*4]},get y(){return n[m*4+1]},get z(){return n[m*4+2]},get w(){return n[m*4+3]},set(r,c,p,l){return n[m*4]=r,n[m*4+1]=c,n[m*4+2]=p,n[m*4+3]=l,this}});return{value:n,e:g}}const ee={k:{value:1},pk:ce(4,[0,0,-99,0])},te={uLit:{value:0},uCap:{value:0}},pe=`
  uniform float uLanK; uniform vec4 uLanP[4];
  float lanKick(vec2 xz, float t) {
    float a = 0.0;
    for (int i = 0; i < 4; i++) { vec4 q = uLanP[i]; float age = t - q.z;
      if (q.w != 0.0 && age >= 0.0 && age < ${Q.toFixed(1)} && abs(xz.x - q.x) < 0.02 && abs(xz.y - q.y) < 0.02) { float k = 1.0 - age / ${Q.toFixed(1)}; a += q.w * k * k * sin(age * ${ue.toFixed(1)}); } }
    return a;
  }
  vec3 lanternSway(vec3 p, vec4 pv, float t) {
    if (pv.w < 0.5) return p;
    float ph = fract(sin(dot(pv.xz, vec2(0.1291, 0.7833))) * 4.0) * 6.2832, amp = windAmp(pv.xz, t);
    float a = uLanK * (0.03 + 0.038 * amp + (0.028 + 0.012 * amp) * sin(t * 1.7 + ph) + 0.01 * sin(t * 2.9 + ph * 2.3)) + lanKick(pv.xz, t);
    vec3 r = p - pv.xyz; float al = dot(r.xz, WDIR), c = cos(a), s = sin(a), al2 = al * c - r.y * s, y2 = r.y * c + al * s;
    return pv.xyz + vec3(r.x + WDIR.x * (al2 - al), y2, r.z + WDIR.y * (al2 - al));
  }`;let Z=null;function ye(e){Z=e}const se=`
attribute vec4 aN, aT, aC; attribute vec2 aUv; attribute vec4 aM; varying highp vec3 vMp; varying highp vec2 vMuv; varying mediump vec3 vMn, vMt, vMon; varying mediump float vMh; varying mediump vec4 vMc; flat varying mediump vec4 vMm;`,fe=`#include <begin_vertex>
  vMp = position * 8.0; vMuv = aUv; vMc = aC; vMm = vec4(aM.x, aM.y / 255.0, aM.z, aM.w / 255.0); vMon = aN.xyz; vMn = mat3(modelMatrix) * aN.xyz; vMt = mat3(modelMatrix) * aT.xyz; vMh = aT.w;`,ve=`
  uniform mediump sampler2DArray tMA, tMB; uniform mediump sampler3D tMV; uniform highp vec3 uMVo, uMVd; uniform mediump float uMVk, uLit, uCap; uniform highp float uWindT;
  varying highp vec3 vMp; varying highp vec2 vMuv; varying mediump vec3 vMn, vMt, vMon; varying mediump float vMh; varying mediump vec4 vMc; flat varying mediump vec4 vMm;
  highp float mHash(highp vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`,de=`
  highp vec2 mP = vMuv * ${me.toFixed(1)};
  mediump float mLay = floor(vMm.x + 0.5);
  if (mLay == WATER_L) mP += vec2(uWindT * 1.3, sin(uWindT * 0.8) * 1.5);
  highp vec2 mdx = dFdx(mP), mdy = dFdy(mP), mfl = floor(mP), mg = mP - mfl, mfw = NOAA_V;
  highp vec2 mc = (mfl + 0.5 + clamp(mg / mfw, 0.0, 0.5) - clamp((1.0 - mg) / mfw, 0.0, 0.5)) / ${D.toFixed(1)};
  mdx /= ${D.toFixed(1)}; mdy /= ${D.toFixed(1)};
  mediump vec4 mA = textureGrad(tMA, vec3(mc, mLay), mdx, mdy), mB = textureGrad(tMB, vec3(mc, mLay), mdx, mdy);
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
    mAo = (1.0 - 0.66 * smoothstep(0.42, 0.9, o1)) * (1.0 - 0.34 * smoothstep(0.06, 0.66, o2));
    mediump float gr = clamp(1.0 - vMp.y / 3.0, 0.0, 1.0) * (1.0 - abs(oN.y)) * step(0.5, uMVk);
    if (vMm.z > 0.5) mAo = mix(1.0, mAo, 0.35);
    else if (gr > 0.0 && mLay != GLASS_L && mLay != WATER_L) mAl = mix(mAl, mAl * vec3(0.62, 0.56, 0.44) + vec3(0.03, 0.035, 0.0), smoothstep(0.25, 0.75, gr * 0.9 + (mHash(floor(mP * 0.5)) - 0.5) * 0.35) * 0.75);
  }
  mAo *= mix(1.0, clamp(mB.w * 2.0, 0.0, 1.15), 0.55);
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
`;let ge=!1;function Ae(e,o){const n=new THREE.MeshBasicMaterial;n.userData.cast="solid";const g=de.replaceAll("WATER_L",V.water.toFixed(1)).replaceAll("GLASS_L",V.glass.toFixed(1)).replace("LEAF_L",V.leaf.toFixed(1)).replace("NOAA_V",ge?"vec2(1e-3)":"max(abs(mdx) + abs(mdy), vec2(1e-3))");return n.onBeforeCompile=m=>{const r=ne(),c=m.uniforms,p=e||ie();c.tMA={value:r.a},c.tMB={value:r.b},c.tMV={value:p.tex},c.uMVo={value:p.org},c.uMVd={value:p.dim},c.uMVk={value:e?1:0},c.uLit=te.uLit,c.uCap=te.uCap,c.uWindT=J.time,m.vertexShader=m.vertexShader.replace("#include <common>","#include <common>"+se+(o?`
attribute vec4 aPv;`+le+pe:"")).replace("#include <begin_vertex>",fe+(o?`
 transformed = lanternSway(transformed, aPv, uWindT);`:"")),o&&(c.uWindK=J.k,c.uLanK=ee.k,c.uLanP=ee.pk),m.fragmentShader=m.fragmentShader.replace("#include <common>","#include <common>"+ve).replace("#include <map_fragment>",g),Z&&Z(m),m.fragmentShader=m.fragmentShader.replace("gl_FragColor.rgb = applyWorldGrade(gl_FragColor.rgb);",`gl_FragColor.rgb = applyWorldGrade(gl_FragColor.rgb);
  if (mEm > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, mEc, mEm * (1.0 - gFog));`)},n.customProgramCacheKey=()=>o?"mdl5s":"mdl5",n}const Me=.16;function be(e){const o=new THREE.BufferGeometry,n=e.n,g=t=>{const s=new Int8Array(t.length);for(let M=0;M<s.length;M++)s[M]=Math.max(-127,Math.min(127,Math.round(t[M]*127)));return s},m=new Uint8Array(n*4);for(let t=0;t<m.length;t++)m[t]=Math.max(0,Math.min(255,Math.round(e.C[t]*255)));const r=new Uint8Array(n*4);for(let t=0;t<n;t++)r[t*4]=e.M[t*2],r[t*4+1]=Math.round(e.M[t*2+1]%2*255),r[t*4+2]=e.M[t*2+1]>=2?1:0,r[t*4+3]=e.dry?0:oe.has(e.M[t*2])?255:e.M[t*2]===V.leaf||e.M[t*2]===V.cloth?208:0;o.setAttribute("position",new THREE.BufferAttribute(new Float32Array(e.P),3)),o.setAttribute("aN",new THREE.BufferAttribute(g(e.N),4,!0)),o.setAttribute("aT",new THREE.BufferAttribute(g(e.T),4,!0)),o.setAttribute("aUv",new THREE.BufferAttribute(new Float32Array(e.UV),2)),o.setAttribute("aC",new THREE.BufferAttribute(m,4,!0)),o.setAttribute("aM",new THREE.BufferAttribute(r,4)),e.PV&&o.setAttribute("aPv",new THREE.BufferAttribute(new Float32Array(e.PV),4));const c=[],p=[],l=e.P,d=e.I;for(let t=0;t<d.length;t+=3){const s=d[t]*3,M=d[t+1]*3,y=d[t+2]*3,T=l[M]-l[s],z=l[M+1]-l[s+1],B=l[M+2]-l[s+2],x=l[y]-l[s],a=l[y+1]-l[s+1],i=l[y+2]-l[s+2];(Math.hypot(z*i-B*a,B*x-T*i,T*a-z*x)*32<Me?p:c).push(d[t],d[t+1],d[t+2])}const E=c.concat(p);o.setIndex(new THREE.BufferAttribute(n>65535?new Uint32Array(E):new Uint16Array(E),1)),o.computeBoundingSphere(),o.computeBoundingBox();const h=new THREE.BufferGeometry;return h.setAttribute("position",o.attributes.position),h.setIndex(o.index),h.setDrawRange(0,c.length),h.boundingSphere=o.boundingSphere,h.boundingBox=o.boundingBox,o.userData.cast=h,o.addEventListener("dispose",()=>h.dispose()),o}export{ee as LANTERN,Q as LAN_RING,ue as LAN_W,te as MODEL_U,pe as SWING_GLSL,J as WIND,le as WIND_GLSL,he as makeVolume,ne as matTextures,Ae as modelMaterial,ye as setModelGrade,be as toGeometry,ce as vec4Array};