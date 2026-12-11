"""Output contract for the doc-extractor agent (passed as `output_schema`).

Managed Agents structured output does not support `pattern` or `$ref`, so formats are described in
field descriptions and enforced by `scoring.normalise` and by the backend, not by the JSON Schema.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

DocType = Literal["pan", "aadhaar", "salary_slip", "form16", "bank_statement", "other", "none"]
Status = Literal["ok", "reupload", "wrong_type", "not_a_document"]
Issue = Literal[
    "blurry", "too_dark", "glare", "cropped", "rotated", "stale", "inconsistent_numbers",
    "possible_tampering", "multiple_documents", "embedded_instructions", "full_id_number_visible",
    "handwritten",
]


class FieldValue(BaseModel):
    key: str = Field(description="Field name from the list for this document type, e.g. 'dob' or 'gross_monthly'.")
    value: Optional[str] = Field(
        description="Value exactly as the document states it, normalised: dates YYYY-MM-DD, months YYYY-MM, "
        "money as whole rupees without commas. null if the field is absent or cannot be read. Never guess.")
    confidence: float = Field(ge=0, le=1, description="How sure you are that value is right (0-1).")


class ExtractionResult(BaseModel):
    document_type: DocType = Field(description="What the image actually shows, whatever slot it was uploaded to.")
    status: Status = Field(description="ok: key fields readable and the slot accepts this type. reupload: a key "
                           "field is unreadable. wrong_type: real document the slot does not accept. "
                           "not_a_document: no ID or income document in the image.")
    fields: list[FieldValue] = Field(description="One entry per field of this document type.")
    issues: list[Issue] = Field(default_factory=list)
    note_for_customer: str = Field(description="One short sentence for the customer, e.g. what to re-upload. "
                                   "Never repeat an ID number.")
