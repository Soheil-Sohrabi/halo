/* Water: ropes and drops are painted into a thickness field, so they merge like liquid,
   then one pass lights that field (refraction of the statue, fresnel, highlights). */
(() => {
  const TAU = Math.PI * 2, THR = .34, EXT = 1 / Math.sqrt(1 - Math.sqrt(THR)); // visible edge → quad edge
  const MAXV = 24000, F = 5; // x, y, u, v, side

  const FIELD_VS = `#version 300 es
  layout(location=0) in vec2 p; layout(location=1) in vec3 q; uniform vec2 res; out vec3 o;
  void main(){ o=q; gl_Position=vec4(p.x/res.x*2.-1.,1.-p.y/res.y*2.,0.,1.); }`;
  const FIELD_FS = `#version 300 es
  precision highp float; in vec3 o; out vec4 c;
  void main(){ float d=1.-min(dot(o.xy,o.xy),1.); d*=d; c=vec4(d*(1.-o.z),d*o.z,0.,1.); }`;
  const LIGHT_VS = `#version 300 es
  layout(location=0) in vec2 p; out vec2 uv; void main(){ uv=p*.5+.5; gl_Position=vec4(p,0.,1.); }`;
  const LIGHT_FS = `#version 300 es
  precision highp float; in vec2 uv; out vec4 o;
  uniform sampler2D field, statue, matte; uniform vec2 res, px; uniform vec4 box; uniform float t, k, fade;
  float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
  vec2 inBox(vec2 p){ return (p-box.xy)/box.zw; }
  float body(vec2 p){ vec2 b=inBox(p); if(b.x<0.||b.y<0.||b.x>1.||b.y>1.) return 0.; return texture(matte,b).a; }
  vec3 photo(vec2 p){ vec2 b=inBox(p); if(b.x<0.||b.y<0.||b.x>1.||b.y>1.) return vec3(0.);
    return texture(statue,b).rgb*(1.-smoothstep(.74,.9,b.y)); }
  float f(vec2 u){ vec2 s=texture(field,u).rg; return s.r*(1.-body(vec2(u.x,1.-u.y)*res))+s.g; }
  void main(){
    float h=f(uv); if(h<.004){ o=vec4(0.); return; }
    vec2 p=vec2(uv.x,1.-uv.y)*res, e=px*1.5;
    vec2 g=vec2(f(uv+vec2(e.x,0.))-f(uv-vec2(e.x,0.)), f(uv-vec2(0.,e.y))-f(uv+vec2(0.,e.y)));
    float r=sqrt(clamp((1.-sqrt(min(h,1.)))/(1.-sqrt(${THR.toFixed(2)})),0.,1.));
    vec2 n2=-g/max(length(g),1e-4)*r;
    vec2 w=p/k; float a=.09;
    float n0=noise(w*a+vec2(t*.9,-t*.5)), nx=noise((w+vec2(1.5,0.))*a+vec2(t*.9,-t*.5)), ny=noise((w+vec2(0.,1.5))*a+vec2(t*.9,-t*.5));
    n2+=(vec2(n0-nx,n0-ny))*3.2*(1.-r*.6);
    float l=length(n2); if(l>.985) n2*=.985/l;
    vec3 n=vec3(n2,sqrt(1.-dot(n2,n2)));
    float mask=smoothstep(${(THR - .05).toFixed(2)},${(THR + .05).toFixed(2)},h);
    vec3 through=photo(p+n2*30.*k)*1.25+photo(p+n2*34.*k).b*vec3(0.,.02,.06);
    float fr=.04+.96*pow(1.-n.z,3.2);
    vec3 rf=reflect(vec3(0.,0.,-1.),n);
    float sky=smoothstep(.1,-.9,rf.y)*.75+smoothstep(.35,.95,noise(rf.xy*3.4+vec2(t*.25,w.x*.012)))*.8;
    vec3 env=vec3(.74,.86,1.)*sky*1.2;
    float key=pow(max(dot(n,normalize(vec3(.42,-.62,.66))),0.),90.)*2.6;
    float fill=pow(max(dot(n,normalize(vec3(-.6,-.35,.72))),0.),40.)*.55;
    float glass=pow(max(dot(n2,normalize(vec2(-.42,.72))),0.),2.6)*.7;   // light gathered on the far wall
    vec3 c=through+vec3(.05,.07,.1)+env*fr+vec3(.96,.98,1.)*(key+fill)+vec3(.62,.8,1.)*glass;
    float halo=(1.-mask)*h*.12;
    o=vec4(c*mask+vec3(.7,.85,1.)*halo,mask*.88)*fade;
  }`;

  class Water {
    constructor(canvas, img, matte) {
      this.c = canvas; this.ok = false;
      const gl = this.gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
      if (!gl) return;
      this.drops = []; this.buf = new Float32Array(MAXV * F);
      this.img = img; this.matte = matte;
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ok = false; });
      canvas.addEventListener('webglcontextrestored', () => this.setup());
      this.setup();
    }
    setup() {
      const gl = this.gl;
      const prog = (v, f) => {
        const p = gl.createProgram();
        for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); }
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
        const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
        return { p, u };
      };
      this.fp = prog(FIELD_VS, FIELD_FS); this.lp = prog(LIGHT_VS, LIGHT_FS);
      if (!this.fp || !this.lp) return;
      const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
      this.fmt = half ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
      this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
      this.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, F * 4, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, F * 4, 8);
      this.qao = gl.createVertexArray(); gl.bindVertexArray(this.qao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
      this.ft = tex(); this.fbo = gl.createFramebuffer(); this.W = 0;
      const load = im => {
        const t = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        const put = () => { if (!im.naturalWidth) return; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); };
        if (im.complete) put(); im.addEventListener('load', put); return t;
      };
      this.st = load(this.img); this.mt = load(this.matte);
      this.ok = true;
    }
    size(w, h) {
      if (!this.ok) return;
      const gl = this.gl, d = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(3.2e6 / (w * h)));
      const W = Math.max(1, Math.round(w * d)), H = Math.max(1, Math.round(h * d));
      this.w = w; this.h = h;
      if (this.W === W && this.H === H) return;
      this.W = this.c.width = W; this.H = this.c.height = H;
      gl.bindTexture(gl.TEXTURE_2D, this.ft); gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt[0], W, H, 0, this.fmt[1], this.fmt[2], null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.ft, 0);
    }
    vert(x, y, u, v, s) { if (this.n >= MAXV) return; const i = this.n++ * F, b = this.buf; b[i] = x; b[i + 1] = y; b[i + 2] = u; b[i + 3] = v; b[i + 4] = s; }
    // one liquid rope along pts [[x,y,z]]; wave = its ripple state, k = size
    rope(pts, wave, k, t, open, alpha) {
      const n = pts.length, h = wave ? wave.h : null;
      for (let strand = 0; strand < 2; strand++) {
        let L = null, run = 0;
        for (let i = 0; i < n; i++) {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i];
          let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
          run += i ? Math.hypot(p[0] - a[0], p[1] - a[1]) / (k * 95) : 0;
          const q = open ? run : i / (n - 1) * TAU, amp = h ? h[open ? i % h.length : i % (n - 1) % h.length] : 0;
          const swell = Math.sin(q * 3 + t * 1.1) * .22 + Math.sin(q * 7 - t * 1.9) * .16 + Math.sin(q * 13 + t * 2.7) * .1;
          let w = (strand ? 3.1 + Math.sin(q * 5 - t * 1.6) * 1.9 : 9 * (1 + swell)) + Math.min(9, Math.abs(amp) * .28) * (strand ? .5 : 1);
          let off = strand ? Math.sin(q * 9 + t * 1.5) * (9 + 5 * Math.sin(q * 2 - t * .7)) + amp * 1.5 : Math.sin(q * 4 - t * .9) * 2.4 + amp;
          const tip = open ? Math.min(1, i / 8, (n - 1 - i) / 8) : 1;
          w *= (.35 + .65 * tip) * alpha * k * EXT; off *= k;
          const cx = p[0] - ty * off, cy = p[1] + tx * off, s = Math.max(0, Math.min(1, p[2] / (k * 26) + .5));
          const R = [cx - ty * w, cy + tx * w, cx + ty * w, cy - tx * w, s];
          if (L) {
            this.vert(L[0], L[1], 1, 0, L[4]); this.vert(L[2], L[3], -1, 0, L[4]); this.vert(R[0], R[1], 1, 0, s);
            this.vert(R[0], R[1], 1, 0, s); this.vert(L[2], L[3], -1, 0, L[4]); this.vert(R[2], R[3], -1, 0, s);
          }
          L = R;
        }
      }
    }
    // splash out of point p: n drops, pushed along (vx, vy)
    splash(p, n, vx, vy, k) {
      while (n-- > 0 && this.drops.length < 420) {
        const a = -Math.PI / 2 + (Math.random() - .5) * 2.5, s = (70 + Math.random() ** 1.6 * 520) * k;
        this.drops.push({ x: p[0] + (Math.random() - .5) * 16 * k, y: p[1] + (Math.random() - .5) * 10 * k, vx: Math.cos(a) * s + vx * (.2 + Math.random() * .4), vy: Math.sin(a) * s + vy * (.2 + Math.random() * .4), r: (1.3 + Math.random() ** 4 * 11) * k, s: p[2] >= 0 ? 1 : 0, life: 0 });
      }
    }
    render(ropes, box, t, dt, k, fade) {
      const gl = this.gl; this.n = 0;
      for (const r of ropes) this.rope(r.pts, r.wave, k, t, r.open, r.alpha == null ? 1 : r.alpha);
      const split = this.n;
      this.drops = this.drops.filter(d => {
        d.life += dt; d.vy += 980 * k * dt; d.vx *= 1 - .5 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.r *= 1 - .35 * dt;
        if (d.y > this.h + 40 || d.life > 4 || d.r < .6 * k) return false;
        const v = Math.hypot(d.vx, d.vy) || 1, st = 1 + Math.min(1.3, v / (620 * k)), ux = d.vx / v, uy = d.vy / v, a = d.r * EXT * st, b = d.r * EXT / Math.sqrt(st);
        const q = (i, j) => this.vert(d.x + ux * a * i - uy * b * j, d.y + uy * a * i + ux * b * j, i, j, d.s);
        q(-1, -1); q(1, -1); q(-1, 1); q(-1, 1); q(1, -1); q(1, 1);
        return true;
      });
      gl.viewport(0, 0, this.W, this.H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.fp.p); gl.uniform2f(this.fp.u.res, this.w, this.h);
      gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, this.n * F);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.blendEquation(gl.MAX); gl.drawArrays(gl.TRIANGLES, 0, split);
      gl.blendEquation(gl.FUNC_ADD); gl.drawArrays(gl.TRIANGLES, split, this.n - split);
      gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(this.lp.p); const u = this.lp.u;
      [this.ft, this.st, this.mt].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); });
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(u.field, 0); gl.uniform1i(u.statue, 1); gl.uniform1i(u.matte, 2);
      gl.uniform2f(u.res, this.w, this.h); gl.uniform2f(u.px, 1 / this.W, 1 / this.H); gl.uniform4f(u.box, ...box);
      gl.uniform1f(u.t, t); gl.uniform1f(u.k, k); gl.uniform1f(u.fade, fade);
      gl.bindVertexArray(this.qao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    }
  }

  // ripples that run along a rope after it is touched
  class Wave {
    constructor(n = 140) { this.h = new Float32Array(n); this.v = new Float32Array(n); }
    kick(f, power) { const n = this.h.length, c = Math.round(f * n); for (let i = -7; i <= 7; i++) this.v[(c + i + n * 2) % n] += power * Math.exp(-i * i / 9); }
    step(dt) {
      const { h, v } = this, n = h.length;
      for (let s = 0; s < 2; s++) {
        for (let i = 0; i < n; i++) v[i] += ((h[(i + 1) % n] + h[(i + n - 1) % n] - 2 * h[i]) * 900 - h[i] * 60 - v[i] * 3.2) * dt / 2;
        for (let i = 0; i < n; i++) h[i] = Math.max(-34, Math.min(34, h[i] + v[i] * dt / 2));
      }
    }
  }
  window.Halo = { Water, Wave };
})();
