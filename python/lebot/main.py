from __future__ import annotations

import json
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from .agent import Agent
from .events import log, respond, respond_error


def main() -> None:
    agent = Agent()
    agent.start()
    executor = ThreadPoolExecutor(max_workers=8, thread_name_prefix="rpc")
    stopping = threading.Event()

    def run_request(request_id: int, method: str, params: dict[str, Any]) -> None:
        try:
            result = agent.dispatch(method, params)
            respond(request_id, result)
        except Exception as error:
            log(f"RPC {method} failed: {error}")
            respond_error(request_id, str(error))

    log("LE Bot agent ready")
    try:
        for raw_line in sys.stdin:
            line = raw_line.strip()
            if not line:
                continue
            try:
                message = json.loads(line)
            except json.JSONDecodeError:
                log(f"invalid JSON from bridge: {line[:160]}")
                continue

            method = str(message.get("method", ""))
            params = message.get("params") or {}
            request_id = message.get("id")

            if request_id is None:
                if method == "config.sync":
                    config = params.get("config") if isinstance(params, dict) else None
                    if isinstance(config, dict):
                        agent.apply_config(config)
                elif method == "shutdown":
                    stopping.set()
                    break
                continue

            if stopping.is_set():
                respond_error(int(request_id), "Agent is shutting down")
                continue
            executor.submit(run_request, int(request_id), method, params if isinstance(params, dict) else {})
    except (KeyboardInterrupt, EOFError):
        pass
    finally:
        stopping.set()
        agent.shutdown()
        executor.shutdown(wait=False, cancel_futures=True)
        log("LE Bot agent stopped")


if __name__ == "__main__":
    main()