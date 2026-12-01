import csv
import re
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from zipfile import BadZipFile, ZipFile

import pymupdf
import xlrd
from openpyxl import load_workbook
from PIL import Image, ImageOps, ImageSequence, UnidentifiedImageError
from tesserocr import PSM, PyTessBaseAPI

from .extraction import ALIASES, LINE_FIELDS, header_value, normalize_label

KINDS = {"pdf", "jpg", "jpeg", "png", "tiff", "tif", "xlsx", "xls", "csv"}
MAX_UNITS = 100_000
TESSDATA_DIR = Path(__file__).resolve().with_name("tessdata")


class UnreadableDocument(ValueError):
    """A known problem with the uploaded file that requires a fresh copy."""


class OCRFailure(RuntimeError):
    """An OCR error with guidance for retrying the original file."""


@dataclass
class Unit:
    label: str
    text: str
    group: str | None = None


def prepare_ocr(image):
    gray = ImageOps.autocontrast(ImageOps.grayscale(ImageOps.exif_transpose(image)))
    if gray.width < 1000:
        factor = min(1400 / gray.width, 2600 / gray.height)
        if factor > 1:
            gray = gray.resize(
                (round(gray.width * factor), round(gray.height * factor)), Image.Resampling.LANCZOS,
            )
    return gray


def ocr(image):
    try:
        engine = PyTessBaseAPI(path=str(TESSDATA_DIR), lang="eng", psm=PSM.SINGLE_BLOCK)
    except RuntimeError as error:
        raise OCRFailure(
            "English OCR language data could not be loaded. Restore the worker's bundled data, then retry."
        ) from error
    with engine:
        engine.SetImage(prepare_ocr(image))
        if not engine.Recognize(timeout=45_000):
            raise OCRFailure("OCR timed out. Retry the file or upload a clearer copy.")
        return engine.GetUTF8Text().strip()


TABLE_HEADER = re.compile(
    r"\b(?:description|item(?: description)?|product|service)\s+"
    r"(?:qty\.?|quantity)\s+(?:unit price|unit cost|rate)\s+(?:line total|amount|total)\b", re.I,
)
DECIMAL = r"[+-]?\d[\d,]*(?:\.\d+)?"
TABLE_ROW = re.compile(rf"^(.+?)\s+({DECIMAL})\s+({DECIMAL})\s+({DECIMAL})$")


def visual_rows(words):
    rows = []
    for x, y, height, word in sorted(words, key=lambda entry: entry[1]):
        if not rows or abs(y - rows[-1][0]) > max(2, height * .45):
            rows.append((y, []))
        rows[-1][1].append((x, word))
    return [" ".join(word for _, word in sorted(row)) for _, row in rows]


def invoice_table_items(rows):
    reading_table = False
    for row in rows:
        if TABLE_HEADER.search(row):
            reading_table = True
            continue
        if re.match(r"^(?:sub\s*total|tax|vat|grand total|total|amount due)\s*[: ]", row, re.I):
            reading_table = False
        if reading_table and (match := TABLE_ROW.fullmatch(row)):
            yield "Item: " + " | ".join(value.replace("|", "/") for value in match.groups())


def pdf_text(page):
    text = page.get_text(sort=True).strip()
    if len(text) < 40 or (page.get_images() and not header_value(text, "invoice_number")):
        scale = min(2.5, 3200 / max(page.rect.width, page.rect.height))
        pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csGRAY)
        image = Image.frombytes("L", (pixmap.width, pixmap.height), pixmap.samples)
        recognized = ocr(image)
        if len(recognized) > len(text):
            if any(TABLE_HEADER.search(line) for line in recognized.splitlines()):
                items = list(invoice_table_items(recognized.splitlines()))
                if items:
                    return "\n".join([recognized, *items])
            return recognized
    if not any(TABLE_HEADER.search(line) for line in text.splitlines()):
        return text
    words = [(x, (y + bottom) / 2, bottom - y, word) for x, y, _, bottom, word, *_ in page.get_text("words")]
    return "\n".join([text, *invoice_table_items(visual_rows(words))])


