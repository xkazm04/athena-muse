// The app's own faces on a canvas (theme/fonts.css). A canvas takes whatever face is there at that moment and never
// looks again: a word set before its face has come would keep the wrong one. So whoever sets type says here what it
// is, and is told when it is worth setting it again.

/** For everything that is written on a canvas. */
export const FACE = '"Geist", "Noto Kufi Arabic", system-ui, sans-serif';

/** `again` is called once the face for this text has come. When it is there already nothing happens. */
export function whenFaceComes(font: string, text: string, again: () => void): void {
  const { fonts } = document;
  // not every page that runs this can say what faces it has (a test, for one)
  if (!text.trim() || !fonts || fonts.check(font, text)) return;
  // a face that never comes leaves the one that is there
  fonts.load(font, text).then(again, () => {});
}
