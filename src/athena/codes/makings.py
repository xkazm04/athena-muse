"""The words of an Athena being made (`athena.makings`, `athena.recipes`; ADR 0192): what she asks and what
she says by rule, what an answer is called, and what does not go now. What she says of herself is in the first
person; a refusal and a trouble name her, since the window says them. Whoever is being made may be a he, a she
or a tree: no sentence here has a pronoun for them (`tests/test_makings_said.py`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "makings.name": "Your Athena",
    # What she asks, and what each answer is called. The names are those of contracts/athenas.py.
    "makings.ask.who": (
        "Who shall I make for you out of sparks? A woman, a wolf, an old man, a tree with a face: say it in "
        "a few words."
    ),
    "makings.ask.colour": "Which colour shall the glow have?",
    "makings.ask.colour.ember": "Ember",
    "makings.ask.colour.gold": "Gold",
    "makings.ask.colour.rose": "Rose",
    "makings.ask.colour.red": "Red",
    "makings.ask.colour.violet": "Violet",
    "makings.ask.colour.blue": "Blue",
    "makings.ask.colour.cyan": "Ice blue",
    "makings.ask.colour.green": "Green",
    "makings.ask.colour.silver": "Silver",
    "makings.ask.colour.white": "White",
    "makings.ask.eyes": "What are the eyes like?",
    "makings.ask.eyes.iris": "Open",
    "makings.ask.eyes.iris.says": "They look at you.",
    "makings.ask.eyes.glow": "Open, only light",
    "makings.ask.eyes.glow.says": "Soft light, without an iris.",
    "makings.ask.eyes.slit": "Nearly shut",
    "makings.ask.eyes.slit.says": "Two thin lines of light.",
    "makings.ask.eyes.lids": "Closed",
    "makings.ask.eyes.lids.says": "As in calm thought.",
    "makings.ask.face": "How much of the face is seen?",
    "makings.ask.face.plane": "A little",
    "makings.ask.face.plane.says": "Brows, nose, lips and cheeks.",
    "makings.ask.face.lines": "Almost nothing",
    "makings.ask.face.lines.says": "Only brows, nose and lips.",
    "makings.ask.face.matter": "All of it",
    "makings.ask.face.matter.says": "The whole face is made of sparks.",
    "makings.ask.crop": "How much is in the picture?",
    "makings.ask.crop.face": "Only the head",
    "makings.ask.crop.bust": "Head and shoulders",
    "makings.ask.crop.half": "Down to the waist",
    "makings.ask.pose": "How is the head held?",
    "makings.ask.pose.front": "Straight",
    "makings.ask.pose.turned_left": "Turned to the left",
    "makings.ask.pose.turned_right": "Turned to the right",
    "makings.ask.pose.looking_down": "Bowed",
    "makings.ask.pose.looking_up": "Lifted",
    "makings.ask.heart": "Shall a small warm light glow inside?",
    "makings.ask.heart.throat": "In the throat",
    "makings.ask.heart.chest": "In the chest",
    "makings.ask.heart.none": "No",
    "makings.ask.any": "You decide",
    "makings.ask.any.says": "Every picture shows something else.",
    "makings.ask.draw": "I can begin. Shall I draw?",
    "makings.ask.draw.usd": "I can begin. A round costs at most {usd}. Shall I draw?",
    "makings.ask.draw.none": (
        "I cannot draw here now. Copy the words into a drawing program and bring me the picture."
    ),
    "makings.ask.round": (
        "Which one is it? Keep one, or point at the closest and say what should be different."
    ),
    "makings.ask.round.usd": (
        "Which one is it? Keep one, or point at the closest and say what should be different. "
        "Keeping one draws one more picture, for at most {usd}."
    ),
    "makings.ask.alive": "I have both pictures. Now your Athena comes alive.",
    "makings.ask.alive.drawing": (
        "I draw this picture once more, with the mouth open and the eyes closed, or open if they are closed "
        "now. It shows me where they are."
    ),
    "makings.ask.alive.bring": (
        "I need a second picture: the same one with the mouth open and the eyes closed, or open if they "
        "are closed now. Bring it to me. The words for a drawing program are ready."
    ),
    "makings.ask.alive.again": "The second picture is still missing. I can try again, or you bring it.",
    "makings.ask.alive.again.usd": (
        "The second picture is still missing. I can try again, for at most {usd}, or you bring it."
    ),
    "makings.ask.day": "Shall there be a form for the daylight too?",
    "makings.ask.name": "Which name do you choose?",
    # The same, told at Home of a making that waits on the person.
    "makings.waits.draw": "No picture came. Shall I try again?",
    "makings.waits.round": "The pictures are there. Which one is it?",
    "makings.waits.lids": "The second picture is still missing. Shall we go on?",
    "makings.waits.alive": "Your Athena can come alive now. Shall we go on?",
    # What she says by rule.
    "makings.says.like": "I begin with how the other one was made. You can change any of it.",
    "makings.says.no_person": (
        "I draw nobody who is real or known from somewhere. Tell me about somebody of your own."
    ),
    "makings.says.not_sexual": (
        "I draw nobody in a sexual way. Everything else stays, and we can go on with that."
    ),
    "makings.says.only_sparks": "I draw with sparks and nothing else, so I go on with those.",
    "makings.says.gives_way.heart": "A head alone has no chest, so I leave out the light there.",
    "makings.says.gives_way.crop": "A light in the chest needs a chest, so I show more than the head.",
    "makings.says.leaves": (
        "This picture is yours and has stayed on this computer. To draw from it, I have to send it to "
        "{who}. Ask me once more if I may."
    ),
    "makings.says.bright": (
        "None of these can come alive: they are too bright. Next time I leave more black in the picture."
    ),
    "makings.says.edge": "None of these can come alive: they run over the edge. Next time I draw smaller.",
    "makings.says.surface": (
        "None of these can come alive: each is one lit surface. Next time I draw every spark on its own."
    ),
    "makings.says.sparse": (
        "None of these can come alive: there are too few sparks. Next time I draw many more."
    ),
    "makings.says.face": (
        "None of these can come alive: I do not find the eyes and the mouth. Next time I draw them clearer."
    ),
    "makings.says.unfit": "This picture cannot come alive after all. Let us take another one.",
    "makings.says.lids_unfit": (
        "With this second picture I do not find the eyes and the mouth. We need another one."
    ),
    # What does not go.
    "makings.none": "No Athena is being made here.",
    "makings.doing": "nothing in it changes any more",  # after "This project is closed, so"
    "makings.words": "Say it in at most {most} characters.",
    "makings.busy.talk": "Athena is still reading what you said before.",
    "makings.busy.pictures": "Athena is still drawing. Wait a little, or press stop first.",
    "makings.option_gone": "That is not one of the answers.",
    "makings.like_gone": "How that Athena was made is not known, so none can begin the same way.",
    "makings.nothing_back": "There is nothing to take back.",
    "makings.full": (
        "This Athena has had the one picture you allow. The limit is in Settings.",
        "This Athena has had the {n} pictures you allow. The limit is in Settings.",
    ),
    "makings.picture.gone": "That picture does not belong to this Athena.",
    "makings.picture.unfit": "This picture cannot come alive, so it cannot be kept.",
    "makings.picture.unread": "Bring a picture as a JPEG, a PNG or a WebP.",
    "makings.picture.big": "A picture may have at most {most} MB.",
    "makings.picture.same": "This is the first picture again. In the second one the mouth is open.",
    "makings.picture.first": "Keep a picture first.",
    "makings.lids_first": (
        "Nothing comes alive without the second picture: the same one with the mouth open and the eyes "
        "closed, or open if they are closed in the first."
    ),
    "makings.alive_first": "Your Athena has to come alive first.",
    "makings.nameless": "Give a name of at most {most} characters.",
    # What did not work, or did not finish.
    "makings.trouble.unread": "Athena did not understand this. Say it another way.",
    "makings.trouble.unchecked": (
        "Athena could not check the words before drawing, so nothing was drawn. Ask again."
    ),
    "makings.trouble.closed.talk": "The app closed before Athena had answered. Say it again.",
    "makings.trouble.closed.pictures": (
        "The app closed while Athena was drawing. What was there is still here. Ask again for more."
    ),
    "makings.trouble.closed.lids": (
        "The app closed before the second picture was there. Keep the picture once more."
    ),
    "makings.overtaken": "Your next step made this unnecessary.",
    # A recipe that is not followed.
    "makings.recipe.gone": "There is no such recipe here.",
    "makings.recipe.unread": "This recipe cannot be read.",
    "makings.recipe.unknown": "This recipe says something this Athena does not know.",
    "makings.recipe.newer": "A newer Athena made this recipe. Update the app and try again.",
    "makings.recipe.kind": "This recipe is for something Athena does not make.",
    "makings.recipe.design": "Recipes for a project's own page do not exist yet.",
    "makings.recipe.step": "The steps of this recipe do not fit together.",
    "makings.recipe.ask": "This recipe asks something Athena does not know how to ask.",
    # What an erase or a close says it holds.
    "retention.what.making": "Athena being made, with what was decided",
    "retention.what.making_steps": "steps of that making",
}
