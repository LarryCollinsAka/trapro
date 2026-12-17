"""
TRAPRO Chapter Four terminology import command.

Reads the original Chapter Four transcript, validates its 34
terminological records, and imports them into the terminology database.

The original wording is preserved. No automatic translation,
legal correction, term splitting, or approval is performed.
"""

import re
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.legal_sources.models import SourceDocument
from apps.terminology.models import TerminologyEntry


SOURCE_ID = "dcf17c74-f7df-4237-b54a-56df756027ea"

SOURCE_FILE = (
    Path("documentation") / "chapter_four_source.txt"
)

# The labels correspond to the nine fields in the thesis.
FIELD_LABELS = {
    1: r"^\s*1\.\s*Term\s*",
    2: r"^\s*2\.\s*Grammatical Category\s*",
    3: r"^\s*3\.\s*Source of the Term(?:\s*\([^)]*\))?\s*",
    4: r"^\s*4\.\s*Definition\s*",
    5: r"^\s*5\.\s*Context of Use(?:\s*[-—]\s*French)?\s*",
    6: r"^\s*6\.\s*Translation of Context of Use(?:\s*[-—]\s*English)?\s*",
    7: r"^\s*7\.\s*English Equivalent(?:\s*\([^)]*\))?\s*",
    8: r"^\s*8\.\s*Alternative Terms\s*",
    9: r"^\s*9\.\s*Domain\s*",
}

# Identify numbered field lines without treating ordinary prose as fields.
FIELD_MARKER = re.compile(
    r"(?im)^[ \t]*([1-9])\.[ \t]*"
    r"(?=Term\b|Grammatical Category\b|Source of the Term\b|"
    r"Definition\b|Context of Use\b|"
    r"Translation of Context of Use\b|English Equivalent\b|"
    r"Alternative Terms\b|Domain\b)"
)

# Recognise each terminological record heading.
RECORD_HEADING = re.compile(
    r"(?im)^[ \t]*Terminological\s+record\s+"
    r"(\d+)\s*:\s*(.+?)\s*$"
)


def extract_record_fields(block):
    """Extract the nine labelled thesis fields from one record."""

    matches = list(FIELD_MARKER.finditer(block))
    fields = {}

    for index, marker in enumerate(matches):
        field_number = int(marker.group(1))

        if field_number in fields:
            raise CommandError(
                f"Duplicate field {field_number} in a record."
            )

        end = (
            matches[index + 1].start()
            if index + 1 < len(matches)
            else len(block)
        )

        # Locate the complete first line, including the field label.
        line_end = block.find("\n", marker.start())
        if line_end == -1 or line_end > end:
            line_end = end

        first_line = block[marker.start():line_end]

        remainder = re.sub(
            FIELD_LABELS[field_number],
            "",
            first_line,
            count=1,
            flags=re.IGNORECASE,
        )

        if remainder == first_line:
            raise CommandError(
                f"Could not recognise field {field_number}: "
                f"{first_line.strip()}"
            )

        # Preserve all continuation lines belonging to this field.
        continuation = block[line_end:end]

        # Domain is a single-line field.
        value = remainder if field_number == 9 else remainder + continuation

        fields[field_number] = value.strip()

    missing = set(range(1, 10)) - set(fields)

    if missing:
        raise CommandError(
            f"Record is missing fields: {sorted(missing)}"
        )

    return fields


def parse_chapter_four(text):
    """Parse all numbered terminological records."""

    headings = list(RECORD_HEADING.finditer(text))

    if not headings:
        raise CommandError(
            "No terminological record headings were found."
        )

    records = []

    for index, heading in enumerate(headings):
        record_number = int(heading.group(1))

        block_end = (
            headings[index + 1].start()
            if index + 1 < len(headings)
            else len(text)
        )

        block = text[heading.end():block_end]
        fields = extract_record_fields(block)

        record = {
            "record_number": record_number,
            "french_term": fields[1],
            "grammatical_category": fields[2],
            "source_reference": fields[3],
            "definition": fields[4],
            "french_context": fields[5],
            "english_context": fields[6],
            "english_equivalent": fields[7],
            "synonyms": fields[8],
            "domain": fields[9],
        }

        records.append(record)

    return records


