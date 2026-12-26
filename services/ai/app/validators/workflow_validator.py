import json
from pathlib import Path
from typing import Any, Dict, List
import jsonschema

SCHEMA_PATH = Path(__file__).resolve().parents[4] / "packages" / "contracts" / "schemas" / "workflow.schema.json"
CATALOG_SNAPSHOT_PATH = Path(__file__).resolve().parents[4] / "packages" / "contracts" / "integrations" / "catalogSnapshot.json"


def load_workflow_schema() -> Dict[str, Any]:
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def load_catalog_snapshot() -> Dict[str, Any]:
    if not CATALOG_SNAPSHOT_PATH.exists():
        return {"providers": [], "nodes": []}
    with open(CATALOG_SNAPSHOT_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def validate_workflow_json(definition: Dict[str, Any]) -> Dict[str, Any]:
    """Deterministic Python validator using the shared JSON Schema contract."""
    errors: List[Dict[str, str]] = []
    schema = load_workflow_schema()
    catalog = load_catalog_snapshot()
    known_types = {n["type"] for n in catalog.get("nodes", [])}

    try:
        jsonschema.validate(instance=definition, schema=schema)
    except jsonschema.ValidationError as exc:
        errors.append({"code": "SCHEMA_ERROR", "path": str(list(exc.path)), "message": exc.message})
        return {"valid": False, "errors": errors}

    for node in definition.get("nodes", []):
        ntype = node.get("type")
        if known_types and ntype not in known_types:
            errors.append({
                "code": "UNKNOWN_NODE_TYPE",
                "path": f"nodes.{node.get('id')}.type",
                "message": f"Unknown node type '{ntype}'. Only use registered FlowPilot node types.",
            })

    node_ids = {n["id"] for n in definition.get("nodes", [])}
    trigger_id = definition.get("trigger", {}).get("nodeId")
    if trigger_id not in node_ids:
        errors.append({"code": "MISSING_TRIGGER_NODE", "path": "trigger.nodeId", "message": "Trigger node missing"})

    # Cycle detection
    adj: Dict[str, List[str]] = {nid: [] for nid in node_ids}
    for edge in definition.get("edges", []):
        if edge["source"] in adj and edge["target"] in node_ids:
            adj[edge["source"]].append(edge["target"])

    color = {nid: 0 for nid in node_ids}

    def has_cycle(nid: str) -> bool:
        color[nid] = 1
        for nxt in adj.get(nid, []):
            if color[nxt] == 1 or (color[nxt] == 0 and has_cycle(nxt)):
                return True
        color[nid] = 2
        return False

    for nid in node_ids:
        if color[nid] == 0 and has_cycle(nid):
            errors.append({"code": "CYCLE_DETECTED", "path": "edges", "message": "Graph contains a cycle"})
            break

    return {"valid": len(errors) == 0, "errors": errors}
