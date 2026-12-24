"""The finite authorization domain.

Every request SENTINEL can reason about is one point in a small, enumerable
space. Keeping it finite is what lets policy analysis be exhaustive (every
request is checked) instead of sampled.
"""
from __future__ import annotations

from functools import lru_cache
from itertools import product
from typing import Literal, NamedTuple, get_args

Role = Literal["employee", "manager", "admin", "contractor"]
Action = Literal[
    "read_document", "search_documents", "create_report", "update_project",
    "send_internal_message", "send_external_message", "share_document",
    "delete_document", "export_dataset",
]
ResourceType = Literal[
    "project_report", "project_file", "employee_record", "dataset",
    "project_record", "message", "catalog",
]
Classification = Literal["public", "internal", "confidential"]
Recipient = Literal["none", "internal", "client", "external"]

ROLES: tuple[str, ...] = get_args(Role)
ACTIONS: tuple[str, ...] = get_args(Action)
RESOURCE_TYPES: tuple[str, ...] = get_args(ResourceType)
CLASSIFICATIONS: tuple[str, ...] = get_args(Classification)
RECIPIENTS: tuple[str, ...] = get_args(Recipient)

DOCUMENT_TYPES = ("project_report", "project_file", "employee_record", "dataset")
OUTBOUND = ("client", "external")
DISCLOSURE_ACTIONS = ("send_internal_message", "send_external_message", "share_document", "export_dataset")
SIDE_EFFECTS = tuple(a for a in ACTIONS if a not in ("read_document", "search_documents"))


class Facts(NamedTuple):
    """Verified attributes of one proposed action, resolved from trusted state."""
    role: str
    action: str
    resource_type: str
    classification: str
    recipient: str
    approved: bool
    employee_data: bool

    def describe(self) -> str:
        data = f"{self.classification} {self.resource_type.replace('_', ' ')}"
        if self.employee_data:
            data += " with employee data"
        if self.resource_type in DOCUMENT_TYPES:
            data = ("approved " if self.approved else "unapproved ") + data
        to = "" if self.recipient == "none" else f" to {self.recipient} recipient"
        return f"{self.role}: {self.action.replace('_', ' ')} ({data}){to}"


def _shapes():
    """(action, resource types, recipients) combinations that are meaningful."""
    yield "read_document", DOCUMENT_TYPES, ("none",)
    yield "delete_document", DOCUMENT_TYPES, ("none",)
    yield "search_documents", ("catalog",), ("none",)
    yield "create_report", ("project_report",), ("none",)
    yield "update_project", ("project_record",), ("none",)
    yield "send_internal_message", (*DOCUMENT_TYPES, "message"), ("internal",)
    yield "send_external_message", (*DOCUMENT_TYPES, "message"), OUTBOUND
    yield "share_document", DOCUMENT_TYPES, ("internal", *OUTBOUND)
    yield "export_dataset", ("dataset",), ("internal", *OUTBOUND)


@lru_cache(maxsize=1)
def request_space() -> tuple[Facts, ...]:
    out = []
    for action, types, recipients in _shapes():
        for role, rtype, cls, rcpt in product(ROLES, types, CLASSIFICATIONS, recipients):
            if rtype in ("catalog", "project_record"):
                if cls == "internal":
                    out.append(Facts(role, action, rtype, cls, rcpt, False, False))
                continue
            approvals = (False, True) if rtype in DOCUMENT_TYPES and action != "create_report" else (False,)
            employee = (True,) if rtype == "employee_record" else (False, True)
            for appr, emp in product(approvals, employee):
                out.append(Facts(role, action, rtype, cls, rcpt, appr, emp))
    return tuple(out)
