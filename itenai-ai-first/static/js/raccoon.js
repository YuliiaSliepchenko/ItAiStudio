(() => {
  'use strict';
  const widget = document.querySelector('.itenai-raccoon');
  if (!widget) return;
  const requestedMotion = new URLSearchParams(window.location.search).get('raccoon-motion');
  const localPreview = ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname);
  if (requestedMotion === 'auto') widget.dataset.motion = 'auto';
  else if (requestedMotion === 'always' || localPreview) widget.dataset.motion = 'always';

  const avatar = widget.querySelector('.itenai-raccoon__avatar');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const chat = document.querySelector('.itenai-raccoon-chat');
  let clickTimer;

  widget.setAttribute('aria-haspopup', 'dialog');
  widget.setAttribute('aria-controls', 'itenai-raccoon-chat');
  widget.setAttribute('aria-expanded', 'false');
  if (chat) chat.id = 'itenai-raccoon-chat';

  widget.addEventListener('click', event => {
    event.preventDefault();
    clearTimeout(clickTimer);
    if (widget.classList.contains('is-click')) {
      widget.classList.remove('is-click');
      void avatar.offsetWidth;
    }
    widget.classList.add('is-click');
    clickTimer = window.setTimeout(() => {
      widget.classList.remove('is-click');
    }, 600);
    if (chat) openChat();
    else widget.dispatchEvent(new CustomEvent('itenai:raccoon-click', { bubbles: true }));
  });

  const chatMessages = chat?.querySelector('.itenai-raccoon-chat__messages');
  const chatActions = chat?.querySelector('.itenai-raccoon-chat__actions');
  const chatForm = chat?.querySelector('.itenai-raccoon-chat__form');
  const chatInput = chat?.querySelector('#itenaiChatInput');
  const chatClose = chat?.querySelector('.itenai-raccoon-chat__close');
  const chatBack = chat?.querySelector('.itenai-raccoon-chat__back');
  const answers = { type: '', goal: '', timeline: '', budget: '' };
  const history = [];
  let guided = false;
  let waiting = false;
  let chatStep = 0;
  let chatInitialized = false;

  function addChatMessage(text, author = 'bot') {
    if (!chatMessages) return;
    const message = document.createElement('p');
    message.className = `itenai-raccoon-chat__message itenai-raccoon-chat__message--${author}`;
    message.textContent = text;
    chatMessages.append(message);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return message;
  }

  function setChatActions(options) {
    if (!chatActions) return;
    chatActions.replaceChildren();
    options.forEach(option => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = option.label;
      button.addEventListener('click', () => handleChatAnswer(option.value));
      chatActions.append(button);
    });
  }

  function askNextStep() {
    if (chatStep === 0) {
      addChatMessage('Привіт! Я допоможу підготувати короткий бриф. Що ви хочете створити?');
      setChatActions([
        { label: 'AI-агент', value: 'AI-агент' },
        { label: 'Вебплатформа / SaaS', value: 'Вебплатформа / SaaS' },
        { label: 'Автоматизація', value: 'Автоматизація' },
        { label: 'MVP / інша ідея', value: 'MVP / інша ідея' },
      ]);
    } else if (chatStep === 1) {
      addChatMessage('Чудово. Коротко опишіть, яку задачу має вирішувати продукт.', 'bot');
      setChatActions([
        { label: 'Продажі та ліди', value: 'Продажі та ліди' },
        { label: 'Підтримка клієнтів', value: 'Підтримка клієнтів' },
        { label: 'Автоматизація процесів', value: 'Автоматизація процесів' },
      ]);
    } else if (chatStep === 2) {
      addChatMessage('Який для вас зручний термін запуску?', 'bot');
      setChatActions([
        { label: 'До місяця', value: 'До місяця' },
        { label: '1–3 місяці', value: '1–3 місяці' },
        { label: 'Поки не визначено', value: 'Поки не визначено' },
      ]);
    } else if (chatStep === 3) {
      addChatMessage('Є приблизний бюджет або треба спочатку оцінити MVP?', 'bot');
      setChatActions([
        { label: 'Потрібна оцінка', value: 'Потрібна оцінка' },
        { label: 'До $1 000', value: 'До $1 000' },
        { label: '$1 000–5 000', value: '$1 000–5 000' },
        { label: '$5 000+', value: '$5 000+' },
      ]);
    } else {
      addChatMessage(`Короткий бриф готовий:\n• Тип: ${answers.type}\n• Задача: ${answers.goal}\n• Термін: ${answers.timeline}\n• Бюджет: ${answers.budget}`, 'bot');
      setChatActions([
        { label: 'Зв’язатись з менеджером', value: 'callback' },
        { label: 'Розпочати спочатку', value: 'restart' },
      ]);
    }
  }

  function handleChatAnswer(answer) {
    if (answer === 'guided') {
      guided = true;
      chatStep = 0;
      askNextStep();
      return;
    }
    if (answer === 'restart') {
      resetChat();
      return;
    }
    if (answer === 'callback') {
      showCallbackForm();
      return;
    }

    addChatMessage(answer, 'user');
    if (chatStep === 0) answers.type = answer;
    else if (chatStep === 1) answers.goal = answer;
    else if (chatStep === 2) answers.timeline = answer;
    else if (chatStep === 3) answers.budget = answer;
    chatStep += 1;
    window.setTimeout(askNextStep, 180);
  }

  function showCallbackForm() {
    setChatActions([]);
    addChatMessage('Залиште номер і підтвердьте згоду на передачу заявки менеджеру.', 'bot');
    const form = document.createElement('form');
    form.className = 'itenai-raccoon-chat__callback';
    form.innerHTML = '<label>Ваше ім’я<input name="name" maxlength="100" autocomplete="name" placeholder="Як до вас звертатись?"></label><label>Номер телефону<input name="phone" maxlength="30" autocomplete="tel" inputmode="tel" required placeholder="+380..."></label><label class="itenai-raccoon-chat__consent"><input name="consent" type="checkbox" required>Погоджуюся на передачу заявки менеджеру ITENAI</label><button type="submit">Передзвоніть мені</button><button class="itenai-raccoon-chat__callback-back" type="button">Назад до меню</button>';
    chatActions.replaceChildren(form);
    form.querySelector('input[name="phone"]').focus();
    form.querySelector('.itenai-raccoon-chat__callback-back').addEventListener('click', resetChat);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const { name, phone } = Object.fromEntries(new FormData(form));
      const details = guided
        ? `Тип: ${answers.type}; Задача: ${answers.goal}; Термін: ${answers.timeline}; Бюджет: ${answers.budget}`
        : history.filter(message => message.role === 'user').map(message => message.content).join('\n');
      const button = form.querySelector('button');
      button.disabled = true;
      button.textContent = 'Надсилання...';
      try {
        const response = await fetch('/api/callback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, phone, details: details.slice(-3000) }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || 'Не вдалося передати номер');
        form.remove();
        addChatMessage(result.message, 'bot');
        setChatActions([{ label: 'Нове питання', value: 'restart' }]);
      } catch (error) {
        button.disabled = false;
        button.textContent = 'Спробувати ще раз';
        addChatMessage(error.message, 'bot');
      }
    });
  }

  function resetChat() {
    answers.type = '';
    answers.goal = '';
    answers.timeline = '';
    answers.budget = '';
    chatStep = 0;
    guided = false;
    history.length = 0;
    chatInitialized = true;
    chatMessages.replaceChildren();
    addChatMessage('Вітаю! Я AI-помічник ITENAI Studio. Напишіть запитання в полі нижче. Наприклад: «Що можна автоматизувати в моєму бізнесі?»');
    setChatActions([
      { label: 'Заповнити короткий бриф', value: 'guided' },
      { label: 'Зв’язатись з менеджером', value: 'callback' },
    ]);
  }

  async function askAssistant(text) {
    waiting = true;
    const submit = chatForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    const pending = addChatMessage('AI готує відповідь…');
    const messages = [...history.slice(-10), { role: 'user', content: text }];
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'AI-помічник тимчасово недоступний');
      history.splice(0, history.length, ...messages, { role: 'assistant', content: data.reply.slice(0, 2000) });
      pending.textContent = data.reply;
      chatMessages.scrollTop = chatMessages.scrollHeight;
    } catch (error) {
      pending.textContent = `${error.message}. Можна заповнити короткий бриф або звернутися до менеджера.`;
    } finally {
      waiting = false;
      submit.disabled = false;
    }
  }

  function openChat() {
    if (!chat) return;
    chat.hidden = false;
    widget.setAttribute('aria-expanded', 'true');
    if (!chatInitialized) resetChat();
    requestAnimationFrame(() => chatInput?.focus());
  }

  function closeChat() {
    if (!chat) return;
    chat.hidden = true;
    widget.setAttribute('aria-expanded', 'false');
    resetChat();
    widget.focus();
  }

  chatClose?.addEventListener('click', closeChat);
  chatBack?.addEventListener('click', () => {
    resetChat();
    requestAnimationFrame(() => chatInput?.focus());
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && chat && !chat.hidden) closeChat();
  });

  chatForm?.addEventListener('submit', event => {
    event.preventDefault();
    const text = chatInput.value.trim();
    if (!text || waiting) return;
    chatInput.value = '';
    addChatMessage(text, 'user');
    if (!guided) {
      askAssistant(text);
      return;
    }
    if (chatStep === 1) answers.goal = text;
    else if (chatStep === 2) answers.timeline = text;
    else if (chatStep === 3) answers.budget = text;
    else if (chatStep === 4) {
      addChatMessage('Дякую. Ви можете залишити номер і я передам бриф менеджеру.');
      setChatActions([{ label: 'Зв’язатись з менеджером', value: 'callback' }]);
      return;
    } else if (chatStep === 0) answers.type = text;
    if (chatStep < 4) chatStep += 1;
    window.setTimeout(askNextStep, 180);
  });

  import('./raccoon-rig.js?v=raccoon-chat-click-v2')
    .then(({ mountRaccoonRig }) => mountRaccoonRig(widget, {
      motion: () => widget.dataset.motion === 'always' || !reducedMotion.matches,
    }))
    .catch(error => console.warn('Raccoon animation could not start:', error));
})();
