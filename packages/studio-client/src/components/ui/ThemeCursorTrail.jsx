import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getThemeVisualEffects, normalizeThemePreset } from '../../core/themeEngine.js';

const randomBetween = (min, max) => min + Math.random() * (max - min);
//
function drawSparkle(context, particle) {
  context.save();
  context.translate(particle.x, particle.y);
  context.rotate(particle.rotation);
  context.globalAlpha = particle.alpha;
  context.fillStyle = particle.color;
  context.shadowColor = particle.color;
  context.shadowBlur = particle.glow;
  context.beginPath();
  context.moveTo(0, -particle.size);
  context.quadraticCurveTo(particle.size * 0.18, -particle.size * 0.18, particle.size, 0);
  context.quadraticCurveTo(particle.size * 0.18, particle.size * 0.18, 0, particle.size);
  context.quadraticCurveTo(-particle.size * 0.18, particle.size * 0.18, -particle.size, 0);
  context.quadraticCurveTo(-particle.size * 0.18, -particle.size * 0.18, 0, -particle.size);
  context.fill();
  context.restore();
}

export function ThemeCursorTrail({ colorTheme = 'default', customTheme = null, enabled = true, reducedMotion = false }) {
  const canvasRef = useRef(null);
  const themeId = normalizeThemePreset(colorTheme);
  const effect = getThemeVisualEffects(themeId, customTheme)?.cursorTrail;
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true);

  useEffect(() => {
    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!motionQuery) return undefined;
    const updatePreference = () => setPrefersReducedMotion(motionQuery.matches);
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', updatePreference);
    else motionQuery.addListener?.(updatePreference);
    return () => {
      if (motionQuery.removeEventListener) motionQuery.removeEventListener('change', updatePreference);
      else motionQuery.removeListener?.(updatePreference);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !enabled || !effect || reducedMotion || prefersReducedMotion) return undefined;
    if (window.matchMedia?.('(pointer: fine)')?.matches !== true) return undefined;
    if (navigator.connection?.saveData || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2)
      || (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2)) return undefined;

    const context = canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!context) return undefined;

    const particles = [];
    let colors = [];
    let frameId = 0;
    let width = 0;
    let height = 0;
    let pixelRatio = 1;
    let previousX = null;
    let previousY = null;
    let distanceSinceParticle = 0;
    let lastFrameAt = 0;
    let lastDrawAt = 0;

    const refreshColors = () => {
      colors = effect.colorTokens.map((token) => getComputedStyle(document.documentElement).getPropertyValue(token).trim()).filter(Boolean);
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.max(1, Math.round(width * pixelRatio));
      canvas.height = Math.max(1, Math.round(height * pixelRatio));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };

    const animate = (now) => {
      frameId = 0;
      if (document.visibilityState === 'hidden') return;
      if (now - lastDrawAt < 1000 / effect.maxFrameRate) {
        frameId = window.requestAnimationFrame(animate);
        return;
      }
      const delta = Math.min(48, now - (lastFrameAt || now)) / 1000;
      lastFrameAt = now;
      lastDrawAt = now;
      context.clearRect(0, 0, width, height);

      for (let index = particles.length - 1; index >= 0; index -= 1) {
        const particle = particles[index];
        particle.age += delta * 1000;
        if (particle.age >= effect.lifetimeMs) {
          particles.splice(index, 1);
          continue;
        }
        particle.x += particle.vx * delta;
        particle.y += particle.vy * delta;
        particle.rotation += particle.rotationSpeed * delta;
        const life = particle.age / effect.lifetimeMs;
        particle.alpha = Math.sin(Math.PI * life) * (1 - life * 0.32);
        drawSparkle(context, particle);
      }
      if (particles.length) frameId = window.requestAnimationFrame(animate);
    };

    const requestFrame = () => {
      if (!frameId && particles.length && document.visibilityState !== 'hidden') frameId = window.requestAnimationFrame(animate);
    };

    const addParticle = (x, y) => {
      if (!colors.length) return;
      particles.push({
        x: x + randomBetween(-2, 2),
        y: y + randomBetween(-2, 2),
        vx: randomBetween(-effect.horizontalDrift, effect.horizontalDrift),
        vy: randomBetween(-effect.riseSpeed * 1.35, -effect.riseSpeed * 0.65),
        size: randomBetween(effect.sparkleSize * 0.68, effect.sparkleSize * 1.32),
        rotation: randomBetween(0, Math.PI),
        rotationSpeed: randomBetween(-effect.rotationSpeed, effect.rotationSpeed),
        glow: effect.glow,
        age: 0,
        alpha: 1,
        color: colors[Math.floor(Math.random() * colors.length)]
      });
      if (particles.length > effect.maxParticles) particles.splice(0, particles.length - effect.maxParticles);
      requestFrame();
    };

    const onPointerMove = (event) => {
      if (event.pointerType === 'touch') return;
      const x = event.clientX;
      const y = event.clientY;
      if (previousX !== null) {
        const deltaX = x - previousX;
        const deltaY = y - previousY;
        distanceSinceParticle += Math.hypot(deltaX, deltaY);
        if (distanceSinceParticle >= effect.spawnDistance) {
          addParticle(x, y);
          distanceSinceParticle %= effect.spawnDistance;
        }
      }
      previousX = x;
      previousY = y;
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (frameId) window.cancelAnimationFrame(frameId);
        frameId = 0;
        particles.length = 0;
        context.clearRect(0, 0, width, height);
        previousX = null;
        distanceSinceParticle = 0;
      }
    };

    resize();
    refreshColors();
    const themeObserver = new MutationObserver(refreshColors);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-color-theme', 'style'] });
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      themeObserver.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      particles.length = 0;
      context.clearRect(0, 0, width, height);
    };
  }, [effect, enabled, prefersReducedMotion, reducedMotion]);

  if (!enabled || !effect) return null;
  return typeof document !== 'undefined' && document.body
    ? createPortal(<canvas ref={canvasRef} className="theme-cursor-trail" aria-hidden="true" />, document.body)
    : null;
}
