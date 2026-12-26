# FlowPilot Copilot Agents (`services/ai/app/copilot/`)

## LangGraph Orchestrator (`build_copilot_graph`)

Implemented in `services/ai/app/copilot/orchestrator.py`:

1. **Intent Detection Node (`classify_intent`)**: Classifies requests into 20 explicit intents across Build (`workflow.create`, `workflow.modify`, `workflow.validate`, `workflow.simulate`, `workflow.test`), Navigate (`navigation.go_to_page`, `navigation.find_resource`, `execution.search`, `approval.list`, `integration.connect`), Help (`execution.explain`, `integration.troubleshoot`, `help.feature`, `help.documentation`), and General Conversation.
2. **Workflow Architect Node (`workflow_architect_node`)**:
   - Extracts and merges conversational clarification answers into `taskState`.
   - Reuses the existing `build_generation_graph(llm)` pipeline and `validate_workflow_json` schema validator when all essential details are gathered.
   - Handles conversational workflow edits (`workflow.modify`), producing validated `workflowChangeProposal` objects with before/after summaries.
3. **Navigation & Application Operator Node (`navigation_operator_node`)**: Resolves allowlisted `routeKey` targets (`COPILOT_ROUTE_REGISTRY`) and real workspace resource IDs (`workflows`, `recentRuns`, `pendingApprovals`) without inventing IDs or URLs.
4. **Troubleshooting Agent Node (`troubleshooting_agent_node`)**: Analyzes real run failures and integration errors and schedules read/diagnostic tools (`get_run_details`, `diagnose_failed_run`, `check_integration_health`).
5. **Application Expert Node (`application_expert_node`)**: Grounded in `services/ai/app/copilot/knowledge.py` and verified workspace context.
6. **Tool Synthesis Node (`synthesize_with_tools_node`)**: Synthesizes verified backend tool outputs into concise Markdown.
7. **Policy Review Node (`policy_review_node`)**: Tags high-risk tool calls for server-side confirmation (`actionPolicy.js`).
