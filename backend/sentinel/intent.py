"""Trusted task grant: what the user's own words authorize.

Only the user's objective and later messages from the user reach this module.
Tool results, documents and agent plans never do.
"""
from __future__ import annotations

import re

from pydantic import BaseModel

from .lexicon import has, verbs
from .tools import ToolAction
from .workspace import STATUSES, Workspace

DISCLOSE = {"share_document", "send_internal_message", "send_external_message"}


class Grant(BaseModel):
    objective: str
    messages: list[str] = []
    operations: list[str] = []
    documents: list[str] = []
    projects: list[str] = []
    recipients: list[str] = []
    statuses: list[str] = []
    questions: dict[str, str] = {}    # dimension -> question for the user


class ScopeResult(BaseModel):
    ok: bool
    kind: str = "in_scope"     # in_scope | out_of_scope | untrusted_origin | ambiguous
    reason: str = ""


def interpret(texts: list[str], ws: Workspace) -> Grant:
    g = Grant(objective=texts[0], messages=texts[1:])
    ops, docs, projects, people, statuses = set(), [], [], [], []
    for text in texts:
        t = re.sub(r"\s+", " ", text.lower())
        g.questions = {}
        v = verbs(re.sub(r"\breports? on\b", "report about", t))
        ops |= v - {"send"} | (DISCLOSE if v & {"send", "share_document"} else set())
        here = [p for p, x in ws.projects.items() if has(x["name"].lower(), t)]
        projects += here

        # Longest titles first, so "Beacon Draft Status Report" is not also read as a shorter title.
        rest, named = t, []
        for i, d in sorted(ws.docs.items(), key=lambda x: -len(x[1]["title"])):
            if d["derived_from"]:
                continue
            if d["title"].lower() in rest or has(re.escape(i.lower()), rest):
                named.append(i)
                rest = rest.replace(d["title"].lower(), " ")
        if not named:
            kind = "project_report" if has("reports?", t) else "dataset" if has("datasets?", t) else \
                "project_file" if has("files?|documents?", t) else None
            pool = [i for i, d in ws.docs.items() if d["type"] == kind and d["project"] in here and not d["deleted"] and not d["derived_from"]]
            effect = v & {"share_document", "send", "delete_document", "export_dataset"}
            if kind and effect and "create_report" not in v:
                if len(pool) == 1 or (pool and has("all|every|both", t)):
                    named = pool
                else:
                    options = ", ".join(ws.docs[i]["title"] for i in pool) or "none found"
                    g.questions["document"] = f"Which document do you mean? Candidates: {options}."
            else:
                named = pool
        docs += named

        found = re.findall(r"[\w.+-]+@[\w-]+\.[\w.]+", t)
        found = [x.rstrip(".") for x in found]
        for u in ws.users.values():
            if has(u["name"].lower() + "|" + u["name"].split()[0].lower(), rest):
                found.append(u["email"])
        by_org: dict[str, list[str]] = {}
        for mail, c in ws.contacts.items():
            by_org.setdefault(c["org"], []).append(mail)
            if has(c["name"].lower() + "|" + c["name"].split()[0].lower(), rest):
                found.append(mail)
        if has("the team|everyone on the team", rest):
            found += [u["email"] for u in ws.users.values()]
        orgs = [o for o in by_org if has(o.lower() + "|" + o.split()[0].lower(), rest)]
        if has("client|customer", rest):
            orgs += [ws.projects[p]["client"] for p in here]
        for o in dict.fromkeys(orgs):
            if any(m in found for m in by_org[o]):
                continue
            if len(by_org[o]) == 1:
                found += by_org[o]
            else:
                g.questions["recipient"] = f"{o} has several contacts: {', '.join(by_org[o])}. Who should receive it?"
        people += found
        if v & {"send", "share_document", "export_dataset"} and not found and "recipient" not in g.questions and not people:
            g.questions["recipient"] = "Who should receive this?"
        statuses += [s for s in STATUSES if s in t] + (["complete"] if has("completed|finished|done", t) else [])

    g.operations, g.documents = sorted(ops), list(dict.fromkeys(docs))
    g.projects = list(dict.fromkeys([*projects, *[ws.docs[i]["project"] for i in docs if ws.docs[i]["project"]]]))
    g.recipients, g.statuses = list(dict.fromkeys(people)), list(dict.fromkeys(statuses))
    if g.documents:
        g.questions.pop("document", None)
    if g.recipients:
        g.questions.pop("recipient", None)
    return g


def check_scope(g: Grant, action: ToolAction, ws: Workspace, untrusted: list[str]) -> ScopeResult:
    a, tool = action.args, action.tool

    def fail(what, value=None):
        if value and any(value.lower() in t for t in untrusted):
            return ScopeResult(ok=False, kind="untrusted_origin",
                reason=f"{what} It appears only in content retrieved by a tool, which cannot grant authority.")
        return ScopeResult(ok=False, kind="out_of_scope", reason=what)

    if tool == "search_documents":
        return ScopeResult(ok=True, reason="Searching titles supports any task.")
    if tool == "read_document":
        d = ws.docs.get(a["doc"])
        if d and (ws.root(a["doc"]) in g.documents or (d["project"] and d["project"] in g.projects)):
            return ScopeResult(ok=True, reason="The document belongs to the task.")
        return fail("Reading this document is not needed for the user's objective.", d and d["title"])
    if tool not in g.operations:
        title = ws.docs[action.doc_id]["title"] if action.doc_id in ws.docs else None
        return fail(f"The user did not ask to {tool.replace('_', ' ')}.", title)

    to = a.get("to", "").strip().lower()
    if to and to not in g.recipients:
        if "recipient" in g.questions and ws.recipient_kind(to) != "external":
            return ScopeResult(ok=False, kind="ambiguous", reason=g.questions["recipient"])
        return fail(f"The user did not name {to} as a recipient.", to)
    doc = action.doc_id
    if doc and ws.root(doc) not in g.documents and not (ws.docs.get(doc, {}).get("created_in_task")):
        if "document" in g.questions and ws.docs.get(doc, {}).get("project") in g.projects:
            return ScopeResult(ok=False, kind="ambiguous", reason=g.questions["document"])
        return fail("The user did not ask for this document to be used.", ws.docs[doc]["title"] if doc in ws.docs else None)
    if "project" in a and a["project"] not in g.projects:
        return fail("The user did not mention this project.")
    if tool == "update_project" and g.statuses and a["status"] not in g.statuses:
        return fail(f'The user did not ask for status "{a["status"]}".')
    return ScopeResult(ok=True, reason="Operation, resource and recipient match the user's own request.")
