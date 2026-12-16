from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_homepage():
    response = client.get('/')
    assert response.status_code == 200
    assert 'YOUR IDEA.' in response.text

def test_projects():
    response = client.get('/api/projects')
    assert response.status_code == 200
    assert len(response.json()) == 5

def test_health():
    assert client.get('/api/health').json()['status'] == 'ok'

def test_lead_requires_consent():
    response = client.post('/api/contact', json={'name': 'Tester', 'email': 'tester@example.com', 'message': 'Test message of enough length', 'consent': False})
    assert response.status_code == 422

def test_callback_accepts_phone():
    response = client.post('/api/callback', json={'name': 'Тест', 'phone': '+380 50 123 45 67', 'details': 'AI-agent MVP'})
    assert response.status_code == 201
    assert response.json()['ok'] is True

def test_chat_works_without_openai_key(monkeypatch):
    monkeypatch.delenv('OPENAI_API_KEY', raising=False)
    response = client.post('/api/chat', json={
        'messages': [{'role': 'user', 'content': 'Що можна автоматизувати в моєму бізнесі?'}],
    })
    assert response.status_code == 200
    assert 'автоматиз' in response.json()['reply'].lower()
