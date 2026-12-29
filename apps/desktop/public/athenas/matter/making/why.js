// Why nobody can come alive from a picture. A reason is a code: whoever shows it has the words for it and knows what
// one can do next. None of them is the end of a making.
//
//   bright       too little black in it                                    |
//   edge         something of it runs over the edge of the picture         | another round, which is drawn with this in
//   surface      one lit surface, or a net of light, instead of embers     | mind, or another picture of the same round
//   sparse       too few embers                                            |
//   face         no eyes, mouth and chin where a face has them             |
//   unread       it cannot be opened as a picture                          another file
//   other        the second picture is not the first one, changed a little | the second picture once more, or another
//   other_eyes   the second picture does not show where the eyes are       | one kept in its place
//
// The first five are `MakingWhyNot` of the contract. The last two speak of the second picture, the first of `unread`
// may be either: `of` says which.
(function () {
  'use strict';

  const WHY = ['bright', 'edge', 'surface', 'sparse', 'face', 'unread', 'other', 'other_eyes'];

  class Unfit extends Error {
    constructor(code, of = 'first') {
      super(`she cannot come alive from this picture: ${code}`);
      Object.assign(this, { name: 'Unfit', code, of });
    }
  }

  Object.assign(window.Matter.own, { Unfit });
  window.Matter.make = { WHY, Unfit };
})();
