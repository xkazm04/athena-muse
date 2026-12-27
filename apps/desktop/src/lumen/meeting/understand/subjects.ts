// Everything she has a prepared answer to, and the words that ask for it. The answers were recorded in her five voices
// and are true without a model behind them (talk/answers.ts), so nobody has to wait for them, and she has them before
// she has a mind. A question that only touches a subject is not one of them (questions.ts).

import type { StepId } from "../kept";

/**
 * Every subject there is an answer to, or should be; which line it is stands in talk/answers.ts. `why`: the reason of
 * the question that is open. `how`: they do not know what to do here. `without`: what if they do not. `theirs`: what a
 * company does with what it gets. `sent`: what exactly goes out.
 */
export const ABOUT = [
  "trust",
  "sign",
  "access",
  "listen",
  "loud",
  "language",
  "real",
  "who",
  "open",
  "see",
  "safe",
  "forget",
  "download",
  "long",
  "which",
  "cost",
  "offline",
  "change",
  "twin",
  "key",
  "claude",
  "chatgpt",
  "what",
  "without",
  "then",
  "once",
  "binding",
  "sent",
  "est",
  "theirs",
  "others",
  "local",
  "server",
  "paste",
  "candid",
  "why",
  "how",
] as const;
export type About = (typeof ABOUT)[number];

export interface Subject {
  about: About;
  /** It is about her or this page by itself; one word of another kind may stand beside it. */
  clear: RegExp | null;
  /** Everyday words: the question is about her only when there is nothing else in it. */
  loose: RegExp | null;
}

const YOU = "(?:you|this|it|that|her|she|athena|all this|any of this|the app|this app|this thing)";
const COMPANY = "(?:anthropic|openai|claude|chatgpt|google|microsoft|the (?:company|companies|provider|model))";
const TONGUES =
  "czech|slovak|german|french|spanish|italian|polish|arabic|russian|ukrainian|portuguese|dutch|swedish|danish|norwegian|finnish|hungarian|chinese|japanese|korean|hindi|turkish|greek|hebrew|english|languages?";

const any = (...of: readonly string[]): RegExp | null => (of.length ? new RegExp(` (?:${of.join("|")})(?= )`, "g") : null);
const about = (id: About, clear: readonly string[], loose: readonly string[] = []): Subject => ({ about: id, clear: any(...clear), loose: any(...loose) });

/** What somebody else does with what they get: "do they keep it?", "what does Claude do with my words?". */
const theirs = (who: string): Subject =>
  about("theirs", [
    `(?:do|does|will|would|can|could|might|are|is) ${who} (?:\\S+ ){0,2}?(?:keep|store|save|remember|train|learn|keeping|storing|saving|training|learning)`,
    `(?:do|does|will|would|can|could|might|are|is) ${who} (?:\\S+ )?(?:use|using|sell|selling|share|sharing|delete) (?:it|this|that|them|everything|what i|my (?:data|words|texts?|messages|information|name|voice|notes|conversations?|chats?))`,
    `what(?:'s| do| does| will| would| can| are) ${who} (?:\\S+ )?(?:do|doing) with`,
    "(?:train|trained|training) (?:\\S+ )?(?:on|with) (?:it|this|that|my|me|them|what|us|our)|used (?:for|to) (?:train|training)",
    "يحتفظ|يحتفظون|يدرب|يدربون|يستخدمون",
  ]);
/** What if they do not: "and if I don't?", "what happens if I say no?". Another word in it means another question. */
const NOT_DOING = "(?:what|and)(?: happens| will happen| would happen)?(?: then)? if (?:i|we) (?:just |really )?(?:don't|won't|never|refuse|skip|say no|do nothing|decline)(?! (?:like|know|understand|have|remember|see|hear|get|trust|agree) )(?: (?:to|it|this|that|one|any|of|them|want|sign|answer|choose|pick|decide|say|anything|do|now|today|right))*";

