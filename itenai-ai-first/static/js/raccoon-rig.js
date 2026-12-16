const TEXTURE_WIDTH = 384;
const WIDTH = 1312;
const HEIGHT = 1199;
const clamp = (value, limit = 1) => Math.max(-limit, Math.min(limit, value));

function influence(x, y, [cx, cy, rx, ry]) {
  const distance = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
  return distance < 1 ? (1 - distance) ** 2 : 0;
}

const head = [744, 420, 345, 240];
const forehead = [745, 300, 157, 105];
// Centers and extents come from the archive's coordinate map in source pixels.
const ears = [[650, 202, 102, 91], [981, 329, 93, 102]];
const foldedEars = [[575, 245, 152, 152], [991, 349, 111, 138]];
const earMasks = [
  [[650, 207, 112, 126], [553, 290, 133, 98]],
  [[981, 329, 108, 113], [1003, 394, 97, 91]],
];
const paws = [[343, 454, 91, 79], [993, 782, 88, 63]];
const eyes = [[653, 380, 57, 34], [826, 430, 65, 32]];
const expression = [747, 433, 271, 176];

function createRenderer(image, smileImage, canvas) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  const width = canvas.width = TEXTURE_WIDTH;
  const height = canvas.height = Math.round(width * HEIGHT / WIDTH);
  let smileTexture;
  if (smileImage) {
    context.drawImage(smileImage, 0, 0, width, height);
    smileTexture = context.getImageData(0, 0, width, height).data;
    context.clearRect(0, 0, width, height);
  }
  context.drawImage(image, 0, 0, width, height);
  const texture = context.getImageData(0, 0, width, height).data;
  // Suppress low-alpha colored specks left behind by the source cutout.
  for (let i = 3; i < texture.length; i += 4) {
    const alpha = texture[i];
    texture[i] = alpha < 18 ? 0 : Math.round(Math.min(255, (alpha - 18) * 255 / 222));
  }
  const frame = context.createImageData(width, height);
  const pixels = new Uint32Array(frame.data.buffer);
  const source = new Uint32Array(texture.buffer);
  const sx = width / WIDTH;
  const sy = height / HEIGHT;
  const active = [];
  const stride = 7;
  const fields = new Float32Array(width * height * stride);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const px = x / sx;
      const py = y / sy;
      // End the left glove motion above the cuff and the right glove motion past it.
      const leftCuff = Math.max(0, Math.min(1, (514 - py - (px - 343) * .55) / 38));
      const rightCuff = Math.max(0, Math.min(1, (px - 935) / 38));
      const left = influence(px, py, paws[0]) * leftCuff ** 2;
      const right = influence(px, py, paws[1]) * rightCuff ** 2;
      // Keep the glass rim anchored while the ears turn inside the helmet.
      const glassRadius = Math.hypot((px - 762) / 340, (py - 362) / 297);
      const rim = 548 + (px - 541) * .31;
      const clearance = Math.max(0, Math.min(1, (.95 - glassRadius) / .16, (rim - py) / 42));
      const headWeight = influence(px, py, head) * clearance ** 2;
      // Cover both silhouettes, including the glass revealed when the upright tip folds.
      const earMask = regions => Math.min(1, Math.max(...regions.map(region => influence(px, py, region))) * 12);
      const insideGlass = Math.max(0, Math.min(1, (1 - glassRadius) / .055));
      const leftEar = earMask(earMasks[0]) * insideGlass;
      const rightEar = earMask(earMasks[1]) * insideGlass;
      const lids = eyes.reduce((sum, eye) => sum + (py - eye[1]) * influence(px, py, eye), 0);
      const smile = Math.min(1, influence(px, py, expression) * 4)
        * (1 - Math.max(leftEar, rightEar)) * clearance ** 2;
      if (!(headWeight || left || right || leftEar || rightEar || lids || smile)) continue;
      active.push(index);
      fields.set([headWeight, left, right, leftEar, rightEar, lids, smile], index * stride);
    }
  }

  let previous = '';
  return (pose, blink) => {
    const values = [pose.x, pose.y, pose.pet, pose.left, pose.right, blink]
      .map(value => Math.round(value * 100) / 100);
    const key = values.join();
    if (key === previous) return;
    previous = key;
    const [x, y, pet, left, right, blinkAmount] = values;
    const earSquint = Math.max(left, right) * .7;
    const eyelids = Math.max(blinkAmount, earSquint, smileTexture ? 0 : pet * .8);
    pixels.set(source);
    for (const index of active) {
      const offset = index * stride;
      const h = fields[offset], l = fields[offset + 1], r = fields[offset + 2];
      const le = fields[offset + 3] * left, re = fields[offset + 4] * right;
      const lid = fields[offset + 5], smile = fields[offset + 6];
      const dx = h * x * 19 + (l + r) * x * 25 + (r - l) * pet * 28;
      const dy = h * y * 14 + (l + r) * y * 20 - (l + r) * pet * 19
        - lid * eyelids * 1.85;
      const blend = smileTexture ? Math.min(1, le + re + smile * pet) : 0;
      const u = index % width - dx * sx;
      const v = Math.floor(index / width) - dy * sy;
      const u0 = Math.floor(u), v0 = Math.floor(v);
      if (u0 < 0 || v0 < 0 || u0 >= width - 1 || v0 >= height - 1) continue;
      const fu = u - u0, fv = v - v0;
      const at = (v0 * width + u0) * 4;
      for (let channel = 0; channel < 4; channel++) {
        const a = at + channel;
        const top = texture[a] + (texture[a + 4] - texture[a]) * fu;
        const bottom = texture[a + width * 4] + (texture[a + width * 4 + 4] - texture[a + width * 4]) * fu;
        const base = top + (bottom - top) * fv;
        if (channel === 3 || !blend) {
          frame.data[index * 4 + channel] = base;
        } else {
          const smileTop = smileTexture[a] + (smileTexture[a + 4] - smileTexture[a]) * fu;
          const smileBottom = smileTexture[a + width * 4]
            + (smileTexture[a + width * 4 + 4] - smileTexture[a + width * 4]) * fu;
          const sample = smileTop + (smileBottom - smileTop) * fv;
          frame.data[index * 4 + channel] = base + (sample - base) * blend;
        }
      }
    }
    context.putImageData(frame, 0, 0);
  };
}

