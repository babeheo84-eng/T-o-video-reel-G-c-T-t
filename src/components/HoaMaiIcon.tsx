interface HoaMaiIconProps {
  className?: string;
  size?: number;
  title?: string;
}

/**
 * Reusable 5-petal bright metallic gold Hoa Mai vector icon (#FFD700).
 * Matches HOA_MAI_SVG_STRING rendered in the canvas/MP4 overlay pipeline.
 */
export function HoaMaiIcon({ className = '', size = 18, title }: HoaMaiIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <g stroke="#000000" strokeOpacity="0.45" strokeWidth="1.4" strokeLinejoin="round">
        <path d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z" fill="#FFD700" />
        <path
          d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z"
          fill="#FFD700"
          transform="rotate(72 32 32)"
        />
        <path
          d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z"
          fill="#FFD700"
          transform="rotate(144 32 32)"
        />
        <path
          d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z"
          fill="#FFD700"
          transform="rotate(216 32 32)"
        />
        <path
          d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z"
          fill="#FFD700"
          transform="rotate(288 32 32)"
        />
      </g>
      <circle
        cx="32"
        cy="32"
        r="4.6"
        fill="#176B5B"
        stroke="#000000"
        strokeOpacity="0.35"
        strokeWidth="0.9"
      />
      <circle cx="32" cy="32" r="2.2" fill="#FFF9EF" />
      <circle cx="32" cy="24.2" r="1.25" fill="#FFF9EF" />
      <circle cx="39.4" cy="29.6" r="1.25" fill="#FFF9EF" />
      <circle cx="36.6" cy="38.3" r="1.25" fill="#FFF9EF" />
      <circle cx="27.4" cy="38.3" r="1.25" fill="#FFF9EF" />
      <circle cx="24.6" cy="29.6" r="1.25" fill="#FFF9EF" />
    </svg>
  );
}