class Command(BaseCommand):
    """Import and validate the 34 Chapter Four terminology records."""

    help = "Import the 34 original Chapter Four terminology records."

    def handle(self, *args, **options):
        # Confirm that the transcript exists before touching the database.
        if not SOURCE_FILE.exists():
            raise CommandError(
                f"Transcript not found: {SOURCE_FILE}"
            )

        # Read the original transcript without changing its encoding.
        text = SOURCE_FILE.read_text(encoding="utf-8-sig")

        records = parse_chapter_four(text)

        # Validate the expected Chapter Four record structure.
        if len(records) != 34:
            raise CommandError(
                f"Expected 34 records, found {len(records)}. "
                "Nothing was imported."
            )

        contract_records = [
            item for item in records
            if item["domain"].replace("\u2013", "-").replace("\u2014", "-").strip() == "Private Law - Contract"
        ]

        civil_records = [
            item for item in records
            if item["domain"].replace("\u2013", "-").replace("\u2014", "-").strip() == "Private Law - Civil Liability"
        ]

        if len(contract_records) != 21:
            raise CommandError(
                f"Expected 21 Contract records, "
                f"found {len(contract_records)}."
            )

        if len(civil_records) != 13:
            raise CommandError(
                f"Expected 13 Civil Liability records, "
                f"found {len(civil_records)}."
            )

        # Validate mandatory fields and model field lengths before import.
        for item in records:
            for field in (
                "french_term",
                "grammatical_category",
                "source_reference",
                "definition",
                "english_equivalent",
                "domain",
            ):
                if not item[field]:
                    raise CommandError(
                        f"Record {item['record_number']} has an empty "
                        f"mandatory field: {field}."
                    )

            if len(item["french_term"]) > 255:
                raise CommandError(
                    f"Record {item['record_number']} has a French term "
                    "longer than 255 characters."
                )

            if len(item["grammatical_category"]) > 100:
                raise CommandError(
                    f"Record {item['record_number']} has a grammatical "
                    "category longer than 100 characters."
                )

            if len(item["source_reference"]) > 255:
                raise CommandError(
                    f"Record {item['record_number']} has a source "
                    "reference longer than 255 characters."
                )

        # Resolve the original Chapter Four provenance record.
        try:
            source = SourceDocument.objects.get(pk=SOURCE_ID)
        except SourceDocument.DoesNotExist:
            raise CommandError(
                "The registered Chapter Four source document was not found."
            )

        created_count = 0
        updated_count = 0

        # All database changes succeed together or are rolled back together.
        with transaction.atomic():
            for item in records:
                alternative_terms = item["synonyms"]

                defaults = {
                    "grammatical_category": item["grammatical_category"],
                    "source_reference": item["source_reference"],
                    "definition": item["definition"],
                    "french_context": item["french_context"],
                    "english_context": item["english_context"],
                    "english_equivalent": item["english_equivalent"],

                    # Preserve the complete alternative-terms field
                    # as one string instead of splitting grouped terms.
                    "synonyms": (
                        [alternative_terms]
                        if alternative_terms
                        else []
                    ),

                    "domain": item["domain"],
                    "review_status": (
                        TerminologyEntry.ReviewStatus.DRAFT
                    ),
                    "content_segment": None,
                    "created_by": None,
                }

                entry, created = (
                    TerminologyEntry.objects.update_or_create(
                        source_document=source,
                        french_term=item["french_term"],
                        defaults=defaults,
                    )
                )

                if created:
                    created_count += 1
                else:
                    updated_count += 1

        # Verify the final database state for this source document.
        imported = TerminologyEntry.objects.filter(
            source_document=source
        )

        imported_domains = list(imported.values_list("domain", flat=True))

        final_contract = sum(
            1 for domain in imported_domains
            if domain.replace("\u2013", "-").replace("\u2014", "-").strip()
            == "Private Law - Contract"
        )

        final_civil = sum(
            1 for domain in imported_domains
            if domain.replace("\u2013", "-").replace("\u2014", "-").strip()
            == "Private Law - Civil Liability"
        )

        final_total = len(imported_domains)

        if (
            final_total != 34
            or final_contract != 21
            or final_civil != 13
        ):
            raise CommandError(
                "Post-import verification failed: "
                f"total={final_total}, "
                f"contract={final_contract}, "
                f"civil_liability={final_civil}."
            )

        self.stdout.write("")
        self.stdout.write(
            self.style.SUCCESS("Chapter Four import completed.")
        )
        self.stdout.write(f"Records created: {created_count}")
        self.stdout.write(f"Records updated: {updated_count}")
        self.stdout.write(f"Total records: {final_total}")
        self.stdout.write(f"Contract: {final_contract}")
        self.stdout.write(f"Civil Liability: {final_civil}")
        self.stdout.write("Review status: Draft")
        self.stdout.write("Source provenance: Verified")