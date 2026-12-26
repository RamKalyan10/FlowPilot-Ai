import asyncio
import json
import httpx
from typing import Any, Dict, List, Optional
from app.providers.base import LLMProvider
from app.config import settings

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

    def _ensure_configured(self):
        if not self.api_key:
            raise RuntimeError(
                f"LLM provider '{self.provider}' is not configured. Set LLM_API_KEY (or provider-specific key)."
            )

    async def _post_with_retry(self, client: httpx.AsyncClient, url: str, **kwargs) -> httpx.Response:
        last_exc: Optional[Exception] = None
        for attempt in range(3):
            try:
                resp = await client.post(url, **kwargs)
                if resp.status_code not in RETRYABLE_STATUS_CODES:
                    resp.raise_for_status()
                    return resp
                last_exc = httpx.HTTPStatusError(
                    f"HTTP {resp.status_code} from {self.provider}", request=resp.request, response=resp
                )
            except httpx.TransportError as exc:
                last_exc = exc
            await asyncio.sleep(2.0 * (2 ** attempt))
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
                self.usage["calls"] += 1
                self.usage["prompt_tokens"] += data.get("usage", {}).get("input_tokens", 0)
                self.usage["completion_tokens"] += data.get("usage", {}).get("output_tokens", 0)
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

                url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent?key={self.api_key}"
                resp = await self._post_with_retry(client, url, json=body)
                data = resp.json()
                self.usage["calls"] += 1
                return data["candidates"][0]["content"]["parts"][0]["text"]

            # Default: OpenAI / OpenAI-compatible (OpenAI, Groq, OpenRouter, Ollama)
            messages = []
            if system_prompt:
                messages.append({"role": "system", "content": system_prompt})
            messages.append({"role": "user", "content": prompt})

            base_url = (self.base_url_override or settings.llm_base_url).rstrip("/")
            resp = await self._post_with_retry(
                client,
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"},
                json={
                    "model": self.model,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                },
            )
            data = resp.json()
            self.usage["calls"] += 1
            self.usage["prompt_tokens"] += data.get("usage", {}).get("prompt_tokens", 0)
            self.usage["completion_tokens"] += data.get("usage", {}).get("completion_tokens", 0)
            return data["choices"][0]["message"]["content"]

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
                f"{prompt}\n\nJSON Schema:\n{json.dumps(schema)}",
                system_prompt=sys_msg,
                temperature=temperature,
                max_tokens=8192,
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
