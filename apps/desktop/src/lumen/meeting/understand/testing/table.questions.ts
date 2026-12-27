// What a careful person asks before they say yes, at the places where it matters most: where her mind is chosen, at the
// paper with her first message, and where she asks for their own messages. Collected on 27 Dec 2026 by asking what they
// would want to know there. Every one of these has an answer of hers that is true (talk/answers.ts). The notation is
// explained in asked.ts.

import type { Table } from "./asked";

export const ASKED: Table = {
  ears: `
    ask without: What if I don't? | and if I don't want to?
    ask listen: Are you always on? | Is anyone else listening?
    ask who: Do you have a name?
  `,
  wish: `
    ask without: What if I don't? | What if I don't want to?
    ask why: What do you need from me?
    ask theirs: Will Claude keep it? | Does OpenAI sell my data?
    ask which: What if I make a mistake? | What if I get it wrong?
  `,
  engine: `
    no: What if I don't have any of them? | I have none of them
    ask which: What would you do? | Can I try it first? | Is the local one good enough? | What if I don't know? | What if I don't like it? | Can I use both? | How do I choose?
    ask local: Which one is the safest? | Which one is the most private? | What is a local model? | What does local mean? | Can I use Llama?
    ask server: What is Ollama? | What is a model server?
    ask others: Can I use Gemini? | What about Grok? | I use Gemini. | I'd rather use Copilot
    ask without: What if I don't? | What if I don't choose one? | What happens if I skip this?
    ask cost: Do I need an account? | What is a plan? | What plan? | Does it cost extra?
    ask theirs: What do they do with my data? | Do they train on it? | Do they keep my words?
    ask access: What does signed in mean?
    ask claude: Who makes Claude? | What company makes Claude?
    ask why: Can't you do it without? | I don't know what that is
    ask safe: Is my data safe with them?
    ask download: How big is the local model?
  `,
  paper: `
    ask safe: Who gets to see this? | Who can see this? | Where is this going? | Does everything I say go there? | Is this safe? | What happens with my data?
    ask theirs: Do they keep it? | Will Anthropic keep it? | Do they train on this? | What do they do with it? | What will they do with my data?
    ask sent: What goes with it? | What is the instruction? | What do you send? | Are you sending my name? | Do you send my password? | What does it say? | Is that all? | Is there anything else? | Can I read all of it?
    ask then: What happens when I sign? | What happens after I sign? | What if I sign? What happens then?
    ask once: What does "from then on" mean? | Will you ask me every time? | Do I have to sign every time? | Is this only one message? | Will you do this again?
    ask without: Do I have to sign it? | What if I don't sign? | What happens if I don't? | What happens if I say no? | Is this necessary?
    ask sign: How do I sign? | Where do I sign?
    ask why: Why do I have to sign? | Why should I sign this? | What am I signing?
    ask binding: Is this a contract? | Is this legally binding? | Am I committing to anything? | What am I agreeing to?
    ask est: What does est. mean? | What is est?
    ask cost: What does "inside your plan" mean? | Will I be charged? | Do I have to pay for this?
    ask change: Can I stop it later? | Can I turn it off? | Can I change it later? | Can I undo this?
    back: Can I use something else? | Can I use another one?
  `,
  hear: `
    ask listen: Do you listen all the time? | Is there a wake word? | Do you wake up by yourself?
    ask theirs: What is OpenAI doing with my voice?
    ask change: Can I mute you? | Can I turn it off?
  `,
  manner: `
    ask how: How do I do this? | What do these dots mean? | What does warm mean?
    ask candid: Will you be rude? | Will you always agree with me? | Will you tell me when I'm wrong?
  `,
  twin: `
    ask see: Do you read all my mail? | Which mails do you read?
    ask twin: What does it do? | Does it send things by itself? | Will it answer people for me?
    ask paste: How many messages do you need? | What kind of messages? | How do I paste them? | What do I paste? | Do I need an account?
    ask trust: What if it writes something wrong?
    ask safe: Do you keep my messages? | What happens with my messages? | Who sees the messages?
    ask: Will people know?
  `,
};
