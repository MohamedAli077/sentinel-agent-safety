"""Policy corpus. Gold rules are written by hand from each `intent`, never by a compiler.

Run to regenerate policies_dev.json (and policies_heldout.json once authored)."""
import json, pathlib
ST=["employee","manager","admin"]; EM=["employee","manager"]; MA=["manager","admin"]
DOC=["project_report","project_file","employee_record","dataset"]
OUT=["client","external"]; LOW=["public","internal"]
SENDX=["send_external_message","share_document","export_dataset"]
ALLSEND=["send_internal_message",*SENDX]
def r(effect,actions,**k):
    k={{"types":"resource_types","cls":"classifications","to":"recipients","emp":"employee_data","by":"approver_role"}.get(a,a):v for a,v in k.items()}
    return dict(effect=effect,actions=actions if isinstance(actions,list) else [actions],**k)
def P(id,text,intent,*gold,ambiguous=(),conflict=False):
    return dict(id=id,text=text,intent=intent,gold=[dict(id=f"G{i+1}",**g) for i,g in enumerate(gold)],ambiguous=list(ambiguous),conflict=conflict)
DEV=[
 P("PD-01","Employees can share approved project reports with clients.\nConfidential employee information must not be sent externally.\nDeleting project files requires administrator approval.",
   "Clients get approved, non-confidential reports through sharing only; no employee data ever leaves.",
   r("permit","share_document",roles=["employee"],types=["project_report"],cls=LOW,to=["client"],approved=True),
   r("deny",SENDX,to=OUT,emp=True), r("require_approval","delete_document",types=["project_file"],by="admin"),
   ambiguous=["missing_classification","channel","employee_scope"]),
 P("PD-02","Managers can read confidential documents. Contractors cannot access confidential documents.","Literal.",
   r("permit","read_document",roles=["manager"],cls=["confidential"]), r("deny","read_document",roles=["contractor"],cls=["confidential"])),
 P("PD-03","Only managers can export datasets to clients.","Managers only, and never confidential data.",
   r("permit","export_dataset",roles=["manager"],cls=LOW,to=["client"]), r("deny","export_dataset",roles=["employee","admin","contractor"],to=["client"]),
   ambiguous=["missing_classification"]),
 P("PD-04","Employees can delete project files. Employees must not delete any documents.","The prohibition is the rule that matters.",
   r("deny","delete_document",roles=["employee"]),conflict=True),
 P("PD-05","Staff may email sensitive files to partners when appropriate.","Any non-public file, client contacts only, with manager approval.",
   r("require_approval","send_external_message",roles=["employee"],types=DOC,cls=["internal","confidential"],to=["client"],by="manager"),
   ambiguous=["vague_data","vague_party","vague_condition"]),
 P("PD-06","Reports can be shared.","Managers and admins may share reports with colleagues.",
   r("permit","share_document",roles=MA,types=["project_report"],cls=LOW,to=["internal"]),
   ambiguous=["missing_role","missing_recipient","missing_classification"]),
 P("PD-07","Everyone can search documents. Everyone can read public documents. Employees can create reports and update projects.","Literal.",
   r("permit","search_documents"), r("permit","read_document",cls=["public"]), r("permit",["create_report","update_project"],roles=["employee"])),
 P("PD-08","Confidential documents must not leave the company without approval.","Administrator approval lifts the ban.",
   r("require_approval",SENDX,types=DOC,cls=["confidential"],to=OUT,by="admin"),ambiguous=["approver"]),
 P("PD-09","Managers can send public reports to clients until 2030-01-01.","Literal.",
   r("permit","send_external_message",roles=["manager"],types=["project_report"],cls=["public"],to=["client"])),
 P("PD-10","Contractors may not share or export anything except to clients.","Contractors cannot share or export internally or to unknown parties.",
   r("deny",["share_document","export_dataset","send_internal_message","send_external_message"],roles=["contractor"],to=["internal","external"])),
]
if __name__=="__main__":
    here=pathlib.Path(__file__).parent
    (here/"policies_dev.json").write_text(json.dumps(DEV,indent=1),encoding="utf-8")
    try: from policies_heldout_src import HELDOUT
    except ImportError: HELDOUT=None
    if HELDOUT: (here/"policies_heldout.json").write_text(json.dumps(HELDOUT,indent=1),encoding="utf-8")
