/** A play button whose tail is a sound wave: pictures and sound in one mark. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="3" y="12" width="3.6" height="8" rx="1.8" fill="#06B6D4" />
      <rect x="8.4" y="7" width="3.6" height="18" rx="1.8" fill="#06B6D4" />
      <path d="M14 6.6c0-1.9 2-3 3.6-2l11.1 7.9c2.4 1.7 2.4 5.3 0 7l-11.1 7.9c-1.6 1-3.6-.1-3.6-2Z" fill="#8B5CF6" />
    </svg>
  );
}
