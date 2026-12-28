import asyncio
import json
import time
import httpx
from typing import Any, Dict, List, Optional
from opentelemetry import trace
from app.providers.base import LLMProvider
from app.config import settings
from app.observability import (
    AI_MODEL_INVOCATIONS_TOTAL,
    AI_MODEL_LATENCY_SECONDS,
    AI_PROVIDER_ERRORS_TOTAL,
    record_token_usage,
)

_llm_tracer = trace.get_tracer("flowpilot-ai.llm")

RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


class ConfigurableLLMProvider(LLMProvider):
    """
    Provider-independent adapter supporting OpenAI, Anthropic, and Gemini
    through standard HTTP APIs configured via environment variables.
    """

    def __init__(
        self,
        provider: Optional[str] = None,
        model: Optional[str] = None,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
    ):
        raw_provider = (provider or settings.llm_provider).lower()
        if raw_provider == "google_gemini":
            raw_provider = "gemini"
        self.provider = raw_provider
        self.base_url_override = base_url or (
            "https://api.groq.com/openai/v1" if self.provider == "groq" else None
        )
        default_model = settings.llm_model
        if self.provider == "gemini" and not model and "llama" in (default_model or "").lower():
            default_model = "gemini-2.5-flash"
        elif self.provider == "groq" and not model and "gemini" in (default_model or "").lower():
            default_model = "llama-3.3-70b-versatile"
        self.model = model or default_model
        self.api_key = (
            api_key
            or settings.llm_api_key
            or (settings.openai_api_key if self.provider in ("openai", "groq") else "")
            or (settings.anthropic_api_key if self.provider == "anthropic" else "")
            or (settings.gemini_api_key if self.provider == "gemini" else "")
        )
        self.usage = {"prompt_tokens": 0, "completion_tokens": 0, "calls": 0}
        self._rate_limited_until: Dict[str, float] = {}

    _discovered_models_cache: Dict[str, tuple[float, List[str]]] = {}

    def _ensure_configured(self):
        if not self.api_key:
            raise RuntimeError(
                f"LLM provider '{self.provider}' is not configured. Set LLM_API_KEY (or provider-specific key)."
            )

    @staticmethod
    def _extract_error_detail(resp: httpx.Response) -> str:
        try:
            payload = resp.json()
            err = payload.get("error") if isinstance(payload, dict) else None
            if isinstance(err, dict) and err.get("message"):
                return str(err["message"])
            if isinstance(payload, dict) and payload.get("detail"):
                return str(payload["detail"])
        except Exception:
            pass
        return (resp.text or "").strip()[:300]

    @staticmethod
    def _parse_retry_after(resp: httpx.Response) -> Optional[float]:
        raw = resp.headers.get("retry-after") or resp.headers.get("Retry-After")
        if not raw:
            return None
        try:
            return max(0.0, float(raw))
        except ValueError:
            return None

    _GROQ_PREFERRED_FALLBACKS = (
        "qwen/qwen3.8-27b",
        "openai/gpt-oss-20b",
        "llama-3.3-70b-versatile",
        "meta-llama/llama-4-scout-17b-16e-instruct",
        "llama-3.1-8b-instant",
    )
    _NON_CHAT_MODEL_MARKERS = ("whisper", "orpheus", "prompt-guard", "safeguard", "tts", "stt", "guard")

    async def _discover_groq_fallbacks(self, client: httpx.AsyncClient, base_url: str) -> List[str]:
        now = asyncio.get_running_loop().time()
        cached = self._discovered_models_cache.get(base_url)
        if cached and cached[0] > now:
            return cached[1]
        if not hasattr(client, "get"):
            return list(self._GROQ_PREFERRED_FALLBACKS)
        try:
            res = await client.get(
                f"{base_url}/models",
                headers={"Authorization": f"Bearer {self.api_key}"},
            )
            if res.status_code == 200:
                data = res.json().get("data", [])
                live_ids = [
                    m["id"]
                    for m in data
                    if isinstance(m, dict)
                    and isinstance(m.get("id"), str)
                    and not any(mark in m["id"].lower() for mark in self._NON_CHAT_MODEL_MARKERS)
                ]
                if live_ids:
                    ordered = [m for m in self._GROQ_PREFERRED_FALLBACKS if m in live_ids]
                    ordered.extend(m for m in live_ids if m not in ordered)
                    self._discovered_models_cache[base_url] = (now + 300.0, ordered)
                    return ordered
        except Exception:
            pass
        return list(self._GROQ_PREFERRED_FALLBACKS)

    async def _openai_models_to_try(self, client: httpx.AsyncClient, base_url: str) -> List[str]:
        candidates = [self.model]
        if "groq.com" in base_url.lower() or self.provider == "groq":
            for fb in await self._discover_groq_fallbacks(client, base_url):
                if fb not in candidates:
                    candidates.append(fb)
        now = asyncio.get_running_loop().time()
        available = [m for m in candidates if self._rate_limited_until.get(m, 0.0) <= now]
        return available or candidates

    async def _post_with_retry(
        self,
        client: httpx.AsyncClient,
        url: str,
        *,
        fast_failover_on_429: bool = False,
        **kwargs,
    ) -> httpx.Response:
        last_exc: Optional[Exception] = None
        max_attempts = 2 if fast_failover_on_429 else 3
        for attempt in range(max_attempts):
            try:
                resp = await client.post(url, **kwargs)
                if resp.status_code not in RETRYABLE_STATUS_CODES:
                    resp.raise_for_status()
                    return resp
                detail = self._extract_error_detail(resp)
                msg = f"HTTP {resp.status_code} from {self.provider}" + (f": {detail}" if detail else "")
                last_exc = httpx.HTTPStatusError(msg, request=resp.request, response=resp)
                retry_after = self._parse_retry_after(resp)
                if fast_failover_on_429 and resp.status_code == 429 and (retry_after is None or retry_after > 2.5):
                    break
                delay = min(retry_after if retry_after is not None else 1.5 * (2 ** attempt), 5.0)
            except httpx.TransportError as exc:
                last_exc = exc
                delay = 1.5 * (2 ** attempt)
            await asyncio.sleep(delay)
        if last_exc:
            raise last_exc
        raise RuntimeError("LLM request failed after retries")

    async def generate(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        temperature: float = 0.2,
        max_tokens: int = 1500,
        json_mode: bool = False,
    ) -> str:
        self._ensure_configured()
        call_start = time.perf_counter()
        active_model = self.model
        with _llm_tracer.start_as_current_span(
            "llm.generate",
            attributes={"llm.provider": self.provider, "llm.model": self.model},
        ):
            try:
                async with httpx.AsyncClient(timeout=40.0) as client:
                    if self.provider == "anthropic":
                        resp = await self._post_with_retry(
                            client,
                            "https://api.anthropic.com/v1/messages",
                            headers={
                                "x-api-key": self.api_key,
                                "anthropic-version": "2023-06-01",
                                "content-type": "application/json",
                            },
                            json={
                                "model": self.model,
                                "max_tokens": max_tokens,
                                "temperature": temperature,
                                "system": system_prompt or "You are FlowPilot AI.",
                                "messages": [{"role": "user", "content": prompt}],
                            },
                        )
                        data = resp.json()
                        usage = data.get("usage", {})
                        in_tok = int(usage.get("input_tokens", 0) or 0)
                        out_tok = int(usage.get("output_tokens", 0) or 0)
                        self.usage["calls"] += 1
                        self.usage["prompt_tokens"] += in_tok
                        self.usage["completion_tokens"] += out_tok
                        AI_MODEL_INVOCATIONS_TOTAL.labels(provider=self.provider, model=active_model, result="success").inc()
                        AI_MODEL_LATENCY_SECONDS.labels(provider=self.provider, model=active_model).observe(time.perf_counter() - call_start)
                        record_token_usage(self.provider, active_model, in_tok, out_tok)
                        return data["content"][0]["text"]

                    if self.provider == "gemini":
                        gen_config: Dict[str, Any] = {"temperature": temperature, "maxOutputTokens": max_tokens}
                        if json_mode:
                            gen_config["responseMimeType"] = "application/json"
                        body: Dict[str, Any] = {
                            "contents": [{"parts": [{"text": prompt}]}],
                            "generationConfig": gen_config,
                        }
                        if system_prompt:
                            body["systemInstruction"] = {"parts": [{"text": system_prompt}]}

                        clean_model = str(self.model or "gemini-2.5-flash").strip()
                        if clean_model.startswith("gemini-1.5-pro"):
                            clean_model = "gemini-2.5-pro"
                        elif clean_model.startswith(("gemini-1.5-flash", "gemini-1.0")) or clean_model == "gemini-pro":
                            clean_model = "gemini-2.5-flash"
                        active_model = clean_model
                        try:
                            url = f"https://generativelanguage.googleapis.com/v1beta/models/{clean_model}:generateContent?key={self.api_key}"
                            resp = await self._post_with_retry(client, url, json=body)
                        except httpx.HTTPStatusError as exc:
                            if clean_model != "gemini-2.5-flash" and exc.response is not None and exc.response.status_code == 404:
                                active_model = "gemini-2.5-flash"
                                url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={self.api_key}"
                                resp = await self._post_with_retry(client, url, json=body)
                            else:
                                raise
                        data = resp.json()
                        meta = data.get("usageMetadata", {}) if isinstance(data, dict) else {}
                        in_tok = int(meta.get("promptTokenCount", 0) or 0)
                        out_tok = int(meta.get("candidatesTokenCount", 0) or 0)
                        self.usage["calls"] += 1
                        self.usage["prompt_tokens"] += in_tok
                        self.usage["completion_tokens"] += out_tok
                        AI_MODEL_INVOCATIONS_TOTAL.labels(provider=self.provider, model=active_model, result="success").inc()
                        AI_MODEL_LATENCY_SECONDS.labels(provider=self.provider, model=active_model).observe(time.perf_counter() - call_start)
                        record_token_usage(self.provider, active_model, in_tok, out_tok)
                        return data["candidates"][0]["content"]["parts"][0]["text"]

                    # Default: OpenAI / OpenAI-compatible (OpenAI, Groq, OpenRouter, Ollama)
                    messages = []
                    if system_prompt:
                        messages.append({"role": "system", "content": system_prompt})
                    messages.append({"role": "user", "content": prompt})

                    base_url = (self.base_url_override or settings.llm_base_url).rstrip("/")
                    models_to_try = await self._openai_models_to_try(client, base_url)
                    last_exc: Optional[Exception] = None
                    resp: Optional[httpx.Response] = None
                    content: str = ""
                    for idx, model_name in enumerate(models_to_try):
                        active_model = model_name
                        has_fallback = idx < len(models_to_try) - 1
                        try:
                            resp = await self._post_with_retry(
                                client,
                                f"{base_url}/chat/completions",
                                fast_failover_on_429=has_fallback,
                                headers={"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"},
                                json={
                                    "model": model_name,
                                    "messages": messages,
                                    "temperature": temperature,
                                    "max_tokens": max_tokens,
                                },
                            )
                            data = resp.json()
                            content = (data["choices"][0]["message"].get("content") or "").strip()
                            if not content and has_fallback:
                                resp = None
                                continue
                            break
                        except httpx.HTTPStatusError as exc:
                            last_exc = exc
                            status = exc.response.status_code if exc.response is not None else 0
                            if status in (400, 404, 429, 503):
                                retry_after = self._parse_retry_after(exc.response)
                                cooldown = 300.0 if status == 404 else min(max(retry_after or 30.0, 10.0), 60.0)
                                self._rate_limited_until[model_name] = asyncio.get_running_loop().time() + cooldown
                                if has_fallback:
                                    continue
                            raise
                    if resp is None:
                        if last_exc:
                            raise last_exc
                        raise RuntimeError("LLM request failed after retries")
                    usage = data.get("usage", {})
                    in_tok = int(usage.get("prompt_tokens", 0) or 0)
                    out_tok = int(usage.get("completion_tokens", 0) or 0)
                    self.usage["calls"] += 1
                    self.usage["prompt_tokens"] += in_tok
                    self.usage["completion_tokens"] += out_tok
                    AI_MODEL_INVOCATIONS_TOTAL.labels(provider=self.provider, model=active_model, result="success").inc()
                    AI_MODEL_LATENCY_SECONDS.labels(provider=self.provider, model=active_model).observe(time.perf_counter() - call_start)
                    record_token_usage(self.provider, active_model, in_tok, out_tok)
                    return content
            except Exception as exc:
                AI_MODEL_INVOCATIONS_TOTAL.labels(provider=self.provider, model=active_model, result="error").inc()
                AI_MODEL_LATENCY_SECONDS.labels(provider=self.provider, model=active_model).observe(time.perf_counter() - call_start)
                if isinstance(exc, httpx.HTTPStatusError) and exc.response is not None:
                    sc = exc.response.status_code
                    err_type = "rate_limit" if sc == 429 else "auth_error" if sc in (401, 403) else "http_5xx" if sc >= 500 else "http_4xx"
                elif isinstance(exc, httpx.TimeoutException):
                    err_type = "timeout"
                elif isinstance(exc, httpx.TransportError):
                    err_type = "network_error"
                elif isinstance(exc, RuntimeError):
                    err_type = "config_error"
                else:
                    err_type = "provider_error"
                AI_PROVIDER_ERRORS_TOTAL.labels(provider=self.provider, model=active_model, error_type=err_type).inc()
                raise

    async def generate_structured(
        self,
        prompt: str,
        schema: Dict[str, Any],
        system_prompt: Optional[str] = None,
        temperature: float = 0.1,
    ) -> Dict[str, Any]:
        sys_msg = (
            (system_prompt or "")
            + "\nRespond ONLY with valid JSON matching the requested schema. Do not include markdown fences."
        ).strip()
        last_err: Optional[Exception] = None
        for _ in range(3):
            raw = await self.generate(
                f"{prompt}\n\nJSON Schema:\n{json.dumps(schema, separators=(',', ':'))}",
                system_prompt=sys_msg,
                temperature=temperature,
                max_tokens=3072,
                json_mode=True,
            )
            cleaned = raw.strip()
            if cleaned.startswith("```"):
                cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else cleaned[3:]
                if cleaned.endswith("```"):
                    cleaned = cleaned[:-3]
            try:
                return json.loads(cleaned.strip())
            except json.JSONDecodeError as exc:
                last_err = exc
        raise last_err or ValueError("Failed to parse structured JSON from LLM")

    async def classify(self, text: str, categories: List[str], guidance: str = "") -> str:
        prompt = f"Classify the following text into exactly one of {categories}.\n{guidance}\n\nText:\n{text}\n\nReturn JSON: {{\"category\": \"...\"}}"
        res = await self.generate_structured(
            prompt,
            {"type": "object", "properties": {"category": {"type": "string"}}, "required": ["category"]},
        )
        cat = res.get("category", "")
        return cat if cat in categories else categories[0]

    def get_usage(self) -> Dict[str, int]:
        return dict(self.usage)
