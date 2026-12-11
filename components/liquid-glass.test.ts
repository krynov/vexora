import { afterEach, describe, expect, it } from "vitest";
import { detectMode } from "./liquid-glass";

const globals = globalThis as Record<string, unknown>;

function install(opts: {
  reducedMotion?: boolean;
  cores?: number;
} = {}) {
  globals.window = {
    matchMedia: (q: string) => ({
      matches: Boolean(opts.reducedMotion) && q.includes("prefers-reduced-motion"),
    }),
    devicePixelRatio: 1,
    innerWidth: 800,
    innerHeight: 600,
  };
  globals.document = {
    createElement: () => ({ getContext: () => ({}) }),
  };
  globals.navigator = { hardwareConcurrency: opts.cores ?? 8 };
}

describe("detectMode", () => {
  afterEach(() => {
    delete globals.window;
    delete globals.document;
    delete globals.navigator;
  });

  it("falls back to CSS when there is no window (SSR)", () => {
    expect(detectMode()).toEqual({ webgl: false, lowEnd: false });
  });

  it("enables webgl when a context is available", () => {
    install();
    expect(detectMode()).toEqual({ webgl: true, lowEnd: false });
  });

  it("stays on the CSS fallback under reduced motion", () => {
    install({ reducedMotion: true });
    expect(detectMode()).toEqual({ webgl: false, lowEnd: false });
  });

  it("flags low-end CPUs", () => {
    install({ cores: 4 });
    expect(detectMode()).toEqual({ webgl: true, lowEnd: true });
  });
});
