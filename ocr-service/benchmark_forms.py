"""Compare form OCR preprocessing on transcribed photos. Print aggregate metrics."""
import argparse
import contextlib
import io
import json
from pathlib import Path
import statistics
import tempfile
import unicodedata

import cv2
import numpy as np

from form_fields import LABELS
from process_document import recognize

VARIANTS = ("raw", "deskew", "denoise_threshold", "combined")


def normalize(text):
    return " ".join(unicodedata.normalize("NFC", text).replace("\u200b", "").split())


def distance(reference, actual):
    previous = list(range(len(actual) + 1))
    for row, expected in enumerate(reference, 1):
        current = [row]
        for column, observed in enumerate(actual, 1):
            current.append(min(previous[column] + 1, current[-1] + 1,
                               previous[column - 1] + (expected != observed)))
        previous = current
    return previous[-1]


def deskew(image):
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    _, ink = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (max(12, gray.shape[1] // 35), 3))
    lines = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, kernel)
    contours, _ = cv2.findContours(lines, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    angles = []
    for contour in contours:
        _, (width, height), angle = cv2.minAreaRect(contour)
        if max(width, height) < gray.shape[1] * 0.1 or max(width, height) < 2 * min(width, height):
            continue
        angle = angle if width >= height else angle - 90
        if abs(angle) <= 15:
            angles.append(angle)
    if not angles:
        return image
    height, width = gray.shape
    rotation = cv2.getRotationMatrix2D((width / 2, height / 2), statistics.median(angles), 1)
    return cv2.warpAffine(image, rotation, (width, height), borderValue=(255, 255, 255))


def preprocess(image, variant):
    if variant in ("deskew", "combined"):
        image = deskew(image)
    if variant in ("denoise_threshold", "combined"):
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        gray = cv2.fastNlMeansDenoising(gray, None, 10, 7, 21)
        image = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 41, 13)
    return image


def measure(manifest, tessdata, language):
    samples = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(samples, list) or not samples:
        raise ValueError("Supply at least one labeled photo in the manifest.")
    scores = {v: {"edits": 0, "characters": 0, "correct": dict.fromkeys(LABELS, 0)} for v in VARIANTS}
    with tempfile.TemporaryDirectory() as work:
        image_path = Path(work) / "page.png"
        for sample in samples:
            truth = normalize(sample["text"])
            if not truth or set(sample["fields"]) != set(LABELS):
                raise ValueError("Each photo needs its full transcript and all expected form fields.")
            photo = manifest.parent / sample["image"]
            image = cv2.imdecode(np.frombuffer(photo.read_bytes(), dtype=np.uint8), cv2.IMREAD_COLOR)
            if image is None:
                raise ValueError(f"Unreadable photo: {photo.name}")
            ratio = min(1, 1800 / max(image.shape[:2]))
            if ratio < 1:
                image = cv2.resize(image, None, fx=ratio, fy=ratio, interpolation=cv2.INTER_AREA)
            for variant, score in scores.items():
                if not cv2.imwrite(str(image_path), preprocess(image, variant)):
                    raise ValueError("Could not prepare the benchmark image.")
                with contextlib.redirect_stdout(io.StringIO()):
                    result = recognize(image_path, language, tessdata=tessdata, mode="form")
                score["edits"] += distance(truth, normalize(result["text"]))
                score["characters"] += len(truth)
                for key, expected in sample["fields"].items():
                    actual = result["analysis"]["fields"][key]["value"]
                    score["correct"][key] += int(normalize(expected) == normalize(actual))
    for score in scores.values():
        score["cer"] = round(score["edits"] / score["characters"], 5)
        score["field_accuracy"] = {key: round(count / len(samples), 5) for key, count in score["correct"].items()}
    return {"forms": len(samples), "variants": scores}


def demo_manifest(directory, font):
    import pymupdf

    if not font.is_file():
        raise ValueError("Select an installed Khmer TrueType font with --font.")
    labels = ["ឈ្មោះ", "ភេទ", "ថ្ងៃខែឆ្នាំកំណើត", "អត្តសញ្ញាណប័ណ្ណ", "ទូរស័ព្ទ", "ទីលំនៅ"]
    raw_values = ("សុខ ដារា", "ប្រុស", "១៤/០៨/២០០៣", "012345678", "012 345 678", "ភ្នំពេញ")
    expected = ("សុខ ដារា", "ប្រុស", "2003-08-14", "012345678", "012 345 678", "ភ្នំពេញ")
    fields = dict(zip(LABELS, expected))
    lines = [f"{label}៖ {value}" for label, value in zip(labels, raw_values)]
    with pymupdf.open() as document:
        page = document.new_page(width=480, height=340)
        page.insert_htmlbox(page.rect + (20, 15, -20, -15), "".join(f"<p>{line}</p>" for line in lines),
                            css=f"@font-face {{font-family: kh; src: url('{font.name}');}} body {{font-family: kh; font-size: 19px;}}",
                            archive=pymupdf.Archive(str(font.parent)))
        page.get_pixmap(dpi=180).save(directory / "demo.png")
    manifest = directory / "manifest.json"
    manifest.write_text(json.dumps([{"image": "demo.png", "text": "\n".join(lines), "fields": fields}],
                                   ensure_ascii=False), encoding="utf-8")
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--manifest", type=Path)
    inputs.add_argument("--demo", action="store_true")
    parser.add_argument("--font", type=Path, default=Path("C:/Windows/Fonts/KhmerOS.ttf"))
    parser.add_argument("--tessdata", type=Path)
    parser.add_argument("--language", default="khm+eng", choices=("khm", "eng", "khm+eng"))
    args = parser.parse_args()
    local = Path(__file__).parent / ".runtime/tessdata"
    with tempfile.TemporaryDirectory() as work:
        manifest = demo_manifest(Path(work), args.font) if args.demo else args.manifest
        report = measure(manifest, args.tessdata or (local if local.is_dir() else None), args.language)
        report["dataset"] = "synthetic demo" if args.demo else manifest.name
        print(json.dumps(report, ensure_ascii=False, indent=2))
