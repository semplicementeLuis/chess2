/* Chess 2 — renderer WebGL2 scritto a mano: ombre, riflessi sul piano, HDR, bloom, tilt-shift, particelle. */
const createGfx = (canvas) => {
  'use strict';
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'default' });
  if (!gl) return null;
  const hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  const { PI, sin, cos, max, min, hypot, random } = Math;

  // ---------- colori (sRGB → lineare) ----------
  const lin = h => [16, 8, 0].map(s => Math.pow((h >> s & 255) / 255, 2.2));
  const COL = { ivory: lin(0xFFF0D6), red: lin(0xE63A20), sky: lin(0x4B55E8), deep: lin(0x15134A), gold: lin(0xFFBF2E),
                light: lin(0xC3C9F7), dark: lin(0x3D46CF), frame: lin(0x211F6B) };
  const ARMY = [COL.ivory, COL.red];

  // ---------- matrici (colonna per colonna) ----------
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2), k = 1 / (n - f); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * k, -1, 0, 0, 2 * f * n * k, 0]); };
  const ortho = (s, n, f) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]);
  const nrm = a => { const l = hypot(...a) || 1; return a.map(x => x / l); };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function look(eye, at, up = [0, 1, 0]) {
    const z = nrm(eye.map((e, i) => e - at[i])), x = nrm(crs(up, z)), y = crs(z, x);
    return { m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]), x, y, z };
  }
  function model(p) { // T · Ry · Rx · Rz · S
    const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = p, s = p.s ?? 1, sx = (p.sx ?? 1) * s, sy = (p.sy ?? 1) * s, sz = (p.sz ?? p.sx ?? 1) * s;
    const a = cos(ry), b = sin(ry), c = cos(rx), d = sin(rx), e = cos(rz), f = sin(rz);
    return new Float32Array([(a * e + b * d * f) * sx, c * f * sx, (-b * e + a * d * f) * sx, 0, (-a * f + b * d * e) * sy, c * e * sy, (b * f + a * d * e) * sy, 0, b * c * sz, -d * sz, a * c * sz, 0, x, y, z, 1]);
  }

  // ---------- shader ----------
  const H = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n';
  const LIGHT = nrm([-.48, .92, .42]);
  /* Alcuni WebKit (il simulatore iOS, per esempio) rispondono sempre «in ombra» al confronto di profondità fatto dalla scheda grafica:
     la scena diventa grigia e senza ombre. Si prova all'avvio con due valori noti; se sbaglia, il confronto lo fa lo shader. */
  const cmpOk = (() => {
    const t = gl.createTexture(), f = gl.createFramebuffer(), px = new Uint8Array(4); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 4, 4, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    const p = program(H + 'void main(){ gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.); }', H + 'uniform sampler2DShadow uT; out vec4 o; void main(){ o=vec4(texture(uT,vec3(.5))); }');
    const read = d => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearDepth(d); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, 1, 1); gl.useProgram(p.p); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0] > 127; };
    const ok = read(1) && !read(.25); gl.clearDepth(1); gl.deleteTexture(t); gl.deleteFramebuffer(f); gl.deleteProgram(p.p); return ok;
  })();
  const COMMON = `
  uniform vec3 uEye; uniform float uTime; uniform vec3 uSky, uDeep; uniform highp ${cmpOk ? 'sampler2DShadow' : 'sampler2D'} uSh; uniform mat4 uLVP; uniform float uNight; uniform vec4 uPulse; // xyz posizione, w intensità
  const vec3 L=vec3(${LIGHT.map(v => v.toFixed(5))});
  float shadow(vec3 p,vec3 n){ vec4 q=uLVP*vec4(p+n*.035,1.); vec3 c=q.xyz*.5+.5; if(c.x<0.||c.y<0.||c.x>1.||c.y>1.) return 1.;
    float s=0.; c.z-=.0007;
    ${cmpOk ? 'float t=1./2048.; for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++) s+=texture(uSh,vec3(c.xy+vec2(i,j)*t*1.35,c.z)); return s/9.;'
    : 'vec2 g=c.xy*2048.-.5, b=floor(g), f=g-b; for(int i=-1;i<=2;i++)for(int j=-1;j<=2;j++){ vec2 w=vec2(i<0?1.-f.x:i>1?f.x:1.,j<0?1.-f.y:j>1?f.y:1.); s+=step(c.z,texelFetch(uSh,ivec2(b)+ivec2(i,j),0).r)*w.x*w.y; } return s/9.;'} }
  vec3 env(vec3 d){ float t=clamp(d.y*.5+.5,0.,1.); vec3 c=mix(uDeep*1.4,uSky*.8+.06,smoothstep(.25,.95,t));
    c+=vec3(3.2,2.9,2.5)*smoothstep(.80,.87,dot(d,normalize(vec3(-.5,.78,.38))));
    c+=vec3(1.1,1.0,1.5)*smoothstep(.12,.06,abs(d.y-.42))*smoothstep(.45,.7,d.x);
    c+=vec3(1.2,.5,.2)*smoothstep(.0,-.5,d.z)*smoothstep(.35,.0,abs(d.y-.05))*.55; return c*(1.-uNight*.6); }
  vec3 shade(vec3 base,vec3 N,vec3 V,vec3 P,float rough,float f0,float sh,float ao){ float mt=step(.4,f0); vec3 F0=mix(vec3(f0),base,mt);
    float nl=dot(N,L), nv=max(dot(N,V),.001); float lit=smoothstep(-.12,.95,nl)*sh;
    vec3 amb=mix(uDeep*1.5+base*.07,uSky*.62+vec3(.16),N.y*.5+.5)*ao;
    vec3 c=base*(1.-mt*.55)*(vec3(1.40,1.28,1.10)*lit*(1.-uNight*.72)+amb*(1.-uNight*.35));
    c+=base*base*(1.-lit)*.22*ao; // ombre colorate, come nella plastica spessa
    vec3 R=reflect(-V,N), Hh=normalize(L+V); vec3 F=F0+(1.-F0)*pow(1.-nv,5.);
    c+=env(R)*F*(1.-rough*.75)*mix(.5,1.,ao);
    float a=max(rough*rough,.03), nh=max(dot(N,Hh),0.), d=nh*nh*(a*a-1.)+1.; c+=vec3(1.5,1.4,1.2)*min(a*a/(3.14*d*d),9.)*F0*2.6*max(nl,0.)*sh*(1.-uNight*.6);
    vec3 pd=uPulse.xyz-P; float pl=length(pd); c+=base*vec3(1.,.42,.1)*uPulse.w*max(dot(N,pd/pl),0.)/(1.+pl*pl*.5); // luce del fuoco
    return c; }`;

  const VS_OBJ = H + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float m;
  uniform mat4 uVP,uM; out vec3 P,Nn,Lp; flat out float Mt;
  void main(){ vec4 w=uM*vec4(p,1.); P=w.xyz; Lp=p; Mt=m; mat3 a=mat3(uM); Nn=a*(n/vec3(dot(a[0],a[0]),dot(a[1],a[1]),dot(a[2],a[2]))); gl_Position=uVP*w; }`;
  const FS_OBJ = H + COMMON + `in vec3 P,Nn,Lp; flat in float Mt; out vec4 o;
  uniform vec3 uCol,uCol2; uniform vec4 uGlow; uniform float uGhost,uBurn,uFog,uClip,uSlit,uDiss; uniform vec3 uFogC;
  float h3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
  void main(){
    if(uClip>.5&&P.y<0.) discard;
    if(uSlit>.5){ vec3 q=Lp-vec3(.07,.94,0.); if(abs(dot(q,normalize(vec3(.62,.78,0.))))<.021&&q.x>-.07&&Lp.y>.75&&Mt<.5) discard; }
    if(uGhost>.01){ vec2 g=mod(gl_FragCoord.xy,4.); float b=fract(dot(floor(g),vec2(.5,.25))+dot(floor(g*.5),vec2(.125,.0625))*2.); if(b<uGhost*.55) discard; }
    vec3 N=normalize(Nn),V=normalize(uEye-P); int m=int(Mt+.5);
    vec3 b=uCol; float r=.3,f=.045; vec3 em=vec3(0.);
    if(m==1){ b=vec3(1.,.53,.06); r=.22; f=.5; }
    else if(m==2){ b=uCol2*.06; r=.25; }
    else if(m==3){ float a=atan(Lp.z,Lp.x)/6.28318; float s=fract(a*2.+Lp.y*2.6+uTime*.12); b=s<.34?vec3(.92,.88,.8):s<.5?vec3(.78,.05,.03):s<.84?vec3(.92,.88,.8):vec3(.03,.06,.5); }
    else if(m==4){ float n=ns(P*9.)*.5+ns(P*31.)*.5; b=vec3(.46,.45,.50)*(.62+.6*n); b=mix(b,uCol,.16); r=.8; f=.03; }
    else if(m==5){ b=vec3(.95,.96,1.); r=.9; f=.02; em=vec3(.10,.11,.2); }
    else if(m==6){ em=vec3(6.,1.7,.15); }
    else if(m==7){ b=vec3(.70,.74,.86); r=.16; f=.62; }
    if(uSlit>.5&&!gl_FrontFacing&&Lp.y>.72) { b*=.05; N=-N; }
    if(uDiss>0.){ float n=ns(Lp*7.+3.); if(n<uDiss) discard; em+=vec3(5.,2.6,.5)*smoothstep(uDiss+.12,uDiss,n); }
    b=mix(b,vec3(.02,.015,.02),uBurn);
    float ao=mix(.42,1.,smoothstep(0.,.42,P.y));
    vec3 c=shade(b,N,V,P,r,f,shadow(P,N),uFog>0.?1.:ao)+em;
    float rim=pow(1.-max(dot(N,V),0.),3.); c+=mix(uSky,vec3(1.,.95,.9),.5)*rim*.34*(1.-uNight*.5);
    c+=uGlow.rgb*uGlow.a*(rim*2.4+.16);
    if(uGhost>.01) c+=vec3(.5,.6,1.)*(rim*1.6+.15)*uGhost;
    if(uFog>0.) c=mix(c,uFogC,uFog);
    o=vec4(c,1.); }`;
  const FS_DEPTH = H + `in vec3 P,Nn,Lp; flat in float Mt; uniform float uGhost; void main(){ if(uGhost>.5&&mod(gl_FragCoord.x+gl_FragCoord.y,2.)<1.) discard; }`;

  // Casella: i(pos) j(tinta, tipo, forza, scaldata) k(colore, centro)
  const VS_TILE = H + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=3) in vec3 ip; layout(location=4) in vec4 ij; layout(location=5) in vec4 ik; layout(location=6) in float hov;
  uniform mat4 uVP; out vec3 P,Nn,Lp; flat out vec4 J,K; flat out float Hv;
  void main(){ P=p+ip; Lp=p; Nn=n; J=ij; K=ik; Hv=hov; gl_Position=uVP*vec4(P,1.); }`;
  const FS_TILE = H + COMMON + `in vec3 P,Nn,Lp; flat in vec4 J,K; flat in float Hv; out vec4 o;
  uniform sampler2D uRefl,uAO; uniform vec2 uRes; uniform vec3 uLight,uDark,uGold,uIv,uRd;
  float box(vec2 p,float b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
  float aa(float d){ float w=fwidth(d)*.8+.001; return smoothstep(w,-w,d); }
  void main(){ vec3 N=normalize(Nn),V=normalize(uEye-P); vec2 u=Lp.xz; float top=smoothstep(.5,.95,N.y);
    vec3 b=mix(uDark,uLight,J.x); vec3 em=vec3(0.); float t=uTime;
    if(K.w>-.5){ float d=abs(u.x)+abs(u.y)-.36; float rg=aa(abs(d)-.022)*top; vec3 cc=K.w>1.5?uRd*1.5:K.w>.5?uIv*1.3:uGold; b=mix(b,cc*.15,rg); em+=cc*rg*(K.w>.5?1.1:.85); }
    int ty=int(J.y+.5); float s=J.z; vec3 hc=K.rgb;
    if(ty==1){ float d=length(u)-.155*s; float q=aa(d)*top; b=mix(b,hc*.2,q); em+=hc*q*.95; }
    else if(ty==2){ float d=abs(length(u)-.415)-.04*s; float q=aa(d)*top; b=mix(b,hc*.2,q); em+=hc*q*1.1; b=mix(b,hc,.22*top*s*(1.-q)); }
    else if(ty==3){ float p=.5+.5*sin(t*5.+u.x*3.+u.y*3.); float d=abs(box(u,.43,.1))-.035; float q=aa(d)*top; b=mix(b,hc,(q*.2+.30+.2*p)*s*top); em+=hc*(q*1.1+.10*p)*top*s; }
    else if(ty==4){ b=mix(b,hc,.42*top*s); }
    else if(ty==5){ float p=.5+.5*sin(t*6.); float d=abs(length(u)-.40)-.05; float q=aa(d)*top; b=mix(b,hc,(.35+.3*p)*top); em+=hc*(q*1.4+.35*p)*top; }
    else if(ty==6){ float q=aa(abs(box(u,.45,.05))-.03)*top; b=mix(b,hc*.2,q); em+=hc*q*.9; }
    if(Hv>.5){ float q=aa(abs(box(u,.46,.06))-.022)*top; b=mix(b,vec3(1.),q*.9+.10*top); em+=vec3(.5)*q; }
    b=mix(b,vec3(.015),min(J.w,1.)*.8*top);
    float ao=1.-clamp(texture(uAO,P.xz/10.+.5).r,0.,.82)*step(-.02,P.y+.02)*top;
    vec3 c=shade(b,N,V,P,.34,.045,shadow(P,N),ao*mix(.55,1.,smoothstep(-.4,0.,P.y)));
    float nv=max(dot(N,V),0.); vec2 suv=gl_FragCoord.xy/uRes; vec3 rf=texture(uRefl,suv).rgb; float ra=texture(uRefl,suv).a;
    c=mix(c,rf,ra*top*(.13+.5*pow(1.-nv,3.)));
    c+=em+vec3(5.,1.3,.15)*J.w*top*(.25+.35*sin(t*9.+P.x*5.+P.z*7.)*.5);
    o=vec4(c,1.); }`;

  const FS_FRAME = H + COMMON + `in vec3 P,Nn,Lp; flat in float Mt; out vec4 o; uniform vec3 uCol; uniform sampler2D uLab,uAO; uniform float uCyl,uSide;
  void main(){ vec3 N=normalize(Nn),V=normalize(uEye-P); vec3 b=uCol; float r=.35,f=.05; if(Mt>.5&&Nn.y<.6){ b=vec3(1.,.53,.06); r=.28; f=.45; }
    float top=smoothstep(.7,.99,N.y); float a=texture(uLab,P.xz/10.+.5).a*top*step(Mt,.5)*(P.z>4.||P.x<-4.?uSide:1.-uSide); // si leggono solo le coordinate dalla parte di chi guarda
    b=mix(b,vec3(.42,.45,.85),a); if(Mt<.5){ r=.8; f=.02; }
    vec3 c=shade(b,N,V,P,r,f,shadow(P,N),1.); float e=abs(P.x); c+=vec3(.2,1.5,2.2)*uCyl*smoothstep(4.12,4.02,e)*smoothstep(3.96,4.,e)*step(abs(P.z),4.)*(.7+.3*sin(uTime*3.+P.z*2.)); o=vec4(c,1.); }`;

  const VS_FULL = H + `out vec2 u; void main(){ u=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(u*2.-1.,.9999,1.); }`;
  /* sfondo: cielo pieno con un grande sole piatto, e sotto una scacchiera senza fine */
  const FS_SKY = H + `in vec2 u; out vec4 o; uniform vec3 uEye,uX,uY,uZ,uSky,uDeep,uGold; uniform vec2 uTan,uShift; uniform float uTime,uNight,uLow,uFlat; uniform vec4 uSun;
  vec3 hz(){ return uSky*.40+uDeep; } vec3 sky(vec3 d){ return mix(hz(),uSky*.11+uDeep*.9,smoothstep(.0,.62,d.y)); }
  void main(){ vec2 p=(u*2.-1.+uShift)*uTan; vec3 d=normalize(uX*p.x+uY*p.y-uZ); vec3 c=sky(d);
    vec3 sd=normalize(uSun.xyz); float s=acos(clamp(dot(d,sd),-1.,1.)); float w=fwidth(s)+.0005;
    if(d.y<-.001){ float t=(uEye.y+3.2)/-d.y; vec2 q=(uEye+d*t).xz; vec2 g=q/7.+.5; vec2 fw=fwidth(g); vec2 k=abs(fract(g*.5)-.5)*2.; vec2 m=smoothstep(.5-fw,.5+fw,k); float ck=mix(abs(m.x-m.y),.5,uFlat*smoothstep(.5,.72,-d.y)); // visti dall'alto e da vicino, pochi riquadri enormi sembrano un difetto
      float fog=exp(-t*.016); float l=length(q); float bs=1.-.55*smoothstep(9.,2.5,max(abs(q.x-1.6),abs(q.y+1.2)));
      vec3 fl=mix(uSky*.13+uDeep*.8,uSky*.30+uDeep*.6,ck)*bs; c=mix(hz(),fl,fog*smoothstep(0.,.06,-d.y)); }
    if(d.z<0.) c=mix(c,uGold*1.15,smoothstep(uSun.w+w,uSun.w-w,s)*smoothstep(uLow-.0035,uLow,d.y));
    o=vec4(c*(1.-uNight*.55),0.); }`;

  const VS_PART = H + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=3) in vec4 ip; layout(location=4) in vec4 iq; layout(location=5) in vec4 ic;
  uniform mat4 uVP; out vec3 P,Nn; out vec4 C; vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
  void main(){ P=rot(iq,p*ip.w)+ip.xyz; Nn=rot(iq,n); C=ic; gl_Position=uVP*vec4(P,1.); }`;
  const FS_PART = H + COMMON + `in vec3 P,Nn; in vec4 C; out vec4 o; void main(){ vec3 N=normalize(Nn); vec3 c=shade(C.rgb,N,normalize(uEye-P),P,.35,.05,shadow(P,N),1.); o=vec4(c+C.rgb*C.a,1.); }`;
  const VS_SPR = H + `layout(location=3) in vec4 ip; layout(location=4) in vec4 ic; uniform mat4 uVP; uniform vec3 uX,uY; out vec2 u; out vec4 C;
  void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; u=c; C=ic; gl_Position=uVP*vec4(ip.xyz+(uX*c.x+uY*c.y)*ip.w,1.); }`;
  const FS_SPR = H + `in vec2 u; in vec4 C; out vec4 o; void main(){ float d=dot(u,u); if(d>1.) discard; float a=(1.-d)*(1.-d); float k=abs(C.a); o=vec4(C.rgb*a*(C.a<0.?1.:k),C.a<0.?0.:a*k); }`;
  const FS_BLOB = H + `in vec2 u; in vec4 C; out vec4 o; void main(){ float d=dot(u,u); if(d>1.) discard; float a=1.-d; o=vec4(a*a*C.a); }`;

  const FS_DOWN = H + `in vec2 u; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uThr;
  void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 k=vec2(i&1,i>>1)*2.-1.; vec3 s=min(texture(uT,u+k*uPx).rgb,vec3(24.)); c+=s/(1.+max(s.r,max(s.g,s.b))*step(.001,uThr)); } c*=.25; if(uThr>0.){ float m=max(c.r,max(c.g,c.b)); c=c/(1.0001-min(m,.999)); m=max(c.r,max(c.g,c.b)); c*=smoothstep(uThr,uThr+1.2,m); } o=vec4(c,1.); }`;
  const FS_UP = H + `in vec2 u; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; void main(){ vec3 c=texture(uT,u).rgb*4.; for(int i=0;i<4;i++){ float a=float(i)*1.5708; vec2 d=vec2(cos(a),sin(a))*uPx; c+=texture(uT,u+d).rgb*2.; c+=texture(uT,u+(d+vec2(-d.y,d.x))).rgb; } o=vec4(c/16.,1.); }`;
  const FS_POST = H + `in vec2 u; out vec4 o; uniform sampler2D uT,uB,uD; uniform vec2 uRes; uniform float uTime,uAb,uFlash,uSat,uVig,uFocus,uDof,uExp; uniform vec3 uFlashC;
  vec3 neutral(vec3 c){ float s=.8-.04,d=.15; float x=min(c.r,min(c.g,c.b)); float of=x<.08?x-6.25*x*x:.04; c-=of; float p=max(c.r,max(c.g,c.b)); if(p<s) return c; float dd=1.-s; float np=1.-dd*dd/(p+dd-s); c*=np/p; float g=1.-1./(d*(p-np)+1.); return mix(c,vec3(np),g); }
  void main(){ vec2 k=u-.5; float ab=uAb*dot(k,k); vec3 c;
    c.r=texture(uT,u-k*ab*.12).r; c.g=texture(uT,u).g; c.b=texture(uT,u+k*ab*.12).b;
    float bl=smoothstep(.20,.62,abs(u.y-uFocus))*uDof; c=mix(c,texture(uD,u).rgb,bl);
    c+=texture(uB,u).rgb*.22; c*=uExp*(1.-uVig*smoothstep(.12,.75,dot(k,k)*1.7));
    float l=dot(c,vec3(.21,.72,.07)); c=mix(vec3(l),c,uSat); c=c*(1.+uFlash*1.4)+uFlashC*uFlash*uFlash*2.4;
    c=neutral(c); c=pow(max(c,0.),vec3(1./2.2)); c+=(fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5453)-.5)/160.; o=vec4(c,1.); }`;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) + '\n' + s.split('\n').map((l, i) => i + 1 + ': ' + l).join('\n').slice(0, 900));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = { l: gl.getUniformLocation(p, a.name), t: a.type }; }
    return { p, u };
  }
  function set(pr, vals) {
    for (const k in vals) {
      const q = pr.u[k]; if (!q) continue; const v = vals[k];
      switch (q.t) {
        case gl.FLOAT: gl.uniform1f(q.l, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(q.l, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(q.l, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(q.l, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(q.l, false, v); break;
        default: gl.uniform1i(q.l, v);
      }
    }
  }
  const PR = { obj: program(VS_OBJ, FS_OBJ), depth: program(VS_OBJ, FS_DEPTH), tile: program(VS_TILE, FS_TILE), frame: program(VS_OBJ, FS_FRAME), sky: program(VS_FULL, FS_SKY),
    part: program(VS_PART, FS_PART), spr: program(VS_SPR, FS_SPR), blob: program(VS_SPR, FS_BLOB), down: program(VS_FULL, FS_DOWN), up: program(VS_FULL, FS_UP), post: program(VS_FULL, FS_POST) };

  // ---------- geometria su GPU ----------
  const buf = (data, t = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, data, use); return b; };
  const raw = Meshes.build(), mesh = {};
  const layout = () => { gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24); };
  for (const k in raw) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = buf(raw[k].v); layout(); const ib = buf(raw[k].i, gl.ELEMENT_ARRAY_BUFFER);
    mesh[k] = { vao, vb, ib, n: raw[k].i.length };
  }
  function instanced(base, buffer, stride, attrs) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    if (base) { gl.bindBuffer(gl.ARRAY_BUFFER, base.vb); layout(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, base.ib); }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [l, n, o] of attrs) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, o * 4); gl.vertexAttribDivisor(l, 1); }
    gl.bindVertexArray(null); return vao;
  }
  const TS = 12, tileData = new Float32Array(64 * TS), tileBuf = buf(tileData, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const tileVao = instanced(mesh.tile, tileBuf, TS, [[3, 3, 0], [4, 4, 3], [5, 4, 7], [6, 1, 11]]);
  const DMAX = 900, dData = new Float32Array(DMAX * 12), dBuf = buf(dData, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const dVao = instanced(mesh.cube, dBuf, 12, [[3, 4, 0], [4, 4, 4], [5, 4, 8]]);
  const SMAX = 1600, sData = new Float32Array(SMAX * 8), sBuf = buf(sData, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const sVao = instanced(null, sBuf, 8, [[3, 4, 0], [4, 4, 4]]);
  const bData = new Float32Array(64 * 8), bBuf = buf(bData, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW), bVao = instanced(null, bBuf, 8, [[3, 4, 0], [4, 4, 4]]);
  const emptyVao = gl.createVertexArray();

  // ---------- texture e framebuffer ----------
  const F16 = hdr ? gl.RGBA16F : gl.RGBA8, TY = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  function tex(w, h, int = F16, fmt = gl.RGBA, ty = TY, filt = gl.LINEAR) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, int, w, h, 0, fmt, ty, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filt], [gl.TEXTURE_MAG_FILTER, filt], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  function target(w, h, depth = false) {
    const t = tex(w, h), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    let d = null; if (depth) { d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); }
    return { f, t, d, w, h };
  }
  const SHN = 2048, shTex = tex(SHN, SHN, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT);
  if (cmpOk) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
  else for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  const shF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  const aoT = target(256, 256);
  let RT = null, W = 0, Hh = 0, scale = 1;
  function free(o) { if (!o) return; gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); if (o.d) gl.deleteRenderbuffer(o.d); }
  function resize() {
    const dpr = min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(3.7e6 / (canvas.clientWidth * canvas.clientHeight || 1)))) * scale, // sui 4K e 5K bastano 3,7 milioni di pixel, così restano margini quando volano i pezzi
      w = max(2, Math.round(canvas.clientWidth * dpr)), h = max(2, Math.round(canvas.clientHeight * dpr));
    if (w === W && h === Hh && RT) return;
    W = w; Hh = h; canvas.width = w; canvas.height = h;
    if (RT) { free(RT.scene); free(RT.refl); RT.down.forEach(free); RT.plain.forEach(free); gl.deleteFramebuffer(RT.ms.f); gl.deleteRenderbuffer(RT.ms.c); gl.deleteRenderbuffer(RT.ms.d); }
    const ms = { f: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer() }, n = min(4, gl.getParameter(gl.MAX_SAMPLES));
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f);
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, F16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d);
    const down = [], plain = [];
    for (let i = 1; i <= 5; i++) down.push(target(max(1, w >> i), max(1, h >> i)));
    for (let i = 1; i <= 3; i++) plain.push(target(max(1, w >> i), max(1, h >> i)));
    plain.push(target(max(1, w >> 2), max(1, h >> 2)));
    RT = { ms, scene: target(w, h), refl: target(w >> 1, h >> 1, true), down, plain };
  }

  // lettere e numeri sulla cornice
  const labTex = gl.createTexture();
  (() => {
    const c = document.createElement('canvas'), N = 1280; c.width = c.height = N; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `600 34px Futura, Jost, "Century Gothic", sans-serif`;
    const px = v => (v / 10 + .5) * N;
    for (let i = 0; i < 8; i++) {
      const l = 'abcdefgh'[i], n = String(8 - i);
      x.fillText(l, px(i - 3.5), px(4.32)); x.fillText(n, px(-4.32), px(i - 3.5));
      for (const [t, a, b] of [[l, i - 3.5, -4.32], [n, 4.32, i - 3.5]]) { x.save(); x.translate(px(a), px(b)); x.rotate(PI); x.fillText(t, 0, 0); x.restore(); }
    }
    gl.bindTexture(gl.TEXTURE_2D, labTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  })();

  // ---------- particelle ----------
  const debris = [], sprites = [], waves = [];
  const R = (a, b) => a + random() * (b - a);
  const fx = {
    shatter(x, y, z, h, col, power = 1, n = 46, dir = [0, 0]) {
      for (let i = 0; i < n && debris.length < DMAX; i++) {
        const a = R(0, 2 * PI), r = R(0, .2), v = R(.6, 3.1) * power, big = random() < .25;
        const gold = random() < .1;
        debris.push({ x: x + cos(a) * r, y: y + R(.05, h), z: z + sin(a) * r, vx: cos(a) * v + dir[0] * R(1, 4) * power, vy: R(1.2, 5.2) * power, vz: sin(a) * v + dir[1] * R(1, 4) * power,
          q: nrm([R(-1, 1), R(-1, 1), R(-1, 1), R(-1, 1)]), w: [R(-9, 9), R(-9, 9), R(-9, 9)], s: big ? R(.1, .17) : R(.035, .09), c: gold ? COL.gold : col, e: 0, l: R(1.3, 2.6) });
      }
    },
    sparks(x, y, z, col, n = 26, v = 4, size = .045) { for (let i = 0; i < n; i++) { const a = R(0, 2 * PI), k = R(.3, 1) * v; sprite({ x, y, z, vx: cos(a) * k, vy: R(.2, 1.1) * v, vz: sin(a) * k, s: R(.5, 1.3) * size, g: 0, c: col.map(q => q * 5), a: 1, add: 1, l: R(.25, .75), dr: 2.2, gr: 7 }); } },
    smoke(x, y, z, col = [.55, .57, .75], n = 14, v = 1.3, size = .26, a = .5) { for (let i = 0; i < n; i++) { const b = R(0, 2 * PI), k = R(.2, 1) * v; sprite({ x: x + cos(b) * .15, y: y + R(0, .15), z: z + sin(b) * .15, vx: cos(b) * k, vy: R(.1, .9) * v * .7, vz: sin(b) * k, s: R(.6, 1.2) * size, g: .5, c: col, a, add: 0, l: R(.5, 1.2), dr: 2.6, gr: -.2 }); } },
    flame(x, y, z, vx = 0, vz = 0, n = 3) { for (let i = 0; i < n; i++) { const h = random(); sprite({ x: x + R(-.2, .2), y: y + R(0, .25), z: z + R(-.2, .2), vx: vx * R(.7, 1.1) + R(-.5, .5), vy: R(.5, 2.4), vz: vz * R(.7, 1.1) + R(-.5, .5), s: R(.12, .34), g: .35, c: h < .55 ? [1.5, .3, .02] : h < .85 ? [1.9, .7, .07] : [.8, .07, .01], a: 1, add: 1, l: R(.22, .6), dr: 1.6, gr: -2.5 }); } },
    glitter(x, y, z, col = COL.gold, n = 30, v = 1.6) { for (let i = 0; i < n; i++) { const a = R(0, 2 * PI), k = R(.1, 1) * v; sprite({ x: x + cos(a) * .2, y: y + R(0, 1), z: z + sin(a) * .2, vx: cos(a) * k, vy: R(.5, 2.6), vz: sin(a) * k, s: R(.018, .05), g: 0, c: col.map(q => q * 6), a: 1, add: 1, l: R(.5, 1.4), dr: 1.4, gr: 1.2 }); } },
    trail(x, y, z, col, size = .1) { sprite({ x, y, z, vx: 0, vy: .1, vz: 0, s: size, g: -.1, c: col.map(q => q * 2.5), a: 1, add: 1, l: .32, dr: 0, gr: 0 }); },
    confetti(n = 160) { const p = [COL.gold, COL.red, COL.ivory, COL.light, COL.sky]; for (let i = 0; i < n && debris.length < DMAX; i++) debris.push({ x: R(-5, 5), y: R(5, 9), z: R(-5, 4), vx: R(-1, 1), vy: R(-1, 1), vz: R(-1, 1), q: nrm([R(-1, 1), R(-1, 1), R(-1, 1), R(-1, 1)]), w: [R(-7, 7), R(-7, 7), R(-7, 7)], s: R(.05, .1), c: p[i % 5], e: .25, l: R(3, 5.5), slow: 1 }); },
    wave(x, z, p = 1) { waves.push({ x, z, p, t: 0 }); if (waves.length > 8) waves.shift(); },
    warm() { // disegna subito qualche particella sotto il pavimento: la scheda grafica si prepara prima della prima cattura
      debris.push({ x: 0, y: -3, z: 0, vx: 0, vy: 0, vz: 0, q: [0, 0, 0, 1], w: [0, 0, 0], s: .001, c: COL.gold, e: 0, l: .2 });
      for (const add of [0, 1]) sprite({ x: 0, y: -3, z: 0, vx: 0, vy: 0, vz: 0, s: .001, g: 0, c: COL.gold, a: 1, add, l: .2, dr: 0, gr: 0 });
    },
    clear() { debris.length = sprites.length = waves.length = 0; },
  };
  function sprite(p) { if (sprites.length < SMAX) { p.l0 = p.l; sprites.push(p); } }
  function heightAt(x, z) { let h = 0; for (const w of waves) { const d = hypot(x - w.x, z - w.z), r = w.t * 7.5, k = (d - r) / .85; h += Math.exp(-k * k) * .2 * w.p * Math.exp(-w.t * 2.6) * (d < .4 ? -1 : 1); } return h; }
  function update(dt) {
    for (let i = waves.length - 1; i >= 0; i--) { waves[i].t += dt; if (waves[i].t > 1.8) waves.splice(i, 1); }
    for (let i = debris.length - 1; i >= 0; i--) {
      const p = debris[i]; p.l -= dt; if (p.l <= 0 || p.y < -4) { debris[i] = debris[debris.length - 1]; debris.pop(); continue; }
      p.vy -= (p.slow ? 2.2 : 13) * dt; if (p.slow) { p.vy = max(p.vy, -1.9); p.vx += sin(p.l * 5 + i) * dt * 2; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const on = Math.abs(p.x) < 4.6 && Math.abs(p.z) < 4.6;
      if (on && p.y < p.s * .5 && p.y > -.3 && p.vy < 0) { p.y = p.s * .5; p.vy *= -.36; p.vx *= .62; p.vz *= .62; p.w = p.w.map(v => v * .55); if (Math.abs(p.vy) < .35) p.vy = 0; }
      const [a, b, c] = p.w, q = p.q, h = dt * .5, [x, y, z, w] = q;
      q[0] = x + h * (a * w + b * z - c * y); q[1] = y + h * (b * w + c * x - a * z); q[2] = z + h * (c * w + a * y - b * x); q[3] = w - h * (a * x + b * y + c * z);
      const l = hypot(q[0], q[1], q[2], q[3]); for (let k = 0; k < 4; k++) q[k] /= l;
    }
    for (let i = sprites.length - 1; i >= 0; i--) {
      const p = sprites[i]; p.l -= dt; if (p.l <= 0) { sprites[i] = sprites[sprites.length - 1]; sprites.pop(); continue; }
      const k = Math.exp(-p.dr * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.gr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s = max(.001, p.s + p.g * dt);
      if (p.y < .02 && p.add) { p.y = .02; p.vy *= -.4; }
    }
  }

  // ---------- statue lontane ----------
  const statues = [['king2', -19, -44, .5], ['queen', 25, -52, 0], ['rook', -42, -30, .3], ['knight', 40, -34, .2], ['bishop', -33, -66, 0], ['pawn', 9, -72, 0], ['knight', -50, 8, 1.2], ['king3', 50, 4, 0], ['rook', 34, 44, 0], ['bishop', -36, 42, 0], ['queen', 4, 60, 0]]
    .map(([m, x, z, ry], i) => ({ mesh: m, m: model({ x, y: -3.2, z, ry, s: 8.5 + (i * 7 % 5) }), fog: min(.93, .58 + hypot(x, z) / 190) }));

  // ---------- disegno ----------
  let cam = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], eye: [0, 8, 8], vp: null, tan: [1, 1] };
  const lv = look(LIGHT.map(v => v * 14), [0, 0, 0]), LVP = mul(ortho(7, 1, 30), lv.m);
  const bindT = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); };
  const drawM = m => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
  function full(pr, dst, vals) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : Hh); gl.useProgram(pr.p); set(pr, vals); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  /* scene: {t, items:[…], cam:{eye,at,fov,shift}, post:{…}, night, pulse, cyl} — tileData si scrive direttamente */
  function render(sc) {
    resize();
    const asp = W / Hh, fov = sc.cam.fov, v = look(sc.cam.eye, sc.cam.at, sc.cam.up), pj = persp(fov, asp, .3, 260);
    pj[8] = sc.cam.shift ? sc.cam.shift[0] : 0; pj[9] = sc.cam.shift ? sc.cam.shift[1] : 0;
    const vp = mul(pj, v.m), tan = [Math.tan(fov / 2) * asp, Math.tan(fov / 2)];
    cam = { ...v, eye: sc.cam.eye, vp, tan, shift: [pj[8], pj[9]] };
    const items = sc.items; for (const it of items) it.m = model(it);
    const night = sc.night || 0, G = { uEye: cam.eye, uTime: sc.t % 1000, uSky: COL.sky, uDeep: COL.deep, uLVP: LVP, uSh: 0, uNight: night, uPulse: sc.pulse || [0, 0, 0, 0] };

    // dati istanze
    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, tileData);
    debris.forEach((p, i) => { const f = min(1, p.l * 3); dData.set([p.x, p.y, p.z, p.s * f, ...p.q, ...p.c, p.e], i * 12); });
    if (debris.length) { gl.bindBuffer(gl.ARRAY_BUFFER, dBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dData.subarray(0, debris.length * 12)); }
    sprites.forEach((p, i) => { const f = p.l / p.l0, a = p.a * min(1, f * 1.6); if (p.add) sData.set([p.x, p.y, p.z, p.s, p.c[0] * a, p.c[1] * a, p.c[2] * a, -1], i * 8); else sData.set([p.x, p.y, p.z, p.s, ...p.c, a], i * 8); });
    if (sprites.length) { gl.bindBuffer(gl.ARRAY_BUFFER, sBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sData.subarray(0, sprites.length * 8)); }

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    // 1. ombre
    gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.viewport(0, 0, SHN, SHN); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(PR.depth.p); set(PR.depth, { uVP: LVP });
    for (const it of items) if (!it.noShadow && (it.diss || 0) < .6) { set(PR.depth, { uM: it.m, uGhost: it.ghost || 0 }); drawM(mesh[it.mesh]); }
    // 2. macchie di contatto sotto i pezzi
    let nb = 0;
    for (const it of items) if (it.blob && nb < 64) { const h = max(0, it.y || 0); bData.set([it.x / 5, it.z / 5, 0, (it.blob + h * .25) / 5, 0, 0, 0, .95 * max(0, 1 - h * 1.1) * (1 - (it.diss || 0))], nb++ * 8); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, aoT.f); gl.viewport(0, 0, 256, 256); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
    if (nb) { gl.bindBuffer(gl.ARRAY_BUFFER, bBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bData.subarray(0, nb * 8)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(PR.blob.p); set(PR.blob, { uVP: model({}), uX: [1, 0, 0], uY: [0, 1, 0] }); gl.bindVertexArray(bVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nb); gl.disable(gl.BLEND); }
    gl.enable(gl.DEPTH_TEST);
    bindT(0, shTex);

    const drawItems = clip => {
      gl.useProgram(PR.obj.p); set(PR.obj, { ...G, uClip: clip ? 1 : 0, uFog: 0, uFogC: COL.deep });
      for (const it of items) {
        const c = it.col || ARMY[it.side || 0];
        set(PR.obj, { uM: it.m, uCol: c, uCol2: c, uGlow: it.glow || [0, 0, 0, 0], uGhost: it.ghost || 0, uBurn: it.burn || 0, uSlit: it.mesh === 'bishop' ? 1 : 0, uDiss: it.diss || 0 });
        drawM(mesh[it.mesh]);
      }
    };
    // 3. riflesso dei pezzi sul piano lucido
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.refl.f); gl.viewport(0, 0, RT.refl.w, RT.refl.h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(PR.obj.p); set(PR.obj, { uVP: mul(vp, model({ sy: -1, sx: 1, sz: 1 })) }); G.uEye = [cam.eye[0], -cam.eye[1], cam.eye[2]]; drawItems(true); G.uEye = cam.eye;

    // 4. scena
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.ms.f); gl.viewport(0, 0, W, Hh); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(PR.obj.p); set(PR.obj, { uVP: vp }); drawItems(false);
    set(PR.obj, { uGlow: [0, 0, 0, 0], uGhost: 0, uBurn: 0, uSlit: 0, uDiss: 0, uCol: COL.sky, uCol2: COL.deep, uFogC: COL.deep.map((d, i) => (d + COL.sky[i] * .34) * (1 - night * .55)) });
    if (sc.statues !== false) for (const s of statues) { set(PR.obj, { uM: s.m, uFog: s.fog }); drawM(mesh[s.mesh]); }
    bindT(1, RT.refl.t); bindT(2, aoT.t); bindT(3, labTex);
    gl.useProgram(PR.tile.p); set(PR.tile, { ...G, uVP: vp, uRefl: 1, uAO: 2, uRes: [W, Hh], uLight: COL.light, uDark: COL.dark, uGold: COL.gold, uIv: COL.ivory, uRd: COL.red });
    gl.bindVertexArray(tileVao); gl.drawElementsInstanced(gl.TRIANGLES, mesh.tile.n, gl.UNSIGNED_INT, 0, 64);
    gl.useProgram(PR.frame.p); set(PR.frame, { ...G, uVP: vp, uM: model({}), uCol: COL.frame, uLab: 3, uAO: 2, uCyl: sc.cyl || 0, uSide: sc.side ?? 1 }); drawM(mesh.frame);
    if (debris.length) { gl.useProgram(PR.part.p); set(PR.part, { ...G, uVP: vp }); gl.bindVertexArray(dVao); gl.drawElementsInstanced(gl.TRIANGLES, mesh.cube.n, gl.UNSIGNED_INT, 0, debris.length); }
    gl.depthFunc(gl.LEQUAL); gl.useProgram(PR.sky.p); set(PR.sky, { uEye: cam.eye, uX: cam.x, uY: cam.y, uZ: cam.z, uTan: tan, uShift: cam.shift, uTime: G.uTime, uSky: COL.sky, uDeep: COL.deep, uGold: COL.gold, uNight: night, uSun: sc.sun || [.27, .155, -1, .235], uLow: sc.low || 0, uFlat: sc.flat || 0 }); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (sprites.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.useProgram(PR.spr.p); set(PR.spr, { uVP: vp, uX: cam.x, uY: cam.y }); gl.bindVertexArray(sVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sprites.length); gl.disable(gl.BLEND); gl.depthMask(true); }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, RT.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, RT.scene.f); gl.blitFramebuffer(0, 0, W, Hh, 0, 0, W, Hh, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    // 5. bagliori, tilt-shift, colore
    gl.disable(gl.DEPTH_TEST);
    let src = RT.scene;
    RT.down.forEach((d, i) => { bindT(1, src.t); full(PR.down, d, { uT: 1, uPx: [.5 / d.w, .5 / d.h], uThr: i ? 0 : hdr ? 1.5 : .9 }); src = d; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = RT.down.length - 1; i > 0; i--) { const s = RT.down[i], d = RT.down[i - 1]; bindT(1, s.t); full(PR.up, d, { uT: 1, uPx: [1 / s.w, 1 / s.h] }); }
    gl.disable(gl.BLEND);
    src = RT.scene;
    for (let i = 0; i < 3; i++) { const d = RT.plain[i]; bindT(1, src.t); full(PR.down, d, { uT: 1, uPx: [.5 / d.w, .5 / d.h], uThr: 0 }); src = d; }
    bindT(1, src.t); full(PR.up, RT.plain[3], { uT: 1, uPx: [1 / src.w, 1 / src.h] });
    bindT(1, RT.scene.t); bindT(2, RT.down[0].t); bindT(3, RT.plain[3].t);
    const p = sc.post || {};
    full(PR.post, null, { uT: 1, uB: 2, uD: 3, uRes: [W, Hh], uTime: G.uTime, uAb: p.ab || 0, uFlash: p.flash || 0, uFlashC: p.flashCol || [1, 1, 1], uSat: p.sat ?? 1, uVig: p.vig ?? .34, uFocus: p.focus ?? .5, uDof: p.dof ?? .8, uExp: p.exp ?? 1 });
  }

  // ---------- proiezione e puntamento ----------
  function project(x, y, z) {
    const m = cam.vp; if (!m) return null;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w <= 0) return null;
    return [(((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * .5 + .5) * canvas.clientWidth, (.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * .5) * canvas.clientHeight];
  }
  function ray(px, py) {
    const nx = px / canvas.clientWidth * 2 - 1 + cam.shift[0], ny = 1 - py / canvas.clientHeight * 2 + cam.shift[1];
    return { o: cam.eye, d: nrm([0, 1, 2].map(i => cam.x[i] * nx * cam.tan[0] + cam.y[i] * ny * cam.tan[1] - cam.z[i])) };
  }
  const groundHit = r => { const t = -r.o[1] / r.d[1]; return t > 0 ? [r.o[0] + r.d[0] * t, r.o[2] + r.d[2] * t] : null; };
  function cylinderHit(r, x, z, rad, h) { // distanza, o Infinity
    const ox = r.o[0] - x, oz = r.o[2] - z, a = r.d[0] ** 2 + r.d[2] ** 2, b = ox * r.d[0] + oz * r.d[2], c = ox * ox + oz * oz - rad * rad, D = b * b - a * c;
    if (D < 0) return Infinity;
    for (const t of [(-b - Math.sqrt(D)) / a, (-b + Math.sqrt(D)) / a]) { const y = r.o[1] + r.d[1] * t; if (t > 0 && y >= 0 && y <= h) return t; }
    return Infinity;
  }
  return { render, update, fx, tileData, TS, COL, ARMY, project, ray, groundHit, cylinderHit, heightAt, get busy() { return debris.length + sprites.length > 0; }, cmpOk, get scale() { return scale; }, setScale(s) { scale = s; }, gl };
};
