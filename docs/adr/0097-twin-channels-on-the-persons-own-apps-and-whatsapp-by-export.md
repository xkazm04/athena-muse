# 0097 - Outlook and Slack on the person's own apps, and WhatsApp learned from an exported chat

Status: accepted
Date: 2026-12-21

## Context

The first-run setup tunes a twin per channel: chat (Slack or WhatsApp) and email (Outlook or Gmail).
A twin speaks on Gmail and Notion today, on the person's own Google client and their own Notion key
(ADR 0008), under one send rule (ADR 0009) and send safety (ADR 0035, ADR 0056). ADR 0084 named
`slack`, `whatsapp` and `outlook` and left their connector routes at 501. A tool given away as source
cannot keep a client secret, and Athena's daemon listens on loopback only: no public address can
receive a provider's callback or webhook. The council's plan forbids failover and any automatic resend
on an unknown outcome.

## Decision

1. **Outlook: Microsoft Graph on the person's own app registration.** The person registers a public
   client (mobile and desktop) once, with the redirect `http://localhost/callback`; Microsoft ignores
   the port for a loopback redirect, so the daemon's one-shot listener matches. The client id is all
   Athena asks for: no secret is sent, not even an empty one, and the scopes ride with the code and
   every renewal (`token_scope`). Delegated scopes are `offline_access User.Read Mail.Read Mail.Send`,
   never `Mail.ReadWrite`: Athena cannot delete, move or draft in the mailbox. The account is named by
   its address (`mail`, else `userPrincipalName`) and its switches are keyed by Graph's user id. A
   conversation is Graph's `conversationId`; a message keeps its Graph id and its `internetMessageId`.
   A reply goes through Graph's own `/reply` (it keeps the conversation and its reply headers) and a
   first message through `/sendMail` (kept in Sent Items). Each carries the twin's idempotency key as
   a named property of Athena's own; Sent Items is filtered on it before any retry. Graph answers a
   send with 202 and no id, so a first message's conversation is learned from Sent Items afterwards.
2. **Slack: the person's own Slack app and its user token, pasted.** Slack only signs in on HTTPS
   redirect addresses, which a computer at home cannot offer, so the person installs their own app
   from Slack's page with user scopes (`search:read`, the four `*:history`, `im:read`, `mpim:read`,
   `im:write`, `users:read`, `users:read.email`, `chat:write`) and pastes the user token the way a
   Notion key is pasted. The account is `user (team)`, keyed by the member id. Slack answers 200 to a
   refusal; a spec's `envelope` reads `{"ok": false, "error": ...}`, and an error naming the
   credential is a broken verdict as a 401 would be. A conversation is its id, or its id and a
   thread's time. A send posts as the person into that conversation or thread, with the key as message
   metadata; it is found again by that key or, because Slack does not promise metadata on a user
   token's message, by its author and its exact words since the try. A refusal (`ok: false`) is known
   not sent; a 429 is never retried; a 5xx or no answer is an outcome nobody heard.
3. **WhatsApp: learned from an exported chat; the person sends its drafts.** There is no official
   door for a personal account. The WhatsApp Business Platform (Cloud API) is not built: incoming
   messages reach a business only as webhooks to a public HTTPS server, which the loopback daemon is
   not; outside the 24 hours after the other side's last message only templates Meta approved may be
   sent; and a business number is not the person's own, so a twin would write from a number their
   contacts do not know. Unofficial clients that drive WhatsApp Web or its protocol break WhatsApp's
   terms and put the person's number at risk: never. So the person exports a chat on their phone and
   drops it in (`POST /twins/{id}/import`); the twin learns the voice from their own messages in it,
   drafts the next message in that chat, and every draft waits as a card (`by_hand`) that the person
   copies and sends themselves. Nothing leaves the computer. The connector routes for `whatsapp` keep
   answering 501 and say this in words.
4. **One send rule and send safety in every channel.** Outlook and Slack missions run through the same
   runner, `decide()`, signed limit, rules, claims, the check again at send time, the record before
   dispatch and the reconcile of an unknown outcome as Gmail's. A new channel opens at Assist; sending
   alone needs Auto signed with its limit (ADR 0036), and first messages stay with the person unless a
   split says otherwise. One account per service per daemon stays.
5. **Simulated stays labelled.** No fake runs in the app: Graph, Slack and the exported chats are faked
   in the tests only. The run on the owner's real accounts waits for the owner.

## Consequences

- `GET /connectors` lists Gmail, Notion, Outlook and Slack. Slack's chore preset becomes reachable once
  Slack is connected.
- The spec grows `redirect_host`, `token_scope`, `identity_also`, `context_field` and `envelope`; the
  vault omits an empty client secret on every token request.
- Unverified until the owner's run: that a reply sent through `/reply` and a `/sendMail` message keep
  the named property on their Sent Items copy, that Microsoft's page accepts the port-less loopback
  redirect for a personal account, that Slack keeps metadata on a user token's message (the reconcile
  does not rely on it), and that an export's date format reads in the owner's locale.
- A Slack rule on who it may write to alone is not offered: a Slack mission's recipient is the
  conversation the person picked. Topics and `ask` hold on Slack as on Gmail.
- WhatsApp missions answer an imported chat as it was when it was dropped in; the person drops in a
  fresh export to go on.
