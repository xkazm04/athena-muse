// The file an Athena travels in: a zip with its parts one after another as they are, nothing between them and nothing
// said of them that is not needed. src/athena/athenas/archive.py reads it, and refuses anything more.
(function () {
  'use strict';

  /** The sum a zip holds of each part, to see whether it arrived whole. */
  const TABLE = Int32Array.from({ length: 256 }, (_, i) => {
    let v = i;
    for (let k = 0; k < 8; k++) v = v & 1 ? (v >>> 1) ^ 0xedb88320 : v >>> 1;
    return v;
  });
  function sumOf(bytes) {
    let sum = -1;
    for (const byte of bytes) sum = (sum >>> 8) ^ TABLE[(sum ^ byte) & 255];
    return ~sum >>> 0;
  }

  /** Numbers of two or four bytes each, the lowest first: [[2, 20], [4, size], …]. */
  function packed(...numbers) {
    const out = new Uint8Array(numbers.reduce((sum, [size]) => sum + size, 0));
    const view = new DataView(out.buffer);
    let at = 0;
    for (const [size, v] of numbers) {
      if (size === 2) view.setUint16(at, v, true);
      else view.setUint32(at, v, true);
      at += size;
    }
    return out;
  }

  /** The first day a zip can name: when a package was packed says nothing about her. */
  const DAY = (1 << 5) | 1;

  /** files: { name: bytes }, the names plain letters. Answers the bytes of the zip. */
  function zipped(files) {
    const [parts, list] = [[], []];
    let at = 0;
    for (const [name, bytes] of Object.entries(files)) {
      const called = new TextEncoder().encode(name);
      const size = [4, bytes.length];
      const said = [[2, 20], [2, 0], [2, 0], [2, 0], [2, DAY], [4, sumOf(bytes)], size, size, [2, called.length], [2, 0]];
      parts.push(packed([4, 0x04034b50], ...said), called, bytes);
      list.push(packed([4, 0x02014b50], [2, 20], ...said, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), called);
      at += 30 + called.length + bytes.length;
    }
    const long = list.reduce((sum, part) => sum + part.length, 0);
    const [count, all] = [Object.keys(files).length, [...parts, ...list]];
    all.push(packed([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, long], [4, at], [2, 0]));
    const out = new Uint8Array(at + long + 22);
    let place = 0;
    for (const part of all) {
      out.set(part, place);
      place += part.length;
    }
    return out;
  }

  Object.assign(window.Matter.own, { zipped });
})();
