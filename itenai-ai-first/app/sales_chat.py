"""Server-side OpenAI Responses integration for the ITENAI sales assistant."""
import json
import logging
import os
from pathlib import Path
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.request import Request as UpstreamRequest, urlopen

from fastapi import HTTPException
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
KNOWLEDGE = json.loads((ROOT / "sales_knowledge_base.json").read_text(encoding="utf-8-sig"))
INSTRUCTIONS = (
    (ROOT / "system_prompt.txt").read_text(encoding="utf-8-sig").strip()
    + "\nКонтакт приймається лише через кнопку «Зв’язатись з менеджером». "
    "Запропонуй цю кнопку замість запиту контактів у повідомленнях. "
    "Ти не маєш інструментів для відправлення заявок. "
    "Відповідай стислим звичайним текстом без Markdown. "
    "Використовуй базу нижче як довідник фактів.\n"
    + json.dumps(KNOWLEDGE, ensure_ascii=False, separators=(",", ":"))
)
logger = logging.getLogger(__name__)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=11)


def answer_chat(chat: ChatRequest, api_key: str) -> str:
    request = UpstreamRequest(
        "https://api.openai.com/v1/responses",
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        data=json.dumps({
            "model": os.getenv("OPENAI_MODEL", "gpt-4.1-mini"),
            "instructions": INSTRUCTIONS,
            "input": [message.model_dump() for message in chat.messages],
            "max_output_tokens": 400,
            "store": False,
        }).encode("utf-8"),
        method="POST",
    )
    try:
        with urlopen(request, timeout=20) as response:
            result = json.load(response)
        parts = [
            part["text"]
            for message in result.get("output", [])
            if message.get("type") == "message"
            for part in message.get("content", [])
            if part.get("type") == "output_text"
        ]
    except HTTPError as error:
        logger.warning("OpenAI sales chat HTTP status: %s", error.code)
        raise HTTPException(502, "AI-помічник тимчасово недоступний") from None
    except (URLError, OSError, ValueError, TypeError, KeyError, AttributeError) as error:
        logger.warning("OpenAI sales chat failed: %s", type(error).__name__)
        raise HTTPException(502, "AI-помічник тимчасово недоступний") from None

    reply = "\n".join(parts).strip()
    if not reply:
        raise HTTPException(502, "AI-помічник не повернув відповідь")
    return reply
