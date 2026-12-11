"use client";

/**
 * Liquid glass — real-time WebGL refraction (Snell's-law bending, chromatic
 * dispersion, fresnel rims) over the header, the URL input card and buttons,
 * with a glassmorphism fallback for low-end devices.
 *
 * Adapted from HM-dev3/liquid-glass:
 *   - a fixed 2D canvas paints a slowly drifting ambient scene ("bg");
 *   - a fixed WebGL canvas refracts that bg through each `.lg-surface`
 *     (the shader is the library's shipped refraction shader, verbatim);
 *   - a surface is any element ref'd through `useLiquidGlass()`.
 *
 * Fallback: on `prefers-reduced-motion`, missing WebGL, or a clearly low-end
 * device the engine never starts and `.lg-surface` stays a CSS glassmorphism
 * card (backdrop-filter). When the engine runs it flips the html to
 * `data-lg="webgl"` and the CSS fill is dropped so the refraction shows instead.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type Ref,
  type ReactNode,
} from "react";

const VS =
  "attribute vec2 p;uniform vec4 r;varying vec2 v;void main(){v=p;vec2 s=r.xy+p*r.zw;gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0.,1.);}";

// The library's compact refraction shader (refracts the `bg` texture per surface).
const FS = `precision highp float;varying vec2 v;uniform sampler2D bg;uniform vec4 r;uniform vec2 sz;
  uniform float ior,thk,bev,dsp,frs,cst,zoom,td,spc,fres,lm,lightM,eb,mr,va;uniform vec3 tint,ld;uniform float tp;
  float smax(float a,float b,float k){float h=max(k-abs(a-b),0.)/max(k,.0005);return max(a,b)+h*h*k*.25;}
  float sd(vec2 p,vec2 b,float rd){vec2 q=abs(p)-b+rd;return min(max(q.x,q.y),0.)+length(max(q,0.))-rd;}
  float sdS(vec2 p,vec2 b,float rd,float k){vec2 q=abs(p)-b+rd;return min(smax(q.x,q.y,k),0.)+length(max(q,0.))-rd;}
  vec3 samp(vec2 uv,float b){vec2 u=clamp(uv,.002,.998);if(b<.0005)return texture2D(bg,u).rgb;float o=b*.78;
    return texture2D(bg,clamp(uv+vec2(o,o),.002,.998)).rgb*.25+texture2D(bg,clamp(uv+vec2(-o,o),.002,.998)).rgb*.25
    +texture2D(bg,clamp(uv+vec2(o,-o),.002,.998)).rgb*.25+texture2D(bg,clamp(uv+vec2(-o,-o),.002,.998)).rgb*.25;}
  void main(){float a=sz.x/max(sz.y,1.);vec2 p=(v-.5)*vec2(a,1.),h=vec2(a*.5,.5);float rd=min(.46,a*.46);
    float isD=(tp>.5&&tp<1.5)?1.:0.;float ins=isD>.5?.02:.008;vec2 hb=h-ins;
    float d=sd(p,hb,rd);float al=1.-smoothstep(-.009,.009,d);if(al<=.001)discard;
    float minD=min(sz.x,sz.y),bw=mix(5.,min(26.,minD*.44),bev)/max(sz.y,1.),ed=clamp(-d/max(bw,.02),0.,1.);
    vec2 bu=r.xy+v*r.zw;float br=frs*.013,thS=thk/16.;
    if(ed>=.995&&isD<.5){vec3 col=samp(bu,br);float op=.18*td;if(op>.001)col=col*exp(-(1.-tint)*op*2.8)+tint*(op*.22);
      if(va>.001)col=mix(col,lightM>.5?mix(vec3(.96),tint,.14):mix(vec3(.04,.04,.06),tint,.12),va);
      gl_FragColor=vec4(clamp(col,0.,1.)*al,al);return;}
    float sk=max(rd*.48,bw*.9),e=.004,d0=sdS(p,hb,rd,sk);
    vec2 g=vec2(sdS(p+vec2(e,0.),hb,rd,sk)-d0,sdS(p+vec2(0.,e),hb,rd,sk)-d0);float gl2=length(g);g=gl2>.0001?(g/gl2):vec2(0.);
    float sl=pow(1.-ed,1.2)*(1.-smoothstep(.65,1.,ed))*.94;vec3 N=normalize(vec3(g*sl,sqrt(max(.08,1.-sl*sl)))),V=vec3(0.,0.,1.);
    bu-=(v-.5)*r.zw*(clamp((zoom-1.)*.24,0.,.16)*(1.-ed*.35));vec3 col;float dp=dsp*.055,rs=.068*thS;
    if(dp<.001||(ed>.82&&isD<.5)){col=samp(bu+refract(-V,N,1./max(1.01,ior)).xy*rs,br);}else{
      col.r=samp(bu+refract(-V,N,1./max(1.01,ior-dp)).xy*rs,br).r;
      col.g=samp(bu+refract(-V,N,1./max(1.01,ior)).xy*rs,br).g;
      col.b=samp(bu+refract(-V,N,1./max(1.01,ior+dp)).xy*rs,br).b;}
    float op=mix(.18,1.,pow(1.-ed,1.45))*td;if(op>.001)col=col*exp(-(1.-tint)*op*2.8)+tint*(op*.22);
    if(va>.001)col=mix(col,lightM>.5?mix(vec3(.96),tint,.14):mix(vec3(.04,.04,.06),tint,.12),va);
    vec3 L=normalize(ld),H=normalize(L+V);float es=max(spc,mr*.55),ef=max(fres,mr),rm=smoothstep(.09,0.,abs(ed-.045));
    col+=pow(max(dot(N,H),0.),64.)*1.05*es+pow(1.-max(dot(N,V),0.),3.)*ef*.52;
    col+=vec3(1.)*rm*max(eb,mr)*.5;
    col+=pow(max(dot(N,normalize(vec3(-L.xy,.45))),0.),6.)*(1.-ed)*.28*cst*(isD>.5?1.:.4);
    gl_FragColor=vec4(clamp(col,0.,1.)*al,al);}`;

// Tuned once (not a public option — keep it lean). Dark Vexora ambience.
const CFG = {
  ior: 1.5,
  thk: 12,
  bev: 0.85,
  dsp: 0.55,
  frs: 0.14,
  cst: 0.9,
  zoom: 1.16,
  td: 0.0,
  spc: 0.6,
  fres: 0.06,
  lm: 0.45,
  lightM: 0,
  eb: 0.22,
  mr: 0.1,
  va: 0.35,
  tint: [1, 1, 1],
  ld: [0.45, -0.4, 0.75],
};

type GlassMode = "webgl" | "css";

interface Surface {
  el: HTMLElement;
}

const GlassCtx = createContext<{
  mode: GlassMode;
  register: (el: HTMLElement, surface: Surface) => () => void;
}>({ mode: "css", register: () => () => {} });

/** Ref a `.lg-surface` element with. When the engine is running, the element is
 * registered so the GL layer refracts through it; otherwise it's a no-op ref. */
