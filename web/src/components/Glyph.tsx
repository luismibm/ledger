export function Glyph({ name, size = 18 }: { name: string; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (name) {
    case "menu":
      return (
        <svg {...common} strokeWidth={2}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common} strokeWidth={2.4}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "chevron":
      return (
        <svg {...common} strokeWidth={2.4}>
          <path d="M9 5l7 7-7 7" />
        </svg>
      );
    case "back":
      return (
        <svg {...common} strokeWidth={2.4}>
          <path d="M15 5l-7 7 7 7" />
        </svg>
      );
    case "up":
      return (
        <svg {...common} strokeWidth={2.6}>
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
      );
    case "down":
      return (
        <svg {...common} strokeWidth={2.6}>
          <path d="M12 5v14M6 13l6 6 6-6" />
        </svg>
      );
    case "bank":
      return (
        <svg {...common}>
          <path d="M3 10 12 4l9 6z" />
          <path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />
        </svg>
      );
    case "invest":
      return (
        <svg {...common}>
          <path d="M4 19h16" />
          <path d="M5 15l4.5-5 4 3L19 6" />
          <path d="M15 6h4v4" />
        </svg>
      );
    case "goal":
      return (
        <svg {...common}>
          <path d="M21 4 3 11l7 2.5L12.5 21 21 4z" />
          <path d="M10 13.5 21 4" />
        </svg>
      );
    case "card":
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="12" rx="2.5" />
          <path d="M3 10h18M6.5 14.5h4" />
        </svg>
      );
    case "income":
      return (
        <svg {...common}>
          <path d="M12 5v14M6 13l6 6 6-6" />
        </svg>
      );
    case "transfer":
      return (
        <svg {...common}>
          <path d="M4 8h14M15 5l3 3-3 3" />
          <path d="M20 16H6M9 13l-3 3 3 3" />
        </svg>
      );
    case "dining":
      return (
        <svg {...common}>
          <path d="M7 3v7a2 2 0 0 0 4 0V3M9 10v11M16 3c-1.5 1.5-2 4-2 6.5 0 1.5 1 2.5 2 2.5v9" />
        </svg>
      );
    case "cart":
      return (
        <svg {...common}>
          <circle cx="9" cy="20" r="1.4" />
          <circle cx="17" cy="20" r="1.4" />
          <path d="M3 4h2l2.2 11h10.6L20 7H6" />
        </svg>
      );
    case "cafe":
      return (
        <svg {...common}>
          <path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V8z" />
          <path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16" />
          <path d="M8 3v2M12 3v2" />
        </svg>
      );
    case "car":
      return (
        <svg {...common}>
          <path d="M5 16v2.5M19 16v2.5" />
          <path d="M4 16v-4l2-5h12l2 5v4z" />
          <circle cx="7.5" cy="13.5" r="1" />
          <circle cx="16.5" cy="13.5" r="1" />
        </svg>
      );
    case "alcohol":
      return (
        <svg {...common}>
          <path d="M8 3h8l-1 7a3 3 0 0 1-6 0L8 3z" />
          <path d="M12 13v6M9 21h6" />
        </svg>
      );
    case "shirt":
      return (
        <svg {...common}>
          <path d="M8 5 4 8l2 3 2-1v9h8v-9l2 1 2-3-4-3-2 2h-4L8 5z" />
        </svg>
      );
    case "care":
      return (
        <svg {...common}>
          <path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.6-7 10-7 10z" />
        </svg>
      );
    case "spark":
      return (
        <svg {...common}>
          <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
        </svg>
      );
    case "book":
      return (
        <svg {...common}>
          <path d="M5 5h6a3 3 0 0 1 3 3v11H8a3 3 0 0 0-3 3V5z" />
          <path d="M19 5h-6a3 3 0 0 0-3 3v11h6a3 3 0 0 1 3 3V5z" />
        </svg>
      );
    case "sport":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <path d="M4 12h16M12 4a12 12 0 0 1 0 16M12 4a12 12 0 0 0 0 16" />
        </svg>
      );
    case "health":
      return (
        <svg {...common}>
          <path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.6-7 10-7 10z" />
          <path d="M12 8v6M9 11h6" />
        </svg>
      );
    case "repeat":
      return (
        <svg {...common}>
          <path d="M17 3l3 3-3 3" />
          <path d="M20 6H8a4 4 0 0 0-4 4v1" />
          <path d="M7 21l-3-3 3-3" />
          <path d="M4 18h12a4 4 0 0 0 4-4v-1" />
        </svg>
      );
    case "gift":
      return (
        <svg {...common}>
          <rect x="4" y="9" width="16" height="4" rx="1" />
          <path d="M5.5 13v7h13v-7M12 9v11" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="4" y="5" width="16" height="15" rx="2.5" />
          <path d="M4 10h16M8 3v4M16 3v4" />
        </svg>
      );
    case "delete":
      return (
        <svg {...common} strokeWidth={1.6}>
          <path d="M9 5h11v14H9l-6-7z" />
          <path d="M12.5 9.5l5 5M17.5 9.5l-5 5" />
        </svg>
      );
    case "close":
      return (
        <svg {...common} strokeWidth={2.2}>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="6" cy="12" r="1.6" fill="currentColor" />
          <circle cx="12" cy="12" r="1.6" fill="currentColor" />
          <circle cx="18" cy="12" r="1.6" fill="currentColor" />
        </svg>
      );
  }
}
