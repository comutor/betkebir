import { useState, useEffect, useCallback, useRef } from "react";
import { TopNavigation } from "@/components/TopNavigation";
import { FilterBar } from "@/components/FilterBar";

import { BottomNavigation } from "@/components/BottomNavigation";
import { BetslipSidebar } from "@/components/BetslipSidebar";
import { HamburgerMenu } from "@/components/HamburgerMenu";
import { LiveSection } from "@/components/LiveSection";
import { CasinoSection } from "@/components/CasinoSection";
import { VirtualSection } from "@/components/VirtualSection";
import { AviatorSection } from "@/components/AviatorSection";
import { ScratchCardsSection } from "@/components/ScratchCardsSection";
import { AccountPage } from "@/components/AccountPage";
import { LoginPrompt } from "@/components/LoginPrompt";
import { CountriesSection } from "@/components/CountriesSection";
import { CompetitionsSection } from "@/components/CompetitionsSection";
import { TopLeaguesSection } from "@/components/TopLeaguesSection";
import { SignupPage } from "@/components/SignupPage";
import { LoginModal } from "@/components/LoginModal";
import { FootballSection } from "@/components/FootballSection";
import { SportSection } from "@/components/SportSection";
import { MyBetsSection } from "@/components/MyBetsSection";
import { StatementSection } from "@/components/StatementSection";

import { AllSection } from "@/components/AllSection";
import { LeagueMatchesSection } from "@/components/LeagueMatchesSection";
import { CardGridHome } from "@/components/CardGridHome";

import { DepositModal } from "@/components/DepositModal";
import { WithdrawalModal } from "@/components/WithdrawalModal";
import { LoadingScreen } from "@/components/LoadingScreen";
import { VirtualFootballSection } from "@/components/VirtualFootballSection";
import { useBetslip } from "@/hooks/useBetslip";
import { useOpenBetsCount } from "@/hooks/useOpenBetsCount";
import { Button } from "@/components/ui/button";

