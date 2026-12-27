# AI subsystem (dormant)

The backend retains the stateless proposal subsystem and it is dormant in the current active deployment. Normal festival operations use the managed API and delivery services.

## Preserved architecture

The designed pipeline is Discord source preservation → per-group bucket processing → relevance classification → proposal drafting → backend validation → human review → task. Model functions return request/response data only. They do not write the database or create/change tasks. The backend validates output and owns authoritative state. Human review is required before a proposal becomes a task. Buckets are processing boundaries, not conversations or tasks. Failed or malformed execution is an error, never a valid irrelevant result.

Before every future model call, required identifiers and personal data must be masked under NFR-SEC-04/EIR-03. Source messages remain preserved; model output is derived data. Model ID and version, prompt version, processing attempts and reviewer corrections are traceable. Current SRS AI requirements remain authoritative even while this subsystem is inactive.

## Interfaces present in the repository

`backend/ai/` contains the HTTP adapter and factory. It uses the stateless contract `POST /v1/relevance`, `POST /v1/proposals`, and `GET /healthz`. Model ID, model version and prompt version travel with each response.

The standalone `model_service/`, its prompts, dedicated tests and Linux service template are local development files. Existing copies were kept in place when Git tracking ended. To recover these files into a fresh checkout’s working tree:

```powershell
git restore --source=b777302 --worktree -- model_service deploy/linux/asec-model.service tests/model_service_helpers.py ':(glob)tests/test_model_service*.py'
```

The standalone service supports deterministic fake mode and Ollama. Its local `try`, `compare`, and `realcheck` tools use synthetic or explicitly approved masked data and local checkpoint files.

If an owner later authorizes activation, backend settings include `AI_BASE_URL`, `AI_MODEL_ID`, `AI_PROMPT_VERSION`, optional bearer `AI_API_KEY`, timeout/attempt limits and per-stage URL/key/model/path overrides. Model-service settings include `MODEL_SERVICE_MODE`, bind host/port, API key, prompt version, and Ollama URL/model/resource limits. Keep the service bound to loopback when co-located; if separated, restrict it to the backend host with a firewall and authentication. Never expose it on the public API proxy. The default AI mode is off; setting endpoint/model values changes behavior and requires explicit activation review. These names describe implementation interfaces, not ordinary deployment configuration.

## Reactivation boundary

Any future owner-approved activation needs an explicit deployment plan, privacy and data-handling review, masked evaluation set, independently verified model/provider configuration, quality and latency evidence, and checks for the stateless API boundary. Collect current quality and latency evidence before activation.
