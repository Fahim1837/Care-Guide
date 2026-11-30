import re
from html import escape
from io import BytesIO

import pymupdf


PAGE = pymupdf.paper_rect("a4")
CONTENT = PAGE + (42, 42, -42, -42)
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
    header = (
        '<tr><th width="44%" align="left">DESCRIPTION</th>'
        '<th width="18%" class="number">QTY</th>'
        '<th width="19%" class="number">UNIT PRICE</th>'
        '<th width="19%" class="number">AMOUNT</th></tr>'
    )
    rows = []
    for item in items:
        rows.append(
            f'<tr><td>{printable(item.get("description"), 20)}</td>'
            + "".join(f'<td class="number">{printable(item.get(key), 8)}</td>'
                      for key in ("quantity", "unit_price", "amount"))
            + "</tr>"
        )
    return f'<table class="items">{header}{"".join(rows)}</table>'


def render_invoice(invoice):
    data = invoice.data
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
        f'<p>{printable(invoice.name)}</p>' if invoice.name else "",
        "</div>",
        *(field(label, value) for label, value in metadata),
        '<table class="parties"><tr>',
        f'<td width="50%"><h2>FROM</h2><p>{printable(data.get("supplier"), 23)}</p></td>',
        f'<td width="50%"><h2>BILL TO</h2><p>{printable(data.get("customer"), 23)}</p></td>',
        "</tr></table>",
        line_items(data.get("line_items")),
        '<table class="totals">',
        *(f'<tr><td width="49%"></td><td width="25%">{label}</td>'
          f'<td width="26%" class="number">{printable(value, 11)}</td></tr>'
          for label, value in totals if value),
        f'<tr><td width="49%"></td><td class="total"><b>Total</b></td>'
        f'<td class="total number"><b>{printable(data.get("total"), 9)}</b></td></tr>',
        "</table>",
    ]
    output = BytesIO()
    story = pymupdf.Story("".join(parts), user_css=STYLE)
    writer = pymupdf.DocumentWriter(output)
    try:
        story.write(writer, lambda *_: (PAGE, CONTENT, None))
    finally:
        writer.close()
    return output.getvalue()
