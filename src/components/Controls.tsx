import { Icon } from './Icons';

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`toggle ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  );
}

export function Stepper({
  value,
  min,
  max,
  step,
  unit,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (next: number) => void;
  label: string;
}) {
  const set = (next: number) => onChange(Math.max(min, Math.min(max, next)));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => set(value - step)} disabled={value <= min} aria-label={`减少${label}`}>
        <Icon name="minus" size={15} />
      </button>
      <div className="stepper-value">
        <strong>{value}</strong>
        <span>{unit}</span>
      </div>
      <button type="button" onClick={() => set(value + step)} disabled={value >= max} aria-label={`增加${label}`}>
        <Icon name="plus" size={15} />
      </button>
    </div>
  );
}
