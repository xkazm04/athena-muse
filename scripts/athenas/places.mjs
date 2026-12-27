// Where Athena's living forms and their papers are, once for all the tools in this folder. The app serves the
// beings from its public folder; the pages that show and measure them, the contract and the drawings they are
// compared with are for developers and stay with the documents.
export const APP = new URL("../../apps/desktop/public/athenas/", import.meta.url);
export const DOCS = new URL("../../docs/concepts/athenas/", import.meta.url);
/** The bench without its keys: `window.BENCH` plays a being at exact times. */
export const BENCH_PAGE = new URL("bench.html#capture", DOCS).href;
