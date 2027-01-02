"""Read labeled values from a single administrative request form."""
from datetime import date
import re
import unicodedata

from document_analysis import box, visual_lines

LABELS = {
    "full_name_kh": ("គោត្តនាមនិងនាម", "នាមនិងគោត្តនាម", "គោត្តនាម-នាម", "នាមត្រកូលនិងនាមខ្លួន", "ឈ្មោះអ្នកដាក់ពាក្យ", "ឈ្មោះសាមីខ្លួន", "ឈ្មោះពេញ", "ឈ្មោះ", "Applicant name", "Full name", "Name"),
    "sex": ("ភេទ/Gender", "ភេទ", "Gender", "Sex"),
    "dob": ("ថ្ងៃខែឆ្នាំកំណើត", "ថ្ងៃខែឆ្នាំកំនើត", "កាលបរិច្ឆេទកំណើត", "កើតថ្ងៃទី", "ថ្ងៃកំណើត", "Date of birth", "Birth date", "DOB"),
    "id_number": ("លេខអត្តសញ្ញាណប័ណ្ណសញ្ជាតិខ្មែរ", "លេខអត្តសញ្ញាណប័ណ្ណ", "អត្តសញ្ញាណប័ណ្ណ", "លេខអត្តសញ្ញាណបណ្ណ", "អត្តសញ្ញាណបណ្ណ", "អត្តលេខ", "ID number", "National ID", "ID No", "NID"),
    "phone": ("លេខទូរស័ព្ទទំនាក់ទំនង", "លេខទូរសព្ទទំនាក់ទំនង", "លេខទូរស័ព្ទដៃ", "លេខទូរសព្ទដៃ", "លេខទំនាក់ទំនង", "លេខទូរស័ព្ទ", "លេខទូរសព្ទ", "ទូរស័ព្ទ", "ទូរសព្ទ", "Phone number", "Phone", "Mobile", "Telephone", "Tel"),
    "address": ("អាសយដ្ឋានបច្ចុប្បន្ន", "អាសយដ្ឋានអចិន្ត្រៃយ៍", "អាសយដ្ឋានស្នាក់នៅ", "ទីលំនៅបច្ចុប្បន្ន", "ទីលំនៅអចិន្ត្រៃយ៍", "អាសយដ្ឋាន", "ទីលំនៅ", "Residential address", "Current address", "Permanent address", "Address"),
}

KHMER_DIGITS = str.maketrans("០១២៣៤៥៦៧៨៩０１２３４５６７８９", "01234567890123456789")
INVISIBLE_CHARS = str.maketrans("", "", "\u200b\ufeff")
WHITESPACE = re.compile(r"\s+")
DMY_DATE = re.compile(r"^(?:ថ្ងៃ(?:ទី)?\s*|ទី\s*)?(\d{1,2})\s*[/\-.–—]\s*(\d{1,2})\s*[/\-.–—]\s*(\d{4})$")
YMD_DATE = re.compile(r"^(\d{4})\s*[/\-.–—]\s*(\d{1,2})\s*[/\-.–—]\s*(\d{1,2})$")
SPACE_DMY_DATE = re.compile(r"^(\d{1,2})\s+(\d{1,2})\s+(\d{4})$")
SPACE_YMD_DATE = re.compile(r"^(\d{4})\s+(\d{1,2})\s+(\d{1,2})$")
KHMER_MONTHS = {
    "មករា": 1, "កុម្ភៈ": 2, "កុម្ភះ": 2, "មីនា": 3, "មេសា": 4,
    "ឧសភា": 5, "មិថុនា": 6, "កក្កដា": 7, "សីហា": 8,
    "កញ្ញា": 9, "តុលា": 10, "វិច្ឆិកា": 11, "ធ្នូ": 12,
}
KHMER_TEXT_DATE = re.compile(
    r"^(?:ថ្ងៃ(?:ទី)?\s*)?(\d{1,2})\s*(?:ខែ\s*)?(" + "|".join(KHMER_MONTHS) + r")\s*(?:ឆ្នាំ\s*)?(?:គ\.ស\.?\s*)?(\d{4})$"
)
ENGLISH_MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}
ENGLISH_DMY_DATE = re.compile(
    r"^(\d{1,2})(?:st|nd|rd|th)?[\s\-]+(" + "|".join(ENGLISH_MONTHS) + r")\.?,?[\s\-]+(\d{4})$", re.IGNORECASE
)
ENGLISH_MDY_DATE = re.compile(
    r"^(" + "|".join(ENGLISH_MONTHS) + r")\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$", re.IGNORECASE
)
SEX_VALUES = {
    "ប្រុស": "ប្រុស", "បុរស": "ប្រុស", "ប": "ប្រុស", "m": "ប្រុស", "male": "ប្រុស",
    "ស្រី": "ស្រី", "នារី": "ស្រី", "ស": "ស្រី", "f": "ស្រី", "female": "ស្រី",
}


