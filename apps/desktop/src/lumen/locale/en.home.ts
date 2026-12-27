// Her words in the corner (ADR 0116), and Home's. Every key starts "her." or "home.".

export const home = {
  // she, wherever she is
  "her.resting": "Here",
  "her.listening": "Listening",
  "her.working": "Working",
  "her.working.in": "Working in {name}",
  "her.speaking": "Speaking",
  "her.stuck": "Not reachable",
  "her.waits": { one: "{n} thing waits on you", other: "{n} things wait on you" },
  "her.home": "Athena: {how}. Go to her",
  "her.home.title": "Click: home. Hold: talk to Athena",

  // when Home cannot be read
  "home.problem": "I cannot read your day right now.",
} as const;