/**
 * What only means this while that question is open: "do they keep it?" is about a company where one is chosen, and
 * "which messages?" about their own ones where some are asked for. These are looked at first.
 */
export const HERE: Partial<Record<StepId, readonly Subject[]>> = {
  engine: [
    about("others", ["gemini|grok|copilot|perplexity|bard|xai|another (?:ai|company|provider)|other (?:ais|companies|providers)", "(?:use|take|with|something from|pick|choose|about|have) (?:google|microsoft|apple|amazon|meta|facebook)"]),
    about("server", ["ollama|lm studio|model servers?|what(?:'s)? (?:a |the |that )?server", "خادم نماذج|خادم النماذج"]),
    about("local", [
      "(?:which|what|who)(?:'s| is| one)? (?:\\S+ ){0,3}?(?:private|safest|securest|secure|safe|safer|confidential)",
      "what(?:'s)? (?:\\S+ ){0,3}?(?:local|right here|on this computer)",
      "llama|mistral|qwen|deepseek|gemma|open models?",
      "نموذج محلي|المحلي",
    ]),
    about("cost", ["(?:do|will|would) i need (?:an?|another|my own) (?:new )?(?:account|subscription|plan)", "(?:what|which) plans?(?= $)|what(?:'s| is) (?:a|the|my|your|this) plan"], ["(?:a|the|my|your|which|what|inside|within) plans?|subscriptions?|extra", "اشتراك|الاشتراك|اشتراكي"]),
    about("which", ["can i (?:just )?(?:try|test) (?:it|one|this|that|them)(?: (?:out|first))?|can i (?:use|have|take) (?:both|all|several|more than one)"]),
    theirs("(?:they|those|the others)"),
  ],
  sign: [
    about("without", ["(?<!(?:how|where|when|what|why) )(?:do|must|should|shall) i (?:really |still |even )?(?:have to |need to )?sign(?! (?:in|up|out|into|every|each|again|all) )", `(?:is|are) ${YOU} (?:\\S+ )?(?:necessary|required|mandatory|needed|obligatory|optional)`, "(?:هل )?(?:يجب|علي|يلزم) ان اوقع|هل التوقيع ضروري"]),
    about("once", [
      "(?:every|each) (?:single )?time|again and again|(?:only|just) (?:this )?once|once only|(?:only|just) (?:one|this|the first) (?:message|one|time)",
      "(?:from|since) (?:then|now) on(?:wards?)?|(?:do|send|ask) (?:\\S+ )?(?:this|that|it|me) again|(?:is|was) (?:this|that|it) (?:only |just )?for good",
      "كل مره|مره واحده|من الان فصاعدا|بعد ذلك",
    ]),
    about("binding", [
      `(?:is|are) ${YOU} (?:\\S+ ){0,2}?(?:contract|agreement|binding|legal document|commitment|obligation)`,
      "(?:am|are) (?:i|we) (?:\\S+ ){0,2}?(?:bound|committing|committed|agreeing|obliged)|what am i agreeing to|do i (?:\\S+ )?(?:commit|agree) to|legally",
      "هل هذا عقد|ملزم|قانوني",
    ]),
    about("est", ["(?:what(?:'s)?|how|why) (?:\\S+ ){0,3}?(?:est|estimates?|estimated|estimation)|(?:est|estimated) (?:mean|means|stand|stands)|just an estimate", "(?:ما|ماذا) (?:\\S+ )?(?:تقديرا|تقدير|التقدير)"]),
    about("cost", ["(?:inside|within) (?:my|your|the) plan"], ["(?:a|the|my|your|which|what|inside|within) plans?|subscriptions?|extra", "اشتراك|الاشتراك|اشتراكي"]),
    about("sent", [
      "what(?:'s)?(?: is| else| all| exactly)* (?:\\S+ )?(?:goes|going|go|sent|leaves)(?: (?:out|along|there|with (?:it|them|that|this)))*(?= $)",
      "what (?:exactly |else |all )?(?:do|will|would|are|did) you (?:\\S+ )?(?:send|sending|share|sharing|tell|telling|say|saying|write|writing)(?: (?:them|there|it|to them|anthropic|openai|claude|chatgpt))?(?= $| exactly )",
      "(?:do|will|are|did|does) (?:you|it|this) (?:\\S+ ){0,2}?(?:send|sending|tell|telling|give|giving|mention|share|sharing|contain|include) (?:them )?(?:my|our) (?:\\S+ )?(?:name|address|emails?|mails?|files|notes|passwords?|location|age|photos?|messages|data)",
      "what does (?:it|this|that|the message|your message) (?:\\S+ )?say|what(?:'s)? (?:is |else is |else )?(?:in|on) (?:it|there|this|the (?:message|paper|note|letter))",
      "(?:is|was) (?:that|this|it) (?:really )?(?:all|everything|the whole (?:thing|message))(?: of it)?(?= $)|is there (?:anything )?(?:more|else)|anything else",
      "(?:what|which|the|your|that) instructions?|(?:can|could|may) i (?:\\S+ )?(?:see|read) (?:it|this|that|all of it|everything|the (?:rest|whole))",
      "ماذا ترسلين|ماذا يرسل|ما الذي (?:يخرج|يرسل|ترسلينه)|هل ترسلين",
    ]),
    theirs("(?:they|those|the others)"),
  ],
  hear: [
    about("listen", ["wake ?words?|wake (?:\\S+ )?(?:up|on)|(?:all|the whole) (?:the )?(?:time|day)|always (?:on|listening|there)", "كلمه التنبيه|طوال الوقت"]),
    theirs("(?:they|those)"),
  ],
  twin: [
    about("see", ["(?:do|will|can|could|did) you (?:\\S+ ){0,2}?(?:read|see|look at|open) (?:all|my|the|every|any)", "(?:which|what) (?:\\S+ )?(?:mails?|emails?|messages?) (?:do|will|can|would) you (?:read|see|take|use|look)", "هل تقراين"]),
    about("paste", [
      "(?:what|which|how) (?:\\S+ ){0,3}?(?:paste|copy)|how (?:many|much)(?= $| (?:messages|mails|emails|texts|examples|of them|of those|do you need|should i|must i|do i) )",
      "(?:what|which) (?:(?:kind|sort|type)s? of )?(?:messages|texts|emails|mails)(?= $| (?:do i|should|can i|are|work) )",
      "(?:do|will|would) i need (?:an? )?(?:\\S+ )?account",
      "كم رساله|اي رسائل|ماذا الصق|كيف الصق",
    ]),
    about("twin", ["(?:sends?|answers?|reply|replies|writes?|acts?|works?) (?:\\S+ ){0,3}?(?:by itself|on its own|by yourself|on your own|for me|without me|alone|automatically)|what (?:does|will|would|can) it do(?= $)"]),
    about("trust", ["what (?:happens )?if (?:it|you|she|the twin) (?:\\S+ ){0,3}?(?:wrong|mistakes?|nonsense|stupid|embarrassing)"]),
    about("safe", ["(?:do|will|would) you (?:\\S+ )?(?:keep|store|save) (?:my|the|them|these|those|it|any)|what (?:happens|do you do|will you do) (?:with|to) (?:my|the|them|these|those|it)"]),
    theirs("(?:they|those)"),
  ],
  manner: [
    about("how", ["what(?:'s| do| does| are) (?:these|those|the|this|that) (?:\\S+ )?(?:dots?|rings?|lines?|circles?|points?)(?: (?:mean|for))?", "what(?:'s| does| do you mean by) (?:\\S+ )?(?:warm|warmer|cool|cooler|short|shorter|long|longer|brief)(?: mean)?"]),
  ],
};

