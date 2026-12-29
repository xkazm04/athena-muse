// The words her picture is asked for with. `made` says what she is like, every value from a closed list (MADE in package.js); a person adds only who she is, in one line.
// The matter carries the look, pose and crop decide how she stands in her frame, face, eyes and heart what is seen of her. The words of every picture of this folder are in prompts.md.
(function () {
  'use strict';
  const M = window.MOULD = window.MOULD || {};
  const MATTER = {
    embers: { pieces: 'embers', piece: 'ember', matter: 'The being is made of nothing but embers: some three thousand single sparks, each one a small round dot of light with black around it, so that it could be counted; a few as large as a pea, most as small as a pinhead. No lines, no strokes, no smoke, no glow between them.',
      few: 'a fine row of them for each brow, a few down the ridge of the nose, one row for the line between the lips and a softer one for the lower lip', cheeks: 'a loose scatter along cheekbone and jaw',
      all: 'small dim sparks lie over all of it, closer where the form comes forward, thinner where it falls back, so that the form can be read from them alone' },
    wire: { pieces: 'wires', piece: 'wire', matter: 'The being is made of nothing but fine drawn wire: some three hundred long single wires, each with a thin bright core like metal in the light and only a breath of glow, each one to be followed with the eye from the point where it begins to the point where it ends. They run side by side with black between them like hair under water, swing in long, calm, uneven curves and come loose at their ends; some are bright, most are dim and lie further back. They hardly ever cross, never tangle, never make a net. No short hatching, no haze, never a row of equal arcs.',
      few: 'one wire each for the brows, the ridge of the nose, the line between the lips and the lower lip', cheeks: 'one each for the cheekbones and the jaw',
      all: 'long dim wires run over all of it, side by side with black between them, and follow the form like the lines of a map, so that the form can be read from them alone' },
    petals: { pieces: 'petals', piece: 'petal', matter: 'The being is made of nothing but flower petals: some three hundred single petals, each one whole, with its own clear edge. They are thin as breath and lit from behind by the moon: the inside of each is almost black, darkest at its root, and only its rim and a few fine veins glow. Every petal has a thin black gap all around it: they lie close together like the feathers of a wing but do not cover one another. They differ in size and turn in the wind, never in rows, never like armour or scales. No stems, no whole flowers, no leaves, no dust.',
      few: 'narrow petals for the brows, the ridge of the nose and the two lips', cheeks: 'a few longer curved ones for the cheekbones and the jaw',
      all: 'small dim petals lie over all of it, each whole and with its black gap, and follow the form, so that the form can be read from them alone' }
  };
  const POSE = {
    front: 'Seen from the front, the head upright.',
    turned_left: 'The head is turned a third of the way towards the left side of the picture: the nose points to the left, both eyes are still to be seen, the farther one a little narrower, and more of the right side of the head is seen than of the left.',
    turned_right: 'The head is turned a third of the way towards the right side of the picture: the nose points to the right, both eyes are still to be seen, the farther one a little narrower, and more of the left side of the head is seen than of the right.',
    looking_down: 'Seen from the front with the head bowed: the crown is turned to the viewer and takes up much of the head, eyes, nose and mouth lie low and close together, the chin is near the throat.',
    looking_up: 'Seen from the front with the head lifted: the chin leads, the throat is long and open, eyes, nose and mouth lie high and close together, little is seen of the crown.'
  };
  const CROP = {
    face: 'Only the head is shown, large, in the middle of the picture; below it the {pieces} soon end, loose, one after another.',
    bust: 'Head and shoulders, the head a little above the middle of the picture.',
    half: 'Head, shoulders, both arms and the body down to the waist; the head is small, in the upper third of the picture. Towards the waist the {pieces} thin out and end.'
  };
  const FACE = {
    plane: 'Inside the face it is mostly dark. The face is told by very few {pieces}: {few}, {cheeks}.',
    lines: 'Inside the face it is black. The face is told by the fewest {pieces} that can tell it: {few}; nothing on the cheeks, nothing along the jaw.',
    matter: 'The face is made of the same {pieces}: {all}. Brows and lips, where it has any, are the brightest of them.'
  };
  const EYES = {
    iris: 'The eyes are open, two calm almonds of even pale light with a slightly brighter round iris, and look straight at the viewer.',
    slit: 'The eyes are nearly shut: each is one thin level slit of even pale light, without iris and without lashes.',
    lids: 'Both eyes are closed, as in calm thought: each is only one calm downward bow of {pieces} where the lids meet, a little brighter than what is around it. No light of an eye is to be seen.',
    glow: 'The eyes are open and have neither iris nor pupil: two almonds of even, pale, soft light, nothing in them.'
  };
  const HEART = {
    throat: 'In the hollow of the throat one small warm light glows.',
    chest: 'Low in the middle of the chest, where the heart is, one small warm light glows.',
    none: 'There is no other light, no heart and no jewel.'
  };
  /** Ten families. say: for the drawing; hues: dark, middle and light, for a page that offers them */
  const COLOUR = {
    ember: { say: 'deep orange red to pale gold', hues: ['#8f1d0c', '#f0562a', '#ffd48a'] }, gold: { say: 'dark amber to pale straw gold', hues: ['#7a4a0a', '#dba032', '#ffeeb8'] }, rose: { say: 'rose copper to pale rose', hues: ['#7d3830', '#dd8a7c', '#ffe2da'] }, red: { say: 'dark cherry red to pale pink', hues: ['#74102c', '#d9486e', '#ffd0dc'] }, violet: { say: 'deep violet to pale lilac', hues: ['#4a1f86', '#a06cec', '#eddcff'] },
    blue: { say: 'deep ultramarine to pale sky blue', hues: ['#1b2f96', '#5c86f5', '#d5e4ff'] }, cyan: { say: 'deep glacier blue to white', hues: ['#0f5270', '#6cc6e8', '#effaff'] }, green: { say: 'firefly green to pale yellow green', hues: ['#2c6413', '#8fd93c', '#e9ffb0'] }, silver: { say: 'dark steel grey to bright silver', hues: ['#39414d', '#9aa6b5', '#eef2f7'] }, white: { say: 'soft warm grey to pure white', hues: ['#5b5751', '#cfcac2', '#ffffff'] }
  };
  const fill = (t, o) => { for (let i = 0; i < 3; i++) t = t.replace(/\{(\w+)\}/g, (all, k) => o[k] ?? all); return t; }, dot = s => /[.!?]$/.test(s) ? s : s + '.';
  /** The words for her picture. */
  M.words = (made, who) => { const m = MATTER[made.matter]; return fill(`${dot(who)} ${POSE[made.pose]} ${CROP[made.crop]} All of it lies well inside the picture with black room on every side. The ground is pure black, without haze, stars or texture, and at least two thirds of the whole picture stay pure black. ${m.matter} There is no skin, no painted surface, no cloth, no jewellery and no body behind it: between the {pieces} there is only black. ${FACE[made.face]} Hair, body and whatever else belongs to it are the {pieces} themselves, close together where they begin, then further and further apart, until the last ones drift off alone into the black. There is no outline anywhere, nothing is cut off, nothing reaches the edge of the picture. ${EYES[made.eyes]} The mouth, if there is one, is closed. ${HEART[made.heart]} One family of colour only: ${COLOUR[made.colour].say}.`, m); };
  /** The words for the second picture: it tells where her eyes and her mouth are. Nobody sees it. */
  M.words.other = made => { const m = MATTER[made.matter]; return fill(`Two things, and nothing else at all. ${made.eyes === 'lids' ? 'Both eyes are open now: where each closed lid lay there is a calm almond of even, pale, bright light, without iris.' : 'Both eyes are closed, as in calm sleep: the pale light in them is gone, and the {pieces} of each upper lid lie in one calm curve where the lower lid was.'} And the mouth or beak, if it has one, is open, as when somebody says a long, relaxed "ah": what lies below it has sunk, and inside it is black. The head has not moved, and all other {pieces} stay exactly where they are.`, m); };
  Object.assign(M, { COLOUR });
})();
