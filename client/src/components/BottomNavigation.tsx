import {
  Menu,
  Home as HomeIcon,
  Ticket,
  ReceiptText,
  UserRound,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';

interface BottomNavigationProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  onBetslipOpen: () => void;
  onMenuOpen: () => void;
  onSignupClick?: () => void;
  betslipCount: number;
  openBetsCount?: number;
  isLoggedIn?: boolean;
  isMenuOpen?: boolean;
}

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  count?: number;
}

export function BottomNavigation({ 
  activeTab, 
  onTabChange, 
  onBetslipOpen, 
  onMenuOpen,
  onSignupClick,
  betslipCount,
  openBetsCount = 0,
  isLoggedIn = false,
  isMenuOpen = false
}: BottomNavigationProps) {
  const navItems: NavItem[] = [
    { id: 'menu', label: 'Menu', icon: Menu },
    { id: 'home', label: 'Home', icon: HomeIcon },
    { id: 'betslip', label: 'Betslip', icon: Ticket, count: betslipCount },
    {
      id: isLoggedIn ? 'my-bets' : 'sign-up', 
      label: isLoggedIn ? 'My Bets' : 'Sign Up', 
      icon: isLoggedIn ? ReceiptText : UserPlus,
      // Only authenticated users with non-final bets see this badge.
      count: isLoggedIn ? openBetsCount : undefined,
    },
    { id: 'account', label: 'Account', icon: UserRound },
  ];

  const handleTabClick = (tabId: string) => {
    if (tabId === 'betslip') {
      onBetslipOpen();
    } else if (tabId === 'menu') {
      onMenuOpen();
    } else if (tabId === 'sign-up' && !isLoggedIn && onSignupClick) {
      onSignupClick();
    } else if (tabId === 'my-bets' && isLoggedIn) {
      onTabChange(tabId);
    } else {
      onTabChange(tabId);
    }
  };

  return (
    <nav className={`fixed bottom-0 left-0 right-0 z-40 w-full bg-[#151515] px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] flex items-center justify-between transition-transform duration-300 ${
      isMenuOpen ? 'translate-y-full' : 'translate-y-0'
    }`}>
      {navItems.map((item) => {
        const Icon = item.icon;
        const active =
          activeTab === item.id || (item.id === 'home' && activeTab === 'sports');
        const showBadge = (item.id === 'betslip' || item.id === 'my-bets') && (item.count ?? 0) > 0;
        return (
          <button
            key={item.id}
            onClick={(e) => {
              e.stopPropagation();
              handleTabClick(item.id);
            }}
             className={`relative flex min-h-[44px] min-w-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[9px] font-semibold transition-colors ${
               active ? 'bg-white text-[#111111]' : 'text-[#929292] hover:text-white'
            }`}
          >
            <Icon size={17} strokeWidth={active ? 2.5 : 2} />
            <span>{item.label}</span>
             {showBadge && (
                <span className="absolute right-[16%] top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-success px-1 text-[8px] font-bold leading-none text-white">
                 {(item.count ?? 0) > 99 ? '99+' : item.count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
