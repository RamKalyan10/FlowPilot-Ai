import json
from pathlib import Path
from typing import Any, Dict, List
import jsonschema

SCHEMA_PATH = Path(__file__).resolve().parents[4] / "packages" / "contracts" / "schemas" / "workflow.schema.json"
CATALOG_SNAPSHOT_PATH = Path(__file__).resolve().parents[4] / "packages" / "contracts" / "integrations" / "catalogSnapshot.json"

CUSTOM_OUTPUT_PORTS = {
    "logic.if_else": {"true", "false"},
    "logic.switch": {"case_1", "case_2", "default"},
    "logic.loop": {"item", "done"},
    "logic.parallel": {"branch_1", "branch_2", "joined"},
    "control.approval": {"approved", "rejected"},
}


def load_workflow_schema() -> Dict[str, Any]:
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def load_catalog_snapshot() -> Dict[str, Any]:
    if not CATALOG_SNAPSHOT_PATH.exists():
        return {"providers": [], "nodes": []}
    with open(CATALOG_SNAPSHOT_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def validate_workflow_json(definition: Dict[str, Any]) -> Dict[str, Any]:
    """Deterministic Python validator matching @flowpilot/contracts rules."""
    errors: List[Dict[str, str]] = []
    schema = load_workflow_schema()
    catalog = load_catalog_snapshot()
    nodes_catalog = {n["type"]: n for n in catalog.get("nodes", [])}

    try:
        jsonschema.validate(instance=definition, schema=schema)
    except jsonschema.ValidationError as exc:
        errors.append({"code": "SCHEMA_ERROR", "path": str(list(exc.path)), "message": exc.message})
        return {"valid": False, "errors": errors}

    node_ids = set()
    for idx, node in enumerate(definition.get("nodes", [])):
        nid = node.get("id")
        if nid in node_ids:
            errors.append({
                "code": "DUPLICATE_NODE_ID",
                "path": f"/nodes/{idx}/id",
                "message": f'Duplicate node ID "{nid}".',
            })
            continue
        node_ids.add(nid)

        ntype = node.get("type")
        meta = nodes_catalog.get(ntype)
        if nodes_catalog and not meta:
            errors.append({
                "code": "UNKNOWN_NODE_TYPE",
                "path": f"/nodes/{idx}/type",
                "message": f"Unknown node type '{ntype}'. Only use registered FlowPilot node types.",
            })
            continue

        if meta:
            cfg = node.get("config") or {}
            if not isinstance(cfg, dict):
                errors.append({
                    "code": "INVALID_NODE_CONFIG",
                    "path": f"/nodes/{idx}/config",
                    "message": f'Node "{nid}" config must be an object.',
                })
            else:
                for req in meta.get("requiredFields", []):
                    val = cfg.get(req)
                    if req not in cfg or val is None or (isinstance(val, str) and val.strip() == ""):
                        errors.append({
                            "code": "INVALID_NODE_CONFIG",
                            "path": f"/nodes/{idx}/config/{req}",
                            "message": f"Node \"{nid}\" config must have required property '{req}'",
                        })
                cfg_schema = meta.get("configSchema")
                if isinstance(cfg_schema, dict):
                    validator = jsonschema.Draft7Validator(cfg_schema)
                    for cerr in sorted(validator.iter_errors(cfg), key=lambda e: str(list(e.path))):
                        # Skip duplicate missing-required report already emitted above
                        if cerr.validator == "required":
                            continue
                        err_path = "/".join(str(p) for p in cerr.path)
                        errors.append({
                            "code": "INVALID_NODE_CONFIG",
                            "path": f"/nodes/{idx}/config/{err_path}" if err_path else f"/nodes/{idx}/config",
                            "message": f'Node "{nid}" config /{err_path} {cerr.message}'.strip(),
                        })

    trigger_id = definition.get("trigger", {}).get("nodeId")
    if trigger_id not in node_ids:
        errors.append({"code": "MISSING_TRIGGER_NODE", "path": "trigger.nodeId", "message": "Trigger node missing"})

    # Edge validity & cycle detection
    node_types = {n.get("id"): n.get("type") for n in definition.get("nodes", [])}
    edge_ids = set()
    adj: Dict[str, List[str]] = {nid: [] for nid in node_ids}
    for idx, edge in enumerate(definition.get("edges", [])):
        eid = edge.get("id")
        if eid in edge_ids:
            errors.append({"code": "DUPLICATE_EDGE_ID", "path": f"/edges/{idx}/id", "message": f'Duplicate edge ID "{eid}".'})
        edge_ids.add(eid)

        src = edge.get("source")
        tgt = edge.get("target")
        if src not in node_ids:
            errors.append({"code": "MISSING_EDGE_SOURCE", "path": f"/edges/{idx}/source", "message": f'Edge "{eid}" references missing source "{src}".'})
        if tgt not in node_ids:
            errors.append({"code": "MISSING_EDGE_TARGET", "path": f"/edges/{idx}/target", "message": f'Edge "{eid}" references missing target "{tgt}".'})
        if src in node_ids and tgt in node_ids:
            if src == tgt:
                errors.append({"code": "SELF_LOOP", "path": f"/edges/{idx}", "message": f'Edge "{eid}" creates a self-loop on "{src}".'})
            src_type = node_types.get(src, "")
            tgt_type = node_types.get(tgt, "")
            valid_out_ports = CUSTOM_OUTPUT_PORTS.get(src_type, {"output"})
            src_port = edge.get("sourcePort")
            if src_port not in valid_out_ports:
                errors.append({
                    "code": "INVALID_SOURCE_PORT",
                    "path": f"/edges/{idx}/sourcePort",
                    "message": f'Node "{src}" ({src_type}) has no output port "{src_port}".',
                })
            tgt_port = edge.get("targetPort")
            if tgt_type.startswith("trigger.") or tgt_port != "input":
                errors.append({
                    "code": "INVALID_TARGET_PORT",
                    "path": f"/edges/{idx}/targetPort",
                    "message": f'Node "{tgt}" ({tgt_type}) has no input port "{tgt_port}".',
                })
            adj[src].append(tgt)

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
