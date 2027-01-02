import { useRef } from 'react';
import styles from './Playground.module.css';

export default function PanelDivider({ label, value, min, max, onChange, direction = 1 }) {
  const origin = useRef(null);

  function resize(next) {
    onChange(Math.round(Math.min(max, Math.max(min, next))));
  }

  return <div className={styles.divider} role="separator" tabIndex={0} aria-label={label}
    aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
    onPointerDown={(event) => {
      if (event.button !== 0) return;
      event.currentTarget.focus();
      event.currentTarget.setPointerCapture(event.pointerId);
      origin.current = { x: event.clientX, value };
    }}
    onPointerMove={(event) => {
      if (origin.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
        resize(origin.current.value + (event.clientX - origin.current.x) * direction);
      }
    }}
    onLostPointerCapture={() => { origin.current = null; }}
    onKeyDown={(event) => {
      const values = { ArrowLeft: value - 16 * direction, ArrowRight: value + 16 * direction,
        Home: min, End: max };
      if (event.key in values) {
        event.preventDefault();
        resize(values[event.key]);
      }
    }} />;
}
