from __future__ import annotations

from werkzeug.datastructures import MultiDict

from web.views import BadParameter


def integer(args: MultiDict, name: str, default: int, low: int, high: int) -> int:
    try:
        value = int(args.get(name, default))
    except ValueError:
        raise BadParameter(f"{name} must be a whole number") from None
    if not low <= value <= high:
        raise BadParameter(f"{name} must lie between {low} and {high}")
    return value
