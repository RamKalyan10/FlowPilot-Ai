"""
Grounded FlowPilot AI product knowledge used by the Application Expert Agent.
"""

from app.validators.workflow_validator import load_catalog_snapshot

FLOWPILOT_KNOWLEDGE = {
    "routes": {
        "dashboard": "/dashboard — Workspace overview with workflow counts, 30-day runs, success rate, pending approvals, and recent activity.",
        "generator": "/generate — Natural-language AI Workflow Generator powered by LangGraph.",
        "workflows": "/workflows — Automation Library to search, open, activate, pause, or delete workflows.",
        "editor": "/editor/:workflowId — React Flow visual builder for nodes, edges, config JSON, validation, simulation, test run, live run, and version saving.",
        "integrations": "/integrations — Hub for 36 integrations (OAuth 2.0, API Keys, PATs, Bot Tokens, Databases, and AI Providers like Google Gemini and Groq) with AES-256-GCM credential vault and read_only / read_write / disabled access restrictions.",
        "executions": "/executions — Real-time execution history, node-by-node timing/output/error inspection, AI failure diagnosis, retry, cancel, and inline human approval.",
        "approvals": "/approvals — Human-in-the-loop review queue to approve or reject sensitive writes, external communications, and destructive actions.",
        "templates": "/templates — Pre-built workflow templates ready to clone into your workspace.",
        "analytics": "/analytics — Workspace run volume, failure rate, and usage metrics.",
        "notifications": "/notifications — Workspace alerts for approvals, failures, and workflow events.",
        "settings": "/settings — Workspace name, approval policy toggles (write, external_communication, destructive, high_impact_http), team members/RBAC roles (owner, admin, editor, viewer), and theme.",
    },
    "triggers": {
        "trigger.manual": "Starts manually via Run Live / Test Run or API execute call.",
        "trigger.schedule": "Runs automatically on a standard 5-field Unix cron schedule (minute hour day-of-month month day-of-week, e.g. '0 9 * * 1-5' for weekdays at 9 AM) with an IANA timezone (e.g. 'Asia/Kolkata'). Requires activating the workflow so TiDB schedules sync with the worker poller.",
        "trigger.webhook": "Receives signed HTTP POST payloads at /api/v1/webhooks/incoming/:publicId.",
        "trigger.app_event": "Reacts to external app webhook events (e.g. GitHub issues, Slack events).",
        "trigger.email_event": "Matches incoming Gmail events using a query such as 'from:someone@example.com'.",
        "trigger.database_event": "Controlled polling trigger for configured database sources.",
    },
    "node_categories": [
        "Triggers: trigger.manual, trigger.schedule, trigger.webhook, trigger.app_event, trigger.email_event, trigger.database_event",
        "AI Nodes: ai.generate_text, ai.summarize, ai.classify, ai.extract, ai.structured_output, ai.transform",
        "Logic & Flow: logic.if_else (JSON Logic condition, 'true'/'false' output ports), logic.filter, logic.switch, flow.delay, flow.approval, flow.loop, flow.parallel",
        "Data & HTTP: data.transform (safe template mapping like {{nodes.prev.output}}), http.request (SSRF-protected outbound HTTP)",
        "Integrations: gmail.*, sheets.*, calendar.*, drive.*, github.*, slack.*, notion.*, discord.*, telegram.*, microsoft_outlook.*, zoom.*, todoist.*, asana.*, gitlab.*, bitbucket.*, azure_devops.*, jenkins.*, vercel.*, netlify.*, docker_hub.*, hubspot.*, zoho_crm.*, freshsales.*, microsoft_onedrive.*, dropbox.*, box.*, miro.*, supabase.*, postgresql.*, mysql.*, firebase.*, mongodb_atlas.*, redis.*, google_bigquery.*, tally.*, zoho_books.*, google_gemini.*, groq.*",
    ],
    "execution_modes": {
        "simulate": "Dry-run using fixtures and mock adapters with zero external side effects.",
        "test": "Runs with configured integrations while surfacing side effects and enforcing approval gates.",
        "live": "Production execution persisted in TiDB and MongoDB, enforcing workspace approval policies and integration read/write restrictions.",
    },
    "execution_statuses": {
        "queued": "Created in TiDB with transactional outbox event waiting for BullMQ pickup.",
        "validating": "Worker is verifying workflow definition hash, schema, and permissions.",
        "running": "Actively executing nodes in deterministic order.",
        "waiting_approval": "Paused durably at a sensitive write/communication node awaiting human approval.",
        "waiting": "Paused at a delay or wait state until scheduled continuation.",
        "retrying": "Automatically retrying a transient failure with exponential backoff.",
        "completed": "All reachable nodes finished successfully.",
        "failed": "Execution failed at a node or approval was rejected; inspect Execution History and run AI diagnosis.",
        "cancelled": "Cancelled by a workspace operator.",
        "expired": "Timed out or pending approval expired.",
    },
    "security_and_policies": (
        "All credentials are encrypted with AES-256-GCM in MongoDB credential_vault and never exposed to the frontend or LLMs. "
        "Workspace RBAC roles are owner, admin, editor, viewer. Integrations support read_write, read_only, and disabled restrictions. "
        "Workflow versions are immutable; edits always create a new version."
    ),
}


def build_knowledge_summary(current_page: str = "") -> str:
    route_desc = FLOWPILOT_KNOWLEDGE["routes"].get(current_page, "")
    catalog = load_catalog_snapshot()
    providers_summary = ", ".join(
        f"{p['provider']} ({p['category']})" for p in catalog.get("providers", [])
    )
    lines = [
        f"Current page: {current_page or 'unknown'} ({route_desc})" if route_desc else f"Current page: {current_page or 'unknown'}",
        "Available routes: " + "; ".join(f"{k}: {v}" for k, v in FLOWPILOT_KNOWLEDGE["routes"].items()),
        "Triggers: " + "; ".join(f"{k}: {v}" for k, v in FLOWPILOT_KNOWLEDGE["triggers"].items()),
        "Node categories: " + " | ".join(FLOWPILOT_KNOWLEDGE["node_categories"]),
        f"Registered providers ({len(catalog.get('providers', []))}): {providers_summary}" if providers_summary else "",
        "Execution modes: " + "; ".join(f"{k}: {v}" for k, v in FLOWPILOT_KNOWLEDGE["execution_modes"].items()),
        "Execution statuses: " + "; ".join(f"{k}: {v}" for k, v in FLOWPILOT_KNOWLEDGE["execution_statuses"].items()),
        "Security & Policies: " + FLOWPILOT_KNOWLEDGE["security_and_policies"],
    ]
    return "\n".join(line for line in lines if line)