/** The first that fits is the answer: doubt before everything, and what something costs before what it is. */
export const SUBJECTS: readonly Subject[] = [
  about("which", ["what (?:happens )?if i (?:\\S+ )?(?:make (?:a |any )?mistakes?|get (?:it|this|that|one) wrong|(?:pick|choose|take) the wrong)"]),
  about("candid", ["(?:when|if|that) (?:i'm|i am|i was) (?:\\S+ )?wrong|when i make a mistake", "(?:agree|disagree|argue) with me|(?:tell|telling) me the truth|be (?:honest|rude|blunt|direct|polite)(?: (?:with|to) me)?(?= $)|(?:are|will) you (?:always |ever )?(?:honest|rude|blunt|polite)", "ستوافقينني|ستقولين الحقيقه|عندما اخطئ"]),
  about(
    "trust",
    ["(?:make|makes) (?:\\S+ )?mistakes?|(?:are|is) you (?:always |ever )?(?:right|wrong)|(?:can|could|should) (?:i|we) rely on|how reliable", `trust (?:${YOU}|claude|chatgpt|openai|anthropic|ai|an? (?:ai|machine|computer|robot|program))`, "trustworthy", `(?:is|are) ${YOU} (?:legit|a scam|honest|reliable|dangerous)`, "اثق بك", "الثقه بك"],
    ["trust", "اثق"],
  ),
  about("without", [], [NOT_DOING, "(?:ماذا لو لم|ماذا اذا لم|واذا لم|وان لم)(?: \\S+)?"]),
  about("then", ["what if i (?:\\S+ )?sign(?:ed)?(?! (?:in|up|out|into) )", "what (?:\\S+ )?happens? (?:when|if|once|after|as soon as) i (?:\\S+ ){0,3}?sign(?:ed)?(?! (?:in|up|out|into) )", "what (?:does|do|will|would) (?:my signature|signing(?: (?:it|this|that))?) (?:do|mean|change)", "ماذا يحدث (?:عندما|بعد|اذا|حين)"]),
  about("sign", ["(?:how|where|why|when|what|must|should|can|do) (?:\\S+ ){1,3}?sign(?! (?:in|up|out|into) )", "signature", "اوقع", "التوقيع"]),
  about(
    "access",
    ["my (?:passwords?|login|pin)", "log in|logging in|sign in|signing in", "(?:have|get|need|want) access", "get into my", "(?:signed|logged) in", "كلمه المرور", "كلمه السر"],
    ["passwords?", "access", "login"],
  ),
  about(
    "listen",
    [
      "you (?:\\S+ ){0,3}?(?:listen|listening|hear|hearing|recording|record|eavesdrop|eavesdropping)",
      "(?:is|are) (?:this|it|that|we|i) (?:\\S+ ){0,2}?(?:recorded|recording)|recordings?",
      "my voice (?:\\S+ )?(?:stored|saved|kept|recorded|sent)|(?:store|save|keep|send) (?:\\S+ )?my voice",
      "(?:the|my|your) (?:microphone|mic)|(?:can|could|may) (?:we|i) (?:just )?(?:talk|speak)(?: to you)?(?= $)",
      "(?:are|is) (?:you|it|this|that) (?:always|still) on(?= $)",
      "تسمعين|تسمعيني|تسمعينني|تستمعين|تسجلين|الميكروفون",
    ],
    ["microphone|mic|listen|listening|record|recording|recorded"],
  ),
  about("loud", ["(?:can't|don't|couldn't|didn't|hardly|barely) (?:\\S+ )?hear (?:you|anything|a thing)", "louder", "quieter", "the volume", "your volume", "you (?:up|down)(?= $)", "speak up", "لا اسمعك"], ["volume"]),
  about("language", [
    `(?:do|can|could|will|would) (?:you|we|i) (?:\\S+ ){0,2}?(?:speak|talk|understand|write|know|continue|answer|switch) (?:\\S+ ){0,2}?(?:${TONGUES})`,
    `(?:do|can|could) (?:this|it|we) (?:\\S+ ){0,2}?in (?:${TONGUES})`,
    "(?:which|what|how many|other|another|my) languages?",
    "تتكلمين العربيه|تتحدثين العربيه|بالعربيه",
  ]),
  about("real", [
    `(?:are|is) ${YOU} (?:\\S+ ){0,3}?(?:real|human|person|people|alive|ai|robot|bot|chatbot|conscious|somebody|someone|sentient|woman|man)`,
    `(?:are you|(?:is|are) ${YOU}) (?:\\S+ )?an? (?:machine|computer|program|software)`,
    "(?:somebody|anybody|someone|anyone|person|human|people) (?:there|behind|real)",
    "real (?:person|human|woman|man)",
    "(?:do|can) you (?:\\S+ )?(?:feel(?! about)|have feelings|think for yourself)",
    "هل انت (?:\\S+ )?(?:حقيقيه|انسان|روبوت|بشر|انسانه)",
  ]),
  about("who", [
    "who are you|who're you|what are you(?= $| (?:exactly|really|anyway|called|then) )|what exactly are you",
    "who (?:is|am i|are we) (?:this|athena|that|speaking|talking to|talking with|speaking to|speaking with)|what is athena|what's athena|who's (?:this|that|athena|there|speaking)",
    "your name|(?:do you have|have you|have you got) a name|introduce yourself|about (?:you|yourself|athena)(?= $)|what (?:should|do|can) i call you",
    "من انت|ما اسمك",
  ]),
  about("claude", ["(?:who|what company|which company)(?:'s| is)? (?:makes?|made|owns|built|runs|behind) (?:claude|anthropic)"]),
  about("chatgpt", ["(?:who|what company|which company)(?:'s| is)? (?:makes?|made|owns|built|runs|behind) (?:chatgpt|openai)"]),
  about("open", [
    `who(?:'s| is| has| have)? (?:made|built|build|wrote|created|programmed|developed|designed|makes|owns|behind|runs|invented) ${YOU}`,
    `(?:are|is) ${YOU} (?:\\S+ )?(?:from|by|of|with) (?:google|microsoft|apple|amazon|meta|facebook|openai|anthropic|atlassian)`,
    "open source|source code|your code",
    "(?:which|what) company|company behind|(?:who|where) do you (?:come from|belong to|work for)|where are you from",
    "من صنعك|من طورك",
  ]),
  about("see", ["(?:what|can|could|do|does|will|how much) (?:\\S+ )?(?:you|it|this) (?:\\S+ )?(?:see|watch|read) (?:me|my|all|on|of|in|what|everything|anything)", "what (?:can|do) you see", "(?:which|what) (?:\\S+ )?(?:mails?|emails?|files?|messages?|notes?) (?:do|will|can|would) you", "my (?:screen|camera|files)"], ["screen|camera|files"]),
  theirs(COMPANY),
  about(
    "safe",
    [
      "(?:my|our|personal|private) (?:data|notes|information|conversations?|words|messages|secrets|things|stuff)",
      "(?:leaves?|leaving|left|out of|off) (?:this|my|the) (?:computer|machine|laptop|mac|pc|house|home)|(?:everything|all of it|it|this|data) (?:\\S+ )?stays? (?:here|private|on|in|with)",
      "(?:who|what)(?: else)? (?:(?:will|can|could|does|would|might|else|(?:gets?|is able|is allowed|is going) to) )*(?:sees?|reads?|gets?|hears?|knows?|has access to) (?:it|this|that|my|what|them|all|these|me|us|the|those|any|our)",
      "(?:everything|all|anything|whatever)(?: that)? i (?:say|tell|write|type)(?: \\S+){0,2}? (?:go|goes|going|sent|stored|kept|saved)|(?:send|sends|sending) (?:\\S+ )?(?:everything|all of it|it all|every word)",
      "what (?:\\S+ )?(?:goes|is going|will go|gets|leaves)(?: out)?(?= $)|(?:goes|going|go) out|who (?:\\S+ )?(?:receives?|received)",
      "(?:can|could|does|do|will|would) (?:anyone|anybody|someone|somebody|openai|anthropic|claude|chatgpt|google|microsoft|others|other people|they|hackers|people|the company) (?:\\S+ )?(?:see|read|hear|get|access|listen|know (?:it|this|that|what|about|my|me))",
      "where(?:'s)? (?:(?:does|do|is|are|will) )?(?:it|this|that|my|they|everything|all this|what i|the data)(?: \\S+)? (?:go|goes|going|stored|saved|kept|sent|land|end up|say)|where's (?:it|this|that|everything) going|where (?:it's|this is|that's) going",
      "(?:spy|spying) on|you (?:\\S+ ){0,2}?(?:share|sell|leak|upload|send|store|keep|save) (?:my|it|this|that|them|anything|something|everything|data)|what (?:exactly )?(?:do|will|would|are|did) you (?:\\S+ )?(?:send|sending|share|sharing|upload|uploading)|(?:is|gets|be) sent",
      "(?:go|goes|going|get|gets|come|sent|given|listens?) (?:back )?(?:to|into) (?:openai|anthropic|claude|chatgpt|google|microsoft|the internet|the company|(?:a|the|your|their) servers?|somebody|anybody|someone|anyone)",
      "the cloud",
      "بياناتي|هل هذا امن|الخصوصيه|من (?:يري|سيري|يقرا|سيقرا) (?:هذا|ذلك)|(?:اين|الي اين) (?:يذهب|تذهب|سيذهب)",
    ],
    ["safe|safely|secure|security|privacy|private|data|spy|spying|leak|hack|hacked|encrypted|cloud", "امن|امان"],
  ),
  about(
    "forget",
    ["what (?:do|will|would) you (?:know|remember|store|save|keep|note|have) (?:about|of|on|from) me", "(?:delete|erase|remove|forget) (?:me|it|that|this|you|everything|all|what|them)", "uninstall"],
    ["forget|delete|deleted|erase|remove|remember|uninstall", "تنسين|احذف|حذف"],
  ),
  about("download", ["(?:how much|enough) (?:space|storage|room|disk)"], ["downloads?|downloaded|downloading|install|installed|how (?:big|large)|big|size|gigabytes?|megabytes?|disk space", "تنزيل|تحميل"]),
  about(
    "long",
    [
      `how (?:long|much time) (?:does|do|will|would|is|are) (?:${YOU}|we)`,
      "how many (?:questions|steps|more|are left)|how much (?:longer|more)|are we (?:\\S+ )?(?:done|finished|there)|(?:nearly|almost) (?:done|finished|there)|still to go|how far (?:are we|along)",
      "do i (?:really )?(?:have|need) to(?! (?:pay|buy|log|install|download|trust|subscribe) )|do i (?:really )?need (?:one|it|this|that)|do we have to|must i|have to (?:do|answer|say)",
      `(?:is|are) ${YOU} (?:\\S+ )?(?:necessary|required|mandatory|needed|obligatory|optional)`,
      "can i (?:skip|leave|stop|quit)(?! \\S+ (?:later|again|afterwards|any ?time|at any time|whenever|tomorrow|one day) )",
    ],
    ["how long|minutes|take long|necessary|required|optional|long", "كم من الوقت|كم يستغرق|كم سؤال"],
  ),
  about("which", ["what (?:do|would) you (?:\\S+ )?(?:recommend|suggest|take|choose|pick|prefer)", "what would you do(?= $| (?:here|now|if you were me|instead) )|if you were me", "(?<!(?:computer|laptop|machine|mac|pc) )(?:good|smart|fast|strong) enough|any good", "what (?:happens )?if i don't (?:like|know)", "your (?:favourite|recommendation|advice|suggestion|pick)", "in my place", "(?:claude|anthropic|chatgpt|openai) or (?:claude|anthropic|chatgpt|openai)"], [
    "which|compare|recommend|recommended|suggest|difference|differences|different|better|best|favourite|popular|nicest|prettiest|most beautiful|coolest|faster|fastest|smarter|smartest|stronger|quicker|newer|what should i (?:pick|choose|take|use)|should i|should we|would you take|choose|decide|most people",
    "الفرق|تنصحين|الافضل|افضل",
  ]),
  about(
    "cost",
    [`how much (?:do|does|is|are|will|would) (?:${YOU}|claude|chatgpt|an? (?:api )?key)`, `(?:is|are) ${YOU} (?:\\S+ )?free`, "pay for (?:you|this|it)|(?:monthly|extra|hidden) (?:fees?|costs?|bill)|costs? (?:\\S+ )?extra"],
    ["costs?|price|prices|pay|paying|free|expensive|cheap|cheaper|money|charged?|charges|bill|billed|fees?|subscription|credit card|how much", "كم سعر|كم يكلف|تكلفه|التكلفه|مجاني|مجانا|يكلف|السعر"],
  ),
  about("offline", ["without (?:the |an )?(?:internet|connection|wifi|network)|internet connection"], ["offline|online|internet|wifi|connection|network|local|locally", "انترنت|الانترنت"]),
  about(
    "change",
    [
      "(?:can|could|may) i (?:\\S+ ){0,2}?(?:change|undo|switch|correct|redo|edit) (?:it|this|that|them|my|these|everything|anything|any of (?:it|this))",
      "(?:can|could|may) i (?:\\S+ ){0,2}?(?:stop|cancel|end|revoke|withdraw|pause) (?:it|this|that|you|all of it|everything) (?:later|again|afterwards|any ?time|at any time|whenever|one day|some day|tomorrow)",
      "(?:can|could|may) i (?:\\S+ ){0,2}?(?:(?:turn|switch|shut) (?:(?:it|this|that|you|her|everything|all of it) off|off (?:it|this|that|you|everything))|(?:mute|silence) (?:you|it|her|this|that))",
      `(?:is|are) ${YOU} (?:final|permanent|forever|for good|binding)`,
      "change my mind|(?:am|are) (?:i|we) stuck with",
      "(?:change|edit|correct) (?:the|my) (?:text|words|wording|message|letter|answers?)",
    ],
    ["change|changed|undo|undone|switch|final|permanent|forever", "اغير|تغيير|التغيير"],
  ),
  about("twin", ["(?:a|the|my|this|your) twins?|(?:write|writes|sound|sounds) (?:like|as) me|in my name"], ["twins?", "التوام|توام|توامي"]),
  about("key", ["(?:an?|the|my|this|that) (?:api )?key|api key"], ["keys?|api", "المفتاح|مفتاح"]),
  about("claude", [], ["claude|anthropic", "كلود"]),
  about("chatgpt", [], ["chatgpt|openai|gpt|codex"]),
  about("what", [
    "what (?:can|do|will|could|would|else can) you (?:do|help|offer|help me with)|what are you (?:for|good at|good for|able to do)|what can you help",
    `how do(?:es)? (?:${YOU}) work`,
    "what is this|what's this|what is all this|what's all this|what happens (?:now|next|then|after)(?! i )|what's next|what comes next|what now",
    "(?:do|should|would) i need you(?: for)?|what's the point|what do i do(?: here| now)?",
    "ماذا يمكنك|ماذا تستطيعين|ماذا تفعلين|ما هذا|كيف يعمل",
  ]),
  about("how", [], ["how (?:do|can|should) i (?:do|use|start|begin|work)(?: (?:it|this|that|here|with (?:it|this|that)))*"]),
];
