// Her small window and the shortcut that calls it (ADR 0225). Every key starts "small.".
export const small = {
  // the shortcut, in Settings
  "small.keys": "The shortcut of her small window",
  "small.keys.hint": "Press it in any program, and she is there.",
  "small.keys.none": "no shortcut",
  "small.keys.none.hint": "She has no shortcut now. Her small window opens from here only.",
  "small.keys.taken": "Another program already uses {keys}, so it does not open her.",
  "small.keys.taken.hint": "Take one that is free, or press keys of your own.",
  "small.keys.unfit": "A shortcut needs Ctrl or Alt with it, so that no other program loses a key.",
  "small.keys.use": "Use {keys}",
  "small.keys.change": "Change it",
  "small.keys.choose": "Choose one",
  "small.keys.press": "Press the new keys",
  "small.keys.off": "Without a shortcut",
  "small.keys.open": "Open it now",

  // the window itself
  "small.title": "Athena, small",
  "small.say": "Say anything",
  "small.open": "Open in the window",
  "small.shown": "She put figures beside it. They stand in the window.",
  "small.voice": "Voice in Settings",
  "small.unmet": "You two have not met yet. That begins in the window.",
  "small.meet": "Meet Athena",
  "small.command": "Keys are added and removed in the main window.",
  // what waits is signed in the main one
  "small.look": "Look at it",
} as const;
