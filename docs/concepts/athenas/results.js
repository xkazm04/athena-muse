// What the owner reads about each of the living, and about those who wait. top, base, mid: what must be visible of her picture, and what stands on the line; low: what lies on the line while she sleeps; nap, span: the piece of the line that is shown of the flock.
// far: mid in a wide window, when her hair blows towards the text. tone: her own colour theme; whoever has one tints the page. peek: how far she wakes when the pointer is over her.
// drawn: in which lights there is a drawing of her to compare with. facts, numbers, others: for the night and dusk, and for the day.
// Every number is measured with tools/judge.mjs (results.json) and carried here by tools/numbers.mjs. Verdicts: 'yes' keeps the quality of the picture, 'so' usable with a loss, 'no' not usable.
window.RESULTS = {
  flock: { no: 1, name: 'Flock', what: 'A few thousand swallows that fly as one.', top: 20, base: 683, mid: 700, face: 990, nap: 850, span: 470, drawn: ['night', 'dusk', 'day'],
    verdict: ['yes', 'Sharper than her picture'],
    facts: {
      night: [['What stays', 'Every bird really flies, and close up she is sharper than her picture. Still a face at 48 pixels.'], ['What is lost', 'She is not the picture bird by bird, because these ones fly. The lines of her face are a little tidier.']],
      day: [['By day', 'The same birds in ink. She needed no second form: a bird against the sky is dark anyway.'], ['What is lost', 'While she wakes up, the swarm is a little pale.']] },
    numbers: { night: 'Fine detail against the picture: 100 % at rest, 105 % speaking. A frame takes 1.0 of 16.7 ms. 0.2 MB.', day: 'Fine detail against the picture: 92 % at rest, 95 % speaking. A frame takes 0.8 of 16.7 ms. 0.2 MB.' } },
  breath: { no: 5, name: 'Breath', what: 'Smoke that decides, again and again, to be her.', top: 0, base: 1372, mid: 561, low: 1090, drawn: ['night', 'day'],
    verdict: ['yes', 'As good as her picture'],
    facts: {
      night: [['What stays', 'As sharp as the picture, also close up. Every strong hair of smoke is drawn as a curve, and one thread really unrolls into her.'], ['What is lost', 'A tenth of the finest detail. The smoke flows, but it makes no new swirls.']],
      day: [['By day', 'Smoke becomes ink in water. When you speak, her circle turns amber.'], ['What is lost', 'Some of the faintest hairs drift away from where they were drawn.']] },
    numbers: { night: 'Fine detail against the picture: 95 % at rest, 96 % speaking. A frame takes 0.7 of 16.7 ms. 2.1 MB.', day: 'Fine detail against the picture: 98 % at rest, 99 % speaking. A frame takes 2.0 of 16.7 ms. 2.5 MB.' },
    others: { day: [['white-eyes', 'With eyes of light'], ['smoke', 'Heavier, with closed eyes']] } },
  narrator: { no: 6, name: 'Narrator', what: 'She is painted while you watch, and the ink never dries.', top: 118, base: 1300, mid: 545, low: 1042, drawn: ['night', 'day'],
    verdict: ['yes', 'As good as her picture'],
    facts: {
      night: [['What stays', 'Brush, ink and light are the picture’s own, and close up she is sharper than it. Her circle with the line through it is the mark.'], ['What is lost', 'The finest bristles are painted anew. She has no mouth: her circle opens instead. Her head turns only a little.']],
      day: [['By day', 'The circle is painted in petrol, and the cloak is the dark thing on the bright page.'], ['What is lost', 'Her eyes and her jaw glow less: by day, light shows only inside the dark.']] },
    numbers: { night: 'Fine detail against the picture: 90 % at rest, 97 % speaking. A frame takes 0.4 of 16.7 ms. 2.0 MB.', day: 'Fine detail against the picture: 90 % at rest, 95 % speaking. A frame takes 1.0 of 16.7 ms. 2.1 MB.' },
    others: { day: [['black-circle', 'The circle in black, the cloak in petrol']] } },
  stone: { no: 10, name: 'Stone', what: 'Stone is what she wears. Light is what she is.', top: 20, base: 1330, mid: 561, drawn: ['night', 'day'],
    verdict: ['yes', 'The truest to her picture'],
    facts: {
      night: [['What stays', 'Held still she is the picture: the stone, the veins and the colours are the original’s. Her waking is one of the strongest.'], ['What is lost', 'Loose strands of hair are drawn anew and a little more even. Her mouth is small, and her head turns only a little.']],
      day: [['By day', 'White marble, and inside it something that grows. When you speak, candlelight falls on the stone.'], ['What is lost', 'A few very pale strands of her hair.']] },
    numbers: { night: 'Fine detail against the picture: 95 % at rest, 100 % speaking. A frame takes 0.6 of 16.7 ms. 5.0 MB.', day: 'Fine detail against the picture: 96 % at rest, 96 % speaking. A frame takes 0.8 of 16.7 ms. 3.1 MB.' },
    others: { day: [['sky-inside', 'Grey stone, and a blue sky inside']] } },
  starlight: { no: 13, name: 'Starlight', what: 'In silence only her edges catch light. Her voice lights her from within.', top: 190, base: 1376, mid: 562, low: 1068, drawn: ['night', 'day'],
    verdict: ['yes', 'As good as her picture'],
    facts: {
      night: [['What stays', '168,000 points of light that add up to the picture. Enlarged she gets sharper, not softer.'], ['What is lost', 'A tenth of the finest grain. Her hair does not really stream, and her head turns only a little.']],
      day: [['By day', 'The light becomes dust of ink, 124,000 grains of it. Her voice falls onto her face as shade.'], ['What is lost', 'The grains are evenly dark, without the soft rims of the drawing.']] },
    numbers: { night: 'Fine detail against the picture: 101 % at rest, 114 % speaking. A frame takes 0.9 of 16.7 ms. 2.1 MB.', day: 'Fine detail against the picture: 101 % at rest, 104 % speaking. A frame takes 1.5 of 16.7 ms. 1.7 MB.' },
    others: {
      night: [[1, 'The closest to your first example: fine points and a wire mesh'], [2, 'Mist and a veil'], [3, 'Flowing lines, the richest of the six'], [4, 'A body of points, seen from a little further away'], [6, 'Softer, with less light']],
      day: [['graphite', 'In pencil'], ['engraved', 'Engraved, with a firm outline'], ['porcelain', 'Like porcelain'], ['narrow-eyes', 'With narrower eyes'], ['wide-eyes', 'With wider eyes']] } },
  sky: { no: '2A', name: 'Sky', what: 'Northern light that has wound itself into somebody.', top: 8, base: 1376, mid: 561, low: 1200, drawn: ['night', 'dusk', 'day'], tone: { cool: '#b6a5ff', hot: '#f2eeff', you: '#ffbe7a' }, verdict: ['yes', 'As good as the first five'],
    facts: { night: [['What stays', 'At rest you have to look for the border to her picture. The ribbon is made of real rays, and the galaxy really turns.'], ['What is lost', 'A sixth of the finest detail. While she wakes up, one side of her collar is frayed for half a second.']],
      day: [['By day', 'Colour that rains down wet paper. Her hood draws itself as one line, and violet runs out of it. Your voice rises in her like tea.'], ['What is lost', 'A tenth of the finest detail. While she wakes up, her left shoulder stays unfinished for a second.']] }, numbers: { night: '1.1 ms for one picture at 1920 × 1080. Flicker 6 % at most, 25 % is the limit.', day: '1.0 ms for one picture at 1920 × 1080. Flicker 5 % at most, 25 % is the limit.' } },
  glass: { no: '2B', name: 'Glass', what: 'Splinters that line up into a face when she wants to see you.', top: 16, base: 1376, mid: 600, low: 1235, drawn: ['night', 'dusk', 'day'], tone: { cool: '#7ba4ff', hot: '#eef4ff', you: '#ffb74a' }, verdict: ['yes', 'As true to her picture as Stone'],
    facts: { night: [['What stays', 'Every piece is stiff and turns for itself, and its edge catches the light. That is what makes her glass.'], ['What is lost', 'The glass does not bend what lies behind it. Her smile stays, whatever she says.']],
      day: [['By day', 'Clear crystal with dark blue edges. When she speaks, sapphire runs into her, and her eyes stay blue.'], ['What is lost', 'She does not bend what lies behind her. Very close up, there are small steps where two pieces meet.']] }, numbers: { night: '0.9 ms for one picture at 1920 × 1080. Flicker 5 % at most, 25 % is the limit.', day: '0.8 ms for one picture at 1920 × 1080. Flicker 12 % at most, 25 % is the limit.' } },
  eclipse: { no: '2B', name: 'Eclipse', what: 'The first second of light after an eclipse.', top: 60, base: 1376, mid: 561, far: 720, nap: 533, low: 953, peek: .3, drawn: ['night', 'dusk', 'day'], tone: { cool: '#f0dfa8', hot: '#fffaea', you: '#f7a6c4' }, verdict: ['yes', 'The best waking of all'],
    facts: { night: [['What stays', 'She is lit by a sun behind her, and it moves: with her voice, her breath and her thoughts. You are rose here, because amber would drown in gold.'], ['What is lost', 'The finest threads of the corona are a soft veil now. Her head turns only a little.']],
      day: [['By day', 'The moon stays dark, and the corona is drawn in gold and umber. She wakes as a black disc that turns out to have a profile. You are rose here too.'], ['What is lost', 'A seventh of the finest detail in her moving threads. Her open mouth is only dark, without teeth or tongue.']] }, numbers: { night: '1.0 ms for one picture at 1920 × 1080. Flicker 7 % at most, 25 % is the limit.', day: '1.2 ms for one picture at 1920 × 1080. Flicker 15 % at most, 25 % is the limit.' } },
  frost: { no: '2A', name: 'Frost', what: 'Hoarfrost that has grown into a kind face in one windy night.', top: 20, base: 1376, mid: 540, far: 640, nap: 160, low: 905, peek: .14, drawn: ['night', 'dusk', 'day'], tone: { cool: '#d5d9de', hot: '#ffffff', you: '#ffc27d' }, verdict: ['yes', 'Speaks the most clearly'],
    facts: { night: [['What stays', 'Every needle is there, and every feather grows along its own spine. Her lips open the furthest.'], ['What is lost', 'The loose crystals drift now. On the left shoulder a few pieces arrive a moment too early.']],
      day: [['By day', 'Drawn in graphite. Her face settles like dust while her hair grows behind it. Her voice darkens the needles, and yours turns them gold.'], ['What is lost', 'Some of the fine texture of her skin, so her face is smoother than drawn. Very small, her pale eyes are faint.']] }, numbers: { night: '1.0 ms for one picture at 1920 × 1080. Flicker 7 % at most, 25 % is the limit.', day: '0.8 ms for one picture at 1920 × 1080. Flicker 6 % at most, 25 % is the limit.' } },
  ink: { no: '3B', name: 'Ink', what: 'Magnetic ink that stands up when it hears something.', top: 78, base: 1376, mid: 590, nap: 577, low: 1292, clear: 1, peek: .16, drawn: ['night', 'dusk', 'day'], tone: { cool: '#f3a9ae', hot: '#fff1ef', you: '#ffc27d' }, verdict: ['yes', 'The most mysterious of all'],
    facts: { night: [['What stays', 'Every spine and every drop of the picture. Her voice is a low light that finds her lips, and each syllable sends a ring over the pool.'], ['What is lost', 'The rings on the water are new ones. Her head turns only a little.']],
      day: [['By day', 'Garnet that daylight shines through: rose where she is thin, almost black where she is deep. Her voice is light that rises through her throat to her lips.'], ['What is lost', 'The rings of the pool are new ones. For a blink while she wakes, her first spikes are only fine scratches.']] }, numbers: { night: '0.5 ms for one picture at 1920 × 1080. Flicker 4 % at most, 25 % is the limit.', day: '0.6 ms for one picture at 1920 × 1080. Flicker 16 % at most, 25 % is the limit.' } },
  first: { no: '3B', name: 'First Athena', what: 'Currents of light that spring from one star.', top: 8, base: 1376, mid: 573, low: 945, clear: 2, peek: .16, drawn: ['night', 'dusk', 'day'], tone: { cool: '#5fdcf2', hot: '#e9fdff', you: '#ffb27a' }, verdict: ['yes', 'The most human of all'],
    facts: { night: [['What stays', 'Every current of the picture is a line of its own. Her voice rises as a pulse from the star to her lips.'], ['What is lost', 'The finest grain of her skin. From far away you can hardly see where she looks.']],
      day: [['By day', 'Deep water with the light still in it. She swells out of one drop, and her hair turns to ink where it leaves the dark.'], ['What is lost', 'The faintest hairs, and the soft glow around the brightest strands. Her body is plainer than drawn, on purpose.']] }, numbers: { night: '1.2 to 2 ms for one picture at 1920 × 1080. Flicker 6 % at most, 25 % is the limit.', day: '1.2 to 1.4 ms for one picture at 1920 × 1080. Flicker 5 % at most, 25 % is the limit.' } }
};

// Those who are not alive yet. The first three wait here, in the order I would take them; first: why to begin with her.
// since: what became of her afterwards. alive: how she could live; none of it is built. day: how she could look on a bright page.
window.BOARD = 'https://claude.ai/artifact/5kGKzbiq5T2deBj6gspXVe';
window.SHELF = [
  { id: 'loom', name: 'Loom', first: 'I would begin with her: she grows straight out of the line.', what: 'Woven out of straight threads, because Athena was also the goddess of weaving. The amber thread is yours.', alive: 'The line splits into a hundred threads, and they bulge into a face. When she speaks, the threads around her mouth carry her real voice.', day: 'The same threads, in ink.' },
  { id: 'script', name: 'Script', what: 'Somebody made of language. One bright sentence is her profile, and the amber line is yours.', alive: 'Every hair is a written line, and what she says is written into her profile while she says it.', day: 'Ink on paper. She may be more at home there than by night.' },
  { id: 'deep', name: 'Deep', what: 'From down where no light arrives: a body like a bell, and two eyes under its rim.', alive: 'The bell beats, and light runs down threads that really swing.', day: 'Watercolour: clear washes with darker edges.' }
];
