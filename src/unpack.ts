import { unzlibSync } from 'fflate';

/** Unpacks with the browser's own code where it has it, which is several times quicker. */
export async function unpack(got: Response) { const raw = await got.arrayBuffer(); if ('DecompressionStream' in globalThis) try { return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); } catch { /* the slower way, then */ } return unzlibSync(new Uint8Array(raw)); }
