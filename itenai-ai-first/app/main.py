"""ITENAI AI-first landing API and static frontend."""
from __future__ import annotations

import os
import re
import sqlite3
import smtplib
import time
from email.message import EmailMessage
from pathlib import Path
from threading import Lock

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .data import PROJECTS
from .sales_chat import ChatRequest, answer_chat

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "static"
DATABASE = Path(os.getenv("DATABASE_PATH", str(ROOT / "data" / "leads.sqlite3")))
app = FastAPI(title="ITENAI AI-first Studio", version="1.0.0", docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=STATIC), name="static")

_limiter: dict[str, list[float]] = {}
_lock = Lock()
_chat_limiter: dict[str, list[float]] = {}
_chat_requests: list[float] = []


class Lead(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=254)
    service: str = Field(default="Інший запит", max_length=100)
    message: str = Field(min_length=10, max_length=3000)
    website: str = Field(default="", max_length=250)  # honeypot
    consent: bool


class CallbackRequest(BaseModel):
    name: str = Field(default="", max_length=100)
    phone: str = Field(min_length=7, max_length=30)
    details: str = Field(default="", max_length=3000)


def init_db() -> None:
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DATABASE) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS leads (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          name TEXT NOT NULL, email TEXT NOT NULL,
          service TEXT NOT NULL, message TEXT NOT NULL
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS callbacks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          name TEXT NOT NULL,
          phone TEXT NOT NULL,
          details TEXT NOT NULL
        )""")


def send_notification(lead: Lead) -> None:
    """Optional SMTP delivery; saved in SQLite whether SMTP is configured or not."""
    host = os.getenv("SMTP_HOST")
    to = os.getenv("LEADS_TO_EMAIL")
    if not host or not to:
        return
    msg = EmailMessage()
    msg["Subject"] = "ITENAI AI-first: нова заявка"
    msg["From"] = os.getenv("SMTP_FROM", os.getenv("SMTP_USER", "noreply@localhost"))
    msg["To"] = to
    msg["Reply-To"] = lead.email
    msg.set_content(f"Ім’я: {lead.name}\nEmail: {lead.email}\nПослуга: {lead.service}\n\n{lead.message}")
    with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587")), timeout=10) as smtp:
        if os.getenv("SMTP_STARTTLS", "true").lower() == "true":
            smtp.starttls()
        if os.getenv("SMTP_USER") and os.getenv("SMTP_PASSWORD"):
            smtp.login(os.getenv("SMTP_USER"), os.getenv("SMTP_PASSWORD"))
        smtp.send_message(msg)


@app.get("/")
def homepage():
    return FileResponse(STATIC / "index.html")


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "itenai-ai-first"}


@app.get("/api/projects")
def projects():
    return PROJECTS


@app.post("/api/chat")
def sales_chat(chat: ChatRequest, request: Request):
    if chat.messages[-1].role != "user" or not chat.messages[-1].content.strip():
        raise HTTPException(422, "Додайте повідомлення користувача")
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(503, "AI-помічник поки недоступний")
    client = request.client.host if request.client else "unknown"
    now = time.monotonic()
    with _lock:
        _chat_requests[:] = [ts for ts in _chat_requests if now - ts < 60]
        for address, timestamps in list(_chat_limiter.items()):
            if now - timestamps[-1] >= 60:
                del _chat_limiter[address]
        timestamps = [ts for ts in _chat_limiter.get(client, []) if now - ts < 60]
        if len(timestamps) >= 10 or len(_chat_requests) >= 40:
            raise HTTPException(429, "Забагато повідомлень. Спробуйте за хвилину")
        _chat_limiter[client] = [*timestamps, now]
        _chat_requests.append(now)
    return {"reply": answer_chat(chat, api_key)}


@app.post("/api/contact", status_code=201)
def contact(lead: Lead, request: Request):
    if lead.website:
        return {"ok": True, "message": "Дякуємо!"}
    if not lead.consent:
        raise HTTPException(422, "Потрібна згода на обробку звернення")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", lead.email):
        raise HTTPException(422, "Некоректна електронна адреса")
    client = request.client.host if request.client else "unknown"
    now = time.monotonic()
    with _lock:
        requests = [ts for ts in _limiter.get(client, []) if now - ts < 3600]
        if len(requests) >= 5:
            raise HTTPException(429, "Забагато звернень. Спробуйте пізніше")
        requests.append(now)
        _limiter[client] = requests
    init_db()
    with sqlite3.connect(DATABASE) as db:
        db.execute("INSERT INTO leads (name,email,service,message) VALUES (?,?,?,?)",
                   (lead.name.strip(), lead.email.strip(), lead.service.strip(), lead.message.strip()))
    try:
        send_notification(lead)
    except Exception:
        # Persisted safely; log error without printing user data.
        import logging
        logging.getLogger(__name__).exception("SMTP notification failed")
    return {"ok": True, "message": "Заявку отримано! Ми зв’яжемося з вами."}


@app.post("/api/callback", status_code=201)
def callback(callback: CallbackRequest, request: Request):
    phone = re.sub(r"[^\d+]", "", callback.phone)
    if not re.fullmatch(r"\+?\d{7,15}", phone):
        raise HTTPException(422, "Некоректний номер телефону")
    client = request.client.host if request.client else "unknown"
    now = time.monotonic()
    with _lock:
        key = f"callback:{client}"
        requests = [ts for ts in _limiter.get(key, []) if now - ts < 3600]
        if len(requests) >= 5:
            raise HTTPException(429, "Забагато запитів. Спробуйте пізніше")
        requests.append(now)
        _limiter[key] = requests
    init_db()
    with sqlite3.connect(DATABASE) as db:
        db.execute(
            "INSERT INTO callbacks (name,phone,details) VALUES (?,?,?)",
            (callback.name.strip(), phone, callback.details.strip()),
        )
    return {"ok": True, "message": "Номер передано менеджеру. Ми вам передзвонимо."}
