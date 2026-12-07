import React from 'react';

/**
 * Product-style appliance illustrations tailored for the Slate & Teal theme.
 * When isOn is true: Navy (#243B6B) background with crisp white (#FFFFFF) details and teal accents.
 * When isOn is false: Soft tint (#E2E9F5) background with muted (#8A96AB) details.
 */
export const ApplianceIllustration = ({ type, isOn, className = '' }) => {
  const strokeColor = isOn ? '#FFFFFF' : '#8A96AB';
  const fillColor = isOn ? 'rgba(255, 255, 255, 0.15)' : 'rgba(138, 150, 171, 0.15)';
  const accentColor = isOn ? '#137C77' : '#BFC9DA';
  const bgClass = isOn ? 'bg-[#243B6B]' : 'bg-[#E2E9F5]';

  const renderGraphic = () => {
    switch (type) {
      case 'ac':
        return (
          <svg
            viewBox="0 0 160 100"
            className="w-full h-full max-h-[105px] object-contain transition-transform duration-300 group-hover:scale-105"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Air conditioner indoor split chassis */}
            <rect
              x="20"
              y="22"
              width="120"
              height="44"
              rx="9"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.5"
            />
            {/* Lower airflow outlet flap */}
            <path
              d="M26 54H134"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Front intake louvers */}
            <line x1="32" y1="31" x2="100" y2="31" stroke={strokeColor} strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.7" />
            <line x1="32" y1="36" x2="100" y2="36" stroke={strokeColor} strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.7" />
            <line x1="32" y1="41" x2="80" y2="41" stroke={strokeColor} strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.7" />
            {/* Digital Temp Display Screen */}
            <rect
              x="108"
              y="30"
              width="24"
              height="15"
              rx="3.5"
              fill={isOn ? '#137C77' : 'rgba(138, 150, 171, 0.25)'}
            />
            <text
              x="120"
              y="41"
              textAnchor="middle"
              fontSize="8.5"
              fontWeight="700"
              fill="#FFFFFF"
              fontFamily="sans-serif"
            >
              {isOn ? '24°' : '--'}
            </text>
            {/* Cooling airflow curves when on */}
            {isOn && (
              <g stroke={accentColor} strokeWidth="2" strokeLinecap="round" strokeDasharray="3 3">
                <path d="M42 72C52 82 66 84 80 84" />
                <path d="M80 72C90 82 104 84 118 84" />
              </g>
            )}
          </svg>
        );

      case 'fan':
        return (
          <svg
            viewBox="0 0 160 100"
            className="w-full h-full max-h-[105px] object-contain transition-transform duration-300 group-hover:scale-105"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Ceiling mount rod */}
            <line x1="80" y1="8" x2="80" y2="36" stroke={strokeColor} strokeWidth="3" strokeLinecap="round" />
            {/* Canopy mount */}
            <path d="M70 12H90" stroke={strokeColor} strokeWidth="3" strokeLinecap="round" />
            {/* Central motor housing */}
            <circle cx="80" cy="46" r="14" fill={fillColor} stroke={strokeColor} strokeWidth="2.5" />
            <circle cx="80" cy="46" r="5" fill={accentColor} />
            {/* 3 Aerodynamic blades */}
            {/* Blade 1 (Left) */}
            <path
              d="M68 43C52 38 28 36 20 42C18 48 38 52 66 49"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Blade 2 (Right) */}
            <path
              d="M92 43C108 38 132 36 140 42C142 48 122 52 94 49"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Blade 3 (Down) */}
            <path
              d="M77 58C73 72 70 86 78 92C86 92 87 74 83 58"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Subtle rotational breeze curves when ON */}
            {isOn && (
              <path
                d="M38 68C52 82 108 82 122 68"
                stroke={accentColor}
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeDasharray="4 4"
              />
            )}
          </svg>
        );

      case 'refrigerator':
      case 'fridge':
        return (
          <svg
            viewBox="0 0 160 100"
            className="w-full h-full max-h-[105px] object-contain transition-transform duration-300 group-hover:scale-105"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Main Refrigerator Body */}
            <rect
              x="52"
              y="12"
              width="56"
              height="78"
              rx="8"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.5"
            />
            {/* Door Split Divider (French Door Upper / Freezer Lower) */}
            <line x1="52" y1="52" x2="108" y2="52" stroke={strokeColor} strokeWidth="2.5" />
            <line x1="80" y1="12" x2="80" y2="52" stroke={strokeColor} strokeWidth="1.8" />
            {/* Door Handles */}
            <rect x="76" y="24" width="2" height="18" rx="1" fill={strokeColor} />
            <rect x="82" y="24" width="2" height="18" rx="1" fill={strokeColor} />
            <rect x="70" y="60" width="20" height="2" rx="1" fill={strokeColor} />
            {/* Water / Ice Dispenser Window */}
            <rect
              x="58"
              y="26"
              width="13"
              height="15"
              rx="3"
              fill={isOn ? 'rgba(19, 124, 119, 0.4)' : 'rgba(138, 150, 171, 0.2)'}
              stroke={strokeColor}
              strokeWidth="1.2"
            />
            {/* Digital Indicator Dot */}
            <circle cx="64" cy="30" r="1.5" fill={accentColor} />
          </svg>
        );

      case 'washing_machine':
      case 'washer':
        return (
          <svg
            viewBox="0 0 160 100"
            className="w-full h-full max-h-[105px] object-contain transition-transform duration-300 group-hover:scale-105"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Washer Chassis */}
            <rect
              x="50"
              y="12"
              width="60"
              height="78"
              rx="9"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.5"
            />
            {/* Top Control Panel Band */}
            <line x1="50" y1="30" x2="110" y2="30" stroke={strokeColor} strokeWidth="2" />
            {/* Program Dial */}
            <circle cx="98" cy="21" r="5" fill={fillColor} stroke={strokeColor} strokeWidth="1.8" />
            {/* Detergent Drawer */}
            <rect x="56" y="17" width="18" height="8" rx="2" stroke={strokeColor} strokeWidth="1.5" />
            {/* Digital Display */}
            <rect x="78" y="17" width="14" height="8" rx="2" fill={isOn ? '#137C77' : 'rgba(138, 150, 171, 0.2)'} />
            {/* Drum Outer Portal Bezel */}
            <circle cx="80" cy="57" r="21" fill={fillColor} stroke={strokeColor} strokeWidth="2.2" />
            {/* Inner Glass Drum with Water Ripple */}
            <circle
              cx="80"
              cy="57"
              r="15"
              stroke={strokeColor}
              strokeWidth="1.8"
              strokeDasharray={isOn ? '6 3' : 'none'}
              className={isOn ? 'animate-spin origin-[80px_57px]' : ''}
            />
            {isOn && (
              <path
                d="M72 61C76 58 84 64 88 61"
                stroke={accentColor}
                strokeWidth="2"
                strokeLinecap="round"
              />
            )}
          </svg>
        );

      case 'tv':
        return (
          <svg
            viewBox="0 0 160 100"
            className="w-full h-full max-h-[105px] object-contain transition-transform duration-300 group-hover:scale-105"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* OLED Display Outer Frame */}
            <rect
              x="24"
              y="14"
              width="112"
              height="64"
              rx="6"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.5"
            />
            {/* Inner Screen Surface */}
            <rect
              x="28"
              y="18"
              width="104"
              height="56"
              rx="4"
              fill={isOn ? 'rgba(19, 124, 119, 0.25)' : 'rgba(138, 150, 171, 0.1)'}
            />
            {/* Stand Stem & Base */}
            <line x1="80" y1="78" x2="80" y2="88" stroke={strokeColor} strokeWidth="3" strokeLinecap="round" />
            <path d="M60 88H100" stroke={strokeColor} strokeWidth="3" strokeLinecap="round" />
            {/* Screen Content Graphic when ON */}
            {isOn ? (
              <g>
                <polygon points="76,40 88,46 76,52" fill="#FFFFFF" />
                <circle cx="80" cy="46" r="15" stroke={accentColor} strokeWidth="1.5" />
              </g>
            ) : (
              <line x1="50" y1="46" x2="110" y2="46" stroke={strokeColor} strokeWidth="1" strokeOpacity="0.4" />
            )}
          </svg>
        );

      case 'oven':
        return (
          <svg
            viewBox="0 0 160 100"
            className="w-full h-full max-h-[105px] object-contain transition-transform duration-300 group-hover:scale-105"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Oven outer frame */}
            <rect
              x="36"
              y="12"
              width="88"
              height="76"
              rx="8"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.5"
            />
            {/* Upper control strip */}
            <line x1="36" y1="32" x2="124" y2="32" stroke={strokeColor} strokeWidth="2" />
            {/* Control knobs */}
            <circle cx="48" cy="22" r="4.5" fill={strokeColor} />
            <circle cx="62" cy="22" r="4.5" fill={strokeColor} />
            <circle cx="112" cy="22" r="4.5" fill={strokeColor} />
            {/* Digital display */}
            <rect x="74" y="16" width="26" height="12" rx="3" fill={isOn ? '#137C77' : 'rgba(138, 150, 171, 0.25)'} />
            <text x="87" y="25" textAnchor="middle" fontSize="7" fontWeight="bold" fill="#FFFFFF">
              {isOn ? '180°C' : '--'}
            </text>
            {/* Oven door window */}
            <rect
              x="46"
              y="38"
              width="68"
              height="42"
              rx="5"
              fill={isOn ? 'rgba(245, 158, 11, 0.2)' : 'rgba(138, 150, 171, 0.15)'}
              stroke={strokeColor}
              strokeWidth="2"
            />
            {/* Oven rack line */}
            <line x1="52" y1="58" x2="108" y2="58" stroke={strokeColor} strokeWidth="1.5" strokeDasharray="3 3" />
            {/* Handle */}
            <rect x="54" y="34" width="52" height="3" rx="1.5" fill={strokeColor} />
          </svg>
        );

      case 'light':
      default:
        return (
          <svg
            viewBox="0 0 160 100"
            className="w-full h-full max-h-[105px] object-contain transition-transform duration-300 group-hover:scale-105"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Suspension cable */}
            <line x1="80" y1="6" x2="80" y2="28" stroke={strokeColor} strokeWidth="2.5" strokeLinecap="round" />
            {/* Ceiling Rose Canopy */}
            <path d="M72 10H88" stroke={strokeColor} strokeWidth="3" strokeLinecap="round" />
            {/* Pendant Shade Dome */}
            <path
              d="M52 50C52 38 64 28 80 28C96 28 108 38 108 50H52Z"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Bulb diffuser capsule */}
            <path
              d="M68 50C68 57 73 63 80 63C87 63 92 57 92 50"
              fill={isOn ? '#FFFFFF' : fillColor}
              stroke={strokeColor}
              strokeWidth="2"
            />
            {/* Radiant light rays when ON */}
            {isOn && (
              <g stroke={accentColor} strokeWidth="2" strokeLinecap="round">
                <line x1="80" y1="71" x2="80" y2="82" />
                <line x1="61" y1="65" x2="52" y2="74" />
                <line x1="99" y1="65" x2="108" y2="74" />
                <line x1="45" y1="52" x2="35" y2="54" />
                <line x1="115" y1="52" x2="125" y2="54" />
              </g>
            )}
          </svg>
        );
    }
  };

  return (
    <div
      className={`w-full h-[150px] rounded-[16px] flex items-center justify-center p-3 transition-colors duration-200 ${bgClass} ${className}`}
    >
      {renderGraphic()}
    </div>
  );
};

export default ApplianceIllustration;
