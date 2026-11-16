import React from 'react';

export interface TumaLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'mark-only' | 'compact' | 'full' | 'horizontal';
  theme?: 'light' | 'dark';
  showTagline?: boolean;
  showParent?: boolean;
  showSubtitle?: boolean;
  ariaLabel?: string;
}

export function TumaLogo({
  className = '',
  size = 'md',
  variant = 'horizontal',
  theme = 'light',
  showTagline = false,
  showParent = false,
  showSubtitle = false,
  ariaLabel = 'TUMA home',
}: TumaLogoProps) {
  // Dimensions based on size
  const iconSizes = {
    sm: 'w-8 h-8 min-w-[32px]',
    md: 'w-9 h-9 sm:w-10 sm:h-10 min-w-[36px]',
    lg: 'w-11 h-11 sm:w-12 sm:h-12 min-w-[44px]',
    xl: 'w-14 h-14 sm:w-16 sm:h-16 min-w-[56px]',
  };

  const textSizes = {
    sm: 'text-base font-extrabold tracking-tight',
    md: 'text-lg sm:text-xl font-extrabold tracking-tight',
    lg: 'text-2xl sm:text-3xl font-extrabold tracking-tight',
    xl: 'text-3xl sm:text-4xl font-extrabold tracking-tight',
  };

  const isDark = theme === 'dark';
  const textColor = isDark ? 'text-white' : 'text-slate-900';
  const subTextColor = isDark ? 'text-emerald-400' : 'text-emerald-700';
  const parentTextColor = isDark ? 'text-slate-400' : 'text-slate-500';

  const shouldShowParent = showParent || showSubtitle;
  const isMarkOnly = variant === 'mark-only';
  const isCompact = variant === 'compact';

  return (
    <div 
      className={`inline-flex items-center select-none ${
        variant === 'full' ? 'flex-col text-center space-y-2' : 'space-x-2.5 sm:space-x-3'
      } ${className}`}
      role="img"
      aria-label={ariaLabel}
    >
      {/* Precision Geometric TUMA App Icon (Rounded Emerald Square with Moving 'T') */}
      <div className={`relative shrink-0 ${iconSizes[size]} flex items-center justify-center`}>
        <svg
          viewBox="0 0 100 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full drop-shadow-xs"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="tuma-emerald-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#059669" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
            <linearGradient id="tuma-highlight-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Emerald App Icon Base */}
          <rect
            x="0"
            y="0"
            width="100"
            height="100"
            rx="24"
            fill="url(#tuma-emerald-gradient)"
          />

          {/* Subtle Top-Edge Bevel Highlight */}
          <rect
            x="1"
            y="1"
            width="98"
            height="98"
            rx="23"
            stroke="url(#tuma-highlight-gradient)"
            strokeWidth="2"
            fill="none"
          />

          {/* The Geometric White Moving 'T' Glyph with Forward Motion Arrow */}
          <path
            d="M 21 22 
               H 66 
               L 66 16 
               L 84 30 
               L 66 44 
               L 66 38 
               H 58 
               V 75 
               C 58 77.8 55.8 80 53 80 
               H 47 
               C 44.2 80 42 77.8 42 75 
               V 38 
               H 21 
               C 19.3 38 18 36.7 18 35 
               V 25 
               C 18 23.3 19.3 22 21 22 
               Z"
            fill="#FFFFFF"
          />
        </svg>
      </div>

      {/* Wordmark and Optional Subtitle */}
      {!isMarkOnly && (
        <div className={`flex flex-col ${variant === 'full' ? 'items-center' : 'items-start'} justify-center`}>
          <div className="flex items-baseline space-x-1 leading-none">
            <span className={`font-heading font-extrabold ${textSizes[size]} ${textColor} tracking-wider`}>
              TUMA
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block shrink-0"></span>
          </div>

          {!isCompact && showTagline && (
            <div className={`text-[9px] sm:text-[10px] font-bold tracking-wider uppercase mt-0.5 ${subTextColor}`}>
              Send it. We get it done.
            </div>
          )}

          {!isCompact && shouldShowParent && (
            <div className={`text-[9px] sm:text-[10px] font-medium tracking-normal mt-0.5 leading-none ${parentTextColor}`}>
              by KHOMA Creatives
            </div>
          )}
        </div>
      )}
    </div>
  );
}
