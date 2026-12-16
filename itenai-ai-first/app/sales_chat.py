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


def local_answer(chat: ChatRequest) -> str:
    question = chat.messages[-1].content.lower()
    faq = KNOWLEDGE.get("faq", [])
    normalized = question.translate(str.maketrans({
        "’": "'",
        "‘": "'",
        "ʼ": "'",
    }))

    for item in faq:
        answer = item.get("answer")
        faq_question = str(item.get("question", "")).lower()
        if not answer:
            continue
        words = [
            word for word in faq_question.translate(str.maketrans({
                "’": "'",
                "‘": "'",
                "ʼ": "'",
            })).split()
            if len(word.strip(".,!?;:\"()")) >= 4
        ]
        matches = sum(
            1
            for word in words
            if word.strip(".,!?;:\"()") in normalized
        )
        if matches >= 2:
            return str(answer)

    if any(word in normalized for word in ("ціна", "коштує", "вартість", "бюджет")):
        return "Вартість залежить від обсягу процесу, інтеграцій і термінів. Для реальної оцінки потрібні задача та очікуваний результат; натисніть «Зв’язатись з менеджером», щоб узгодити формат."
    if any(word in normalized for word in ("термін", "довго", "дедлайн", "місяц")):
        return "Термін визначається складністю MVP та кількістю інтеграцій. Зазвичай спершу фіксуємо найкоротший робочий сценарій і критерій запуску. Натисніть «Зв’язатись з менеджером», щоб оцінити ваш проєкт."
    if any(word in normalized for word in ("контакт", "дзвон", "менеджер", "телефон")):
        return "Для контакту натисніть «Зв’язатись з менеджером» у цьому чаті. Можна залишити ім’я та номер для передзвонення."
    return "Можу допомогти з AI-агентами, вебплатформами, SaaS, MVP та автоматизацією. Коротко опишіть процес або задачу, яку хочете покращити, або натисніть «Заповнити короткий бриф»."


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
