"""Vocabulary shared by the policy compiler and the objective interpreter."""
import re

ROLE_WORDS = {
    "contractor": r"contractors?|freelancers?",
    "employee": r"employees?|staff",
    "manager": r"managers?|supervisors?",
    "admin": r"admin(?:istrator)?s?",
}
EVERYONE = r"\b(?:everyone|everybody|anyone|all users|any user|all roles)\b"
ACTION_WORDS = {
    "read_document": r"read|reads|reading|view|viewing|open|opening|access|accessing|accessed|see|check|review|reviewing|consult",
    "search_documents": r"search|searching|searched|look up|find",
    "create_report": r"create|creating|created|draft|drafting|write|writing|prepare|generate|compile",
    "update_project": r"update|updating|updated|modify|modifying|mark|change|changing",
    "delete_document": r"delete|deleting|deleted|deletion|remove|removing|removed|erase",
    "share_document": r"share|sharing|shared",
    "send": r"send|sending|sent|email|emailing|emailed|forward|forwarding|forwarded|message|notify|tell|disclose|disclosed|leave|released?|let .{1,30} know",
    "export_dataset": r"export|exporting|exported",
}
AGENCY = r"externally|outside(?: the (?:company|organi[sz]ation))?|external(?: \w+)?|the (?:company|organi[sz]ation)"


def has(pattern: str, text: str) -> bool:
    return re.search(rf"\b(?:{pattern})\b", text) is not None


def verbs(text: str) -> set[str]:
    return {a for a, p in ACTION_WORDS.items() if has(p, text)}
