// The files of data/. Written by ../tools/pack.ts: don't edit it.

import type { Data } from "./types.ts";

/** The version of Blood in this package. */
export const BLOOD = "0.0.28";

// Bundlers look for exactly `new URL("...", import.meta.url)` to find the files.
export const data: Data = {
  wasm: {
    size: 8773154,
    files: [new URL("../data/wasm.0.bin", import.meta.url).href],
  },
  std: {
    size: 30953746,
    files: [
      new URL("../data/std.0.bin", import.meta.url).href,
      new URL("../data/std.1.bin", import.meta.url).href,
      new URL("../data/std.2.bin", import.meta.url).href,
      new URL("../data/std.3.bin", import.meta.url).href,
    ],
  },
};
