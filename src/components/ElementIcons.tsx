import type { ElementType } from '../game/types';

interface ElementIconProps {
  element: ElementType;
  size?: number;
  className?: string;
}

export function ElementIcon({ element, size = 20, className = '' }: ElementIconProps) {
  if (element === 'anemo') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" fill="#0d2624" stroke="#38d9a9" strokeWidth="1.5" />
        <path
          d="M12 4.8C15.5 4.8 18 7.1 18 9.8C18 12.2 15.8 13.7 13.5 13.7C11.7 13.7 10.6 12.6 10.6 11.4C10.6 10.2 11.6 9.5 12.6 9.5C13.6 9.5 14.3 10.2 14.2 11.1M7 15.2C8.4 17.5 11.2 18.6 14.2 17.8C16.8 17.1 18.4 15 18.4 12.8M6.2 11.5C6.2 8.2 8.8 5.6 12 5.2"
          stroke="#5efce0"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (element === 'pyro') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" fill="#2a110d" stroke="#ff6b4a" strokeWidth="1.5" />
        <path
          d="M12.3 4.5C12.3 4.5 16.8 8.3 16.8 13.1C16.8 16.1 14.6 18.6 12 18.6C9.2 18.6 7.2 16.3 7.2 13.3C7.2 10.6 9.1 8.4 10.1 7.6C10.1 9.3 11.1 10.3 11.9 10.5C11.4 8.5 11.7 6.3 12.3 4.5Z"
          fill="#ff6b4a"
          stroke="#ffd29d"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" fill="#0d2033" stroke="#63d2ff" strokeWidth="1.5" />
      <path
        d="M12 4.5V19.5M5.5 8.2L18.5 15.8M18.5 8.2L5.5 15.8"
        stroke="#8be3ff"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <polygon
        points="12,8.5 15,10.3 15,13.7 12,15.5 9,13.7 9,10.3"
        fill="#63d2ff"
        stroke="#e6f9ff"
        strokeWidth="1"
      />
    </svg>
  );
}
