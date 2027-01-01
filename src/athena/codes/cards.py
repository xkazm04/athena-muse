"""The words of a signature card: its title as filed, and the name of the action it signs."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # Who asks, around a card an outside agent's call files (gate.ASKER).
    "cards.asks": "{asker} asks: {label}",
    # Her own cards, from a turn (turn.py).
    "cards.brief": "Change this project's brief to: {brief}",
    # A signature refused because what it would write over changed since the card showed it.
    "cards.brief.moved": (
        "The brief changed after this card was made, so nothing was written. The card now shows the brief "
        "as it is now beside the new one. Sign again to replace it."
    ),
    "cards.record.moved": (
        "This record changed after the card was made, so nothing was kept. The card now shows what is kept "
        "now beside what it would change. Sign again to make the change."
    ),
    # A sentence to a project's own page from a turn that read outside words (records/actions.py).
    "cards.tell": 'Tell the page "{words}"? It came from a turn that read {read}.',
    "cards.tell.unseen": 'Tell the page "{words}"? It came from {read}, and Athena cannot see what it read.',
    # A schedule a turn that read outside words asked for (standing/tools.py).
    "cards.schedule": (
        'Add the schedule "{name}": read {url} {when} and keep "{ask}"? It came from a turn that read {read}.'
    ),
    "cards.schedule.unseen": (
        'Add the schedule "{name}": read {url} {when} and keep "{ask}"? It came from {read}, and '
        "Athena cannot see what it read."
    ),
    # The same where the project does not trust the site yet: the one signature does both.
    "cards.schedule.site": (
        'Add the schedule "{name}" and let Athena open and read {site} in this project: read {url} {when} '
        'and keep "{ask}"? It came from a turn that read {read}.'
    ),
    "cards.schedule.site.unseen": (
        'Add the schedule "{name}" and let Athena open and read {site} in this project: read {url} {when} '
        'and keep "{ask}"? It came from {read}, and Athena cannot see what it read.'
    ),
    # A schedule on a site the project does not trust yet (standing/trust.py).
    "cards.site.trust": (
        'Let Athena open and read {site} in this project, so the schedule "{name}" can run? Clicking, '
        "filling in and sending there still wait for your signature."
    ),
    # A twin for this project (twins/propose.py): signed, it is there and still to be set up.
    "cards.twin.add": "Add a twin that writes to people as you in this project: {why}",
    # The same from a turn that read outside words.
    "cards.twin.add.read": (
        'Add a twin that writes to people as you in this project: "{why}"? It came from a turn that read '
        "{read}."
    ),
    "cards.twin.added": (
        "Your twin is in this project. It writes to nobody until you have set it up together."
    ),
    "cards.twin.there": "This project has a twin already, so nothing was added.",
    "cards.forget": "Forget: {line}",
    # An app's action and an outside agent's limits, as the person reads them: what the app says it does,
    # not its tool's name. The name stands in the card's English, for the logs and for her, and among what
    # is signed.
    "cards.app.act": "Use {app}: “{what}”",
    "cards.app.act.bare": "Use {app}",
    "cards.agent.grant": (
        "Let {agent} use {apps} once in the next {span}, without asking you",
        "Let {agent} use {apps} up to {n} times in the next {span}, without asking you",
    ),
    # A grant for an outside agent that nobody can use any more (agents/store.py, ADR NEXT-O).
    "cards.agent.left": "That agent is no longer connected, so nothing was allowed.",
    "cards.agent.revoked": "That agent's access was ended, so nothing was allowed.",
    # What stands in its place once signed, and what signing it comes to (turn.py, ADR NEXT-O).
    "cards.forget.filed": "Asked to forget a kept memory",
    "cards.forget.signed": "Forget a kept memory",
    "cards.forget.done": "Forgotten. You can restore it for a day, on Athena's page.",
    "cards.forget.already": "It was already gone.",
    "cards.forget.changed": (
        "This memory changed after the card was made, so it was not forgotten. Decline it and ask again."
    ),
    "cards.forget.old": (
        "This card was made before Athena kept the whole memory on it. Decline it and ask again."
    ),
    "cards.replaced": 'Replace a kept fact with "{new}"',
    # The same where the fact would hold always (ADR 0137), in the place of another or on its own.
    "cards.always": (
        'Keep to this in every conversation it reaches? "{new}" It came from a turn that read {read}.'
    ),
    "cards.always.unseen": (
        'Keep to this in every conversation it reaches? "{new}" It came from {read}, and Athena cannot see '
        "what it read."
    ),
    "cards.replace.always.read": (
        'Replace "{old}" with "{new}", and keep to it in every conversation it reaches? It came from a turn '
        "that read {read}."
    ),
    "cards.replace.always.unseen": (
        'Replace "{old}" with "{new}", and keep to it in every conversation it reaches? It came from {read}, '
        "and Athena cannot see what it read."
    ),
    # What always holds, and taking back what she kept (memory.py, ADR 0137).
    "memory.always.full": (
        "There is no room for it among what always holds here ({of} characters), so it stays a plain fact. "
        "Take the pin off another one first."
    ),
    "memory.undo.changed": (
        "This changed since she kept it, so nothing was taken back. You can change it on Athena's page."
    ),
    # A card or a line that quoted a memory now gone for good (memory_scrub.py).
    "cards.memory.gone": "About a memory that is gone",
    # A signed app action that did not go through (apps/tools.py); `said` is the app's own words.
    "cards.app.unreached": "{where} was not reached, so nothing ran. {why}",
    "cards.app.unanswered": (
        "No answer came back from {where}, so it may have happened. Check there before you sign it again."
    ),
    "cards.app.error": (
        "{where} answered with an error, so it did not go through as you signed it. It may have acted in "
        "part. Its own words: “{said}”"
    ),
    "cards.app.error.silent": (
        "{where} answered with an error, so it did not go through as you signed it. It may have acted in "
        "part."
    ),
    # A fact that takes the place of another (turn.py): signed, the old one goes to the trash.
    "cards.replace": 'Replace "{old}" with "{new}"?',
    "cards.replace.read": 'Replace "{old}" with "{new}"? It came from a turn that read {read}.',
    "cards.replace.unseen": (
        'Replace "{old}" with "{new}"? It came from {read}, and Athena cannot see what it read.'
    ),
    "cards.app.site": "Add {origin} to this project",
    "cards.app.tools": "Add the app answering at {address} to this project",
    "cards.app.command": "Let this project start a tool with the command: {command}",
    # Her browser (browser/actions.py): the element a hand acts on, then the act.
    "cards.element.named": '"{expect}"',
    "cards.element.any": "an element",
    "cards.page.open": "Open {url} in her browser ({site} is not one of this project's sites)",
    "cards.page.click": "Click {element} on {site}",
    "cards.page.fill": 'Type into {element} on {site}: "{value}"',
    "cards.page.select": 'Choose "{value}" in {element} on {site}',
    "cards.page.submit": "Send the form at {element} on {site}",
    "cards.page.download": "Download from {element} on {site} into this project's files",
    "cards.page.upload": "Upload {name} ({size} bytes) into {element} on {site}",
    "cards.page.handoff": "Hand you her browser on {site}: {say}",
    "cards.page.read": "Let her read the page on {site}",
    "cards.page.find": "Let her find the page on {site}",
    "cards.page.wait": "Let her wait the page on {site}",
    "cards.page.scroll": "Let her scroll the page on {site}",
    "cards.page.look": "Let her look at the page on {site}",
    "cards.page.off": "{label} ({site} is not one of this project's sites)",
    # A twin's sends and notes (twins/missions.py, twins/inbox.py, twins/web.py).
    "cards.twin.send.reply": "Send a reply to {who} as you",
    "cards.twin.send.first": "Send a first message to {who} as you",
    "cards.twin.copy.reply": "Copy a reply to {who} and send it yourself in WhatsApp",
    "cards.twin.copy.first": "Copy a first message to {who} and send it yourself in WhatsApp",
    "cards.twin.resend": "Send again to {who}? Its first try may have gone",
    "cards.twin.file": "File the outcome to {where}",
    "cards.twin.taken": "Mark a line taken on {where}",
    "cards.twin.web.mail": "Send to {who} by mail",
    "cards.twin.web.comment": "Comment on {who}",
    "cards.twin.web.bio": "Message {who} through their bio link",
    # The action a card signs, as the sheet names it: rulebook.SIGNED's own words, and the cards filed
    # outside its catalog (a fact or a setting from a tainted turn, a page off the project's sites, a
    # record, a schedule).
    "action.propose_brief": "Changing the project's brief",
    "action.add_app": "Adding an app to the project",
    "action.twin_add": "Adding a twin to the project",
    "action.forget": "Forgetting something she was told",
    "action.run_merge": "Putting a finished piece into your project",
    "action.schedule_fetch": "Setting a schedule that reads a page",
    "action.goal_done": "Marking a goal of the roadmap done",
    "action.hand_over": "Handing a task to a project",
    "action.site_trust": "Trusting the site a schedule reads",
    "action.source_read": "Letting her read a source in a project",
    "action.twin_send": "A twin's message (Gmail, Outlook, Slack) its channel does not let go alone",
    "action.twin_note": "A twin's Notion note its channel does not let go alone",
    "action.page_click": "Clicking on a page in her browser",
    "action.page_fill": "Filling in a field on a page",
    "action.page_select": "Choosing an option on a page",
    "action.page_submit": "Submitting a form on a page",
    "action.page_upload": "Uploading a file to a page",
    "action.page_download": "Downloading a file from a page",
    "action.wheel_handoff": "Handing her browser to you",
    "action.setup_act": "A step that changes a machine while devices are set up",
    "action.twin_send_web": "A twin's message on a web channel (mail, a bio link, a comment)",
    "action.app_act": "An app's tool that may change something",
    "action.agent_grant": "Limits for an outside agent's calls without asking",
    "action.people_admit": "Letting a person into a project you share",
    "action.link_grant": "Letting an app on this computer reach Athena",
    "action.project_start": "Starting a project a connected app asked for",
    "action.remember": "Keeping a fact that waits for your signature",
    "action.page_open": "Opening a page that is not one of this project's sites",
    "action.page_tell": "Telling the project's page something",
    "action.record_put": "Keeping a record in this project",
    "action.usage_set": "Changing one of your settings",
}
