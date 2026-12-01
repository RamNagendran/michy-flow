"""Vehicle numbers on a GST bill or e-way bill: "Vehicle No. : TN18CZ7996".

Only numbers next to a vehicle label are taken, so a stray code that looks like one is not.
"""

import re

_LABEL = re.compile(
    r"\b(?:motor\s+)?(?:vehicle|veh|lorry|truck)\s*\.?\s*(?:no|number|num|reg(?:istration)?\s*no)\b\.?",
    re.I,
)
# State, RTO number, series letters, four digits; OCR may space or hyphen them apart.
_PLATE = re.compile(r"\b([A-Z]{2})[\s\-.]?(\d{1,2})[\s\-.]?([A-Z]{0,3})[\s\-.]?(\d{4})\b")


def _plates(text: str) -> list[str]:
    return ["".join(m.groups()) for m in _PLATE.finditer(text.upper())]


def vehicle_numbers(lines: list[str]) -> list[str]:
    """Every vehicle number after a vehicle label, on its line or the next, in order."""
    found: list[str] = []
    for i, line in enumerate(lines):
        label = _LABEL.search(line)
        if not label:
            continue
        plates = _plates(line[label.end() :])
        if not plates and i + 1 < len(lines):
            plates = _plates(lines[i + 1])[:1]
        for plate in plates:
            if plate not in found:
                found.append(plate)
    return found
