import re
from decimal import Decimal, ROUND_HALF_UP
from html import escape
from io import BytesIO

import pymupdf

from documents.validation import number

PAGE = pymupdf.paper_rect("a4")
CONTENT = PAGE + (42, 42, -42, -42)
CONTINUED = CONTENT + (0, 12, 0, 0)
STYLE = """
    body { font-family: sans-serif; font-size: 9pt; color: #182b3a; }
    h1 { font-size: 32pt; margin: 0 0 4pt; }
    h2 { font-size: 9pt; margin: 0 0 6pt; color: #385263; }
    p { margin: 0 0 5pt; overflow-wrap: anywhere; }
    .heading { border-top: 4pt solid #195653; padding-top: 16pt; margin-bottom: 14pt; }
    .parties { margin: 14pt 0 20pt; background: #f0f5f5; }
    table { width: 100%; border-collapse: collapse; }
    td, th { vertical-align: top; padding: 7pt; overflow-wrap: anywhere; }
    .items th { background: #195653; color: white; font-size: 8pt; }
    .items td { border-bottom: 1px solid #dce5e7; }
    .totals { margin-top: 16pt; }
    .total { font-size: 12pt; background: #f0f5f5; }
    .number { text-align: right; }
"""
ITEM_HEADER = (
    '<tr><th width="44%" align="left">DESCRIPTION</th>'
    '<th width="18%" class="number">QTY</th>'
    '<th width="19%" class="number">UNIT PRICE</th>'
    '<th width="19%" class="number">AMOUNT</th></tr>'
)


def money(value):
    parsed = number(value)
    if parsed is None:
        return value
    return f"{parsed.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP):,.2f}"


def printable(value, wrap=48):
    if value in (None, ""):
        return "&ndash;"

    # MuPDF needs explicit break opportunities in long unbroken values.
    def wrap_word(match):
        word = match.group()
        return "\u200b".join(word[index:index + wrap] for index in range(0, len(word), wrap))

    return escape(re.sub(r"\S+", wrap_word, str(value)))


def field(label, value):
    if value in (None, ""):
        return ""
    return f"<p><b>{label}</b> {printable(value)}</p>"


def line_items(items):
    if not items:
        return "<p>No line items</p>"
    rows = []
    for item in items:
        rows.append(
            f'<tr><td>{printable(item.get("description"), 20)}</td>'
            + "".join(f'<td class="number">{printable(item.get(key) if key == "quantity" else money(item.get(key)), 8)}</td>'
                      for key in ("quantity", "unit_price", "amount"))
            + "</tr>"
        )
    return f'<table class="items">{ITEM_HEADER}{"".join(rows)}</table>'


def render_invoice(invoice):
    data = invoice.data
    reference = data.get("invoice_number") or "Invoice"
    currency = data.get("currency")
    amount = data.get("total")
    total = " ".join(filter(None, (money(amount), currency))) if amount else None
    items = data.get("line_items")
    metadata = (
        ("Invoice number", data.get("invoice_number")),
        ("Issue date", data.get("invoice_date")),
        ("Purchase order", invoice.purchase_order),
        ("End date", invoice.end_date),
        ("Currency", data.get("currency")),
    )
    totals = (("Subtotal", data.get("subtotal")), ("Tax", data.get("tax")))
    parts = [
        '<div class="heading"><h1>Invoice</h1>',
        field("Total", total) if number(amount) is not None else "",
        "</div>",
        *(field(label, value) for label, value in metadata),
        '<table class="parties"><tr>',
        f'<td width="50%"><h2>FROM</h2><p>{printable(data.get("supplier"), 23)}</p></td>',
        f'<td width="50%"><h2>BILL TO</h2><p>{printable(data.get("customer"), 23)}</p></td>',
        "</tr></table>",
        line_items(items),
        '<table class="totals">',
        *(f'<tr><td width="49%"></td><td width="25%">{label}</td>'
          f'<td width="26%" class="number">{printable(money(value), 11)}</td></tr>'
          for label, value in totals if value),
        f'<tr><td width="49%"></td><td class="total"><b>Total</b></td>'
        f'<td class="total number"><b>{printable(total, 9)}</b></td></tr>',
        "</table>",
    ]
    output = BytesIO()
    story = pymupdf.Story("".join(parts), user_css=STYLE)
    writer = pymupdf.DocumentWriter(output)
    try:
        story.write(writer, lambda index, _: (PAGE, CONTINUED if index else CONTENT, None))
    finally:
        writer.close()
    continuation = f'<p><b>{printable(reference)}</b></p>'
    if items:
        continuation += f'<table class="items">{ITEM_HEADER}</table>'
    with pymupdf.open(stream=output.getvalue()) as pdf:
        pdf.set_metadata({"title": reference})
        for index, page in enumerate(pdf):
            if index:
                page.insert_htmlbox(
                    (CONTENT.x0, 24, CONTENT.x1, CONTINUED.y0),
                    continuation, css=STYLE + "p { margin: 0 0 2pt; } .items th { padding: 3pt 7pt; }",
                )
            page.insert_textbox(
                (CONTENT.x0, CONTENT.y1 + 10, CONTENT.x1, PAGE.y1 - 15),
                f"Page {index + 1} of {pdf.page_count}",
                fontsize=8, align=pymupdf.TEXT_ALIGN_RIGHT, color=(0.22, 0.32, 0.39),
            )
        return pdf.tobytes(garbage=3, deflate=True)
