import { useEffect, useRef, useState } from "react";

/**
 * Interpolate between price updates with requestAnimationFrame and briefly
 * flash the direction of change. CSS controls tabular-nums so number widths
 * remain stable throughout the animation.
 */
export default function AnimatedNumber({
  value,
  format = (number) => String(number),
  className = "",
}) {
  const numericValue = Number.isFinite(value) ? value : 0;
  const [displayValue, setDisplayValue] = useState(numericValue);
  const [flash, setFlash] = useState("");
  const previousTargetRef = useRef(numericValue);
  const displayedRef = useRef(numericValue);
  const frameRef = useRef(0);
  const flashTimerRef = useRef(0);

  useEffect(() => {
    const previousTarget = previousTargetRef.current;
    const startValue = displayedRef.current;

    if (previousTarget === numericValue) return undefined;

    const direction = numericValue > previousTarget ? "up" : "down";
    setFlash(direction);
    window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlash(""), 620);

    const startedAt = performance.now();
    const duration = 420;

    const animate = (now) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const nextValue = startValue + (numericValue - startValue) * eased;
      displayedRef.current = nextValue;
      setDisplayValue(nextValue);

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(animate);
      } else {
        displayedRef.current = numericValue;
        setDisplayValue(numericValue);
      }
    };

    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(animate);
    previousTargetRef.current = numericValue;

    return () => cancelAnimationFrame(frameRef.current);
  }, [numericValue]);

  useEffect(
    () => () => {
      cancelAnimationFrame(frameRef.current);
      window.clearTimeout(flashTimerRef.current);
    },
    [],
  );

  return (
    <span className={`animated-number ${flash ? `flash-${flash}` : ""} ${className}`}>
      {format(displayValue)}
    </span>
  );
}
