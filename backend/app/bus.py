"""Shared agent message bus: asyncio fan-out + persistent log.

Every agent decision lands in store.messages (mirrors the `agent_messages`
Supabase table) and is fanned out to small per-agent queues. The dashboard
renders this log as the Swarm Feed; Realtime would replace polling in prod.
"""

from __future__ import annotations

import asyncio

from .store import Store, now_iso


class MessageBus:
    def __init__(self, store: Store):
        self.store = store
        self._queues: dict[str, asyncio.Queue] = {}
        self._seq = 0

    def register(self, agent: str) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=500)
        self._queues[agent] = q
        return q

    async def publish(
        self,
        from_agent: str,
        to_agent: str | None,
        type_: str,
        payload: dict,
        reasoning: str,
    ) -> dict:
        self._seq += 1
        msg = {
            "id": f"MSG-{self._seq}",
            "from_agent": from_agent,
            "to_agent": to_agent,
            "type": type_,
            "payload": payload,
            "reasoning": reasoning,
            "created_at": now_iso(),
            "sim_minutes": self.store.meta["sim_minutes"],
        }
        with self.store.lock:
            self.store.messages.append(msg)
            self.store.messages = self.store.messages[-300:]
        for name, q in self._queues.items():
            if name == from_agent:
                continue
            try:
                q.put_nowait(msg)
            except asyncio.QueueFull:
                pass
        return msg
