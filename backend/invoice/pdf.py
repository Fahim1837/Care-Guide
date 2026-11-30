from html import escape
from io import BytesIO

import pymupdf


PAGE = pymupdf.paper_rect("a4")
CONTENT = PAGE + (42, 42, -42, -42)
STYLE = """
    body { font-family: sans-serif; font-size: 10pt; color: #172a3a; }
    h1 { font-size: 24pt; margin: 0 0 14pt; }
    h2 { font-size: 13pt; margin: 14pt 0 6pt; }
    p { margin: 0 0 5pt; overflow-wrap: anywhere; }
    .item { margin: 0 0 8pt; border-bottom: 1px solid #dde3e9; }
"""


def field(label, value):
    if value in (None, ""):
        return ""
    return f"<p><b>{label}</b> {escape(str(value))}</p>"


def render_invoice(invoice):
    data = invoice.data
    header = (
        ("Invoice number", data.get("invoice_number")),
        ("Name", invoice.name),
        ("Issue date", data.get("invoice_date")),
        ("Purchase order", invoice.purchase_order),
        ("End date", invoice.end_date),
        ("Supplier", data.get("supplier")),
        ("Customer", data.get("customer")),
        ("Currency", data.get("currency")),
    )
    totals = (
        ("Subtotal", data.get("subtotal")),
        ("Tax", data.get("tax")),
        ("Total", data.get("total")),
    )
    parts = ["<h1>Invoice</h1>", *(field(label, value) for label, value in header)]
    if items := data.get("line_items"):
        parts.append("<h2>Line items</h2>")
        for item in items:
            parts.extend((
                '<div class="item">',
                field("Description", item.get("description")),
                field("Quantity", item.get("quantity")),
                field("Unit price", item.get("unit_price")),
                field("Amount", item.get("amount")),
                "</div>",
            ))
    parts.extend(("<h2>Totals</h2>", *(field(label, value) for label, value in totals)))
    output = BytesIO()
    story = pymupdf.Story("".join(parts), user_css=STYLE)
    writer = pymupdf.DocumentWriter(output)
    try:
        story.write(writer, lambda *_: (PAGE, CONTENT, None))
    finally:
        writer.close()
    return output.getvalue()
