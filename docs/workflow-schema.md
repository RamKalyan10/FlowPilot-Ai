# FlowPilot AI — Workflow Definition Schema (`1.0`)

Every workflow in FlowPilot AI is a validated, versioned JSON document conforming to `packages/contracts/schemas/workflow.schema.json`.

## Top-Level Structure

```json
{
  "schemaVersion": "1.0",
  "name": "Daily GitHub Issue Summary",
  "description": "Summarizes new repository issues and emails a report.",
  "trigger": {
    "nodeId": "schedule-1"
  },
  "variables": {
    "reportEmail": "team@example.com"
  },
  "nodes": [
    {
      "id": "schedule-1",
      "type": "trigger.schedule",
      "version": 1,
      "label": "Daily 9am IST",
      "position": { "x": 100, "y": 150 },
      "config": {
        "cron": "0 9 * * *",
        "timezone": "Asia/Kolkata"
      }
    }
  ],
  "edges": [
    {
      "id": "e1",
      "source": "schedule-1",
      "sourcePort": "output",
      "target": "github-1",
      "targetPort": "input"
    }
  ],
  "settings": {
    "executionTimeoutSeconds": 900,
    "errorPolicy": "stop",
    "maxRetries": 2,
    "approvalPolicy": "workspace_default"
  }
}
```

## Validation Rules

1. **Schema Version**: Must be `"1.0"`.
2. **Node Uniqueness**: All `node.id` values must be non-empty unique strings.
3. **Node Registry Membership**: Every `node.type` and `node.version` must exist in the central Node Registry.
4. **Node Config**: Validated against the node type's JSON Schema / Zod schema.
5. **Trigger Existence**: `trigger.nodeId` must reference an existing node whose category is `trigger`.
6. **Edge & Port Integrity**: `source` and `target` must reference existing nodes; `sourcePort` and `targetPort` must exist on the respective node definitions.
7. **Acyclicity**: Ordinary cycles are forbidden. Iteration must use explicit `logic.loop` nodes with `maxIterations` bounds.
8. **Reachability**: All non-trigger nodes must be reachable from `trigger.nodeId` (or flagged as unreachable warnings/errors).
9. **Resource & Safety Limits**:
   - `executionTimeoutSeconds` <= 3600
   - `maxRetries` <= 5
   - Loop `maxIterations` <= 1000
   - Parallel `maxConcurrency` <= 10
10. **Credential References**: Integration nodes must reference an `integrationId` (not raw tokens), and live/test execution verifies the integration belongs to the workspace and is `connected`.
