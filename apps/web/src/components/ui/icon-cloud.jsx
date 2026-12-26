import { useEffect, useMemo, useRef, useState } from 'react';

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Interactive 3D Fibonacci-sphere IconCloud rendered smoothly on HTML5 Canvas.
 * Dynamically scales icon sizes inversely with icon count and accelerates mobility on hover.
 */
export function IconCloud({ images = [], size = 236 }) {
  const canvasRef = useRef(null);
  const iconCanvasesRef = useRef([]);
  const imagesLoadedRef = useRef([]);
  const rotationRef = useRef({ x: 0.15, y: 0.3 });
  const velocityRef = useRef({ x: 0.002, y: 0.005 });
  const isDraggingRef = useRef(false);
  const isHoveredRef = useRef(false);
  const lastMouseRef = useRef({ x: 0, y: 0 });
  const mousePosRef = useRef({ x: size / 2, y: size / 2 });
  const targetRotationRef = useRef(null);
  const [iconPositions, setIconPositions] = useState([]);

  // Scale icon badge size down smoothly as connected icon count increases
  const iconDrawSize = useMemo(() => {
    const count = Math.max(images.length, 1);
    return Math.max(20, Math.min(48, Math.round(54 / (1 + Math.max(count - 1, 0) * 0.11))));
  }, [images.length]);

  // Compute 3D sphere points cleanly for 1, 2, or N icons
  useEffect(() => {
    const count = images.length;
    if (count === 0) {
      setIconPositions([]);
      return;
    }
    const radius = size * 0.34;
    if (count === 1) {
      setIconPositions([{ x: 0, y: 0, z: radius * 0.45, id: 0 }]);
      return;
    }
    if (count === 2) {
      setIconPositions([
        { x: radius * 0.72, y: 0, z: 0, id: 0 },
        { x: -radius * 0.72, y: 0, z: 0, id: 1 },
      ]);
      return;
    }
    const offset = 2 / count;
    const increment = Math.PI * (3 - Math.sqrt(5));
    const points = images.map((_, i) => {
      const y = i * offset - 1 + offset / 2;
      const r = Math.sqrt(Math.max(1 - y * y, 0));
      const phi = (i % count) * increment;
      return {
        x: Math.cos(phi) * r * radius,
        y: y * radius,
        z: Math.sin(phi) * r * radius,
        id: i,
      };
    });
    setIconPositions(points);
  }, [images, size]);

  // Preload icons sized proportionally to iconDrawSize
  useEffect(() => {
    let cancelled = false;
    imagesLoadedRef.current = new Array(images.length).fill(false);
    const box = 56;

    iconCanvasesRef.current = images.map((src, idx) => {
      if (typeof document === 'undefined') return null;
      const offscreen = document.createElement('canvas');
      offscreen.width = box;
      offscreen.height = box;
      const ctx = offscreen.getContext('2d');
      if (!ctx) return offscreen;

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        ctx.clearRect(0, 0, box, box);
        ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
        ctx.beginPath();
        ctx.roundRect?.(2, 2, box - 4, box - 4, 14);
        if (!ctx.roundRect) ctx.rect(2, 2, box - 4, box - 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.45)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        const pad = 12;
        ctx.drawImage(img, pad, pad, box - pad * 2, box - pad * 2);
        imagesLoadedRef.current[idx] = true;
      };
      img.src = src;
      return offscreen;
    });

    return () => {
      cancelled = true;
    };
  }, [images]);

  // Animation loop with boosted responsive mobility on hover
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let animId;
    const center = size / 2;

    function render() {
      ctx.clearRect(0, 0, size, size);

      if (targetRotationRef.current) {
        const elapsed = performance.now() - targetRotationRef.current.startTime;
        const progress = Math.min(1, elapsed / targetRotationRef.current.duration);
        const eased = easeOutCubic(progress);
        rotationRef.current = {
          x:
            targetRotationRef.current.startX +
            (targetRotationRef.current.x - targetRotationRef.current.startX) * eased,
          y:
            targetRotationRef.current.startY +
            (targetRotationRef.current.y - targetRotationRef.current.startY) * eased,
        };
        if (progress >= 1) targetRotationRef.current = null;
      } else if (!isDraggingRef.current) {
        if (isHoveredRef.current) {
          const dx = (mousePosRef.current.x - center) / (size * 0.5);
          const dy = (mousePosRef.current.y - center) / (size * 0.5);
          const targetVx = dy * 0.045;
          const targetVy = dx * 0.055 || 0.032;
          velocityRef.current.x += (targetVx - velocityRef.current.x) * 0.16;
          velocityRef.current.y += (targetVy - velocityRef.current.y) * 0.16;
        } else {
          velocityRef.current.x += (0.0014 - velocityRef.current.x) * 0.06;
          velocityRef.current.y += (0.0048 - velocityRef.current.y) * 0.06;
        }
        rotationRef.current.x += velocityRef.current.x;
        rotationRef.current.y += velocityRef.current.y;
      }

      const cosX = Math.cos(rotationRef.current.x);
      const sinX = Math.sin(rotationRef.current.x);
      const cosY = Math.cos(rotationRef.current.y);
      const sinY = Math.sin(rotationRef.current.y);

      const projected = iconPositions.map((pt, index) => {
        const x1 = pt.x * cosY - pt.z * sinY;
        const z1 = pt.x * sinY + pt.z * cosY;
        const y2 = pt.y * cosX - z1 * sinX;
        const z2 = pt.y * sinX + z1 * cosX;

        const maxDepth = size * 0.36;
        const scale = (z2 + maxDepth * 1.8) / (maxDepth * 2.4);
        const alpha = Math.max(0.28, Math.min(1, (z2 + maxDepth * 1.35) / (maxDepth * 2.0)));
        return { index, x: center + x1, y: center + y2, z: z2, scale, alpha };
      });

      projected.sort((a, b) => a.z - b.z);

      for (const item of projected) {
        const offscreen = iconCanvasesRef.current[item.index];
        if (!offscreen || !imagesLoadedRef.current[item.index]) continue;
        ctx.save();
        ctx.globalAlpha = item.alpha;
        ctx.translate(item.x, item.y);
        ctx.scale(item.scale, item.scale);
        ctx.drawImage(offscreen, -iconDrawSize / 2, -iconDrawSize / 2, iconDrawSize, iconDrawSize);
        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    }

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [iconPositions, size, iconDrawSize]);

  function handleMouseEnter() {
    isHoveredRef.current = true;
  }

  function handleMouseDown(e) {
    isDraggingRef.current = true;
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
  }

  function handleMouseMove(e) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect) {
      mousePosRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastMouseRef.current.x;
    const dy = e.clientY - lastMouseRef.current.y;
    rotationRef.current = {
      x: rotationRef.current.x + dy * 0.008,
      y: rotationRef.current.y + dx * 0.008,
    };
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
  }

  function handleMouseLeave() {
    isHoveredRef.current = false;
    isDraggingRef.current = false;
  }

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      onMouseEnter={handleMouseEnter}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={() => { isDraggingRef.current = false; }}
      onMouseLeave={handleMouseLeave}
      aria-label="Interactive 3D cloud of connected integrations"
      className="cursor-grab active:cursor-grabbing"
    />
  );
}
