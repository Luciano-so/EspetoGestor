export function Logo({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src="/logo-192.png"
      srcSet="/logo-192.png 1x, /logo.png 2x"
      alt="EspetoGestor"
      width={size}
      height={size}
      className={`shrink-0 rounded-full ${className}`}
    />
  );
}