export default function Home() {
  // Restore in-app position (tab/filters) when returning from a sub-page
  // like More Markets so "back" lands the user where they were.
  const [activeTab, setActiveTab] = useState(() => {
    // Deep-link support: only known tabs are accepted; anything else falls
    // back to the saved session tab so bad links can't corrupt navigation.
    const DEEP_LINK_TABS = ['home', 'live', 'casino', 'virtual', 'aviator', 'mybets', 'statement', 'account'];
    const urlTab = new URLSearchParams(window.location.search).get('tab');
    return (urlTab && DEEP_LINK_TABS.includes(urlTab) ? urlTab : null)
      || sessionStorage.getItem('home:activeTab') || 'home';
  });
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userBalance, setUserBalance] = useState('0.00');
  const [userCountry, setUserCountry] = useState<string>('');
  const [userData, setUserData] = useState<any>(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [showSignupPage, setShowSignupPage] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [showWithdrawalModal, setShowWithdrawalModal] = useState(false);
  const [placedBets, setPlacedBets] = useState<any[]>([]);

  const [activeFilter, setActiveFilter] = useState(() => sessionStorage.getItem('home:activeFilter') || 'all');
  const [homeFilter, setHomeFilter] = useState(() => sessionStorage.getItem('home:homeFilter') || 'all');
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  // Splash screen only on the first load of the session, not when
  // navigating back from an in-app page.
  const [isAppLoading, setIsAppLoading] = useState(() => !sessionStorage.getItem('home:booted'));
  const [selectedLeague, setSelectedLeague] = useState<{ id: string; name: string } | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem('home:selectedLeague') || 'null');
    } catch {
      return null;
    }
  });
  const {
    items: betslipItems,
    isOpen: betslipOpen,
    setIsOpen: setBetslipOpen,
    addToBetslip,
    removeFromBetslip,
    updateStake,
    clearBetslip,
    isInBetslip,
    totalStake,
    totalPotentialReturn,
    count: betslipCount
  } = useBetslip();
  const openBetsCount = useOpenBetsCount(isLoggedIn);

  // Check for existing authentication on app load
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const response = await fetch('/api/auth/me', {
          credentials: 'include'
        }).catch((error) => {
          console.error('Auth check fetch error (handled):', error);
          return null;
        });
        
        if (response && response.ok) {
          const result = await response.json().catch((error) => {
            console.error('Auth check JSON parse error (handled):', error);
            return null;
          });
          
          if (result && result.user) {
            setIsLoggedIn(true);
            setUserBalance(result.user.balance);
            setUserCountry(result.user.country);
            setUserData(result.user);
          }
        }
      } catch (error) {
        console.error('Auth check error (handled):', error);
      } finally {
        // Hide loading screen after authentication check
        setTimeout(() => {
          setIsAppLoading(false);
          sessionStorage.setItem('home:booted', '1');
        }, 1500);
      }
    };
    
    checkAuth();
  }, []);

  // Handle "open X on arrival" flags set by sub-pages (e.g. MoreMarkets navs)
  useEffect(() => {
    const flagActions: [string, () => void][] = [
      ['home:openBetslip', () => setBetslipOpen(true)],
      ['home:openMenu', () => setIsMenuOpen(true)],
      ['home:openSignup', () => setShowSignupPage(true)],
      ['home:openLogin', () => setShowLoginModal(true)],
      ['home:openDeposit', () => setShowDepositModal(true)],
    ];
    for (const [flag, action] of flagActions) {
      if (sessionStorage.getItem(flag)) {
        sessionStorage.removeItem(flag);
        action();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist in-app position so returning from a sub-page restores it
  useEffect(() => {
    sessionStorage.setItem('home:activeTab', activeTab);
    sessionStorage.setItem('home:activeFilter', activeFilter);
    sessionStorage.setItem('home:homeFilter', homeFilter);
  }, [activeTab, activeFilter, homeFilter]);

  // Persist the selected league so returning from More Markets restores it
  useEffect(() => {
    if (selectedLeague) {
      sessionStorage.setItem('home:selectedLeague', JSON.stringify(selectedLeague));
    } else {
      sessionStorage.removeItem('home:selectedLeague');
    }
  }, [selectedLeague]);

  // Browser back while viewing league matches steps back to the league list
  useEffect(() => {
    if (!selectedLeague) return;
    const onPop = () => setSelectedLeague(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [selectedLeague]);

  // Reset selected league when filter changes (skip initial mount so a
  // restored league isn't immediately cleared)
  const skipLeagueReset = useRef(true);
  useEffect(() => {
    if (skipLeagueReset.current) {
      skipLeagueReset.current = false;
      return;
    }
    setSelectedLeague(null);
  }, [activeFilter, activeTab]);

  const handleBetClick = useCallback((eventName: string, selection: string, odds: string, matchData?: any) => {
    // Debug log to see what data we're receiving
    console.log('handleBetClick called with:', { eventName, selection, odds, matchData });
    
    // Extract team names from eventName (assuming format "Team A vs Team B")
    const teams = eventName.split(' vs ');
    const homeTeam = teams[0]?.trim();
    const awayTeam = teams[1]?.trim();
    
    const betData = {
      eventName,
      selection,
      odds,
      externalEventId: matchData?.externalEventId || matchData?.id,
      marketType: matchData?.marketType || '1x2',
      homeTeam,
      awayTeam,
      league: matchData?.league,
      commenceTime: matchData?.commenceTime,
      isLive: false,
      status: 'upcoming' as const
    };
    
    console.log('Bet data being added to betslip:', betData);
    addToBetslip(betData);
  }, [addToBetslip]);

  const handleTabChange = useCallback((tab: string) => {
    // Reset filter to default when switching to Home
    if (tab === 'home') {
      setActiveFilter('all');
    }
    // Small delay to ensure proper state processing
    setTimeout(() => {
      setActiveTab(tab);
    }, 0);
  }, []);

  const handleLogin = () => {
    setIsLoggedIn(true);
    setShowLoginPrompt(false);
    setShowSignupPage(false);
    setActiveTab('home');
  };

  const handleSignup = () => {
    setIsLoggedIn(true);
    setShowLoginPrompt(false);
    setShowSignupPage(false);
    setActiveTab('home');
  };

  const handleOpenSignupPage = () => {
    setShowSignupPage(true);
    setShowLoginPrompt(false);
    setShowLoginModal(false);
    setIsMenuOpen(false);
  };

  const handleOpenLoginModal = () => {
    setShowLoginModal(true);
    setShowSignupPage(false);
    setShowLoginPrompt(false);
    setIsMenuOpen(false);
  };

  const handleCloseSignupPage = () => {
    setShowSignupPage(false);
  };

  const handleCloseLoginModal = () => {
    setShowLoginModal(false);
  };

  const handleSignupSuccess = (userData?: any) => {
    setIsLoggedIn(true);
    setShowSignupPage(false);
    setActiveTab('home');
    if (userData) {
      setUserData(userData);
      if (userData.balance) {
        setUserBalance(userData.balance);
      }
      if (userData.country) {
        setUserCountry(userData.country);
      }
    }
  };

  const handleLoginSuccess = (userData?: any) => {
    setIsLoggedIn(true);
    setShowLoginModal(false);
    setActiveTab('home');
    if (userData) {
      setUserData(userData);
      if (userData.balance) {
        setUserBalance(userData.balance);
      }
      if (userData.country) {
        setUserCountry(userData.country);
      }
    }
  };

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include'
      });
      
      if (response.ok) {
        setIsLoggedIn(false);
        setUserBalance('0.00');
        setUserCountry('');
        setUserData(null);
        setActiveTab('home');
      }
    } catch (error) {
      console.error('Logout failed:', error);
      // Still log out locally even if server request fails
      setIsLoggedIn(false);
      setUserData(null);
      setUserBalance('0.00');
      setUserCountry('');
      setActiveTab('home');
    }
  };

  const handleOpenDepositModal = () => {
    setShowDepositModal(true);
  };

  const handleDepositSuccess = (amount: number, serverBalance?: string) => {
    if (serverBalance != null) {
      setUserBalance(parseFloat(serverBalance).toLocaleString());
    } else {
      const currentBalance = parseFloat(userBalance.replace(/,/g, ''));
      setUserBalance((currentBalance + amount).toLocaleString());
    }
    setShowDepositModal(false);
  };

  const handleOpenWithdrawalModal = () => {
    setShowWithdrawalModal(true);
  };

  const handleWithdrawalSuccess = (amount: number, serverBalance?: string) => {
    if (serverBalance != null) {
      setUserBalance(parseFloat(serverBalance).toLocaleString());
    } else {
      const currentBalance = parseFloat(userBalance.replace(/,/g, ''));
      setUserBalance(Math.max(0, currentBalance - amount).toLocaleString());
    }
    // Keep the modal open — the shop flow shows the SMS/countdown screen next
  };

  const handlePlaceBet = (betData: any) => {
    // Add bet to placed bets list
    setPlacedBets(prev => [...prev, betData]);
    
    // Deduct stake from user balance
    const currentBalance = parseFloat(userBalance.replace(/,/g, ''));
    const newBalance = currentBalance - betData.stake;
    setUserBalance(newBalance.toLocaleString());
  };

  const handleLeagueClick = (leagueId: string, leagueName: string) => {
    // Push a history entry so the browser back button steps back to the
    // league list instead of leaving the page.
    window.history.pushState({ step: 'league' }, '');
    setSelectedLeague({ id: leagueId, name: leagueName });
  };

  const handleBackFromLeague = () => {
    // Go through history so the back stack stays consistent; the popstate
    // handler clears the selected league.
    window.history.back();
  };

  const renderMainContent = () => {
    // Check if viewing specific league matches
    if (selectedLeague) {
      return (
        <LeagueMatchesSection 
          leagueId={selectedLeague.id}
          leagueName={selectedLeague.name}
          onBetClick={handleBetClick}
          onBack={handleBackFromLeague}
        />
      );
    }

    // Check if all filter is active for any sport tab (excluding home)
    if (['afl', 'baseball', 'basketball', 'cricket', 'football', 'formula-1', 'handball', 'hockey', 'mma', 'nfl', 'rugby', 'tennis', 'volleyball'].includes(activeTab) && 
        activeFilter === 'all') {
      return <AllSection selectedDate={selectedDate} sport={activeTab} onBetClick={handleBetClick} />;
    }

    // Check if competitions filter is active for any sport tab (excluding home)
    if (['afl', 'baseball', 'basketball', 'cricket', 'football', 'formula-1', 'handball', 'hockey', 'mma', 'nfl', 'rugby', 'tennis', 'volleyball'].includes(activeTab) && 
        activeFilter === 'competitions') {
      return <CompetitionsSection onBetClick={handleBetClick} onLeagueClick={handleLeagueClick} sport={activeTab} />;
    }

    // Check if top-leagues filter is active for any sport tab (excluding home)
    if (['afl', 'baseball', 'basketball', 'cricket', 'football', 'formula-1', 'handball', 'hockey', 'mma', 'nfl', 'rugby', 'tennis', 'volleyball'].includes(activeTab) && 
        activeFilter === 'top-leagues') {
      return <TopLeaguesSection onBetClick={handleBetClick} onLeagueClick={handleLeagueClick} sport={activeTab} />;
    }

    // Check if live filter is active for any sport tab (excluding home)
    if (['afl', 'baseball', 'basketball', 'cricket', 'football', 'formula-1', 'handball', 'hockey', 'mma', 'nfl', 'rugby', 'tennis', 'volleyball'].includes(activeTab) && 
        activeFilter === 'live') {
      return <LiveSection sport={activeTab} onBetClick={handleBetClick} />;
    }


    switch (activeTab) {
      case 'home':
        return (
          <>
            <CardGridHome
              onBetClick={handleBetClick}
              onBetslipOpen={() => setBetslipOpen(true)}
              isInBetslip={isInBetslip}
              isLoggedIn={isLoggedIn}
              onSignupClick={handleOpenSignupPage}
              onLoginClick={handleOpenLoginModal}
              showContent={homeFilter === 'all'}
              filterSlot={
                <FilterBar
                  activeFilter={homeFilter}
                  onFilterChange={setHomeFilter}
                  selectedDate={selectedDate}
                  onDateChange={setSelectedDate}
                />
              }
            />
            {homeFilter === 'top-leagues' && (
              <TopLeaguesSection sport="football" onBetClick={handleBetClick} onLeagueClick={handleLeagueClick} />
            )}
            {homeFilter === 'competitions' && (
              <CompetitionsSection sport="football" onBetClick={handleBetClick} onLeagueClick={handleLeagueClick} />
            )}
            {homeFilter === 'live' && (
              <LiveSection onBetClick={handleBetClick} />
            )}
          </>
        );
      case 'football':
        return <FootballSection onBetClick={handleBetClick} isInBetslip={isInBetslip} isHomePage={false} />;
      case 'basketball':
        return <SportSection sport="basketball" onBetClick={handleBetClick} />;
      case 'cricket':
        return <SportSection sport="cricket" onBetClick={handleBetClick} />;
      case 'tennis':
        return <SportSection sport="tennis" onBetClick={handleBetClick} />;
      case 'hockey':
        return <SportSection sport="hockey" onBetClick={handleBetClick} />;
      case 'baseball':
        return <SportSection sport="baseball" onBetClick={handleBetClick} />;
      case 'volleyball':
        return <SportSection sport="volleyball" onBetClick={handleBetClick} />;
      
      // All sports now use SportSection with FilterBar
      case 'afl':
        return <SportSection sport="afl" onBetClick={handleBetClick} />;
      case 'formula-1':
        return <SportSection sport="formula-1" onBetClick={handleBetClick} />;
      case 'handball':
        return <SportSection sport="handball" onBetClick={handleBetClick} />;
      case 'mma':
        return <SportSection sport="mma" onBetClick={handleBetClick} />;
      case 'nfl':
        return <SportSection sport="nfl" onBetClick={handleBetClick} />;
      case 'rugby':
        return <SportSection sport="rugby" onBetClick={handleBetClick} />;
      case 'live':
        // The hamburger Live page shows all live matches across sports —
        // "live" is a tab name, never a sport filter.
        return <LiveSection onBetClick={handleBetClick} />;
      case 'my-bets':
        return <MyBetsSection userId={isLoggedIn ? userData?.id : undefined} userCountry={userCountry} placedBets={placedBets} onBack={() => {
          try {
            console.log('Navigating back from My Bets to home...');
            setActiveTab('home');
            console.log('Navigation to home successful');
          } catch (error) {
            console.error('Error navigating back from My Bets:', error);
            // Fallback to home
            setActiveTab('home');
          }
        }} />;
      case 'statement':
        return <StatementSection onBack={() => setActiveTab('account')} userCountry={userCountry} userId={isLoggedIn ? userData?.id : undefined} />;

      case 'casino':
        return <CasinoSection onBack={() => setIsMenuOpen(true)} />;
      case 'virtual':
        return <VirtualSection onBetClick={handleBetClick} onBack={() => setIsMenuOpen(true)} />;
      case 'aviator':
        return <AviatorSection onBack={() => setIsMenuOpen(true)} />;
      case 'scratch-cards':
        return <ScratchCardsSection />;
      case 'account':
        return <AccountPage 
          isLoggedIn={isLoggedIn} 
          onClose={() => setActiveTab('home')} 
          onSignupClick={handleOpenSignupPage}
          onLoginClick={handleOpenLoginModal}
          onLogout={handleLogout}

          onDepositClick={handleOpenDepositModal}
          onWithdrawClick={handleOpenWithdrawalModal}
          onStatementClick={() => setActiveTab('statement')}
          userData={userData}
        />;
      case 'signup':
        return <SignupPage onClose={() => setActiveTab('home')} onSuccess={() => { setIsLoggedIn(true); setActiveTab('home'); }} />;
      case 'top-countries':
      case 'international':
      case 'other-countries':
        return <CountriesSection selectedCategory={activeTab} onBetClick={handleBetClick} />;
      case 'esports':
        return (
          <div className="py-4">
            <h2 className="text-2xl font-bold mb-4">Coming Soon</h2>
            <p className="text-gray-400">This section is under development.</p>
          </div>
        );
      default:
        return <FootballSection onBetClick={handleBetClick} isInBetslip={isInBetslip} isHomePage={false} />;
    }
  };

  // Show loading screen during app initialization
  if (isAppLoading) {
    return <LoadingScreen />;
  }

  return (
    <div className="min-h-[100dvh] bg-background">
      <TopNavigation 
        activeTab={activeTab} 
        onTabChange={setActiveTab} 
        userBalance={userBalance}
        userCountry={userCountry}
        isLoggedIn={isLoggedIn}
        isMenuOpen={isMenuOpen}
        onMenuToggle={() => setIsMenuOpen(!isMenuOpen)}
        onSignupClick={handleOpenSignupPage}
        onLoginClick={handleOpenLoginModal}
        onDepositClick={handleOpenDepositModal}
      />

      <div className="main-container w-full bg-background min-h-[100dvh] relative pt-[var(--top-nav-h,76px)]">
        
        {/* Filter Bar - shown only for sports tabs */}
        {['football', 'basketball', 'cricket', 'tennis', 'hockey', 'baseball', 'volleyball', 'afl', 'formula-1', 'handball', 'mma', 'nfl', 'rugby'].includes(activeTab) && (
          <FilterBar 
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
          />
        )}
        
        <main className={`pb-24 ${
          ['football', 'basketball', 'cricket', 'tennis', 'hockey', 'baseball', 'volleyball', 'afl', 'formula-1', 'handball', 'mma', 'nfl', 'rugby'].includes(activeTab) 
            ? 'pt-0' 
            : 'pt-4'
        }`}>
          {renderMainContent()}
        </main>

        <BottomNavigation 
          activeTab={isMenuOpen ? 'menu' : activeTab} 
          onTabChange={setActiveTab}
          onBetslipOpen={() => setBetslipOpen(true)}
          onMenuOpen={() => setIsMenuOpen(true)}
          onSignupClick={handleOpenSignupPage}
          betslipCount={betslipCount}
           openBetsCount={openBetsCount}
          isLoggedIn={isLoggedIn}
          isMenuOpen={isMenuOpen}
        />

        {betslipOpen && (
          <BetslipSidebar 
            isOpen={betslipOpen}
            onClose={() => {
              try {
                console.log('Closing betslip...');
                setBetslipOpen(false);
                console.log('Betslip closed successfully');
              } catch (error) {
                console.error('Error closing betslip:', error);
              }
            }}
            items={betslipItems}
            onRemoveItem={removeFromBetslip}
            onUpdateStake={updateStake}
            onClearBetslip={clearBetslip}
            totalStake={totalStake}
            totalPotentialReturn={totalPotentialReturn}
            isLoggedIn={isLoggedIn}
            userBalance={parseFloat(userBalance.replace(/,/g, ''))}
            onLoginClick={handleOpenLoginModal}
            onDepositClick={handleOpenDepositModal}
            onPlaceBet={handlePlaceBet}
            userCountry={userCountry}
          />
        )}

        <HamburgerMenu 
          isOpen={isMenuOpen}
          onClose={() => setIsMenuOpen(false)}
          onTabChange={setActiveTab}
          activeTab={activeTab}
          onBetClick={handleBetClick}
        />

        <LoginPrompt 
          isOpen={showLoginPrompt}
          onClose={() => setShowLoginPrompt(false)}
          onLogin={handleLogin}
          onSignup={handleSignup}
        />

        {showSignupPage && (
          <SignupPage 
            onClose={handleCloseSignupPage}
            onSuccess={handleSignupSuccess}
          />
        )}

        <LoginModal
          isOpen={showLoginModal}
          onClose={handleCloseLoginModal}
          onSuccess={handleLoginSuccess}
          onSignupClick={handleOpenSignupPage}
        />

        <DepositModal
          isOpen={showDepositModal}
          onClose={() => setShowDepositModal(false)}
          userCountry={userCountry}
          currentBalance={userBalance}
          onDepositSuccess={handleDepositSuccess}
          isLoggedIn={isLoggedIn}
          onLoginRequired={handleOpenLoginModal}
          phoneNumber={userData?.phoneNumber}
          accountId={userData?.id}
        />

        <WithdrawalModal
          isOpen={showWithdrawalModal}
          onClose={() => setShowWithdrawalModal(false)}
          userCountry={userCountry}
          currentBalance={userBalance}
          onWithdrawalSuccess={handleWithdrawalSuccess}
          phoneNumber={userData?.phoneNumber}
        />
      </div>
    </div>
  );
}
