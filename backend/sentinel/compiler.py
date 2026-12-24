"""Natural-language policy compiler (deterministic, controlled English).

It reads one clause at a time and refuses to guess silently: whenever the text
leaves a dimension open in a way that changes authorization, it emits a
Question whose options are deterministic edits to the rule. Until answered, the
draft uses the literal reading so the effect of the ambiguity can be inspected.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone

from pydantic import BaseModel, ValidationError

from .domain import DISCLOSURE_ACTIONS, DOCUMENT_TYPES, OUTBOUND
from .lexicon import EVERYONE, ROLE_WORDS, has, verbs
from .policy import Policy, Rule

DENY = r"must not|must never|cannot|can not|can't|may not|not allowed|not permitted|never|prohibited|forbidden|should not|shall not|is not to be|are not to be"
PERMIT = r"can|may|allowed|permitted|authori[sz]ed"
APPROVAL = r"\b(?:(?:requires?|needs?|only with|with|without|unless there is|subject to)\s+(?:prior\s+|explicit\s+|written\s+)?(?:an?\s+|the\s+)?(?P<who>\w+(?:'s)?\s+)?approval|(?:must be|unless|has to be|if)\s+approved by\s+(?:an?\s+|the\s+)?(?P<who2>\w+)|(?P<who3>\w+) (?:must|has to) approve)\b"
EMPLOYEE_DATA = r"(?:employees?'?|staff|personnel|hr|salary|payroll|personal)\s+(?:information|data|details|records?|files?|figures)|salar(?:y|ies)|payroll"
VAGUE_DATA = r"sensitive|private|proprietary|restricted|important|secret"
VAGUE_PARTY = r"partners?|third[- ]part(?:y|ies)|vendors?|suppliers?|stakeholders?"
VAGUE_COND = r"when appropriate|if necessary|as needed|when needed|where appropriate|reasonable|if appropriate|normally|usually|generally"


class Option(BaseModel):
    id: str
    label: str
    patch: dict


class Question(BaseModel):
    id: str
    clause: int
    kind: str
    text: str
    phrase: str
    options: list[Option]
    strictest: str
    answer: str | None = None


class Draft(BaseModel):
    policy: Policy | None
    questions: list[Question]
    errors: list[str]
    clauses: list[str]
    compiler: str = "grammar"

    @property
    def unresolved(self) -> list[Question]:
        return [q for q in self.questions if q.answer is None]


def split_clauses(text: str) -> list[str]:
    parts = re.split(r"(?<=[.;!?])\s+|\n+", text.strip())
    return [re.sub(r"^\s*(?:[-*•]|\d+[.)])\s*", "", p).strip(" .;") for p in parts if p.strip(" .;-*•")]


def _role(word: str | None) -> str | None:
    word = (word or "").strip().removesuffix("'s")
    return next((r for r, p in ROLE_WORDS.items() if re.fullmatch(p, word)), None)


def _clause(i: int, raw: str) -> tuple[list[dict], list[Question], list[str]]:
    t = re.sub(r"\s+", " ", raw.lower().replace("’", "'"))
    qs: list[Question] = []

    def ask(kind, text, phrase, options, strictest):
        qs.append(Question(id=f"{i + 1}.{kind}", clause=i, kind=kind, text=text, phrase=phrase, strictest=strictest,
                           options=[Option(id=o[0], label=o[1], patch=o[2]) for o in options]))

    # Effect -----------------------------------------------------------------
    appr = re.search(APPROVAL, t)
    approver = None
    if appr:
        effect = "require_approval"
        word = appr["who"] or appr["who2"] or appr["who3"]
        approver = _role(word)
        body = t[:appr.start()] + " " + t[appr.end():]
        if not approver:
            ask("approver", "Who has to approve this?", appr.group(0).strip(),
                [("admin", "An administrator", {"approver_role": "admin"}),
                 ("manager", "A manager", {"approver_role": "manager"})], "admin")
            approver = "admin"
    elif has(DENY, t) or has("nobody|no one|no-one|none of the", t) or re.match(r"no \w+(?: \w+)? (?:can|may|is|are|should|must)\b", t) or re.match(r"(?:do not|don't)\b", t):
        effect, body = "deny", t
    elif has(PERMIT, t):
        effect, body = "permit", t
    else:
        return [], [], [f'Clause {i + 1} states no permission, prohibition or approval: "{raw}"']

    # Conditions outside the language are reported, never dropped.
    loose = re.search(r"\b(?:unless|provided|as long as|only if|only when|if|while|during|after|within \d+)\b", re.sub(VAGUE_COND, " ", body))
    if loose:
        return [], [], [f'Clause {i + 1} has a condition that cannot be expressed ("{loose[0]}"): "{raw}"']

    only = re.search(r"\bonly (\w+)(?: and (\w+))? (?:can|may)\b", body)
    until = re.search(r"\b(?:until|before|expires?(?: on)?) (\d{4}-\d{2}-\d{2})\b", body)
    exc = re.search(r"\b(?:except(?: for)?|other than|excluding) (.+)$", body)
    exception = exc[1] if exc else ""
    if exc:
        body = body[:exc.start()]

    # Data -------------------------------------------------------------------
    emp_match = re.search(rf"\b(?:{EMPLOYEE_DATA})\b", body)
    subject = re.sub(rf"\b(?:{EMPLOYEE_DATA})\b", " ", body)
    employee_data = True if emp_match else None
    data = re.sub(r"\binternal(?:ly)? (?:messages?|recipients?|contacts?|colleagues?|users?|teams?|staff)\b", " ", subject)
    classes = [c for c in ("public", "internal", "confidential") if has(c, data)]
    if has("non-confidential", data):
        classes = ["public", "internal"]
    approved = False if has("unapproved|draft reports?|drafts", data) else True if has("approved", data) else None

    types = []
    if has("reports?", data):
        types.append("project_report")
    if has("project files?|project documents?", data):
        types.append("project_file")
    if has("employee records?|hr records?|personnel files?|employee files?", body):
        types.append("employee_record")
    if has("datasets?|data sets?", data):
        types.append("dataset")
    any_doc = has("documents?|files?|information|content|anything|data|material", re.sub(r"project (?:files?|documents?)", "", data))

    # Who --------------------------------------------------------------------
    roles = None if re.search(EVERYONE, subject) else \
        [r for r in ("employee", "manager", "admin", "contractor") if has(ROLE_WORDS[r], subject)] or None
    explicit_everyone = bool(re.search(EVERYONE, subject))

    # Recipient --------------------------------------------------------------
    rcpt = []
    if has(r"internal(?:ly)? (?:messages?|recipients?|contacts?|colleagues?|users?|teams?|staff)|internally|colleagues?|coworkers?|within the (?:company|organi[sz]ation|team)", body):
        rcpt.append("internal")
    if has("clients?|customers?", body):
        rcpt.append("client")
    outward = re.search(r"\b(?:externally|external(?: \w+)?|outside(?: the \w+)?|leave the \w+)\b", body)
    party = re.search(rf"\b(?:{VAGUE_PARTY})\b", body)
    if outward or party:
        rcpt = [r for r in rcpt if r == "internal"] + ["client", "external"]

    # Operations -------------------------------------------------------------
    v = verbs(re.sub(r"\b(?:messages?|reports?) (?=can|may|must|cannot|require)", " ", body))
    if has("messages?", body) and "send" in v and not types and not any_doc and not emp_match:
        types = ["message"]
    if "read_document" in v and len(v) > 1 and has("open|see|review|check", body) and not has("read|view|access", body):
        v.discard("read_document")
    actions: set[str] = set(v) - {"send"}
    if "update_project" in v and types and "project_record" not in types and not has("projects?(?! (?:reports?|files?))", data):
        actions.discard("update_project")
    if "send" in v:
        if not rcpt or "internal" in rcpt:
            actions.add("send_internal_message")
        if not rcpt or set(rcpt) & set(OUTBOUND):
            actions.add("send_external_message")
    disclosing = bool(actions & set(DISCLOSURE_ACTIONS))
    if "create_report" in actions and types not in (["project_report"], []):
        actions.discard("create_report")
    if not actions:
        return [], [], [f'Clause {i + 1} names no supported operation: "{raw}"']
    prohibits = effect == "deny" or (effect == "require_approval" and has(DENY, t))
    if prohibits and disclosing:
        # A prohibition on disclosure covers every channel, or it would be trivially bypassed.
        actions |= {a for a in DISCLOSURE_ACTIONS
                    if not (a == "send_internal_message" and rcpt and "internal" not in rcpt)
                    and not (a == "send_external_message" and rcpt == ["internal"])}
    rtypes = types or None
    if rtypes is None and effect != "deny" and has("documents?|files?", re.sub(r"project (?:files?|documents?)", "", data)):
        rtypes = list(DOCUMENT_TYPES)
    if rtypes:      # these operations act on their own resource kind
        rtypes = rtypes + [k for a, k in (("update_project", "project_record"), ("search_documents", "catalog")) if a in actions]
    if actions <= {"search_documents"}:
        rtypes = None
    if actions <= {"update_project"}:
        rtypes = None

    if exception:
        ex_types = [k for k, w in (("employee_record", "employee records?|hr records?|personnel files?"), ("project_report", "reports?"),
                                   ("project_file", "project files?"), ("dataset", "datasets?")) if has(w, exception)]
        plain = re.sub(rf"\b(?:{EMPLOYEE_DATA})\b", " ", exception)
        ex_roles = [r for r in ROLE_WORDS if has(ROLE_WORDS[r], plain)]
        ex_classes = [c for c in ("public", "internal", "confidential") if has(c, plain)]
        kinds = sum(map(bool, (ex_types, ex_roles, ex_classes, has("clients?|customers?", plain))))
        if kinds != 1:
            return [], [], [f'Clause {i + 1} has an exception that cannot be expressed: "{exc[0]}"']
        if ex_types:
            rtypes = [k for k in (rtypes or DOCUMENT_TYPES) if k not in ex_types]
        elif ex_roles:
            roles = [r for r in (roles or ("employee", "manager", "admin", "contractor")) if r not in ex_roles]
        elif ex_classes:
            classes = [c for c in (classes or ("public", "internal", "confidential")) if c not in ex_classes]
        else:
            rcpt = [r for r in (rcpt or ["internal", "client", "external"]) if r != "client"]
        if rtypes == [] or roles == [] or (ex_classes and not classes):
            return [], [], [f'Clause {i + 1} excludes everything it applies to: "{raw}"']

    rule = dict(id=f"R{i + 1}", effect=effect, roles=roles, actions=sorted(actions), resource_types=rtypes,
                classifications=classes or None, recipients=rcpt or None, approved=approved,
                employee_data=employee_data, approver_role=approver if effect == "require_approval" else None,
                expires_at=datetime.fromisoformat(until[1]).replace(tzinfo=timezone.utc) if until else None,
                source=raw)

    # Ambiguities --------------------------------------------------------------
    vague = re.search(rf"\b(?:{VAGUE_DATA})\b", body)
    if vague and not classes:
        rule["classifications"] = ["confidential"]
        ask("vague_data", f'What does "{vague[0]}" cover?', vague[0],
            [("confidential", "Only content classified confidential", {"classifications": ["confidential"]}),
             ("nonpublic", "Anything that is not public", {"classifications": ["internal", "confidential"]})],
            "nonpublic" if effect == "deny" else "confidential")
    if emp_match and "confidential" in classes and effect == "deny":
        ask("employee_scope", "Does this protect all employee data, or only employee data classified confidential?",
            f"confidential {emp_match[0]}",
            [("all", "All employee data, whatever its classification", {"classifications": None}),
             ("confidential_only", "Only employee data classified confidential", {"classifications": ["confidential"]})], "all")
    if party:
        ask("vague_party", f'Who counts as "{party[0]}"?', party[0],
            [("client", "Registered client contacts only", {"recipients": ["client"]}),
             ("any_external", "Any external party", {"recipients": ["client", "external"]})],
            "any_external" if effect == "deny" else "client")
    elif outward and effect == "permit":
        ask("external_scope", f'Does "{outward[0]}" include unrecognized outside parties?', outward[0],
            [("client", "No, registered client contacts only", {"recipients": ["client"]}),
             ("any_external", "Yes, any external party", {"recipients": ["client", "external"]})], "client")
    cond = re.search(rf"\b(?:{VAGUE_COND})\b", t)
    if cond:
        ask("vague_condition", f'"{cond[0]}" cannot be checked by a machine. What should happen?', cond[0],
            [("approval", "Ask a manager each time", {"effect": "require_approval", "approver_role": "manager"}),
             ("unconditional", "Apply the rule without that condition", {})],
            "unconditional" if effect == "deny" else "approval")
    if effect == "permit":
        if roles is None and not explicit_everyone:
            ask("missing_role", "The text does not say who may do this. Who is it for?", raw,
                [("managers", "Managers and administrators", {"roles": ["manager", "admin"]}),
                 ("staff", "Employees, managers and administrators", {"roles": ["employee", "manager", "admin"]}),
                 ("everyone", "Everyone, including contractors", {"roles": None})], "managers")
        outbound = bool(set(rcpt) & set(OUTBOUND))
        if disclosing and not rcpt and actions != {"send_internal_message"}:
            ask("missing_recipient", "The text does not say who may receive this. Who can?", raw,
                [("internal", "Internal recipients only", {"recipients": ["internal"]}),
                 ("clients", "Internal recipients and registered clients", {"recipients": ["internal", "client"]}),
                 ("anyone", "Anyone, including unknown external parties", {"recipients": None})], "internal")
            outbound = True
        if outbound and disclosing and not classes and not vague:
            ask("missing_classification", "Does this include confidential content?", raw,
                [("nonconfidential", "No, public and internal content only", {"classifications": ["public", "internal"]}),
                 ("public", "No, public content only", {"classifications": ["public"]}),
                 ("all", "Yes, confidential content too", {"classifications": None})], "public")
        if outbound and "share_document" in actions and "send_external_message" not in actions:
            ask("channel", 'Does "share" also allow emailing the document as an attachment?', "share",
                [("share_only", "No, only sharing through the document system", {}),
                 ("any_channel", "Yes, sharing or emailing", {"actions": sorted(actions | {"send_external_message"})})],
                "share_only")

    rules = [rule]
    if only and effect == "permit":
        named = [r for r in (_role(only[1]), _role(only[2])) if r]
        if named:
            rule["roles"] = named
            others = [r for r in ("employee", "manager", "admin", "contractor") if r not in named]
            rules.append({**rule, "id": f"R{i + 1}b", "effect": "deny", "roles": others})
    return rules, qs, []


def compile_text(text: str, answers: dict[str, str] | None = None, name: str = "policy") -> Draft:
    answers = answers or {}
    rules, questions, errors = [], [], []
    clauses = split_clauses(text)
    if not clauses:
        return Draft(policy=None, questions=[], errors=["The policy text is empty."], clauses=[])
    for i, raw in enumerate(clauses):
        rs, qs, errs = _clause(i, raw)
        errors += errs
        for q in qs:
            chosen = next((o for o in q.options if o.id == answers.get(q.id)), None)
            if chosen:
                q.answer = chosen.id
                for r in rs:
                    # "only X may" adds a mirrored prohibition; who and how strict stay as derived.
                    skip = ("roles", "effect", "approver_role") if r["id"].endswith("b") else ()
                    r.update({k: v for k, v in chosen.patch.items() if k not in skip})
        questions += qs
        rules += rs
    policy = None
    if rules:
        try:
            policy = Policy(name=name, rules=rules, source_text=text)
        except ValidationError as e:
            errors += [f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors()]
    return Draft(policy=policy, questions=questions, errors=errors, clauses=clauses)
