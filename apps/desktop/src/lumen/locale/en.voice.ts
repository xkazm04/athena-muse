// English words for speaking and hearing (ADR 0069, ADR 0096): the dock's hold to talk, her replies read
// out, conversation on the ChatGPT plan. Keys start with "voice." so no two files can claim the same one
// (the shell keeps "voice.you", "voice.simulated", "voice.skip", "voice.bubble" and "voice.hide").

import type { Entry } from "./entry";

export const voice = {
  "voice.unread": "The voice could not be read just now.",

  // the hold key's name
  "voice.key.ControlRight": "Right Ctrl",
  "voice.key.ControlLeft": "Left Ctrl",
  "voice.key.AltRight": "Right Alt",
  "voice.key.AltLeft": "Left Alt",
  "voice.key.ShiftRight": "Right Shift",
  "voice.key.ShiftLeft": "Left Shift",
  "voice.key.MetaRight": "Right Windows key",
  "voice.key.MetaLeft": "Left Windows key",
  "voice.key.Space": "Space",

  // the dock's microphone
  "voice.mic.label": "Hold to talk",
  "voice.mic.title": "Hold to talk, or hold {key}. Your words go into the question box; nothing is sent until you send it.",
  "voice.mic.denied": "The microphone was not allowed. Allow it for Athena in your system's privacy settings, then hold to talk again.",
  "voice.mic.none": "No microphone was found. Connect one, then hold to talk again.",
  "voice.mic.busy": "The microphone is in use by another program, or could not start.",
  "voice.mic.unavailable": "This window cannot reach a microphone.",
  "voice.mic.failed": "The microphone could not be opened.",

  // hearing
  "voice.hear.off": "Hearing is off. Choose how Athena hears you in the setup's tone step.",
  "voice.hear.refused": "Hearing is refused just now.",
  "voice.hear.absent": "Hearing on this computer needs a download of {n} MB first. Nothing leaves this computer.",
  "voice.hear.absentNoSize": "Hearing on this computer is not downloaded.",
  "voice.hear.installing": "Hearing on this computer is downloading · {n}%",
  "voice.hear.broken": "Hearing is not working just now.",
  "voice.hear.failed": "What you said could not be written down.",
  "voice.hear.nothing": "Nothing was heard. Hold while you speak, and check the microphone.",
  "voice.hear.noWords": "A sound was heard, but no words.",
  "voice.hear.tooShort": "Keep it held while you speak, and let go when you have finished.",
  "voice.hear.opening": "Opening the microphone",
  "voice.hear.listening": "Listening",
  "voice.hear.seconds": "{n} s",
  "voice.hear.letGo": "Let go to write it down · Esc cancels",
  "voice.hear.writing": "Writing down what you said",
  "voice.hear.download": "Download {n} MB",
  "voice.hear.cancelDownload": "Cancel the download",
  "voice.hear.choose": "Choose how she hears you",
  "voice.hear.dismiss": "Close",
  "voice.goes": "Goes to Athena in a moment · Esc keeps it here",
  "voice.goes.keep": "Keep it here",
  "voice.hear.meter": "Microphone level",

  // ChatGPT's voice
  "voice.chatgpt.connecting": "Connecting to ChatGPT · speak once it says Listening",
  "voice.chatgpt.tooSoon": "Let go before ChatGPT was listening, so nothing was sent. Hold until it says Listening.",
  "voice.chatgpt.ended": "ChatGPT's voice stopped.",
  "voice.chatgpt.noAnswer": "ChatGPT's voice did not answer in time.",
  "voice.chatgpt.off": "Conversation is off, so nothing goes to ChatGPT. Turn it on to talk through your ChatGPT plan.",
  "voice.talk.label": "Conversation",
  "voice.talk.on": "On · ChatGPT",
  "voice.talk.off": "Off",
  "voice.talk.turnOn": "Turn conversation on",
  "voice.talk.turnOff": "Turn conversation off",
  "voice.talk.cost": "On your ChatGPT plan: no added price, it counts toward your plan's voice use, and your voice and her words go to OpenAI while it is on.",
  "voice.talk.notNow": "Not now",

  // her words read out
  "voice.read.reading": "Reading aloud",
  "voice.read.making": "Getting ready to read",
  "voice.read.stop": "Stop reading",
  "voice.read.replay": "Read again",
  "voice.read.heldBack": "Part on screen only",
  "voice.read.heldBack.title": "A quote, a draft, code, an address or something like a key is never read aloud.",
  "voice.read.spoken": "Said in short",
  "voice.read.spoken.title": "What she said aloud, shorter than her text: {line}",
  "voice.read.notRead": "Not read aloud",
  "voice.read.failed": "Her words could not be read aloud.",
  "voice.read.cannotPlay": "This window could not play the sound.",
  "voice.read.inexact": "ChatGPT's voice did not say this line as written, so it stopped. Read it on screen.",
} as const satisfies Record<string, Entry>;
