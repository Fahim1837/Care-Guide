import re
from collections import defaultdict
from hashlib import sha256
from json import dumps

from django.db.models import Count, Q

from .extraction import FIELDS
from .models import ComparisonDecision, Invoice
from .validation import SPREADSHEETS, differences, number


def source_location(invoice):
    if not invoice.document_id:
        return None
    source = invoice.source
    document_kind = invoice.document.kind
    if document_kind == "pdf":
        match = re.fullmatch(r"Page (?P<start>[1-9]\d*)(?: – Page (?P<end>[1-9]\d*))?", source)
        kind, prefix = "page", "Page"
    elif document_kind in SPREADSHEETS:
        match = re.fullmatch(r"(?P<sheet>.+?) · row (?P<start>[1-9]\d*)(?: – (?P=sheet) · row (?P<end>[1-9]\d*))?", source)
        kind, prefix = "row", "Row"
    else:
        match = re.fullmatch(r"Image (?P<start>[1-9]\d*)(?: – Image (?P<end>[1-9]\d*))?", source)
        kind, prefix = "image", "Image"
    if not match:
        return None
    start, end = int(match["start"]), int(match["end"] or match["start"])
    if end < start:
        return None
    label = f"{prefix} {start}" if start == end else f"{prefix}s {start}–{end}"
    return {
        "kind": kind, "start": start, "end": end,
        "label": f"{match['sheet']} · {label}" if kind == "row" else label,
        "first_label": source[:match.end("start")],
    }


def needs_classification(invoice):
    return (
        invoice.document_id is not None and invoice.source != "Manual entry"
        and invoice.classification == Invoice.Classification.UNCLASSIFIED
        and not invoice.data.get("invoice_number")
    )


classification_filter = (
    Q(classification=Invoice.Classification.UNCLASSIFIED, document__isnull=False) & ~Q(source="Manual entry")
    & (Q(data__invoice_number=None) | Q(data__invoice_number="") | Q(data__invoice_number__isnull=True))
)


def comparison_evidence(invoice):
    return {
        "invoice_id": str(invoice.pk), "document_id": str(invoice.document_id),
        "name": invoice.document.name, "source": invoice.source, "data": invoice.data,
    }


def evidence_version(evidence):
    return sha256(dumps(evidence, sort_keys=True).encode()).hexdigest()


def comparison_pair(left, right):
    if left.document_id == right.document_id:
        return "same document"
    kinds = {left.document.kind, right.document.kind}
    if kinds == {"pdf"}:
        return "PDF ↔ PDF"
    if "pdf" in kinds:
        return "PDF ↔ spreadsheet" if kinds & SPREADSHEETS else "PDF ↔ image"
    return "other sources"


def comparison_values(invoice, other):
    values = {}
    for field in (*FIELDS, "line_items"):
        current, peer = invoice.data.get(field), other.data.get(field)
        difference = None
        if field in {"subtotal", "tax", "total"} and invoice.data.get("currency") == other.data.get("currency"):
            left, right = number(current), number(peer)
            if left is not None and right is not None:
                difference = format(abs(left - right), "f")
        values[field] = {"current": current, "other": peer, "difference": difference}
    return values


def comparison_records(owner_id):
    return Invoice.objects.filter(owner_id=owner_id, document__owner_id=owner_id).exclude(
        classification=Invoice.Classification.EXCLUDED,
    ).exclude(source="Manual entry").exclude(identity="")


class ReviewContext:
    def __init__(self, owner_id, records):
        identities = {record.identity for record in records if record.document_id and record.identity and record.source != "Manual entry"}
        self.peers = defaultdict(list)
        peers = comparison_records(owner_id).filter(identity__in=identities).select_related("document")
        for peer in peers.order_by("id"):
            self.peers[peer.identity].append(peer)
        peer_ids = {peer.pk for group in self.peers.values() if len(group) > 1 for peer in group}
        self.decisions = set(ComparisonDecision.objects.filter(left_id__in=peer_ids, right_id__in=peer_ids)
                             .values_list("left_id", "right_id", "version"))
        self.evidence = {}

    def comparisons(self, invoice, *, values=True):
        if not invoice.document_id or invoice.source == "Manual entry" or invoice.classification == Invoice.Classification.EXCLUDED:
            return
        for other in self.peers.get(invoice.identity, []):
            if other.pk == invoice.pk:
                continue
            pair = comparison_pair(invoice, other)
            fields = differences(invoice.data, other.data)
            status = "mismatch" if fields else ("match" if pair == "PDF ↔ spreadsheet" else "duplicate")
            version, resolved = None, False
            if status != "match" and (values or self.decisions):
                left, right = sorted((invoice, other), key=lambda item: item.pk)
                for record in (left, right):
                    if record.pk not in self.evidence:
                        self.evidence[record.pk] = comparison_evidence(record)
                version = evidence_version([self.evidence[left.pk], self.evidence[right.pk]])
                resolved = (left.pk, right.pk, version) in self.decisions
            if not values:
                yield {"status": status, "resolved": resolved}
                continue
            location = source_location(other)
            yield {
                "document_id": str(other.document_id), "name": other.document.name, "invoice_id": str(other.pk),
                "source": other.source, "source_label": location["first_label"] if location else other.source,
                "type": pair, "status": status, "fields": fields, "version": version, "resolved": resolved,
                "currency": other.data.get("currency"), "values": comparison_values(invoice, other),
            }


def review_reasons(invoice, comparisons):
    if invoice.classification == Invoice.Classification.EXCLUDED:
        return []
    if needs_classification(invoice):
        return ["classification"]
    reasons = {"validation"} if invoice.review else set()
    reasons.update(item["status"] for item in comparisons if item["status"] != "match" and not item["resolved"])
    return sorted(reasons)


def review_payload(invoice, context):
    comparisons = list(context.comparisons(invoice))
    reasons = review_reasons(invoice, comparisons)
    return {"review": bool(reasons), "review_reasons": reasons, "comparisons": comparisons}


def comparison_review_ids(owner_id):
    records = comparison_records(owner_id)
    duplicates = records.order_by().values("identity").annotate(total=Count("pk")).filter(total__gt=1)
    candidates = list(records.filter(identity__in=duplicates.values("identity")).select_related("document"))
    context = ReviewContext(owner_id, candidates)
    return [invoice.pk for invoice in candidates
            if any(item["status"] != "match" and not item["resolved"] for item in context.comparisons(invoice, values=False))]
