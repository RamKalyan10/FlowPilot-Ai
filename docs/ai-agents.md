# FlowPilot AI — Multi-Agent AI Architecture

## LangGraph Topology (`services/ai`)
1. **Intent Analysis Agent**: Extracts desired outcome, trigger type, applications, required actions, timezone, and missing information.
2. **Requirements & Clarification Agent**: Identifies missing account/target details without fabricating identifiers.
3. **Planning Agent**: Produces an ordered execution plan.
4. **Integration Selection Agent**: Matches requested apps against actually connected workspace integrations.
5. **Workflow Generation Agent**: Outputs structured Workflow JSON (`schemaVersion: "1.0"`).
6. **Validation Agent**: Runs deterministic `jsonschema` + cycle/trigger validation against `packages/contracts/schemas/workflow.schema.json`.
7. **Security Review Agent**: Flags external communications, high-impact HTTP requests, and browser actions.

## Provider-Independent LLM Abstraction
`app/providers/base.py` defines `LLMProvider` (`generate`, `generate_structured`, `classify`, `get_usage`). `ConfigurableLLMProvider` supports `openai`, `anthropic`, and `gemini` via `LLM_PROVIDER`, `LLM_MODEL`, and `LLM_API_KEY`.
