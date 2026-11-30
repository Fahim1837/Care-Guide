import re
from collections import Counter
from datetime import date
from decimal import Decimal, InvalidOperation
from math import sqrt

from .extraction import FIELDS

CENT = Decimal("0.01")
SPREADSHEETS = {"xlsx", "xls", "csv"}
CONCEPTS = {
    "shipping": "delivery", "freight": "delivery", "courier": "delivery",
    "consultant": "consulting", "advisory": "consulting",
    "laptop": "computer", "laptops": "computer", "notebook": "computer",
    "stationery": "office-supplies", "paper": "office-supplies",
    "vat": "tax", "gst": "tax", "levy": "tax",
}


def number(value):
    if value is None or not re.fullmatch(r"[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?", value):
        return None
    try:
        numeric = Decimal(value.replace(",", ""))
        return numeric if abs(numeric) < Decimal("1e15") else None
    except InvalidOperation:
        return None


def identity(data):
    supplier, ref = data["supplier"], data["invoice_number"]
    if not supplier or not ref:
        return ""
    return f"{' '.join(supplier.casefold().split())}|{ref.casefold()}"[:512]


def checks(data):
    issues = []
    for field in FIELDS:
        if not data[field]:
            issues.append(f"Missing {field.replace('_', ' ')}.")
    if data["invoice_date"]:
        try:
            date.fromisoformat(data["invoice_date"])
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", data["invoice_date"]):
                raise ValueError
        except ValueError:
            issues.append("Invoice date must use YYYY-MM-DD.")
    if data["currency"] and not re.fullmatch(r"[A-Z]{3}", data["currency"]):
        issues.append("Currency must be a three-letter uppercase code.")
    if not data["line_items"]:
        issues.append("No line items extracted.")

    def amount(value, label):
        parsed = number(value)
        if parsed is None or parsed < 0:
            issues.append(f"Invalid or missing {label}.")
            return None
        return parsed

    subtotal, tax, total = (amount(data[field], field) for field in ("subtotal", "tax", "total"))
    if None not in (subtotal, tax, total) and abs(subtotal + tax - total) > CENT:
        issues.append("Subtotal plus tax differs from total.")
    amounts = []
    for index, item in enumerate(data["line_items"], 1):
        if not item["description"]:
            issues.append(f"Line {index} is missing a description.")
        qty, price, line_total = (
            amount(item[field], f"line {index} {field.replace('_', ' ')}")
            for field in ("quantity", "unit_price", "amount")
        )
        if None not in (qty, price, line_total) and abs(qty * price - line_total) > CENT:
            issues.append(f"Line {index} quantity × unit price differs from amount.")
        amounts.append(line_total)
    if amounts and None not in amounts and subtotal is not None and abs(sum(amounts) - subtotal) > CENT:
        issues.append("Sum of line amounts differs from subtotal.")
    return issues


def differences(left, right):
    fields = []
    for field in FIELDS:
        a, b = left[field], right[field]
        if field in {"subtotal", "tax", "total"} and number(a) is not None and number(b) is not None:
            equal = abs(number(a) - number(b)) <= CENT
        else:
            equal = (a or "").casefold() == (b or "").casefold()
        if not equal:
            fields.append(field)
    def items(data):
        return Counter(
            ((item["description"] or "").casefold(),
             *(number(item[field]) if number(item[field]) is not None else item[field]
               for field in ("quantity", "unit_price", "amount")))
            for item in data["line_items"]
        )
    if items(left) != items(right):
        fields.append("line_items")
    return fields


def vector(text):
    counts = Counter(CONCEPTS.get(token, token) for token in re.findall(r"[\w-]+", text.casefold()))
    norm = sqrt(sum(count ** 2 for count in counts.values())) or 1
    return {word: count / norm for word, count in counts.items()}


def invoice_vector(data):
    searchable = [data[key] or "" for key in ("invoice_number", "supplier", "customer", "currency")]
    searchable.extend(item["description"] or "" for item in data["line_items"])
    return vector(" ".join(searchable))
