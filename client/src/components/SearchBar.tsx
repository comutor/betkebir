

import { useRef, useEffect } from 'react';
import { X } from 'lucide-react';
import { SearchResults } from './SearchResults';

interface SearchBarProps {
  isSearchOpen: boolean;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onSearchClose?: () => void;
  onBetClick?: (eventName: string, selection: string, odds: string, matchData?: any) => void;
}

export function SearchBar({ isSearchOpen, searchQuery = '', onSearchChange, onSearchClose, onBetClick }: SearchBarProps) {
  const searchBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchBarRef.current && !searchBarRef.current.contains(event.target as Node)) {
        onSearchClose && onSearchClose();
      }
    };

    const handleEscapeKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onSearchClose && onSearchClose();
      }
    };

    if (isSearchOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscapeKey);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, [isSearchOpen, onSearchClose]);

  if (!isSearchOpen) return null;

  return (
    <div className="stable-fixed-nav top-[146px] z-35 bg-background border-b border-border">
      <div ref={searchBarRef} className="px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Search matches, teams, competitions and more"
              value={searchQuery}
              onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
               className="w-full bg-card border border-border rounded-[10px] pl-4 pr-10 py-3 text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-foreground/30 focus:border-foreground text-sm"
              autoFocus
            />
             <button
               type="button"
               aria-label="Clear search"
              onClick={() => {
                onSearchChange && onSearchChange('');
                onSearchClose && onSearchClose();
              }}
               className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors duration-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
           <button
             type="button"
             aria-label="Cancel search"
            onClick={onSearchClose}
             className="min-h-[44px] px-2 text-foreground hover:text-muted-foreground transition-colors duration-200 font-semibold text-sm whitespace-nowrap"
          >
            Cancel
          </button>
        </div>

         {searchQuery.trim().length >= 2 && (
           <div className="mt-3">
             <SearchResults searchQuery={searchQuery} enabled={isSearchOpen} onBetClick={onBetClick} />
           </div>
         )}
      </div>
    </div>
  );
}
