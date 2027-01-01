"""The wire contract between the daemon and the desktop.

Every identifier that crosses the loopback lives here. The desktop reads the same contract as
`apps/desktop/src/lib/contract.ts`, which `scripts/contract_ts.py` writes from this side, comments
included (ADR 0100): change it here, then run the script. JSON keys are snake_case. Absent values: the
key is omitted (never null); core is the empty string `""`; `cost_usd` omitted means unpriced.

Vocabulary: the person's word is Project, the wire's is space (`spc_` ids); `proj_` stays free.
"""

from athena.contracts.athenas import *
from athena.contracts.base import *
from athena.contracts.both import *
from athena.contracts.buildup import *
from athena.contracts.character import *
from athena.contracts.consult import *
from athena.contracts.conversation import *
from athena.contracts.engines import *
from athena.contracts.events import *
from athena.contracts.fill import *
from athena.contracts.front import *
from athena.contracts.home import *
from athena.contracts.keys import *
from athena.contracts.lab import *
from athena.contracts.makings import *
from athena.contracts.many import *
from athena.contracts.own import *
from athena.contracts.pages import *
from athena.contracts.partner import *
from athena.contracts.portfolio import *
from athena.contracts.projects import *
from athena.contracts.reach import *
from athena.contracts.records import *
from athena.contracts.renewal import *
from athena.contracts.replay import *
from athena.contracts.routes import *
from athena.contracts.routines import *
from athena.contracts.settings import *
from athena.contracts.sketch import *
from athena.contracts.stream import *
from athena.contracts.swarms import *
from athena.contracts.tidy import *
from athena.contracts.trial import *
from athena.contracts.trust import *
from athena.contracts.twins import *
