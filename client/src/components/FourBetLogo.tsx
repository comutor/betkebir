interface FourBetLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

// Brand logo: "betKebir" — "bet" in black (or inherited color on dark
// surfaces) and "Kebir" in lime green.
export function FourBetLogo({ size = 'md', className = '' }: FourBetLogoProps) {
  const sizeConfig = {
    xs: { fontSize: '18px', letterSpacing: '0.5px' },
    sm: { fontSize: '22px', letterSpacing: '0.5px' },
    md: { fontSize: '30px', letterSpacing: '1px' },
    lg: { fontSize: '40px', letterSpacing: '1.5px' }
  };

  const config = sizeConfig[size];

  return (
    <div className={`flex items-center logo-container ${className || 'text-foreground'}`}>
      <span
        style={{
          fontSize: config.fontSize,
          lineHeight: '1',
          fontFamily: 'Orbitron, sans-serif',
          fontWeight: 'bold',
          letterSpacing: config.letterSpacing,
        }}
      >
        <span className="font-extrabold">bet</span>
        <span className="font-extrabold text-[#a3e635]">Kebir</span>
      </span>
    </div>
  );
}
