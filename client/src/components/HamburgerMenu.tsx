import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { FourBetLogo } from "./FourBetLogo";
import { SearchResults } from "./SearchResults";
import {
  X,
  Search,
  Home,
  RadioTower,
  Dices,
  Bot,
  Plane,
  CreditCard,
  Bell,
  HelpCircle,
  Users,
  Info,
  type LucideIcon,
} from "lucide-react";
import { SportIcon } from "./icons/SportIcon";

interface HamburgerMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onTabChange: (tab: string) => void;
  activeTab: string;
  onBetClick?: (eventName: string, selection: string, odds: string, matchData?: any) => void;
}

export function HamburgerMenu({ isOpen, onClose, onTabChange, activeTab, onBetClick }: HamburgerMenuProps) {
  const [expandedCountry, setExpandedCountry] = useState<string | null>(null);
  const [expandedSubCountry, setExpandedSubCountry] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Prevent body scroll when menu is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    // Cleanup on unmount
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  const mainSections: { id: string; label: string; icon: LucideIcon }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'live', label: 'Live', icon: RadioTower },
    { id: 'casino', label: 'Casino', icon: Dices },
    { id: 'virtual', label: 'Virtual', icon: Bot },
    { id: 'aviator', label: 'Aviator', icon: Plane },
    { id: 'scratch-cards', label: 'Scratch Cards', icon: CreditCard },
  ];

  const sportsCategories: { id: string; label: string }[] = [
    { id: 'football', label: 'Football' },
    { id: 'basketball', label: 'Basketball' },
    { id: 'tennis', label: 'Tennis' },
    { id: 'cricket', label: 'Cricket' },
    { id: 'hockey', label: 'Hockey' },
    { id: 'volleyball', label: 'Volleyball' },
    { id: 'rugby', label: 'Rugby' },
    { id: 'baseball', label: 'Baseball' },
  ];

  const topCountries = [
    { 
      id: 'england', 
      label: 'England', 
      flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
      leagues: ['Premier League', 'Championship', 'League One', 'League Two', 'FA Cup', 'EFL Cup']
    },
    { 
      id: 'spain', 
      label: 'Spain', 
      flag: '🇪🇸',
      leagues: ['La Liga', 'Segunda División', 'Copa del Rey', 'Supercopa de España']
    },
    { 
      id: 'italy', 
      label: 'Italy', 
      flag: '🇮🇹',
      leagues: ['Serie A', 'Serie B', 'Coppa Italia', 'Supercoppa Italiana']
    },
    { 
      id: 'germany', 
      label: 'Germany', 
      flag: '🇩🇪',
      leagues: ['Bundesliga', '2. Bundesliga', 'DFB-Pokal', 'DFL-Supercup']
    },
    { 
      id: 'france', 
      label: 'France', 
      flag: '🇫🇷',
      leagues: ['Ligue 1', 'Ligue 2', 'Coupe de France', 'Trophée des Champions']
    },
    { 
      id: 'netherlands', 
      label: 'Netherlands', 
      flag: '🇳🇱',
      leagues: ['Eredivisie', 'Eerste Divisie', 'KNVB Cup', 'Johan Cruyff Shield']
    },
    { 
      id: 'belgium', 
      label: 'Belgium', 
      flag: '🇧🇪',
      leagues: ['Pro League', 'First Division B', 'Belgian Cup', 'Belgian Super Cup']
    },
    { 
      id: 'switzerland', 
      label: 'Switzerland', 
      flag: '🇨🇭',
      leagues: ['Super League', 'Challenge League', 'Swiss Cup']
    }
  ];

  const internationalCompetitions = [
    'UEFA Champions League',
    'UEFA Europa League', 
    'UEFA Conference League',
    'CONMEBOL Libertadores',
    'CONMEBOL Sudamericana',
    'AFC Champions League',
    'CAF Champions League',
    'CONCACAF Champions Cup',
    'FIFA Club World Cup',
    'UEFA Nations League',
    'World Cup Qualifiers',
    'UEFA European Championship',
    'Copa América',
    'Africa Cup of Nations',
    'Asian Cup'
  ];

  const otherCountries = [
    { 
      id: 'brazil', 
      label: 'Brazil', 
      flag: '🇧🇷',
      leagues: ['Campeonato Brasileiro Série A', 'Campeonato Brasileiro Série B', 'Copa do Brasil']
    },
    { 
      id: 'argentina', 
      label: 'Argentina', 
      flag: '🇦🇷',
      leagues: ['Primera División', 'Primera Nacional', 'Copa Argentina']
    },
    { 
      id: 'usa', 
      label: 'United States', 
      flag: '🇺🇸',
      leagues: ['Major League Soccer', 'USL Championship', 'US Open Cup']
    },
    { 
      id: 'mexico', 
      label: 'Mexico', 
      flag: '🇲🇽',
      leagues: ['Liga MX', 'Liga de Expansión MX', 'Copa MX']
    },
    { 
      id: 'japan', 
      label: 'Japan', 
      flag: '🇯🇵',
      leagues: ['J1 League', 'J2 League', 'J3 League', 'Emperor\'s Cup']
    },
    { 
      id: 'australia', 
      label: 'Australia', 
      flag: '🇦🇺',
      leagues: ['A-League Men', 'A-League Women', 'FFA Cup']
    },
    { 
      id: 'russia', 
      label: 'Russia', 
      flag: '🇷🇺',
      leagues: ['Premier League', 'First League', 'Russian Cup']
    },
    { 
      id: 'china', 
      label: 'China', 
      flag: '🇨🇳',
      leagues: ['Super League', 'League One', 'FA Cup']
    },
    { 
      id: 'south-korea', 
      label: 'South Korea', 
      flag: '🇰🇷',
      leagues: ['K League 1', 'K League 2', 'FA Cup']
    },
    { 
      id: 'greece', 
      label: 'Greece', 
      flag: '🇬🇷',
      leagues: ['Super League', 'Super League 2', 'Greek Cup']
    },
    { 
      id: 'scotland', 
      label: 'Scotland', 
      flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿',
      leagues: ['Premiership', 'Championship', 'Scottish Cup']
    },
    { 
      id: 'norway', 
      label: 'Norway', 
      flag: '🇳🇴',
      leagues: ['Eliteserien', 'OBOS-ligaen', 'Norwegian Cup']
    },
    { 
      id: 'sweden', 
      label: 'Sweden', 
      flag: '🇸🇪',
      leagues: ['Allsvenskan', 'Superettan', 'Svenska Cupen']
    },
    { 
      id: 'denmark', 
      label: 'Denmark', 
      flag: '🇩🇰',
      leagues: ['Superliga', '1st Division', 'Danish Cup']
    },
    { 
      id: 'austria', 
      label: 'Austria', 
      flag: '🇦🇹',
      leagues: ['Bundesliga', '2. Liga', 'ÖFB Cup']
    },
    { 
      id: 'poland', 
      label: 'Poland', 
      flag: '🇵🇱',
      leagues: ['Ekstraklasa', 'I Liga', 'Polish Cup']
    },
    { 
      id: 'chile', 
      label: 'Chile', 
      flag: '🇨🇱',
      leagues: ['Primera División', 'Primera B', 'Copa Chile']
    }
  ];

  const supportItems: { id: string; label: string; icon: LucideIcon }[] = [
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'help-center', label: 'Help Center', icon: HelpCircle },
    { id: 'why-join', label: 'Why Join?', icon: Users },
    { id: 'more-on-4bet', label: 'More on betKebir', icon: Info },
  ];

  const handleItemClick = (tabId: string) => {
    onTabChange(tabId);
    onClose();
  };

  const handleSportClick = (sportId: string) => {
    // Map hamburger menu sport IDs to top navigation sport IDs
    const sportMapping: { [key: string]: string } = {
      'afl': 'afl',
      'baseball': 'baseball',
      'basketball': 'basketball',
      'football': 'football',
      'formula-1': 'formula-1',
      'handball': 'handball',
      'hockey': 'hockey',
      'mma': 'mma',
      'nfl': 'nfl',
      'rugby': 'rugby',
      'volleyball': 'volleyball'
    };

    // Navigate directly to the specific sport tab
    const targetSport = sportMapping[sportId] || sportId;
    onTabChange(targetSport);
    onClose();
  };

  const sectionTitleClass =
    "text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground mb-3 px-1";
  const menuGridClass = "grid grid-cols-2 sm:grid-cols-3 gap-2.5";

  const menuItemClass = (active: boolean) =>
    `flex items-center gap-2.5 rounded-[10px] px-3 py-3 text-sm font-semibold cursor-pointer transition-colors ${
      active
        ? 'bg-[#191919] text-white'
        : 'bg-muted text-foreground hover:bg-muted/70'
    }`;

  return (
    <>
      {/* Backdrop */}
      <div 
        className={`fixed inset-0 bg-black/50 z-50 transition-opacity duration-300 ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      />
      
      {/* Sidebar Menu */}
      <div className={`fixed top-0 left-0 h-full w-full lg:w-1/2 bg-background z-50 ${
        isOpen ? 'slide-in-left' : 'slide-out-left'
      }`} style={{ transform: isOpen ? 'translateX(0)' : 'translateX(-100%)' }}>
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-border">
            <button 
              className="flex items-center space-x-3 hover:opacity-80 transition-opacity cursor-pointer logo-container"
              onClick={() => handleItemClick('home')}
            >
              <FourBetLogo size="lg" />
            </button>
            <Button
              variant="ghost"
              onClick={onClose}
              className="rounded-[10px] bg-muted p-2 text-foreground hover:bg-muted/70"
              aria-label="Close menu"
            >
              <X size={20} strokeWidth={2.3} />
            </Button>
          </div>
          
          {/* Content */}
          <div className="flex-1 overflow-y-auto p-3 md:p-4 space-y-5">
            {/* Search Box */}
            <div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-muted-foreground">
                  <Search size={16} />
                </div>
                <input
                  type="text"
                  placeholder="Search matches, teams, leagues..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-11 pr-11 py-3.5 bg-muted border border-border rounded-[10px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-foreground/20 focus:border-foreground/30 transition-all duration-200 text-sm"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-muted-foreground hover:text-foreground transition-colors duration-200"
                    aria-label="Clear search"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              {searchQuery.trim().length >= 2 && (
                <div
                  className="mt-3"
                  onClick={(e) => {
                    // Close the menu when the user navigates to a match from
                    // the results (card click routes to More Markets).
                    const target = e.target as HTMLElement;
                    if (target.closest('[role="button"], a')) onClose();
                  }}
                >
                  <SearchResults searchQuery={searchQuery} onBetClick={onBetClick} />
                </div>
              )}
            </div>

            {/* Main Sections */}
            <div>
              <h3 className={sectionTitleClass}>Main Menu</h3>
              <div className={menuGridClass}>
                {mainSections.map((section) => {
                  const Icon = section.icon;
                  const active = activeTab === section.id;
                  return (
                    <div
                      key={section.id}
                      className={menuItemClass(active)}
                      onClick={() => handleItemClick(section.id)}
                    >
                      <Icon size={18} strokeWidth={2.2} />
                      <span className="truncate">{section.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            
            {/* Separator Line */}
            <div className="border-t border-border mx-2"></div>
            
            {/* Sports Categories */}
            <div>
              <h3 className={sectionTitleClass}>Popular Sports</h3>
              <div className={menuGridClass}>
                {sportsCategories.map((sport) => {
                  const active = activeTab === sport.id;
                  return (
                    <div
                      key={sport.id}
                      className={menuItemClass(active)}
                      onClick={() => handleSportClick(sport.id)}
                    >
                      <SportIcon sport={sport.id} size={18} strokeWidth={2} />
                      <span className="truncate">{sport.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Separator Line */}
            <div className="border-t border-border mx-2"></div>

            {/* Support & Information */}
            <div>
              <h3 className={sectionTitleClass}>Support &amp; Information</h3>
              <div className={menuGridClass}>
                {supportItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.id}
                      className={menuItemClass(false)}
                      onClick={() => handleItemClick(item.id)}
                    >
                      <Icon size={18} strokeWidth={2.2} />
                      <span className="truncate">{item.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
