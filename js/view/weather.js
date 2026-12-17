import{CHUNK as ft}from"../data.js";import{bounds as ct,footprint as pt}from"../sim.js";import{modelHeight as vt}from"../models.js";import{mulberry32 as Be}from"../rng.js";import{sstep as ie}from"./gfx.js";import{makeDataTexture as Oe}from"./veg-batch.js";const we=ft.size,se=56,h=26,oe=24,g=1500,le=[14,36,72],gt={rain:{vy:13.5,slant:2.2,len:1.9,wpx:1.9,minPx:12,op:1,col:15266559,scol:16186623,glow:0,splash:1,life:.26,target:900,top:14,flake:0},snow:{vy:1.7,slant:1.1,len:.2,wpx:3,minPx:3,op:1,col:16777215,scol:16777215,glow:0,splash:0,life:.3,target:620,top:10,flake:1},star:{vy:6.5,slant:3,len:1.8,wpx:3.4,minPx:12,op:1,col:16762938,scol:16771488,glow:.6,splash:2,life:.5,target:110,top:14,flake:0}};function bt(Ge){const{THREE:e,PX:re,WGRADE_U:Ie,WGRADE_GLSL:Ne,WIND:Me,WIND_GLSL:Ue,WATERB:Ke,gradeMeshMat:qe,root:ye,renderer:Fe,scene:Te,camera:Ee,camRight:K,camUp:q,sTan:ze,rng:D,calmMQ:Ce,getCurS:je,getCurSeason:$e,getCurWeather:Xe,getGfxTier:Ye,getView:Qe,isWarm:Je,getNight:Ze=()=>0}=Ge,Le=Oe(e,new Uint8Array(4),1,1),t={...Ie,uT:{value:0},uTop:{value:14},uVy:{value:13.5},uSlant:{value:2.2},uAmt:{value:0},uDens:{value:new e.Vector3(0,1,0)},uCtr:{value:new e.Vector2},uRes:{value:new e.Vector2(1,1)},uFog:{value:new e.Vector2(1e5,2e5)},uHO:{value:new e.Vector2(0,0)},uHS:{value:new e.Vector2(1,1)},uHF:{value:Le},uLen:{value:1},uWpx:{value:1.4},uMinPx:{value:7},uOp:{value:.6},uCol:{value:new e.Color(11850994)},uSCol:{value:new e.Color(15398655)},uGlow:{value:0},uSplash:{value:1},uSz:{value:1},uSLife:{value:.34},uPxW:{value:1e3},uPr:{value:1},uFlake:{value:0},uNear:{value:1},uRight:{value:new e.Vector3},uUp:{value:new e.Vector3},uWindT:Me.time,uWindK:Me.k},He=`
    uniform float uT, uTop, uVy, uSlant, uAmt, uFlake; uniform vec3 uDens; uniform vec2 uCtr, uRes, uFog, uHO, uHS; uniform sampler2D uHF;
    attribute vec4 aS; attribute float aLy;
    float gHl, gWater, gOwn, gTl, gTt, gSpd, gFade, gHv; vec2 gLand, gV;
    ${Ue}
    void ds() {
      float L = aLy < 0.5 ? ${le[0]}.0 : aLy < 1.5 ? ${le[1]}.0 : ${le[2]}.0;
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
      float T = uFlake > 0.0 && gOwn > 0.5 ? uTop / gSpd + 1.0 : (uTop + 9.0) / gSpd + 0.5;
      gTt = mod(uT + aS.z * T, T);
      gV = WDIR * (uSlant * (0.4 + 0.6 * windAmp(gLand, uWindT)));
    }
    vec3 pathAt(float t) { float k = gTl - t; return vec3(gLand.x - gV.x * k, uTop - gSpd * t, gLand.y - gV.y * k); }`,et=`precision highp float;
`+Ne+`uniform vec3 uCol, uSCol; uniform float uGlow; varying vec2 vC; varying vec4 vA; varying float vK;
    void main() {
      float a;
      if (vK < 0.5) a = (1.0 - smoothstep(0.25, 1.0, abs(vC.x))) * mix(0.3, 1.0, pow(1.0 - vC.y, 1.1));
      else if (vK < 1.5) a = 1.0;
      else { float d = length(vC), px = 1.0 / max(vA.z, 1.0), hb = max(0.11, 0.8 * px), c = 0.86 - max(0.0, hb - 0.11); a = 1.0 - smoothstep(hb - px, hb + px, abs(d - c)); }
      a *= vA.x; if (a < 0.003) discard;
      vec3 c = (vK < 0.5 ? uCol : uSCol) * vA.y;
      if (uGlow < 0.5) c = mix(applyWorldGrade(c), vec3(0.97, 0.985, 1.0), vA.w);
      gl_FragColor = vec4(c * a, a * (1.0 - uGlow));
    }`,We=a=>{const o=new e.ShaderMaterial({uniforms:t,vertexShader:a,fragmentShader:et,transparent:!0,depthWrite:!1,side:e.DoubleSide});return o.blending=5,o.blendSrc=o.blendSrcAlpha=201,o.blendDst=o.blendDstAlpha=205,o},tt=He+`
    uniform float uLen, uWpx, uMinPx, uOp, uNear, uPxW, uPr; varying vec2 vC; varying vec4 vA; varying float vK;
    void main() {
      ds(); vK = 0.0; vC = position.xy;
      if (uFlake > 0.0) {
        float rest = gTt - gTl, air = clamp(-rest * 0.8, 0.0, 1.0), ph = aS.w * 6.2832;
        vec3 fp = pathAt(min(gTt, gTl)); fp.xz += vec2(sin(uT * 1.1 + ph), cos(uT * 0.8 + ph * 2.0)) * 0.22 * air;
        vec4 fc = projectionMatrix * viewMatrix * vec4(fp, 1.0);
        if (gFade < 0.002 || rest > 0.9 || fc.w < 0.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = vec4(0.0); return; }
        float hs = max(uFlake * (gHv > 0.82 ? 1.0 : 0.5) * uPxW / fc.w, 1.25 * uPr);
        fc.xy += vec2(position.x, position.y * 2.0) * hs * 2.0 / uRes * fc.w; gl_Position = fc; vK = 1.0;
        vA = vec4(gFade * uOp * (1.0 - smoothstep(0.35, 0.9, rest)) * (1.0 - smoothstep(uFog.x, uFog.y, fc.w)) * (1.0 - smoothstep(uTop - 1.5, uTop, fp.y))
          * smoothstep(-7.0, -2.0, fp.y) * smoothstep(0.3, 0.5, fc.w / uNear), 1.0, 0.0, 0.5);
        return;
      }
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
    }`,Z=new e.BufferGeometry,E=new e.BufferGeometry;{const a=Be(7),o=new Float32Array(g*3*16),r=new Float32Array(g*3*4),d=new Float32Array(g*3*12),z=new Uint32Array(g*3*6),f=new Float32Array(g*3*48),M=new Float32Array(g*3*12),b=new Float32Array(g*3*36),_=new Uint32Array(g*3*18),u=[[-1,0],[1,0],[1,1],[-1,1]],x=[[-1,-1],[1,-1],[1,1],[-1,1]];for(let i=0;i<g*3;i++){const A=[a(),a(),a(),a()],s=Math.floor(i/g);for(let n=0;n<4;n++)o.set(A,(i*4+n)*4),r[i*4+n]=s,d[(i*4+n)*3]=u[n][0],d[(i*4+n)*3+1]=u[n][1];z.set([i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3],i*6);for(let n=0;n<3;n++)for(let m=0;m<4;m++){const c=i*12+n*4+m;f.set(A,c*4),M[c]=s,b[c*3]=x[m][0],b[c*3+1]=x[m][1],b[c*3+2]=n,m<1&&_.set([c,c+1,c+2,c,c+2,c+3],(i*3+n)*6)}}Z.setAttribute("position",new e.BufferAttribute(d,3)),Z.setAttribute("aS",new e.BufferAttribute(o,4)),Z.setAttribute("aLy",new e.BufferAttribute(r,1)),Z.setIndex(new e.BufferAttribute(z,1)),E.setAttribute("position",new e.BufferAttribute(new Float32Array(g*3*36),3)),E.setAttribute("aC",new e.BufferAttribute(b,3)),E.setAttribute("aS",new e.BufferAttribute(f,4)),E.setAttribute("aLy",new e.BufferAttribute(M,1)),E.setIndex(new e.BufferAttribute(_,1))}const ee=new e.Mesh(Z,We(tt)),ne=new e.Mesh(E,We(at));for(const[a,o]of[[ee,"fx:rain"],[ne,"fx:rainSplash"]])a.name=o,a.frustumCulled=!1,a.visible=!1,a.renderOrder=6,ye.add(a);let C=0,j="",ke="",be=null,Ae=null,ue=0;function ot(a){let o=a.chunks.length;for(const u of a.buildings)o=o*31+u.id*7+u.x*13+u.z*17+(u.r||0)*3+(u.build?1:0)|0;if(o===ke)return;ke=o;const r=ct(a),d=r[0],z=r[1],f=r[2]-d,M=r[3]-z,b=new Uint8Array(f*M*4);for(const u of a.chunks){const[x,i]=u.split(",").map(Number);for(let A=0;A<we;A++)for(let s=0;s<we;s++){const n=((i*we+A-z)*f+(x*we+s)-d)*4;b[n+2]=255,b[n+3]=255}}for(const u of a.buildings){const[x,i]=pt(u.kind,u.r||0),A=Ke.has(u.kind),s=vt(u.kind);for(let n=0;n<i;n++)for(let m=0;m<x;m++){const c=u.x+m-d,F=u.z+n-z;if(c<0||F<0||c>=f||F>=M)continue;const S=(F*f+c)*4;A?b[S+1]=255:b[S]=Math.min(255,Math.round(s/16*255))}}const _=Oe(e,b,f,M);t.uHO.value.set(d,z),t.uHS.value.set(f,M),t.uHF.value=_,be&&be.dispose(),be=_}const rt=Array.from({length:se},()=>({x:(D()-.5)*h,y:.5+D()*9,z:(D()-.5)*h,ph:D()*6.28,spd:.7+D()*.6})),w=new Float32Array(se*12),$=new Uint16Array(se*6);for(let a=0;a<se;a++){const o=a*4,r=a*6;$[r]=o,$[r+1]=o+1,$[r+2]=o+2,$[r+3]=o,$[r+4]=o+2,$[r+5]=o+3}const fe=new e.BufferGeometry,Re=new e.BufferAttribute(w,3);fe.setAttribute("position",Re),fe.setIndex(new e.BufferAttribute($,1));const Pe=qe(new e.MeshBasicMaterial({color:16758741,transparent:!0,opacity:.85,depthWrite:!1,side:e.DoubleSide})),L=new e.Mesh(fe,Pe);L.frustumCulled=!1,L.visible=!1,L.renderOrder=6,L.name="fx:motes",ye.add(L);let De=-1;const te=Be(389605),nt=Array.from({length:oe},()=>({x:(te()-.5)*h,z:(te()-.5)*h,y:.35+te()*1.4,ph:te()*6.28,sp:.5+te()*.6,bl:.5+te()*.7})),y=new Float32Array(oe*12),ae=new Float32Array(oe*12),X=new Uint16Array(oe*6);for(let a=0;a<oe;a++){const o=a*6,r=a*4,d=a*12;X[o]=r,X[o+1]=r+1,X[o+2]=r+2,X[o+3]=r,X[o+4]=r+2,X[o+5]=r+3,ae.set([0,0,0,1,0,0,1,1,0,0,1,0],d)}const ce=new e.BufferGeometry,_e=new e.BufferAttribute(y,3),Ve=new e.BufferAttribute(ae,3);ce.setAttribute("position",_e),ce.setAttribute("aF",Ve),ce.setIndex(new e.BufferAttribute(X,1));const Y=re*5,it=new e.ShaderMaterial({uniforms:{uCore:{value:re*.5/Y}},transparent:!0,depthWrite:!1,blending:e.AdditiveBlending,side:e.DoubleSide,fog:!1,vertexShader:"attribute vec3 aF; varying vec3 vF; void main() { vF = aF; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:`uniform float uCore; varying vec3 vF;
      void main() {
        vec2 p = vF.xy * 2.0 - 1.0; float d = dot(p, p), e = max(abs(p.x), abs(p.y)), w = fwidth(e);
        float core = 1.0 - smoothstep(uCore - w, uCore + w, e), halo = exp(-d * 4.0) * 0.3 + exp(-d * 14.0) * 0.5;
        vec3 c = (vec3(0.88, 0.86, 0.36) * halo + vec3(1.0, 0.95, 0.55) * core * 0.9) * vF.z; float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
        gl_FragColor = vec4(c / max(a, 0.0001), a);
      }`}),T=new e.Mesh(ce,it);T.frustumCulled=!1,T.visible=!1,T.renderOrder=7,T.name="fx:fireflies",ye.add(T);let pe=0;function st(a,o){const r=Xe(),d=$e(),z=je(),f=Qe(),M=Je(),b=Ce.matches,_=!b&&r==="starfall",u=d&&d.id==="winter",x=Math.min(.1,Math.max(0,o||0)),i=_?"star":r==="rain"&&!b?u?"snow":"rain":"";i&&!j&&(j=i);const A=i&&j===i?1:0;if(!M&&i&&(C=A),C+=(A-C)*(1-Math.exp(-x*1.4)),Math.abs(A-C)<.004&&(C=A),C===0&&(j=i),ue+=((r==="rain"?1:0)-ue)*(M?1-Math.exp(-x*.9):1),j&&C>0&&z){const s=gt[j],n=Ye(),m=n==="low"?.4:n==="medium"?.7:1;ot(z),t.uT.value=Ae===null?a/1e3:Ae,t.uAmt.value=C,t.uCtr.value.set(f.x,f.z),t.uTop.value=s.top,t.uFlake.value=s.flake*re*.5,t.uNear.value=f.dist,t.uVy.value=s.vy,t.uSlant.value=s.slant,t.uLen.value=s.len,t.uOp.value=s.op,t.uCol.value.setHex(s.col),t.uSCol.value.setHex(s.scol),t.uGlow.value=s.glow,t.uSplash.value=s.splash,t.uSLife.value=s.life;const c=Fe.getPixelRatio();t.uWpx.value=s.wpx*c*Math.min(2,Math.max(1,f.dist/26)),t.uMinPx.value=s.minPx*c,Fe.getDrawingBufferSize(t.uRes.value),t.uFog.value.set(Te.fog.near,Te.fog.far),t.uPxW.value=t.uRes.value.y/(2*ze),t.uPr.value=c;const F=t.uRes.value.y/(2*f.dist*ze),S=re*F;t.uSz.value=S>=4?1:S>=2?2:S>=1?4:8,t.uRight.value.copy(K),t.uUp.value.copy(q);const Q=Math.pow(.425*f.dist,2)*Ee.aspect/Math.max(.35,Math.sin(f.pitch*Math.PI/180)),V=s.target*m,B=1-ie(13,19,f.dist),O=ie(38,56,f.dist),G=Math.max(0,1-B-O),I=ve=>Math.min(1,V*le[ve]*le[ve]/(g*Q));t.uDens.value.set(I(0)*B,I(1)*G,I(2)*O);const H=B>.001?0:G>.001?1:2,J=O>.001?2:G>.001?1:0;Z.setDrawRange(H*g*6,(J-H+1)*g*6),E.setDrawRange(H*g*18,(J-H+1)*g*18),ee.visible=!0,ne.visible=s.splash>0}else ee.visible=ne.visible=!1;if(Ce.matches)L.visible=!1,T.visible=!1;else{const s=r==="breezy"||u?se:r==="rain"?16:26,n=_?16771222:d?d.mote:16758741;n!==De&&(De=n,Pe.color.setHex(n));const m=r==="breezy"?2.4:.9,c=u?-1.1:-.45,F=f.x,S=f.z,Q=a/1e3,V=re*.65,B=K.x*V,O=K.y*V,G=K.z*V,I=q.x*V,H=q.y*V,J=q.z*V;for(let W=0;W<s;W++){const p=rt[W];p.x+=(m*p.spd+Math.sin(Q*1.4+p.ph)*.4)*x,p.y+=(c*p.spd+Math.cos(Q*1.8+p.ph)*.18)*x,p.z+=(.35*p.spd+Math.cos(Q*1.2+p.ph)*.35)*x,p.y<.2&&(p.y=8.5+D()*2,p.x=F+(D()-.5)*h,p.z=S+(D()-.5)*h);let N=p.x-F,U=p.z-S;N-=h*Math.round(N/h),U-=h*Math.round(U/h);const k=F+N,R=p.y,P=S+U,l=W*12;w[l]=k-B-I,w[l+1]=R-O-H,w[l+2]=P-G-J,w[l+3]=k+B-I,w[l+4]=R+O-H,w[l+5]=P+G-J,w[l+6]=k+B+I,w[l+7]=R+O+H,w[l+8]=P+G+J,w[l+9]=k-B+I,w[l+10]=R-O+H,w[l+11]=P-G+J}Re.needsUpdate=!0,fe.setDrawRange(0,s*6),L.visible=!0;const ve=u||r==="rain"?0:ie(.55,.9,Ze());if(pe+=(ve-pe)*(M?1-Math.exp(-x*.8):1),pe>.01){const W=K.x*Y,p=K.y*Y,N=K.z*Y,U=q.x*Y,k=q.y*Y,R=q.z*Y;for(let P=0;P<oe;P++){const l=nt[P],Se=Q*l.sp;l.x+=Math.sin(Se*.6+l.ph)*.45*x,l.z+=Math.cos(Se*.5+l.ph*1.3)*.45*x;let ge=l.x-F,de=l.z-S;ge-=h*Math.round(ge/h),de-=h*Math.round(de/h);const xe=F+ge,he=l.y+Math.sin(Se*.9+l.ph)*.3,me=S+de,v=P*12,lt=1-ie(.38,.5,Math.max(Math.abs(ge),Math.abs(de))/h),ut=pe*lt*ie(.35,.95,.5+.5*Math.sin(Q*l.bl*1.6+l.ph*3));y[v]=xe-W-U,y[v+1]=he-p-k,y[v+2]=me-N-R,y[v+3]=xe+W-U,y[v+4]=he+p-k,y[v+5]=me+N-R,y[v+6]=xe+W+U,y[v+7]=he+p+k,y[v+8]=me+N+R,y[v+9]=xe-W+U,y[v+10]=he-p+k,y[v+11]=me-N+R,ae[v+2]=ae[v+5]=ae[v+8]=ae[v+11]=ut}_e.needsUpdate=!0,Ve.needsUpdate=!0,T.visible=!0}else T.visible=!1}}return{step:st,hide(){ee.visible=ne.visible=L.visible=T.visible=!1},warmMeshes:[ee,ne,L,T],initTex:Le,get wxRain(){return ue},setRainT(a){Ae=a},get info(){return{amt:C,mode:j,wx:ue,dens:t.uDens.value.toArray(),hb:[t.uHO.value.x,t.uHO.value.y,t.uHS.value.x,t.uHS.value.y],vis:ee.visible}}}}export{bt as createWeatherView};