def clean_line_text(words):
    raw = " ".join(w["text"] for w in words).translate(INVISIBLE_CHARS)
    return WHITESPACE.sub(" ", unicodedata.normalize("NFC", raw)).strip()


def normalize_digits(value):
    return value.translate(KHMER_DIGITS).strip()


def normalize_phone(value):
    cleaned = normalize_digits(value).rstrip(".,;:")
    cleaned = re.sub(r"\s*[–—-]\s*", "-", cleaned)
    cleaned = re.sub(r"\s*/\s*", "/", cleaned)
    cleaned = re.sub(r"^\+\s+", "+", cleaned)
    return cleaned


def normalize_id_number(value):
    cleaned = normalize_digits(value).rstrip(".,;:")
    cleaned = re.sub(r"\s*[–—-]\s*", "-", cleaned)
    return re.sub(r"\s*/\s*", "/", cleaned)


def normalize_sex(value):
    cleaned = value.strip().rstrip(".,;:")
    direct = SEX_VALUES.get(cleaned.lower())
    if direct:
        return direct
    tokens = [part.strip().rstrip(".,;:").lower() for part in re.split(r"[/()]+", cleaned) if part.strip()]
    mapped = {SEX_VALUES[token] for token in tokens if token in SEX_VALUES}
    return next(iter(mapped)) if len(mapped) == 1 and len(tokens) <= 2 else cleaned


def normalize_dob(value):
    ascii_value = normalize_digits(value).rstrip(".,;:")
    match = DMY_DATE.match(ascii_value) or SPACE_DMY_DATE.match(ascii_value)
    if match:
        day, month, year = map(int, match.groups())
    else:
        match = YMD_DATE.match(ascii_value) or SPACE_YMD_DATE.match(ascii_value)
        if match:
            year, month, day = map(int, match.groups())
        else:
            match = KHMER_TEXT_DATE.match(ascii_value)
            if match:
                day = int(match.group(1))
                month = KHMER_MONTHS[match.group(2)]
                year = int(match.group(3))
            else:
                match = ENGLISH_DMY_DATE.match(ascii_value)
                if match:
                    day = int(match.group(1))
                    month = ENGLISH_MONTHS[match.group(2).lower()]
                    year = int(match.group(3))
                else:
                    match = ENGLISH_MDY_DATE.match(ascii_value)
                    if not match:
                        return value
                    month = ENGLISH_MONTHS[match.group(1).lower()]
                    day = int(match.group(2))
                    year = int(match.group(3))
    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return value


def normalize_field_value(key, value):
    if value is None:
        return ""
    if key == "dob":
        return normalize_dob(value)
    if key == "sex":
        return normalize_sex(value)
    if key == "phone":
        return normalize_phone(value)
    if key == "id_number":
        return normalize_id_number(value)
    return value


def label_pattern(label):
    if label.isascii():
        return r"\s+".join(label.split())
    return r"\s*".join(map(re.escape, label))


ANCHORS = re.compile("|".join("(?P<" + key + ">" + "|".join(map(label_pattern, labels)) + ")"
                               for key, labels in LABELS.items()), re.IGNORECASE)
SEPARATOR = re.compile(r"^(?:\s*[:៖ៈ：=\-–—]\s*|\s+|$)")


def read_form_page(words, number, width, height):
    lines = []
    matches = []
    for line in visual_lines(words):
        text = clean_line_text(line)
        lines.append(text)
        label = ANCHORS.match(text)
        if not label:
            continue
        tail = text[label.end():]
        separator = SEPARATOR.match(tail)
        if not separator:
            continue
        recognized = tail[separator.end():].strip()
        key = label.lastgroup
        value = normalize_field_value(key, recognized)
        bounds = box(line)
        scores = [word["confidence"] for word in line if word.get("confidence") is not None]
        scaled_bbox = (
            [round(max(0, min(1, v / scale)), 6) for v, scale in zip(bounds, (width, height, width, height))]
            if width and height and width > 0 and height > 0
            else None
        )
        matches.append((key, {
            "value": value, "recognized_value": recognized, "confirmed": False,
            "confidence": round(sum(scores) / len(scores), 1) if scores else None,
            "page": number,
            "bbox": scaled_bbox,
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
