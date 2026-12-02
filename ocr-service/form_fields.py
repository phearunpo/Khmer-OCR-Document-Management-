"""Read labeled values from a single administrative request form."""
import re
import unicodedata

from document_analysis import box, visual_lines

LABELS = {
    "full_name_kh": ("គោត្តនាមនិងនាម", "នាមត្រកូលនិងនាមខ្លួន", "ឈ្មោះពេញ", "ឈ្មោះ", "Full name", "Name"),
    "dob": ("ថ្ងៃខែឆ្នាំកំណើត", "ថ្ងៃខែឆ្នាំកំនើត", "កាលបរិច្ឆេទកំណើត", "Date of birth", "DOB"),
    "address": ("អាសយដ្ឋានបច្ចុប្បន្ន", "អាសយដ្ឋាន", "ទីលំនៅ", "Residential address", "Address"),
}


def label_pattern(label):
    if label.isascii():
        return r"\s+".join(label.split())
    return r"\s*".join(map(re.escape, label))


ANCHORS = re.compile("|".join("(?P<" + key + ">" + "|".join(map(label_pattern, labels)) + ")"
                               for key, labels in LABELS.items()), re.IGNORECASE)
SEPARATOR = re.compile(r"^(?:\s*[:៖ៈ：]\s*|\s+|$)")


def read_form_page(words, number, width, height):
    lines = []
    matches = []
    for line in visual_lines(words):
        text = unicodedata.normalize("NFC", " ".join(w["text"] for w in line).replace("\u200b", "")).strip()
        lines.append(text)
        label = ANCHORS.match(text)
        if not label:
            continue
        tail = text[label.end():]
        separator = SEPARATOR.match(tail)
        if not separator:
            continue
        value = tail[separator.end():].strip()
        bounds = box(line)
        scores = [word["confidence"] for word in line if word.get("confidence") is not None]
        matches.append((label.lastgroup, {
            "value": value, "recognized_value": value, "confirmed": False,
            "confidence": round(sum(scores) / len(scores), 1) if scores else None,
            "page": number,
            "bbox": [round(max(0, min(1, v / scale)), 6) for v, scale in
                     zip(bounds, (width, height, width, height))],
        }))
    return "\n".join(lines), matches


def form_analysis(matches, page_count):
    fields = {}
    for key in LABELS:
        candidates = [field for name, field in matches if name == key]
        fields[key] = candidates[0] if len(candidates) == 1 else {
            "value": "", "recognized_value": "", "confirmed": False,
            "confidence": None, "page": None, "bbox": None,
        }
    return {"version": 1, "page_count": page_count, "doc_type": "admin_request_form", "fields": fields}