export function mountRaccoonRig(widget, { motion }) {
  const stage = widget.querySelector('.itenai-raccoon__float');
  const image = stage.querySelector('img');
  const bubble = widget.querySelector('.itenai-raccoon__bubble');
  const canvas = document.createElement('canvas');
  canvas.className = image.className;
  canvas.setAttribute('aria-hidden', 'true');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pose = { x: 0, y: 0, pet: 0, left: 0, right: 0 };
  const pointer = { x: 0, y: 0, active: false };
  let draw, frame = 0, last = 0, phase = 0, nextBlink = 0;
  let petUntil = 0, lastStroke, touchStart, suppressClick = 0;
  let activeEar = -1;
  const idle = bubble.textContent;

  const smileImage = new Image();
  smileImage.src = new URL('../img/raccoon-rig/petting.png', import.meta.url).href;
  Promise.all([image.decode(), smileImage.decode().then(() => smileImage, () => null)]).then(([, smile]) => {
    draw = createRenderer(image, smile, canvas);
    if (draw) {
      draw(pose, 0);
      stage.append(canvas);
      stage.classList.add('itenai-raccoon__float--rendered');
    }
  }).catch(error => console.warn('Raccoon animation images could not be rendered:', error));

  function location(x, y) {
    const rect = stage.getBoundingClientRect();
    return {
      x: (x - rect.left) / rect.width * WIDTH,
      y: (y - rect.top) / rect.height * HEIGHT,
    };
  }

  function move(event) {
    if (event.pointerType === 'touch' && event.pointerId !== touchStart?.id) return;
    Object.assign(pointer, { x: event.clientX, y: event.clientY, active: true });
    const point = location(pointer.x, pointer.y);
    activeEar = ears.findIndex((ear, index) => influence(point.x, point.y, ear) > .10
      || (index === activeEar && influence(point.x, point.y, foldedEars[index]) > .10));
    if (activeEar === -1 && (influence(point.x, point.y, forehead) || influence(point.x, point.y, head) > .2)) {
      if (!lastStroke) lastStroke = point;
      if (Math.hypot(point.x - lastStroke.x, point.y - lastStroke.y) >= 22) {
        petUntil = performance.now() + 460;
        lastStroke = point;
      }
    } else {
      lastStroke = undefined;
      petUntil = 0;
    }
    if (touchStart && Math.hypot(pointer.x - touchStart.x, pointer.y - touchStart.y) > 8) {
      touchStart.dragged = true;
    }
  }

  function clearPointer() {
    pointer.active = false;
    activeEar = -1;
    lastStroke = undefined;
    petUntil = 0;
  }

  function endTouch(event) {
    if (event.pointerId !== touchStart?.id) return;
    if (touchStart.dragged) suppressClick = performance.now() + 450;
    touchStart = undefined;
    clearPointer();
  }

  function render(now) {
    const delta = last ? Math.min(now - last, 45) : 0;
    last = now;
    const ease = 1 - Math.exp(-delta / 100);
    const point = pointer.active ? location(pointer.x, pointer.y) : null;
    const bounds = point ? widget.getBoundingClientRect() : null;
    const pet = now < petUntil;
    const desired = {
      x: bounds ? clamp(((pointer.x - bounds.right) / stage.offsetWidth * WIDTH + WIDTH - 745) / 1250) : 0,
      y: bounds ? clamp(((pointer.y - bounds.bottom) / stage.offsetHeight * HEIGHT + HEIGHT - 420) / 1000) : 0,
      pet: Number(pet),
      left: Number(activeEar === 0),
      right: Number(activeEar === 1),
    };
    for (const key of Object.keys(pose)) pose[key] += (desired[key] - pose[key]) * ease;
    phase = (phase + delta * (1 - pose.pet * .34) * Math.PI * 2 / 4600) % (Math.PI * 2);
    const wave = Math.cos(phase);
    stage.style.transform = `translateY(${(wave - 1) * 8}px) rotate(${wave * -1.4}deg)`;
    if (!nextBlink || now >= nextBlink + 170) nextBlink = now + 3000 + Math.random() * 2600;
    const blink = now >= nextBlink ? Math.sin(Math.PI * (now - nextBlink) / 170) : 0;
    draw?.(pose, blink);
    const message = pet ? 'Мур! Ще трішки 🦝' : desired.left || desired.right ? 'Ой, лоскотно! 👂' : idle;
    if (bubble.textContent !== message) bubble.textContent = message;
    frame = requestAnimationFrame(render);
  }

  function update() {
    if (!document.hidden && motion()) {
      if (!frame) frame = requestAnimationFrame(render);
      return;
    }
    cancelAnimationFrame(frame);
    frame = last = nextBlink = 0;
    clearPointer();
    if (!motion()) {
      stage.style.removeProperty('transform');
      for (const key of Object.keys(pose)) pose[key] = 0;
      draw?.(pose, 0);
      bubble.textContent = idle;
    }
  }

  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerup', endTouch);
  window.addEventListener('pointercancel', endTouch);
  window.addEventListener('blur', clearPointer);
  document.documentElement.addEventListener('pointerleave', clearPointer);
  stage.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    suppressClick = 0;
    touchStart = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
    move(event);
  });
  widget.addEventListener('click', event => {
    if (event.detail && performance.now() < suppressClick) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, { capture: true });
  document.addEventListener('visibilitychange', update);
  if (reduced.addEventListener) reduced.addEventListener('change', update);
  else reduced.addListener?.(update);
  update();
}
