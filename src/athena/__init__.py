"""Athena on Muse - the local daemon."""

from athena import late as _late

for _name in _late.LATE:
    _late.hold(_name)
