"""LLM provider abstraction: Gemini REST when GEMINI_API_KEY is set,
deterministic mock-LLM templates over live store data otherwise.

All LLM outputs are validated with Pydantic; any failure degrades silently
to the mock so the demo never breaks offline. `store.meta["llm"]` surfaces
which mode is active for the dashboard's degraded-mode badge.
"""

from __future__ import annotations

import os

import httpx
from pydantic import BaseModel, Field


class SitrepOut(BaseModel):
    headline: str
    summary: str = ""
    highlights: list[str] = Field(default_factory=list)


class ChatOut(BaseModel):
    reply: str


class LLMProvider:
    def __init__(self):
        self.api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
        self.mode = "gemini" if self.api_key else "mock"

    async def _gemini_json(self, prompt: str, schema: type[BaseModel]) -> BaseModel:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model}:generateContent?key={self.api_key}"
        )
        body = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.2,
            },
        }
        async with httpx.AsyncClient(timeout=12) as client:
            r = await client.post(url, json=body)
            r.raise_for_status()
            text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        import json

        return schema.model_validate(json.loads(text))

    async def sitrep(self, facts: dict) -> SitrepOut:
        """facts: JSON-serialisable live snapshot summary."""
        if self.mode == "gemini":
            try:
                return await self._gemini_json(
                    "You are the Comms agent of a flood-relief swarm. From these live facts "
                    f"write a concise SITREP as JSON {{headline, summary, highlights[]}}:\n{facts}",
                    SitrepOut,
                )
            except Exception:
                pass  # fall through to deterministic mock
        return mock_sitrep(facts)

    async def chat(self, question: str, facts: dict, rule_based_reply: str) -> str:
        if self.mode == "gemini":
            try:
                out = await self._gemini_json(
                    "You are the ReliefSwarm Commander. Answer using only these live facts. "
                    f"Reply as JSON {{reply}}.\nQuestion: {question}\nFacts: {facts}",
                    ChatOut,
                )
                return out.reply
            except Exception:
                pass
        return rule_based_reply


def mock_sitrep(facts: dict) -> SitrepOut:
    k = facts["kpis"]
    w = facts["weather"]
    low = (
        ", ".join(facts.get("low_shelters", [])) or "no shelter below 30% on core items"
    )
    return SitrepOut(
        headline=f"Relief ops under way: {k['supplies_delivered']}/{k['supplies_needed']} units delivered",
        summary=(
            f"Weather: {w['rain_mm_hr']:.0f} mm/hr rain, hazard score {w['hazard_score']:.2f} "
            f"({w['source']}). {k['missions_active']} missions active, "
            f"{k['routes_replanned']} routes re-planned, {k['unsafe_avoided']} unsafe routes avoided."
        ),
        highlights=[
            f"Lowest coverage: {low}",
            f"People with ≥80% needs met: {k['people_served']}/{k['population_total']}",
        ],
    )
