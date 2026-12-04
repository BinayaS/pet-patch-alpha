import{CHUNK as je,TERRA as Ae}from"../data.js";import{bounds as $e,footprint as Xe,terraN as be}from"../sim.js";import{modelHeight as Qe}from"../models.js";import{mulberry32 as Ye}from"../rng.js";import{sstep as Me}from"./gfx.js";import{makeDataTexture as Te}from"./veg-batch.js";const ae=je.size,Q=56,D=26,v=1500,Y=[14,36,72],Je={rain:{vy:13.5,slant:2.2,len:1.9,wpx:1.9,minPx:12,op:1,col:15266559,scol:16186623,glow:0,splash:1,life:.26,target:900},snow:{vy:3.2,slant:1,len:.2,wpx:3,minPx:3,op:.85,col:15660287,scol:15660287,glow:0,splash:0,life:.3,target:230},star:{vy:6.5,slant:3,len:1.8,wpx:3.4,minPx:12,op:1,col:16762938,scol:16771488,glow:.6,splash:2,life:.5,target:110}};function rt(Ce){const{THREE:t,PX:se,WGRADE_U:Le,WGRADE_GLSL:ze,WIND:ue,WIND_GLSL:He,WATERB:We,gradeMeshMat:Re,root:le,renderer:ce,scene:fe,camera:Fe,camRight:J,camUp:Z,sTan:pe,rng:C,calmMQ:ve,indoor:ke,getPlace:ge,getCurS:De,getCurSeason:Pe,getCurWeather:Ve,getGfxTier:_e,getView:Oe,getLim:Be,isWarm:Ge}=Ce,de=Te(t,new Uint8Array(4),1,1),a={...Le,uT:{value:0},uTop:{value:14},uVy:{value:13.5},uSlant:{value:2.2},uAmt:{value:0},uDens:{value:new t.Vector3(0,1,0)},uCtr:{value:new t.Vector2},uRes:{value:new t.Vector2(1,1)},uFog:{value:new t.Vector2(1e5,2e5)},uHO:{value:new t.Vector2(0,0)},uHS:{value:new t.Vector2(1,1)},uHF:{value:de},uLen:{value:1},uWpx:{value:1.4},uMinPx:{value:7},uOp:{value:.6},uCol:{value:new t.Color(11850994)},uSCol:{value:new t.Color(15398655)},uGlow:{value:0},uSplash:{value:1},uSz:{value:1},uSLife:{value:.34},uPxW:{value:1e3},uPr:{value:1},uRight:{value:new t.Vector3},uUp:{value:new t.Vector3},uWindT:ue.time,uWindK:ue.k},xe=`
    uniform float uT, uTop, uVy, uSlant, uAmt; uniform vec3 uDens; uniform vec2 uCtr, uRes, uFog, uHO, uHS; uniform sampler2D uHF;
    attribute vec4 aS; attribute float aLy;
    float gHl, gWater, gOwn, gTl, gTt, gSpd, gFade, gHv; vec2 gLand, gV;
    ${He}
    void ds() {
      float L = aLy < 0.5 ? ${Y[0]}.0 : aLy < 1.5 ? ${Y[1]}.0 : ${Y[2]}.0;
      vec2 q = fract((aS.xy * L - uCtr) / L + 0.5) - 0.5;
      gLand = uCtr + q * L;
      float edge = 1.0 - smoothstep(0.36, 0.48, max(abs(q.x), abs(q.y)));
      gFade = clamp(((aLy < 0.5 ? uDens.x : aLy < 1.5 ? uDens.y : uDens.z) - aS.w) * 12.0, 0.0, 1.0) * edge * uAmt;
      vec2 hc = (floor(gLand) - uHO + 0.5) / uHS;
      vec4 hf = (hc.x >= 0.0 && hc.y >= 0.0 && hc.x < 1.0 && hc.y < 1.0) ? texture2D(uHF, hc) : vec4(0.0);
      gOwn = hf.b > 0.5 ? 1.0 : 0.0; gWater = hf.g > 0.5 ? 1.0 : 0.0;
      gHl = gOwn < 0.5 ? -9.0 : (gWater > 0.5 ? (hf.a < 0.75 ? ${(Ae.water+.02).toFixed(3)} : 0.04) : hf.r * 16.0);
      gHv = fract(aS.w * 91.7 + aS.z * 37.3);
      gSpd = uVy * (0.9 + 0.2 * gHv);
      gTl = (uTop - gHl) / gSpd;
      float T = (uTop + 9.0) / gSpd + 0.5;
      gTt = mod(uT + aS.z * T, T);
      gV = WDIR * (uSlant * (0.4 + 0.6 * windAmp(gLand, uWindT)));
    }
    vec3 pathAt(float t) { float k = gTl - t; return vec3(gLand.x - gV.x * k, uTop - gSpd * t, gLand.y - gV.y * k); }`,Ie=`precision highp float;
`+ze+`uniform vec3 uCol, uSCol; uniform float uGlow; varying vec2 vC; varying vec4 vA; varying float vK;
    void main() {
      float a;
      if (vK < 0.5) a = (1.0 - smoothstep(0.25, 1.0, abs(vC.x))) * mix(0.3, 1.0, pow(1.0 - vC.y, 1.1));
      else if (vK < 1.5) a = 1.0;
      else { float d = length(vC), px = 1.0 / max(vA.z, 1.0), hb = max(0.11, 0.8 * px), c = 0.86 - max(0.0, hb - 0.11); a = 1.0 - smoothstep(hb - px, hb + px, abs(d - c)); }
      a *= vA.x; if (a < 0.003) discard;
      vec3 c = (vK < 0.5 ? uCol : uSCol) * vA.y;
      if (uGlow < 0.5) c = applyWorldGrade(c);
      gl_FragColor = vec4(c * a, a * (1.0 - uGlow));
    }`,he=o=>{const u=new t.ShaderMaterial({uniforms:a,vertexShader:o,fragmentShader:Ie,transparent:!0,depthWrite:!1,side:t.DoubleSide});return u.blending=5,u.blendSrc=u.blendSrcAlpha=201,u.blendDst=u.blendDstAlpha=205,u},Ke=xe+`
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
    }`,Ne=xe+`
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
    }`,U=new t.BufferGeometry,P=new t.BufferGeometry;{const o=Ye(7),u=new Float32Array(v*3*16),l=new Float32Array(v*3*4),g=new Float32Array(v*3*12),m=new Uint32Array(v*3*6),y=new Float32Array(v*3*48),s=new Float32Array(v*3*12),d=new Float32Array(v*3*36),h=new Uint32Array(v*3*18),L=[[-1,0],[1,0],[1,1],[-1,1]],z=[[-1,-1],[1,-1],[1,1],[-1,1]];for(let e=0;e<v*3;e++){const f=[o(),o(),o(),o()],c=Math.floor(e/v);for(let r=0;r<4;r++)u.set(f,(e*4+r)*4),l[e*4+r]=c,g[(e*4+r)*3]=L[r][0],g[(e*4+r)*3+1]=L[r][1];m.set([e*4,e*4+1,e*4+2,e*4,e*4+2,e*4+3],e*6);for(let r=0;r<3;r++)for(let n=0;n<4;n++){const i=e*12+r*4+n;y.set(f,i*4),s[i]=c,d[i*3]=z[n][0],d[i*3+1]=z[n][1],d[i*3+2]=r,n<1&&h.set([i,i+1,i+2,i,i+2,i+3],(e*3+r)*6)}}U.setAttribute("position",new t.BufferAttribute(g,3)),U.setAttribute("aS",new t.BufferAttribute(u,4)),U.setAttribute("aLy",new t.BufferAttribute(l,1)),U.setIndex(new t.BufferAttribute(m,1)),P.setAttribute("position",new t.BufferAttribute(new Float32Array(v*3*36),3)),P.setAttribute("aC",new t.BufferAttribute(d,3)),P.setAttribute("aS",new t.BufferAttribute(y,4)),P.setAttribute("aLy",new t.BufferAttribute(s,1)),P.setIndex(new t.BufferAttribute(h,1))}const E=new t.Mesh(U,he(Ke)),q=new t.Mesh(P,he(Ne));for(const[o,u]of[[E,"fx:rain"],[q,"fx:rainSplash"]])o.name=u,o.frustumCulled=!1,o.visible=!1,o.renderOrder=6,le.add(o);let A=0,V="",me="",oe=null,ne=null,ee=0;function Ue(o){let l=ge().length*7+o.chunks.length+(o._trev|0)*977+be(o)*13;for(const e of o.buildings)l=l*31+e.id*7+e.x*13+e.z*17+(e.r||0)*3+(e.build?1:0)|0;if(l===me)return;me=l;const g=$e(o),m=g[0],y=g[1],s=g[2]-m,d=g[3]-y,h=new Uint8Array(s*d*4);for(const e of o.chunks){const[f,c]=e.split(",").map(Number);for(let r=0;r<ae;r++)for(let n=0;n<ae;n++){const i=((c*ae+r-y)*s+(f*ae+n)-m)*4;h[i+2]=255,h[i+3]=255}}const L=new Map;if(be(o))for(const e of o.tiles){if(!e.h&&e.rp===void 0)continue;const f=e.x-m,c=e.z-y;if(f<0||c<0||f>=s||c>=d)continue;const r=(c*s+f)*4;if((e.h|0)<0){h[r+1]=255,h[r+3]=128;continue}const n=((e.h|0)+(e.rp!==void 0?.5:0))*Ae.step;L.set(r,n),h[r]=Math.min(255,Math.round(n/16*255))}for(const e of o.buildings){const[f,c]=Xe(e.kind,e.r||0),r=We.has(e.kind),n=Qe(e.kind);for(let i=0;i<c;i++)for(let B=0;B<f;B++){const b=e.x+B-m,M=e.z+i-y;if(b<0||M<0||b>=s||M>=d)continue;const S=(M*s+b)*4;r?h[S+1]=255:h[S]=Math.min(255,Math.round(((L.get(S)||0)+n)/16*255))}}const z=Te(t,h,s,d);a.uHO.value.set(m,y),a.uHS.value.set(s,d),a.uHF.value=z,oe&&oe.dispose(),oe=z}const Ee=Array.from({length:Q},()=>({x:(C()-.5)*D,y:.5+C()*9,z:(C()-.5)*D,ph:C()*6.28,spd:.7+C()*.6})),x=new Float32Array(Q*12),_=new Uint16Array(Q*6);for(let o=0;o<Q;o++){const u=o*4,l=o*6;_[l]=u,_[l+1]=u+1,_[l+2]=u+2,_[l+3]=u,_[l+4]=u+2,_[l+5]=u+3}const te=new t.BufferGeometry,we=new t.BufferAttribute(x,3);te.setAttribute("position",we),te.setIndex(new t.BufferAttribute(_,1));const ye=Re(new t.MeshBasicMaterial({color:16758741,transparent:!0,opacity:.85,depthWrite:!1,side:t.DoubleSide})),O=new t.Mesh(te,ye);O.frustumCulled=!1,O.visible=!1,O.renderOrder=6,le.add(O);let Se=-1;function qe(o,u){const l=ge(),g=Ve(),m=Pe(),y=De(),s=Oe(),d=Be(),h=Ge(),L=ke()||ve.matches,z=!L&&g==="starfall",e=m&&m.id==="winter",f=Math.min(.1,Math.max(0,u||0)),c=z?"star":g==="rain"&&!L?e?"snow":"rain":"";c&&!V&&(V=c);const r=c&&V===c?1:0;if(!h&&c&&(A=r),A+=(r-A)*(1-Math.exp(-f*1.4)),Math.abs(r-A)<.004&&(A=r),A===0&&(V=c),ee+=((g==="rain"?1:0)-ee)*(h?1-Math.exp(-f*.9):1),V&&A>0&&y){const n=Je[V],i=_e(),B=i==="low"?.4:i==="medium"?.7:1;Ue(y),a.uT.value=ne===null?o/1e3:ne,a.uAmt.value=A,a.uCtr.value.set(s.x,s.z),a.uVy.value=n.vy,a.uSlant.value=n.slant,a.uLen.value=n.len,a.uOp.value=n.op,a.uCol.value.setHex(n.col),a.uSCol.value.setHex(n.scol),a.uGlow.value=n.glow,a.uSplash.value=n.splash,a.uSLife.value=n.life;const b=ce.getPixelRatio();a.uWpx.value=n.wpx*b*Math.min(2,Math.max(1,s.dist/26)),a.uMinPx.value=n.minPx*b,ce.getDrawingBufferSize(a.uRes.value),a.uFog.value.set(fe.fog.near,fe.fog.far),a.uPxW.value=a.uRes.value.y/(2*pe),a.uPr.value=b;const M=a.uRes.value.y/(2*s.dist*pe),S=se*M;a.uSz.value=S>=4?1:S>=2?2:S>=1?4:8,a.uRight.value.copy(J),a.uUp.value.copy(Z);const j=Math.pow(.425*s.dist,2)*Fe.aspect/Math.max(.35,Math.sin(s.pitch*Math.PI/180)),H=n.target*B,W=1-Me(13,19,s.dist),R=Me(38,56,s.dist),F=Math.max(0,1-W-R),k=I=>Math.min(1,H*Y[I]*Y[I]/(v*j));a.uDens.value.set(k(0)*W,k(1)*F,k(2)*R);const T=W>.001?0:F>.001?1:2,G=R>.001?2:F>.001?1:0;U.setDrawRange(T*v*6,(G-T+1)*v*6),P.setDrawRange(T*v*18,(G-T+1)*v*18),E.visible=!0,q.visible=n.splash>0}else E.visible=q.visible=!1;if(!ve.matches&&l!=="cave"){const n=g==="breezy"||e?Q:g==="rain"?16:26,i=z?16771222:m?m.mote:16758741;i!==Se&&(Se=i,ye.color.setHex(i));const B=g==="breezy"?2.4:.9,b=e?-1.1:-.45,M=s.x,S=s.z,j=o/1e3,H=se*.65,W=J.x*H,R=J.y*H,F=J.z*H,k=Z.x*H,T=Z.y*H,G=Z.z*H;for(let I=0;I<n;I++){const p=Ee[I];p.x+=(B*p.spd+Math.sin(j*1.4+p.ph)*.4)*f,p.y+=(b*p.spd+Math.cos(j*1.8+p.ph)*.18)*f,p.z+=(.35*p.spd+Math.cos(j*1.2+p.ph)*.35)*f,p.y<.2&&(p.y=8.5+C()*2,p.x=M+(C()-.5)*D,p.z=S+(C()-.5)*D);let re=p.x-M,ie=p.z-S;re-=D*Math.round(re/D),ie-=D*Math.round(ie/D);const K=M+re,$=p.y,N=S+ie,w=I*12;if(x[w]=K-W-k,x[w+1]=$-R-T,x[w+2]=N-F-G,x[w+3]=K+W-k,x[w+4]=$+R-T,x[w+5]=N+F-G,x[w+6]=K+W+k,x[w+7]=$+R+T,x[w+8]=N+F+G,x[w+9]=K-W+k,x[w+10]=$-R+T,x[w+11]=N-F+G,l==="gh"&&K>d[0]-.6&&K<d[2]+.6&&N>d[1]-.6&&N<d[3]+.6)for(let X=0;X<12;X++)x[w+X]=X%3===0?K:X%3===1?$:N}we.needsUpdate=!0,te.setDrawRange(0,n*6),O.visible=!0}else O.visible=!1}return{step:qe,hide(){E.visible=q.visible=O.visible=!1},warmMeshes:[E,q],initTex:de,get wxRain(){return ee},setRainT(o){ne=o},get info(){return{amt:A,mode:V,wx:ee,dens:a.uDens.value.toArray(),hb:[a.uHO.value.x,a.uHO.value.y,a.uHS.value.x,a.uHS.value.y],vis:E.visible}}}}export{rt as createWeatherView};