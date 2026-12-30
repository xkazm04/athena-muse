// What stands in the bar at home and in its three panels: the ways she can think, the person's devices, their friends
// (ADR 0118). Every key starts "around.".

export const around = {
  // the ways she can think: a figure in the bar
  "around.used": "{share} used",
  "around.out": "out {when} est.",
  "around.back": "back {when}",
  "around.spent": "{sum} est.",
  "around.spent.of": "{sum} of {budget} est.",
  "around.free": "no limit",
  "around.not.signed_out": "signed out",
  "around.not.unread": "not read yet",
  "around.not.stale": "not read lately",
  "around.not.unreadable": "not readable",
  "around.not.began": "just began",
  "around.not.told": "not told",
  "around.more": "+{n}",

  // their panel
  "around.ways": "What I can think with",
  "around.read": "Read {when}",
  "around.read.again": "Read again",
  "around.read.now": "Reading",
  "around.read.failed": "I could not read it now.",
  "around.col.gone": "time gone",
  "around.col.again": "starts again",
  "around.again": "starts again {when}",
  "around.plans": "Monthly subscriptions",
  "around.keys": "Paid API keys",
  "around.own": "Models of your own",
  "around.unused": "Not in use: {list}",
  "around.engine": "Engine and keys",

  // what a way is called while its plan or its model is not known
  "around.kind.anthropic.plan": "Claude plan",
  "around.kind.anthropic.key": "Anthropic API key",
  "around.kind.openai.plan": "ChatGPT plan",
  "around.kind.openai.key": "OpenAI API key",
  "around.kind.meta.plan": "Muse Code",
  "around.kind.meta.key": "Meta API key",
  "around.kind.local": "a model of your own",

  // its limits
  "around.limit.session": "Session",
  "around.limit.week": "Week",
  "around.limit.model": "Week, {model}",

  // where it is
  "around.here": "here",
  "around.here.only": "on this computer",
  "around.on": "on {name}",
  "around.on.off": "on {name} (off)",
  "around.in_use": "in use",
  "around.in_use.where": "in use {where}",
  "around.also": "{used}, also {where}",

  // what there is to say about it
  "around.note.near": "Nearly used up.",
  "around.note.out": "Used up.",
  "around.note.room": "Room again: {when}.",
  "around.note.room.open": "I can't tell when there is room again.",
  "around.note.out.key": "The budget for {month} is spent.",
  "around.note.holds": "Routines that can wait are waiting.",
  "around.note.low": "At this pace it runs out early: {when} (est.).",
  "around.note.low.key": "Most of the budget for {month} is spent (est.).",
  "around.note.key": "No budget is set.",
  "around.note.began": "It has started again. I have not read it since.",
  "around.note.unread": "I have not read it yet.",
  "around.note.muse": "Muse Code does not tell how much is left.",
  "around.note.signed_out": "{program} is signed out {where}.",
  "around.note.stale": "I could not read it lately. This is how it stood {when}.",
  "around.note.unreadable": "{program} gave me nothing I can read.",
  "around.note.off": "{name} is off. This is what it told me {when}.",
  "around.silent.off": "{name} is off. I don't know what it uses.",
  "around.silent.old": "{name} has an older Athena. She does not tell what she uses.",

  // the person's devices
  "around.devices": "Your devices",
  "around.devices.on": "{n} of {all} on",
  "around.device.this": "this computer",
  "around.device.page": "its page is open",
  "around.device.thinks": "thinks with {ways}",
  "around.devices.more": "Connect a device",

  // friends
  "around.friends": "Friends",
  "around.friends.on": { one: "{n} friend is online", other: "{n} friends are online" },
  "around.friends.none": "No friend is online",
  "around.friends.count": "{n} of {all} online",
  "around.friend.online": "online",
  "around.friend.away": "last there {when}",
  "around.friend.never": "not there yet",
  "around.friend.by_file": "by file only",
  "around.friend.refused": "no longer connected",
  "around.friends.asking": "Asking who is there",
  "around.friends.seen": "Whoever I ask sees that I am here, too.",
  "around.friends.more": "People and shared projects",
} as const;