export function useLiquidGlass<T extends HTMLElement>(): Ref<T> {
  const { mode, register } = useContext(GlassCtx);
  const cleanup = useRef<(() => void) | null>(null);

  return useCallback(
    (el: T | null) => {
      cleanup.current?.();
      cleanup.current = null;
      if (el && mode === "webgl") {
        cleanup.current = register(el, { el });
      }
    },
    [mode, register],
  );
}

/**
 * Capability probe. Reduced motion or no WebGL → CSS fallback; a low-end CPU or
 * coarse pointer runs WebGL at a capped pixel ratio.
 */
export function detectMode(): { webgl: boolean; lowEnd: boolean } {
  if (typeof window === "undefined") return { webgl: false, lowEnd: false };
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    return { webgl: false, lowEnd: false };
  const c = document.createElement("canvas");
  const gl =
    c.getContext("webgl2") ||
    c.getContext("webgl") ||
    c.getContext("experimental-webgl");
  if (!gl) return { webgl: false, lowEnd: false };
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowEnd =
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (mem && mem <= 2) ||
    window.matchMedia?.("(pointer: coarse)").matches;
  return { webgl: true, lowEnd: Boolean(lowEnd) };
}

function LiquidGlassEngine({
  glCanvas,
  bgCanvas,
  surfaces,
  lowEnd,
}: {
  glCanvas: HTMLCanvasElement;
  bgCanvas: HTMLCanvasElement;
  surfaces: Set<Surface>;
  lowEnd: boolean;
}) {
  const raw =
    glCanvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
    }) ||
    glCanvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
    });
  if (!raw) return null;
  const gl: WebGLRenderingContext = raw;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VS);
  const fs = compile(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
    gl.STATIC_DRAW,
  );
  const posLoc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of [
    "bg",
    "r",
    "sz",
    "ior",
    "thk",
    "bev",
    "dsp",
    "frs",
    "cst",
    "zoom",
    "td",
    "spc",
    "fres",
    "lm",
    "lightM",
    "eb",
    "mr",
    "va",
    "tint",
    "ld",
    "tp",
  ]) {
    uniforms[name] = gl.getUniformLocation(prog, name);
  }

  const bctx = bgCanvas.getContext("2d", { alpha: false });
  const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.0 : 1.5);
  let raf = 0;
  let alive = true;

  function resize() {
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    glCanvas.width = w;
    glCanvas.height = h;
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    bgCanvas.width = w;
    bgCanvas.height = h;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      bgCanvas.width,
      bgCanvas.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    drawBg(0);
  }

  function drawBg(t: number) {
    if (!bctx) return;
    const w = bgCanvas.width;
    const h = bgCanvas.height;
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.fillStyle = "#07090e";
    bctx.fillRect(0, 0, w, h);

    // Two drifting glows (amber brand + cool violet) so the glass reads as
    // liquid and "alive". Drift is slow and time-based, so it interrupts
    // cleanly when the user interacts.
    const glows: Array<[number, number, number, string]> = [
      [
        0.3 + 0.12 * Math.sin(t * 0.12),
        0.34 + 0.08 * Math.cos(t * 0.09),
        0.42,
        "rgba(240,180,41,0.42)",
      ],
      [
        0.72 + 0.1 * Math.cos(t * 0.07),
        0.6 + 0.1 * Math.sin(t * 0.11),
        0.4,
        "rgba(96,116,255,0.28)",
      ],
    ];
    for (const [fx, fy, fr, color] of glows) {
      const cx = fx * w;
      const cy = fy * h;
      const rad = fr * Math.min(w, h);
      const g = bctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      bctx.fillStyle = g;
      bctx.fillRect(0, 0, w, h);
    }

    bctx.strokeStyle = "rgba(255,255,255,0.05)";
    bctx.lineWidth = 1;
    const step = 56 * dpr;
    bctx.beginPath();
    for (let x = 0; x < w; x += step) {
      bctx.moveTo(x, 0);
      bctx.lineTo(x, h);
    }
    for (let y = 0; y < h; y += step) {
      bctx.moveTo(0, y);
      bctx.lineTo(w, y);
    }
    bctx.stroke();
  }

  function tick(now: number) {
    raf = 0;
    if (!alive) return;
    const t = now * 0.001;

    if (surfaces.size > 0) drawBg(t);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bgCanvas,
    );

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1i(uniforms.bg, 0);
    gl.uniform1f(uniforms.ior, CFG.ior);
    gl.uniform1f(uniforms.thk, CFG.thk);
    gl.uniform1f(uniforms.bev, CFG.bev);
    gl.uniform1f(uniforms.dsp, CFG.dsp);
    gl.uniform1f(uniforms.frs, CFG.frs);
    gl.uniform1f(uniforms.cst, CFG.cst);
    gl.uniform1f(uniforms.zoom, CFG.zoom);
    gl.uniform1f(uniforms.td, CFG.td);
    gl.uniform1f(uniforms.spc, CFG.spc);
    gl.uniform1f(uniforms.fres, CFG.fres);
    gl.uniform1f(uniforms.lm, CFG.lm);
    gl.uniform1f(uniforms.lightM, CFG.lightM);
    gl.uniform1f(uniforms.eb, CFG.eb);
    gl.uniform1f(uniforms.mr, CFG.mr);
    gl.uniform1f(uniforms.va, CFG.va);
    gl.uniform3f(uniforms.tint, CFG.tint[0], CFG.tint[1], CFG.tint[2]);
    gl.uniform3f(uniforms.ld, CFG.ld[0], CFG.ld[1], CFG.ld[2]);

    let drewAny = false;
    for (const s of surfaces) {
      const r = s.el.getBoundingClientRect();
      if (
        r.width < 2 ||
        r.height < 2 ||
        r.bottom < 0 ||
        r.top > vh ||
        s.el.offsetParent === null
      )
        continue;
      gl.uniform4f(
        uniforms.r,
        r.left / vw,
        r.top / vh,
        r.width / vw,
        r.height / vh,
      );
      gl.uniform2f(uniforms.sz, r.width, r.height);
      gl.uniform1f(uniforms.tp, 1); // panel type
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      drewAny = true;
    }

    // Keep the ambient drifting while any surface is on screen ("alive");
    // sleep when the tab is hidden or no surfaces remain.
    if (drewAny || surfaces.size > 0) raf = requestAnimationFrame(tick);
    else raf = 0;
  }

  const wake = () => {
    if (alive && !raf) raf = requestAnimationFrame(tick);
  };

  window.addEventListener("resize", resize);
  const onVisibility = () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    } else {
      wake();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  resize();
  wake();

  return {
    wake,
    dispose: () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

export function LiquidGlassProvider({ children }: { children: ReactNode }) {
  const glRef = useRef<HTMLCanvasElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const surfacesRef = useRef<Set<Surface>>(new Set());
  const engineRef = useRef<{ wake?: () => void }>({});
  const [mode, setMode] = useState<GlassMode>("css");

  const register = useCallback((el: HTMLElement, surface: Surface) => {
    surfacesRef.current.add(surface);
    engineRef.current.wake?.();
    return () => {
      surfacesRef.current.delete(surface);
    };
  }, []);

  useEffect(() => {
    const detected = detectMode();
    const html = document.documentElement;
    if (detected.webgl && glRef.current && bgRef.current) {
      const engine = LiquidGlassEngine({
        glCanvas: glRef.current,
        bgCanvas: bgRef.current,
        surfaces: surfacesRef.current,
        lowEnd: detected.lowEnd,
      });
      if (engine) {
        engineRef.current = { wake: engine.wake };
        html.setAttribute("data-lg", "webgl");
        setMode("webgl");
        return () => {
          engine.dispose();
          html.removeAttribute("data-lg");
        };
      }
    }
    html.setAttribute("data-lg", "css");
    return () => html.removeAttribute("data-lg");
  }, []);

  return (
    <GlassCtx.Provider value={{ mode, register }}>
      {children}
      <canvas
        ref={bgRef}
        aria-hidden="true"
        style={{
          position: "fixed",
          inset: 0,
          width: "100%",
          height: "100%",
          zIndex: -1,
          pointerEvents: "none",
        }}
      />
      <canvas
        ref={glRef}
        aria-hidden="true"
        style={{
          position: "fixed",
          inset: 0,
          width: "100%",
          height: "100%",
          zIndex: 1,
          pointerEvents: "none",
        }}
      />
    </GlassCtx.Provider>
  );
}
