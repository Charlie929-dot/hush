export function Seal({
  size = 36,
  char = '静',
  tone = 'seal',
  rotate = -3,
  className = '',
}: {
  size?: number;
  char?: string;
  tone?: 'seal' | 'ink';
  rotate?: number;
  className?: string;
}) {
  return (
    <span
      className={`seal seal-${tone} ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.54), transform: `rotate(${rotate}deg)` }}
      aria-hidden="true"
    >
      <span>{char}</span>
    </span>
  );
}
