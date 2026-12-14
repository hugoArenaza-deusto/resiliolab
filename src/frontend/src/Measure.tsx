import { useId } from 'react';

export function Measure({
  label,
  effect,
  onClick,
  disabled,
  pressed
}: {
  label: string;
  effect: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  const description = useId();
  return (
    <div className="measure">
      <button disabled={disabled} aria-pressed={pressed} aria-describedby={description} onClick={onClick}>
        {label}
      </button>
      <details>
        <summary aria-label={'Ayuda · ' + label}>?</summary>
        <small id={description}>{effect}</small>
      </details>
    </div>
  );
}
