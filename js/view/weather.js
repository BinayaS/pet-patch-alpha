import{CHUNK as ct}from"../data.js";import{bounds as ft,footprint as vt}from"../sim.js";import{modelHeight as pt}from"../models.js";import{mulberry32 as Be}from"../rng.js";import{sstep as re}from"./gfx.js";import{makeDataTexture as Oe}from"./veg-batch.js";const we=ct.size,ie=56,h=26,oe=24,g=1500,se=[14,36,72],gt={rain:{vy:13.5,slant:2.2,len:1.9,wpx:1.9,minPx:12,op:1,col:15266559,scol:16186623,glow:0,splash:1,life:.26,target:900},snow:{vy:3.2,slant:1,len:.2,wpx:3,minPx:3,op:.85,col:15660287,scol:15660287,glow:0,splash:0,life:.3,target:230},star:{vy:6.5,slant:3,len:1.8,wpx:3.4,minPx:12,op:1,col:16762938,scol:16771488,glow:.6,splash:2,life:.5,target:110}};function bt(Ge){const{THREE:e,PX:le,WGRADE_U:Ie,WGRADE_GLSL:Ue,WIND:Me,WIND_GLSL:Ne,WATERB:Ke,gradeMeshMat:qe,root:ye,renderer:ze,scene:Ce,camera:Ee,camRight:K,camUp:q,sTan:Fe,rng:P,calmMQ:Te,getCurS:je,getCurSeason:$e,getCurWeather:Xe,getGfxTier:Ye,getView:Qe,isWarm:Je,getNight:Ze=()=>0}=Ge,Le=Oe(e,new Uint8Array(4),1,1),a={...Ie,uT:{value:0},uTop:{value:14},uVy:{value:13.5},uSlant:{value:2.2},uAmt:{value:0},uDens:{value:new e.Vector3(0,1,0)},uCtr:{value:new e.Vector2},uRes:{value:new e.Vector2(1,1)},uFog:{value:new e.Vector2(1e5,2e5)},uHO:{value:new e.Vector2(0,0)},uHS:{value:new e.Vector2(1,1)},uHF:{value:Le},uLen:{value:1},uWpx:{value:1.4},uMinPx:{value:7},uOp:{value:.6},uCol:{value:new e.Color(11850994)},uSCol:{value:new e.Color(15398655)},uGlow:{value:0},uSplash:{value:1},uSz:{value:1},uSLife:{value:.34},uPxW:{value:1e3},uPr:{value:1},uRight:{value:new e.Vector3},uUp:{value:new e.Vector3},uWindT:Me.time,uWindK:Me.k},He=`
    uniform float uT, uTop, uVy, uSlant, uAmt; uniform vec3 uDens; uniform vec2 uCtr, uRes, uFog, uHO, uHS; uniform sampler2D uHF;
    attribute vec4 aS; attribute float aLy;
    float gHl, gWater, gOwn, gTl, gTt, gSpd, gFade, gHv; vec2 gLand, gV;
    ${Ne}
    void ds() {
      float L = aLy < 0.5 ? ${se[0]}.0 : aLy < 1.5 ? ${se[1]}.0 : ${se[2]}.0;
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
    vec3 pathAt(float t) { float k = gTl - t; return vec3(gLand.x - gV.x * k, uTop - gSpd * t, gLand.y - gV.y * k); }`,et=`precision highp float;
`+Ue+`uniform vec3 uCol, uSCol; uniform float uGlow; varying vec2 vC; varying vec4 vA; varying float vK;
    void main() {
      float a;
      if (vK < 0.5) a = (1.0 - smoothstep(0.25, 1.0, abs(vC.x))) * mix(0.3, 1.0, pow(1.0 - vC.y, 1.1));
      else if (vK < 1.5) a = 1.0;
      else { float d = length(vC), px = 1.0 / max(vA.z, 1.0), hb = max(0.11, 0.8 * px), c = 0.86 - max(0.0, hb - 0.11); a = 1.0 - smoothstep(hb - px, hb + px, abs(d - c)); }
      a *= vA.x; if (a < 0.003) discard;
      vec3 c = (vK < 0.5 ? uCol : uSCol) * vA.y;
      if (uGlow < 0.5) c = applyWorldGrade(c);
      gl_FragColor = vec4(c * a, a * (1.0 - uGlow));
    }`,We=t=>{const o=new e.ShaderMaterial({uniforms:a,vertexShader:t,fragmentShader:et,transparent:!0,depthWrite:!1,side:e.DoubleSide});return o.blending=5,o.blendSrc=o.blendSrcAlpha=201,o.blendDst=o.blendDstAlpha=205,o},tt=He+`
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
    }`,at=He+`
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
    }`,Z=new e.BufferGeometry,E=new e.BufferGeometry;{const t=Be(7),o=new Float32Array(g*3*16),n=new Float32Array(g*3*4),d=new Float32Array(g*3*12),F=new Uint32Array(g*3*6),v=new Float32Array(g*3*48),M=new Float32Array(g*3*12),b=new Float32Array(g*3*36),_=new Uint32Array(g*3*18),u=[[-1,0],[1,0],[1,1],[-1,1]],x=[[-1,-1],[1,-1],[1,1],[-1,1]];for(let i=0;i<g*3;i++){const A=[t(),t(),t(),t()],s=Math.floor(i/g);for(let r=0;r<4;r++)o.set(A,(i*4+r)*4),n[i*4+r]=s,d[(i*4+r)*3]=u[r][0],d[(i*4+r)*3+1]=u[r][1];F.set([i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3],i*6);for(let r=0;r<3;r++)for(let m=0;m<4;m++){const c=i*12+r*4+m;v.set(A,c*4),M[c]=s,b[c*3]=x[m][0],b[c*3+1]=x[m][1],b[c*3+2]=r,m<1&&_.set([c,c+1,c+2,c,c+2,c+3],(i*3+r)*6)}}Z.setAttribute("position",new e.BufferAttribute(d,3)),Z.setAttribute("aS",new e.BufferAttribute(o,4)),Z.setAttribute("aLy",new e.BufferAttribute(n,1)),Z.setIndex(new e.BufferAttribute(F,1)),E.setAttribute("position",new e.BufferAttribute(new Float32Array(g*3*36),3)),E.setAttribute("aC",new e.BufferAttribute(b,3)),E.setAttribute("aS",new e.BufferAttribute(v,4)),E.setAttribute("aLy",new e.BufferAttribute(M,1)),E.setIndex(new e.BufferAttribute(_,1))}const ee=new e.Mesh(Z,We(tt)),ne=new e.Mesh(E,We(at));for(const[t,o]of[[ee,"fx:rain"],[ne,"fx:rainSplash"]])t.name=o,t.frustumCulled=!1,t.visible=!1,t.renderOrder=6,ye.add(t);let T=0,j="",Re="",be=null,Ae=null,ue=0;function ot(t){let o=t.chunks.length;for(const u of t.buildings)o=o*31+u.id*7+u.x*13+u.z*17+(u.r||0)*3+(u.build?1:0)|0;if(o===Re)return;Re=o;const n=ft(t),d=n[0],F=n[1],v=n[2]-d,M=n[3]-F,b=new Uint8Array(v*M*4);for(const u of t.chunks){const[x,i]=u.split(",").map(Number);for(let A=0;A<we;A++)for(let s=0;s<we;s++){const r=((i*we+A-F)*v+(x*we+s)-d)*4;b[r+2]=255,b[r+3]=255}}for(const u of t.buildings){const[x,i]=vt(u.kind,u.r||0),A=Ke.has(u.kind),s=pt(u.kind);for(let r=0;r<i;r++)for(let m=0;m<x;m++){const c=u.x+m-d,z=u.z+r-F;if(c<0||z<0||c>=v||z>=M)continue;const S=(z*v+c)*4;A?b[S+1]=255:b[S]=Math.min(255,Math.round(s/16*255))}}const _=Oe(e,b,v,M);a.uHO.value.set(d,F),a.uHS.value.set(v,M),a.uHF.value=_,be&&be.dispose(),be=_}const nt=Array.from({length:ie},()=>({x:(P()-.5)*h,y:.5+P()*9,z:(P()-.5)*h,ph:P()*6.28,spd:.7+P()*.6})),w=new Float32Array(ie*12),$=new Uint16Array(ie*6);for(let t=0;t<ie;t++){const o=t*4,n=t*6;$[n]=o,$[n+1]=o+1,$[n+2]=o+2,$[n+3]=o,$[n+4]=o+2,$[n+5]=o+3}const ce=new e.BufferGeometry,ke=new e.BufferAttribute(w,3);ce.setAttribute("position",ke),ce.setIndex(new e.BufferAttribute($,1));const De=qe(new e.MeshBasicMaterial({color:16758741,transparent:!0,opacity:.85,depthWrite:!1,side:e.DoubleSide})),L=new e.Mesh(ce,De);L.frustumCulled=!1,L.visible=!1,L.renderOrder=6,L.name="fx:motes",ye.add(L);let Pe=-1;const te=Be(389605),rt=Array.from({length:oe},()=>({x:(te()-.5)*h,z:(te()-.5)*h,y:.35+te()*1.4,ph:te()*6.28,sp:.5+te()*.6,bl:.5+te()*.7})),y=new Float32Array(oe*12),ae=new Float32Array(oe*12),X=new Uint16Array(oe*6);for(let t=0;t<oe;t++){const o=t*6,n=t*4,d=t*12;X[o]=n,X[o+1]=n+1,X[o+2]=n+2,X[o+3]=n,X[o+4]=n+2,X[o+5]=n+3,ae.set([0,0,0,1,0,0,1,1,0,0,1,0],d)}const fe=new e.BufferGeometry,_e=new e.BufferAttribute(y,3),Ve=new e.BufferAttribute(ae,3);fe.setAttribute("position",_e),fe.setAttribute("aF",Ve),fe.setIndex(new e.BufferAttribute(X,1));const Y=le*5,it=new e.ShaderMaterial({uniforms:{uCore:{value:le*.5/Y}},transparent:!0,depthWrite:!1,blending:e.AdditiveBlending,side:e.DoubleSide,fog:!1,vertexShader:"attribute vec3 aF; varying vec3 vF; void main() { vF = aF; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:`uniform float uCore; varying vec3 vF;
      void main() {
        vec2 p = vF.xy * 2.0 - 1.0; float d = dot(p, p), e = max(abs(p.x), abs(p.y)), w = fwidth(e);
        float core = 1.0 - smoothstep(uCore - w, uCore + w, e), halo = exp(-d * 4.0) * 0.3 + exp(-d * 14.0) * 0.5;
        vec3 c = (vec3(0.88, 0.86, 0.36) * halo + vec3(1.0, 0.95, 0.55) * core * 0.9) * vF.z; float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
        gl_FragColor = vec4(c / max(a, 0.0001), a);
      }`}),C=new e.Mesh(fe,it);C.frustumCulled=!1,C.visible=!1,C.renderOrder=7,C.name="fx:fireflies",ye.add(C);let ve=0;function st(t,o){const n=Xe(),d=$e(),F=je(),v=Qe(),M=Je(),b=Te.matches,_=!b&&n==="starfall",u=d&&d.id==="winter",x=Math.min(.1,Math.max(0,o||0)),i=_?"star":n==="rain"&&!b?u?"snow":"rain":"";i&&!j&&(j=i);const A=i&&j===i?1:0;if(!M&&i&&(T=A),T+=(A-T)*(1-Math.exp(-x*1.4)),Math.abs(A-T)<.004&&(T=A),T===0&&(j=i),ue+=((n==="rain"?1:0)-ue)*(M?1-Math.exp(-x*.9):1),j&&T>0&&F){const s=gt[j],r=Ye(),m=r==="low"?.4:r==="medium"?.7:1;ot(F),a.uT.value=Ae===null?t/1e3:Ae,a.uAmt.value=T,a.uCtr.value.set(v.x,v.z),a.uVy.value=s.vy,a.uSlant.value=s.slant,a.uLen.value=s.len,a.uOp.value=s.op,a.uCol.value.setHex(s.col),a.uSCol.value.setHex(s.scol),a.uGlow.value=s.glow,a.uSplash.value=s.splash,a.uSLife.value=s.life;const c=ze.getPixelRatio();a.uWpx.value=s.wpx*c*Math.min(2,Math.max(1,v.dist/26)),a.uMinPx.value=s.minPx*c,ze.getDrawingBufferSize(a.uRes.value),a.uFog.value.set(Ce.fog.near,Ce.fog.far),a.uPxW.value=a.uRes.value.y/(2*Fe),a.uPr.value=c;const z=a.uRes.value.y/(2*v.dist*Fe),S=le*z;a.uSz.value=S>=4?1:S>=2?2:S>=1?4:8,a.uRight.value.copy(K),a.uUp.value.copy(q);const Q=Math.pow(.425*v.dist,2)*Ee.aspect/Math.max(.35,Math.sin(v.pitch*Math.PI/180)),V=s.target*m,B=1-re(13,19,v.dist),O=re(38,56,v.dist),G=Math.max(0,1-B-O),I=pe=>Math.min(1,V*se[pe]*se[pe]/(g*Q));a.uDens.value.set(I(0)*B,I(1)*G,I(2)*O);const H=B>.001?0:G>.001?1:2,J=O>.001?2:G>.001?1:0;Z.setDrawRange(H*g*6,(J-H+1)*g*6),E.setDrawRange(H*g*18,(J-H+1)*g*18),ee.visible=!0,ne.visible=s.splash>0}else ee.visible=ne.visible=!1;if(Te.matches)L.visible=!1,C.visible=!1;else{const s=n==="breezy"||u?ie:n==="rain"?16:26,r=_?16771222:d?d.mote:16758741;r!==Pe&&(Pe=r,De.color.setHex(r));const m=n==="breezy"?2.4:.9,c=u?-1.1:-.45,z=v.x,S=v.z,Q=t/1e3,V=le*.65,B=K.x*V,O=K.y*V,G=K.z*V,I=q.x*V,H=q.y*V,J=q.z*V;for(let W=0;W<s;W++){const f=nt[W];f.x+=(m*f.spd+Math.sin(Q*1.4+f.ph)*.4)*x,f.y+=(c*f.spd+Math.cos(Q*1.8+f.ph)*.18)*x,f.z+=(.35*f.spd+Math.cos(Q*1.2+f.ph)*.35)*x,f.y<.2&&(f.y=8.5+P()*2,f.x=z+(P()-.5)*h,f.z=S+(P()-.5)*h);let U=f.x-z,N=f.z-S;U-=h*Math.round(U/h),N-=h*Math.round(N/h);const R=z+U,k=f.y,D=S+N,l=W*12;w[l]=R-B-I,w[l+1]=k-O-H,w[l+2]=D-G-J,w[l+3]=R+B-I,w[l+4]=k+O-H,w[l+5]=D+G-J,w[l+6]=R+B+I,w[l+7]=k+O+H,w[l+8]=D+G+J,w[l+9]=R-B+I,w[l+10]=k-O+H,w[l+11]=D-G+J}ke.needsUpdate=!0,ce.setDrawRange(0,s*6),L.visible=!0;const pe=u||n==="rain"?0:re(.55,.9,Ze());if(ve+=(pe-ve)*(M?1-Math.exp(-x*.8):1),ve>.01){const W=K.x*Y,f=K.y*Y,U=K.z*Y,N=q.x*Y,R=q.y*Y,k=q.z*Y;for(let D=0;D<oe;D++){const l=rt[D],Se=Q*l.sp;l.x+=Math.sin(Se*.6+l.ph)*.45*x,l.z+=Math.cos(Se*.5+l.ph*1.3)*.45*x;let ge=l.x-z,de=l.z-S;ge-=h*Math.round(ge/h),de-=h*Math.round(de/h);const xe=z+ge,he=l.y+Math.sin(Se*.9+l.ph)*.3,me=S+de,p=D*12,lt=1-re(.38,.5,Math.max(Math.abs(ge),Math.abs(de))/h),ut=ve*lt*re(.35,.95,.5+.5*Math.sin(Q*l.bl*1.6+l.ph*3));y[p]=xe-W-N,y[p+1]=he-f-R,y[p+2]=me-U-k,y[p+3]=xe+W-N,y[p+4]=he+f-R,y[p+5]=me+U-k,y[p+6]=xe+W+N,y[p+7]=he+f+R,y[p+8]=me+U+k,y[p+9]=xe-W+N,y[p+10]=he-f+R,y[p+11]=me-U+k,ae[p+2]=ae[p+5]=ae[p+8]=ae[p+11]=ut}_e.needsUpdate=!0,Ve.needsUpdate=!0,C.visible=!0}else C.visible=!1}}return{step:st,hide(){ee.visible=ne.visible=L.visible=C.visible=!1},warmMeshes:[ee,ne,L,C],initTex:Le,get wxRain(){return ue},setRainT(t){Ae=t},get info(){return{amt:T,mode:j,wx:ue,dens:a.uDens.value.toArray(),hb:[a.uHO.value.x,a.uHO.value.y,a.uHS.value.x,a.uHS.value.y],vis:ee.visible}}}}export{bt as createWeatherView};