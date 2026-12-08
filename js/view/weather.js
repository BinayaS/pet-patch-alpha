import{CHUNK as Be}from"../data.js";import{bounds as Ge,footprint as Ie}from"../sim.js";import{modelHeight as Ke}from"../models.js";import{mulberry32 as Ne}from"../rng.js";import{sstep as me}from"./gfx.js";import{makeDataTexture as we}from"./veg-batch.js";const Z=Be.size,U=56,k=26,v=1500,q=[14,36,72],Ue={rain:{vy:13.5,slant:2.2,len:1.9,wpx:1.9,minPx:12,op:1,col:15266559,scol:16186623,glow:0,splash:1,life:.26,target:900},snow:{vy:3.2,slant:1,len:.2,wpx:3,minPx:3,op:.85,col:15660287,scol:15660287,glow:0,splash:0,life:.3,target:230},star:{vy:6.5,slant:3,len:1.8,wpx:3.4,minPx:12,op:1,col:16762938,scol:16771488,glow:.6,splash:2,life:.5,target:110}};function Ye(ye){const{THREE:e,PX:ne,WGRADE_U:Se,WGRADE_GLSL:Ae,WIND:re,WIND_GLSL:be,WATERB:Me,gradeMeshMat:Te,root:ie,renderer:se,scene:ue,camera:Ce,camRight:E,camUp:j,sTan:le,rng:C,calmMQ:ce,getCurS:Le,getCurSeason:He,getCurWeather:We,getGfxTier:ze,getView:Re,isWarm:Fe}=ye,fe=we(e,new Uint8Array(4),1,1),t={...Se,uT:{value:0},uTop:{value:14},uVy:{value:13.5},uSlant:{value:2.2},uAmt:{value:0},uDens:{value:new e.Vector3(0,1,0)},uCtr:{value:new e.Vector2},uRes:{value:new e.Vector2(1,1)},uFog:{value:new e.Vector2(1e5,2e5)},uHO:{value:new e.Vector2(0,0)},uHS:{value:new e.Vector2(1,1)},uHF:{value:fe},uLen:{value:1},uWpx:{value:1.4},uMinPx:{value:7},uOp:{value:.6},uCol:{value:new e.Color(11850994)},uSCol:{value:new e.Color(15398655)},uGlow:{value:0},uSplash:{value:1},uSz:{value:1},uSLife:{value:.34},uPxW:{value:1e3},uPr:{value:1},uRight:{value:new e.Vector3},uUp:{value:new e.Vector3},uWindT:re.time,uWindK:re.k},ve=`
    uniform float uT, uTop, uVy, uSlant, uAmt; uniform vec3 uDens; uniform vec2 uCtr, uRes, uFog, uHO, uHS; uniform sampler2D uHF;
    attribute vec4 aS; attribute float aLy;
    float gHl, gWater, gOwn, gTl, gTt, gSpd, gFade, gHv; vec2 gLand, gV;
    ${be}
    void ds() {
      float L = aLy < 0.5 ? ${q[0]}.0 : aLy < 1.5 ? ${q[1]}.0 : ${q[2]}.0;
      vec2 q = fract((aS.xy * L - uCtr) / L + 0.5) - 0.5;
      gLand = uCtr + q * L;
      float edge = 1.0 - smoothstep(0.36, 0.48, max(abs(q.x), abs(q.y)));
      gFade = clamp(((aLy < 0.5 ? uDens.x : aLy < 1.5 ? uDens.y : uDens.z) - aS.w) * 12.0, 0.0, 1.0) * edge * uAmt;
      vec2 hc = (floor(gLand) - uHO + 0.5) / uHS;
      vec4 hf = (hc.x >= 0.0 && hc.y >= 0.0 && hc.x < 1.0 && hc.y < 1.0) ? texture2D(uHF, hc) : vec4(0.0);
      gOwn = hf.b > 0.5 ? 1.0 : 0.0; gWater = hf.g > 0.5 ? 1.0 : 0.0;
      gHl = gOwn < 0.5 ? -9.0 : (gWater > 0.5 ? 0.04 : hf.r * 16.0);
      gHv = fract(aS.w * 91.7 + aS.z * 37.3);
      gSpd = uVy * (0.9 + 0.2 * gHv);
      gTl = (uTop - gHl) / gSpd;
      float T = (uTop + 9.0) / gSpd + 0.5;
      gTt = mod(uT + aS.z * T, T);
      gV = WDIR * (uSlant * (0.4 + 0.6 * windAmp(gLand, uWindT)));
    }
    vec3 pathAt(float t) { float k = gTl - t; return vec3(gLand.x - gV.x * k, uTop - gSpd * t, gLand.y - gV.y * k); }`,ke=`precision highp float;
`+Ae+`uniform vec3 uCol, uSCol; uniform float uGlow; varying vec2 vC; varying vec4 vA; varying float vK;
    void main() {
      float a;
      if (vK < 0.5) a = (1.0 - smoothstep(0.25, 1.0, abs(vC.x))) * mix(0.3, 1.0, pow(1.0 - vC.y, 1.1));
      else if (vK < 1.5) a = 1.0;
      else { float d = length(vC), px = 1.0 / max(vA.z, 1.0), hb = max(0.11, 0.8 * px), c = 0.86 - max(0.0, hb - 0.11); a = 1.0 - smoothstep(hb - px, hb + px, abs(d - c)); }
      a *= vA.x; if (a < 0.003) discard;
      vec3 c = (vK < 0.5 ? uCol : uSCol) * vA.y;
      if (uGlow < 0.5) c = applyWorldGrade(c);
      gl_FragColor = vec4(c * a, a * (1.0 - uGlow));
    }`,pe=a=>{const r=new e.ShaderMaterial({uniforms:t,vertexShader:a,fragmentShader:ke,transparent:!0,depthWrite:!1,side:e.DoubleSide});return r.blending=5,r.blendSrc=r.blendSrcAlpha=201,r.blendDst=r.blendDstAlpha=205,r},De=ve+`
    uniform float uLen, uWpx, uMinPx, uOp; varying vec2 vC; varying vec4 vA; varying float vK;
    void main() {
      ds(); vK = 0.0; vC = position.xy;
      float nearK = smoothstep(0.3, 0.5, gHv), lenW = uLen * (0.8 + 0.5 * fract(gHv * 7.1)) * mix(0.55, 1.0, nearK), spd3 = length(vec3(gV.x, gSpd, gV.y)), tailT = gTt - lenW / spd3;
      vec3 hp = pathAt(min(gTt, gTl)), tp = pathAt(clamp(tailT, 0.0, gTl));
      mat4 M = projectionMatrix * viewMatrix; vec4 ch = M * vec4(hp, 1.0), ct = M * vec4(tp, 1.0);
      if (gFade < 0.002 || tailT >= gTl || ch.w < 0.3 || ct.w < 0.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = vec4(0.0); return; }
      vec2 nh = ch.xy / ch.w, nt = ct.xy / ct.w, dp = (nt - nh) * uRes * 0.5; float l = length(dp);
      vec2 dir = l > 1e-3 ? dp / l : vec2(0.0, -1.0);
      if (l < uMinPx) nt = nh + dir * uMinPx * 2.0 / uRes;
      vec2 perp = vec2(-dir.y, dir.x), n = mix(nh, nt, position.y) + perp * position.x * uWpx / uRes;
      float w = mix(ch.w, ct.w, position.y), z = mix(ch.z / ch.w, ct.z / ct.w, position.y);
      gl_Position = vec4(n * w, z * w, w);
      float shrink = smoothstep(0.0, 1.0, (gTl - tailT) * spd3 / lenW);
      float fog = 1.0 - smoothstep(uFog.x, uFog.y, w);
      float top = 1.0 - smoothstep(uTop - 3.0, uTop, hp.y), voidF = smoothstep(-7.0, -2.0, hp.y);
      vA = vec4(gFade * uOp * (0.7 + 0.3 * gHv) * mix(0.5, 1.0, nearK) * shrink * fog * top * voidF, 0.85 + 0.15 * (1.0 - position.y), 0.0, 0.0);
    }`,Pe=ve+`
    attribute vec3 aC; uniform float uOp, uSplash, uSLife, uSz, uPxW, uPr; uniform vec3 uRight, uUp; varying vec2 vC; varying vec4 vA; varying float vK;
    void main() {
      ds(); float age = gTt - gTl, kind = aC.z; bool ring = kind > 1.5; vK = ring ? 2.0 : 1.0; vC = aC.xy;
      bool ok = gFade > 0.002 && uSplash > 0.5 && gOwn > 0.5 && age >= 0.0 && age < uSLife && fract(gHv * 5.3) < 0.55 && (ring ? (gWater > 0.5 || uSplash < 1.5) : (gWater < 0.5 || uSplash > 1.5));
      if (!ok) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = vec4(0.0); return; }
      float k = age / uSLife, rpx = 0.0, lod = 0.0; vec3 pos;
      if (ring) {
        float r = (gWater > 0.5 ? 0.05 + 0.28 * sqrt(k) : 0.03 + 0.09 * sqrt(k)) * uSz;
        vec4 cc = projectionMatrix * viewMatrix * vec4(gLand.x, gHl, gLand.y, 1.0);
        float ppw = uPxW / max(cc.w, 0.5), rMin = (4.0 + 8.0 * sqrt(k)) * uPr;
        rpx = max(r * ppw, rMin); lod = clamp(rMin / max(r * ppw, 0.01) - 1.0, 0.0, 1.0); r = rpx / ppw;
        pos = vec3(gLand.x + aC.x * r, gHl + 0.015, gLand.y + aC.y * r);
      } else {
        float ang = gHv * 6.2832 + kind * 3.1416 + 0.5, sp = 0.35 + 0.45 * fract(gHv * 13.0 + kind * 0.37);
        vec3 c = vec3(gLand.x + cos(ang) * sp * age, gHl + 0.03 + max(0.0, 2.7 * age - 11.0 * age * age), gLand.y + sin(ang) * sp * age);
        pos = c + (uRight * aC.x + uUp * aC.y) * 0.0625 * uSz;
      }
      vec4 cp = projectionMatrix * viewMatrix * vec4(pos, 1.0); gl_Position = cp;
      float fog = 1.0 - smoothstep(uFog.x, uFog.y, cp.w);
      vA = vec4(min(1.0, gFade * 3.0) * (ring ? (1.0 - k) * min(1.0, (gWater > 0.5 ? 0.8 : 0.5) * mix(1.0, 1.6, lod)) : 1.0 - smoothstep(0.8, 1.0, k)) * fog, 1.0, rpx, 0.0);
    }`,G=new e.BufferGeometry,D=new e.BufferGeometry;{const a=Ne(7),r=new Float32Array(v*3*16),s=new Float32Array(v*3*4),d=new Float32Array(v*3*12),y=new Uint32Array(v*3*6),c=new Float32Array(v*3*48),S=new Float32Array(v*3*12),x=new Float32Array(v*3*36),L=new Uint32Array(v*3*18),u=[[-1,0],[1,0],[1,1],[-1,1]],m=[[-1,-1],[1,-1],[1,1],[-1,1]];for(let n=0;n<v*3;n++){const h=[a(),a(),a(),a()],i=Math.floor(n/v);for(let o=0;o<4;o++)r.set(h,(n*4+o)*4),s[n*4+o]=i,d[(n*4+o)*3]=u[o][0],d[(n*4+o)*3+1]=u[o][1];y.set([n*4,n*4+1,n*4+2,n*4,n*4+2,n*4+3],n*6);for(let o=0;o<3;o++)for(let p=0;p<4;p++){const l=n*12+o*4+p;c.set(h,l*4),S[l]=i,x[l*3]=m[p][0],x[l*3+1]=m[p][1],x[l*3+2]=o,p<1&&L.set([l,l+1,l+2,l,l+2,l+3],(n*3+o)*6)}}G.setAttribute("position",new e.BufferAttribute(d,3)),G.setAttribute("aS",new e.BufferAttribute(r,4)),G.setAttribute("aLy",new e.BufferAttribute(s,1)),G.setIndex(new e.BufferAttribute(y,1)),D.setAttribute("position",new e.BufferAttribute(new Float32Array(v*3*36),3)),D.setAttribute("aC",new e.BufferAttribute(x,3)),D.setAttribute("aS",new e.BufferAttribute(c,4)),D.setAttribute("aLy",new e.BufferAttribute(S,1)),D.setIndex(new e.BufferAttribute(L,1))}const I=new e.Mesh(G,pe(De)),K=new e.Mesh(D,pe(Pe));for(const[a,r]of[[I,"fx:rain"],[K,"fx:rainSplash"]])a.name=r,a.frustumCulled=!1,a.visible=!1,a.renderOrder=6,ie.add(a);let b=0,P="",ge="",ee=null,te=null,$=0;function Ve(a){let r=a.chunks.length;for(const u of a.buildings)r=r*31+u.id*7+u.x*13+u.z*17+(u.r||0)*3+(u.build?1:0)|0;if(r===ge)return;ge=r;const s=Ge(a),d=s[0],y=s[1],c=s[2]-d,S=s[3]-y,x=new Uint8Array(c*S*4);for(const u of a.chunks){const[m,n]=u.split(",").map(Number);for(let h=0;h<Z;h++)for(let i=0;i<Z;i++){const o=((n*Z+h-y)*c+(m*Z+i)-d)*4;x[o+2]=255,x[o+3]=255}}for(const u of a.buildings){const[m,n]=Ie(u.kind,u.r||0),h=Me.has(u.kind),i=Ke(u.kind);for(let o=0;o<n;o++)for(let p=0;p<m;p++){const l=u.x+p-d,M=u.z+o-y;if(l<0||M<0||l>=c||M>=S)continue;const A=(M*c+l)*4;h?x[A+1]=255:x[A]=Math.min(255,Math.round(i/16*255))}}const L=we(e,x,c,S);t.uHO.value.set(d,y),t.uHS.value.set(c,S),t.uHF.value=L,ee&&ee.dispose(),ee=L}const _e=Array.from({length:U},()=>({x:(C()-.5)*k,y:.5+C()*9,z:(C()-.5)*k,ph:C()*6.28,spd:.7+C()*.6})),g=new Float32Array(U*12),V=new Uint16Array(U*6);for(let a=0;a<U;a++){const r=a*4,s=a*6;V[s]=r,V[s+1]=r+1,V[s+2]=r+2,V[s+3]=r,V[s+4]=r+2,V[s+5]=r+3}const X=new e.BufferGeometry,de=new e.BufferAttribute(g,3);X.setAttribute("position",de),X.setIndex(new e.BufferAttribute(V,1));const xe=Te(new e.MeshBasicMaterial({color:16758741,transparent:!0,opacity:.85,depthWrite:!1,side:e.DoubleSide})),_=new e.Mesh(X,xe);_.frustumCulled=!1,_.visible=!1,_.renderOrder=6,ie.add(_);let he=-1;function Oe(a,r){const s=We(),d=He(),y=Le(),c=Re(),S=Fe(),x=ce.matches,L=!x&&s==="starfall",u=d&&d.id==="winter",m=Math.min(.1,Math.max(0,r||0)),n=L?"star":s==="rain"&&!x?u?"snow":"rain":"";n&&!P&&(P=n);const h=n&&P===n?1:0;if(!S&&n&&(b=h),b+=(h-b)*(1-Math.exp(-m*1.4)),Math.abs(h-b)<.004&&(b=h),b===0&&(P=n),$+=((s==="rain"?1:0)-$)*(S?1-Math.exp(-m*.9):1),P&&b>0&&y){const i=Ue[P],o=ze(),p=o==="low"?.4:o==="medium"?.7:1;Ve(y),t.uT.value=te===null?a/1e3:te,t.uAmt.value=b,t.uCtr.value.set(c.x,c.z),t.uVy.value=i.vy,t.uSlant.value=i.slant,t.uLen.value=i.len,t.uOp.value=i.op,t.uCol.value.setHex(i.col),t.uSCol.value.setHex(i.scol),t.uGlow.value=i.glow,t.uSplash.value=i.splash,t.uSLife.value=i.life;const l=se.getPixelRatio();t.uWpx.value=i.wpx*l*Math.min(2,Math.max(1,c.dist/26)),t.uMinPx.value=i.minPx*l,se.getDrawingBufferSize(t.uRes.value),t.uFog.value.set(ue.fog.near,ue.fog.far),t.uPxW.value=t.uRes.value.y/(2*le),t.uPr.value=l;const M=t.uRes.value.y/(2*c.dist*le),A=ne*M;t.uSz.value=A>=4?1:A>=2?2:A>=1?4:8,t.uRight.value.copy(E),t.uUp.value.copy(j);const N=Math.pow(.425*c.dist,2)*Ce.aspect/Math.max(.35,Math.sin(c.pitch*Math.PI/180)),H=i.target*p,W=1-me(13,19,c.dist),z=me(38,56,c.dist),R=Math.max(0,1-W-z),F=B=>Math.min(1,H*q[B]*q[B]/(v*N));t.uDens.value.set(F(0)*W,F(1)*R,F(2)*z);const T=W>.001?0:R>.001?1:2,O=z>.001?2:R>.001?1:0;G.setDrawRange(T*v*6,(O-T+1)*v*6),D.setDrawRange(T*v*18,(O-T+1)*v*18),I.visible=!0,K.visible=i.splash>0}else I.visible=K.visible=!1;if(ce.matches)_.visible=!1;else{const i=s==="breezy"||u?U:s==="rain"?16:26,o=L?16771222:d?d.mote:16758741;o!==he&&(he=o,xe.color.setHex(o));const p=s==="breezy"?2.4:.9,l=u?-1.1:-.45,M=c.x,A=c.z,N=a/1e3,H=ne*.65,W=E.x*H,z=E.y*H,R=E.z*H,F=j.x*H,T=j.y*H,O=j.z*H;for(let B=0;B<i;B++){const f=_e[B];f.x+=(p*f.spd+Math.sin(N*1.4+f.ph)*.4)*m,f.y+=(l*f.spd+Math.cos(N*1.8+f.ph)*.18)*m,f.z+=(.35*f.spd+Math.cos(N*1.2+f.ph)*.35)*m,f.y<.2&&(f.y=8.5+C()*2,f.x=M+(C()-.5)*k,f.z=A+(C()-.5)*k);let ae=f.x-M,oe=f.z-A;ae-=k*Math.round(ae/k),oe-=k*Math.round(oe/k);const Q=M+ae,Y=f.y,J=A+oe,w=B*12;g[w]=Q-W-F,g[w+1]=Y-z-T,g[w+2]=J-R-O,g[w+3]=Q+W-F,g[w+4]=Y+z-T,g[w+5]=J+R-O,g[w+6]=Q+W+F,g[w+7]=Y+z+T,g[w+8]=J+R+O,g[w+9]=Q-W+F,g[w+10]=Y-z+T,g[w+11]=J-R+O}de.needsUpdate=!0,X.setDrawRange(0,i*6),_.visible=!0}}return{step:Oe,hide(){I.visible=K.visible=_.visible=!1},warmMeshes:[I,K],initTex:fe,get wxRain(){return $},setRainT(a){te=a},get info(){return{amt:b,mode:P,wx:$,dens:t.uDens.value.toArray(),hb:[t.uHO.value.x,t.uHO.value.y,t.uHS.value.x,t.uHS.value.y],vis:I.visible}}}}export{Ye as createWeatherView};