def progress_units(document, update):
    try:
        yield from read_units(document, update)
    except (pymupdf.FileDataError, UnidentifiedImageError, BadZipFile, xlrd.XLRDError, csv.Error, UnicodeDecodeError) as error:
        raise UnreadableDocument("The file is damaged or does not match its format.") from error


def read_units(document, update):
    if document.kind == "pdf":
        with pymupdf.open(document.file.path, filetype="pdf") as pdf:
            if pdf.needs_pass or not pdf.page_count or pdf.page_count > 3000:
                raise UnreadableDocument("The PDF is encrypted, empty, or exceeds 3,000 pages.")
            for index, page in enumerate(pdf, 1):
                yield Unit(f"Page {index}", pdf_text(page))
                update(index, pdf.page_count)
    elif document.kind in {"jpg", "jpeg", "png", "tiff", "tif"}:
        with Image.open(document.file.path) as image:
            count = getattr(image, "n_frames", 1)
            if count > 3000:
                raise UnreadableDocument("The image exceeds 3,000 frames.")
            for index, frame in enumerate(ImageSequence.Iterator(image), 1):
                if frame.width * frame.height > 30_000_000:
                    raise UnreadableDocument("An image frame exceeds 30 megapixels.")
                yield Unit(f"Image {index}", ocr(frame))
                update(index, count)
    else:
        for name, rows in sheets(document.file.path, document.kind):
            yield from table_units(name, rows)


def sheets(path, kind):
    if kind == "csv":
        with open(path, encoding="utf-8-sig", newline="") as stream:
            sample = stream.read(4096)
            stream.seek(0)
            try:
                dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
            except csv.Error:
                dialect = "excel"
            yield "CSV", csv.reader(stream, dialect, strict=True)
    elif kind == "xlsx":
        with ZipFile(path) as archive:
            if sum(item.file_size for item in archive.infolist()) > 256 * 1024 * 1024:
                raise UnreadableDocument("The workbook exceeds the expanded size limit.")
        book = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in book:
                yield sheet.title, sheet.iter_rows(values_only=True)
        finally:
            book.close()
    else:
        book = xlrd.open_workbook(path, on_demand=True)
        try:
            for sheet in book.sheets():
                def cells():
                    for index in range(sheet.nrows):
                        yield [
                            xlrd.xldate_as_datetime(cell.value, book.datemode)
                            if cell.ctype == xlrd.XL_CELL_DATE else cell.value
                            for cell in sheet.row(index)
                        ]
                yield sheet.name, cells()
        finally:
            book.release_resources()


def cell_text(value):
    if isinstance(value, (date, datetime)):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if value is None:
        return ""
    return " ".join(str(value).split())[:500]


def table_units(name, rows):
    names = {
        normalize_label(label): field
        for field, aliases in ALIASES.items() for label in (*aliases, field)
    }
    for field in LINE_FIELDS:
        names[normalize_label(field)] = field
    names.update({"item": "description", "qty": "quantity", "line total": "amount"})
    columns = None
    for index, row in enumerate(rows, 1):
        if index > MAX_UNITS:
            raise UnreadableDocument("A sheet exceeds 100,000 rows.")
        values = [cell_text(value) for value in row]
        if not any(values):
            continue
        mapped = [names.get(normalize_label(value)) for value in values]
        if "invoice_number" in mapped:
            columns = mapped
            continue
        label = f"{name} · row {index}"[:200]
        if columns is None:
            yield Unit(label, " | ".join(values))
            continue
        record = {field: value for field, value in zip(columns, values) if field and value}
        text = [f"{ALIASES[field][0]}: {record[field]}" for field in ALIASES if field in record]
        if any(field in record for field in LINE_FIELDS):
            item = " | ".join(record.get(field, "").replace("|", "/") for field in LINE_FIELDS)
            text.append(f"Item: {item}")
        yield Unit(label, "\n".join(text), record.get("invoice_number"))
