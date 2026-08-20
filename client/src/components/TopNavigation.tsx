import { useEffect, useRef } from 'react';
import { FourBetLogo } from './FourBetLogo';
import { Button } from '@/components/ui/button';
import { Menu, Plus } from 'lucide-react';
import { SportIcon } from './icons/SportIcon';

interface TopNavigationProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  userBalance: string;
  userCountry: string;
  isLoggedIn: boolean;
  isMenuOpen?: boolean;
  onMenuToggle?: () => void;
  onSignupClick?: () => void;
  onLoginClick?: () => void;
  onDepositClick?: () => void;
  hideSportsRow?: boolean;
}

export function TopNavigation({ 
  activeTab, 
  onTabChange, 
  userBalance, 
  userCountry, 
  isLoggedIn, 
  isMenuOpen = false, 
  onMenuToggle, 
  onSignupClick, 
  onLoginClick, 
  onDepositClick, 
  hideSportsRow = false 
}: TopNavigationProps) {
  // Most popular sports for top navigation - ordered by usage priority
  const popularSports = [
    { id: 'football', label: 'Football' },
    { id: 'basketball', label: 'Basketball' },
    { id: 'tennis', label: 'Tennis' },
    { id: 'cricket', label: 'Cricket' },
    { id: 'hockey', label: 'Hockey' },
    { id: 'volleyball', label: 'Volleyball' },
    { id: 'rugby', label: 'Rugby' },
    { id: 'baseball', label: 'Baseball' },
  ];

  // Publish the real header height as a CSS variable so page content can
  // clear the fixed header at every breakpoint / auth state.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => {
      document.documentElement.style.setProperty('--top-nav-h', `${nav.offsetHeight}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative">
      <nav ref={navRef} className="fixed top-0 left-0 right-0 z-40 bg-[#151515]">
        {/* Top Row */}
        <div className="px-3 py-1.5">
          <div className="flex items-center justify-between">
            {/* Left: Logo and Menu Toggle */}
            <div className="flex items-center gap-2">
              <button
                onClick={onMenuToggle}
                 className="flex min-h-[44px] min-w-[44px] items-center justify-center text-[#929292] hover:text-white transition-colors duration-200 lg:hidden"
                aria-label="Open menu"
              >
                <Menu size={17} strokeWidth={2} />
              </button>
              <FourBetLogo size="xs" className="text-white" />
            </div>

            {/* Country Flag (visible on larger screens) */}
            <div className="hidden md:flex items-center flex-1 ml-6">
              {userCountry && (
                <div className="flex items-center gap-2 text-[11px] text-[#999]">
                  <span>{userCountry}</span>
                </div>
              )}
            </div>

            {/* Right: User Balance or Auth Buttons */}
            <div className="flex items-center gap-2">
              {isLoggedIn ? (
                <button
                  onClick={onDepositClick}
                  className="flex items-center gap-1.5 text-left active:scale-[.98] transition-transform"
                  aria-label="Open balance and deposit"
                >
                  <span>
                    <span className="block text-[9px] text-[#a0a0a0] leading-none">Balance</span>
                    <span className="block text-[12px] font-bold leading-tight mt-0.5 text-white whitespace-nowrap">
                      {userBalance} {userCountry === 'Uganda' ? 'UGX' : 'SSP'}
                    </span>
                  </span>
                   <span className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-success text-white"><Plus size={15} /></span>
                </button>
              ) : (
                <>
                  <Button
                    onClick={onLoginClick}
                    variant="ghost"
                    size="sm"
                     className="min-h-[44px] rounded-lg text-[#c7c7c7] hover:text-white hover:bg-white/10 text-xs px-3 font-semibold"
                  >
                    Login
                  </Button>
                  <Button
                    onClick={onSignupClick}
                    size="sm"
                     className="min-h-[44px] rounded-lg bg-success hover:bg-success/90 text-white font-semibold text-xs px-4"
                  >
                    Sign Up
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Popular Sports Navigation Row: dark rounded pill bar */}
        {!hideSportsRow && (
        <div className="border-t border-white/[.06] px-3">
          <div className="overflow-x-auto scrollbar-hide">
            <div className="inline-flex min-w-full items-center gap-0.5 py-0.5">
              {popularSports.map((sport) => {
                const active = activeTab === sport.id;
                return (
                  <button
                    key={sport.id}
                    onClick={() => onTabChange(sport.id)}
                     className={`relative flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-[11px] transition-colors shrink-0 ${
                      active
                        ? 'font-semibold text-white after:absolute after:left-3 after:right-3 after:bottom-0 after:h-[2px] after:rounded-full after:bg-[#a3e635]'
                        : 'font-medium text-[#b0b0b0] hover:text-white'
                    }`}
                  >
                    <SportIcon sport={sport.id} size={15} strokeWidth={active ? 2 : 1.8} />
                    {sport.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        )}
      </nav>
    </div>
  );
}
