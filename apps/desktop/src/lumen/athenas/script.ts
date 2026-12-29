// The app's own scripts for the beings, brought as they are needed. They are plain scripts because the pages of the
// documents run them from the disk, too (docs/concepts/athenas/CONTRACT.md).

/** Where they lie, wherever the page itself lies. */
export const ROOT = `${import.meta.env.BASE_URL}athenas/`;

function run(address: string): Promise<void> {
  return new Promise((done, fail) => {
    const s = document.createElement("script");
    s.src = address;
    s.async = false; // several that are asked for at once run in that order
    s.onload = () => {
      s.remove();
      done();
    };
    s.onerror = () => {
      s.remove();
      fail(new Error(`${address} could not be loaded`));
    };
    document.head.append(s);
  });
}

const once = new Map<string, Promise<void>>();

/** Runs a script that is needed once, whoever asks for it. */
export function bringOnce(file: string): Promise<void> {
  const there = once.get(file);
  if (there) return there;
  const coming = run(ROOT + file);
  once.set(file, coming);
  coming.catch(() => once.delete(file));
  return coming;
}

/** The renderer of whoever comes out of a package, and with `making` also what finds somebody in a new picture. Its
 *  first script says which others there are. Everybody asks here: run twice, it would forget what the others brought. */
export async function bringMatter({ making = false } = {}): Promise<void> {
  await bringOnce("matter/being.js");
  const { Matter } = window as unknown as { Matter?: { files: readonly string[]; making: readonly string[] } };
  if (!Matter) return;
  await Promise.all([...Matter.files, ...(making ? Matter.making : [])].map((file) => bringOnce(`matter/${file}`)));
}
