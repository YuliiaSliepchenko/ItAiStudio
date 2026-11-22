(() => {
  const toggle = document.getElementById('musicToggle');
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!toggle || !AudioEngine) {
    if (toggle) toggle.hidden = true;
    return;
  }

  const volume = .08;
  const preference = 'itenai-music';
  let enabled = true;
  try { enabled = localStorage.getItem(preference) !== 'off'; } catch {}
  let context;
  let loading;
  let voice;

  function createLoop(track) {
    const overlap = Math.min(Math.round(track.sampleRate * .9), Math.floor(track.length / 4));
    if (!overlap) return track;
    const loop = context.createBuffer(track.numberOfChannels, track.length - overlap, track.sampleRate);
    const join = loop.length - overlap;
    for (let channel = 0; channel < track.numberOfChannels; channel++) {
      const input = track.getChannelData(channel);
      const output = loop.getChannelData(channel);
      output.set(input.subarray(overlap, overlap + join));
      for (let i = 0; i < overlap; i++) {
        const ratio = overlap === 1 ? 1 : i / (overlap - 1);
        const fade = .5 - .5 * Math.cos(ratio * Math.PI);
        output[join + i] = input[overlap + join + i] * (1 - fade) + input[i] * fade;
      }
    }
    return loop;
  }

  async function play() {
    if (!enabled || voice) return;
    try {
      context ??= new AudioEngine();
      // Resume during the initiating gesture. Some browsers defer this until interaction.
      const resumed = context.resume();
      loading ??= fetch('/static/audio/background.mp3')
        .then(response => {
          if (!response.ok) throw new Error('Audio unavailable');
          return response.arrayBuffer();
        })
        .then(bytes => context.decodeAudioData(bytes))
        .then(createLoop)
        .catch(() => { loading = undefined; return null; });
      const [track] = await Promise.all([loading, resumed]);
      if (!track || !enabled || voice || context.state !== 'running') return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = track;
      source.loop = true;
      source.connect(gain).connect(context.destination);
      const now = context.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + .65);
      voice = { source, gain, startedAt: now };
      source.start();
    } catch {
      // Retry on the next interaction if playback is blocked.
    }
  }

  function stop() {
    if (!voice) return;
    const { source, gain, startedAt } = voice;
    voice = undefined;
    const now = context.currentTime;
    const level = volume * Math.min(1, (now - startedAt) / .65);
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(level, now);
    gain.gain.linearRampToValueAtTime(0, now + .25);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.stop(now + .25);
  }

  function updateButton() {
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.title = enabled ? 'Вимкнути фонову музику' : 'Увімкнути фонову музику';
  }

  toggle.addEventListener('click', () => {
    enabled = !enabled;
    try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch {}
    updateButton();
    if (enabled) play();
    else stop();
  });

  function tryAfterInteraction(event) {
    if (!toggle.contains(event.target)) play();
  }

  window.addEventListener('pointerup', tryAfterInteraction, { passive: true });
  window.addEventListener('keydown', tryAfterInteraction);
  updateButton();
  play();
})();
