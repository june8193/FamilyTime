import asyncio
import json
import threading
from dataclasses import dataclass
from typing import Any

from fastapi import FastAPI, Request


@dataclass(frozen=True)
class SseSubscriber:
    """Active SSE subscriber bound to a tracker, member, and event loop."""

    tracker_id: int
    member_id: int
    loop: asyncio.AbstractEventLoop
    queue: asyncio.Queue[str | None]


def format_sse_event(event: str, data: dict[str, Any]) -> str:
    """Format a Server-Sent Events frame."""
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


class TrackerEventBroker:
    """Thread-safe in-process pub/sub broker for Tracker SSE streams."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subscribers: set[SseSubscriber] = set()

    def subscribe(self, tracker_id: int, member_id: int) -> SseSubscriber:
        """Register a new subscriber on the current asyncio event loop."""
        loop = asyncio.get_running_loop()
        subscriber = SseSubscriber(
            tracker_id=tracker_id,
            member_id=member_id,
            loop=loop,
            queue=asyncio.Queue(),
        )
        with self._lock:
            self._subscribers.add(subscriber)
        return subscriber

    def unsubscribe(self, subscriber: SseSubscriber) -> None:
        """Remove a subscriber on stream close."""
        with self._lock:
            self._subscribers.discard(subscriber)

    def publish(self, tracker_id: int, event: str, data: dict[str, Any]) -> None:
        """Broadcast an SSE frame to all subscribers of a Tracker."""
        frame = format_sse_event(event, data)
        with self._lock:
            targets = [s for s in self._subscribers if s.tracker_id == tracker_id]
        for sub in targets:
            self._enqueue_threadsafe(sub, frame)

    def disconnect_member(self, member_id: int) -> None:
        """Immediately terminate all open SSE streams for a deactivated/revoked Member."""
        with self._lock:
            targets = [s for s in self._subscribers if s.member_id == member_id]
        for sub in targets:
            self._enqueue_threadsafe(sub, None)

    def disconnect_tracker_member(self, tracker_id: int, member_id: int) -> None:
        """Immediately terminate open SSE streams for a Member removed from a Tracker."""
        with self._lock:
            targets = [
                s
                for s in self._subscribers
                if s.tracker_id == tracker_id and s.member_id == member_id
            ]
        for sub in targets:
            self._enqueue_threadsafe(sub, None)

    @staticmethod
    def _enqueue_threadsafe(sub: SseSubscriber, item: str | None) -> None:
        if sub.loop.is_closed():
            return
        try:
            sub.loop.call_soon_threadsafe(sub.queue.put_nowait, item)
        except RuntimeError:
            # Loop closed between check and dispatch.
            pass


def get_sse_broker(request: Request) -> TrackerEventBroker:
    """Return the app-scoped TrackerEventBroker."""
    broker: TrackerEventBroker | None = getattr(request.app.state, "sse_broker", None)
    if broker is None:
        broker = TrackerEventBroker()
        request.app.state.sse_broker = broker
    return broker


def init_sse_broker(app: FastAPI) -> TrackerEventBroker:
    """Attach a fresh TrackerEventBroker to FastAPI app.state."""
    broker = TrackerEventBroker()
    app.state.sse_broker = broker
    return broker
