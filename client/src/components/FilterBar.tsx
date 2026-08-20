import { useState } from 'react';
import { Calendar, LayoutGrid, Trophy, Medal } from 'lucide-react';
import { CalendarModal } from './CalendarModal';

interface FilterBarProps {
  activeFilter: string;
  onFilterChange: (filter: string) => void;
  selectedDate?: Date;
  onDateChange?: (date: Date) => void;
}

export function FilterBar({ 
  activeFilter, 
  onFilterChange, 
  selectedDate, 
  onDateChange 
}: FilterBarProps) {
  const [isCalendarModalOpen, setIsCalendarModalOpen] = useState(false);

  const filterOptions = [
    { id: 'all', label: 'All' },
    { id: 'top-leagues', label: 'Top leagues' },
    { id: 'competitions', label: 'Competitions' },
    { id: 'live', label: 'Live' }
  ];

  const formatDate = (date: Date) => {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    if (date.toDateString() === today.toDateString()) {
      return 'TODAY';
    } else if (date.toDateString() === tomorrow.toDateString()) {
      return 'TOMORROW';
    } else {
      return date.toLocaleDateString('en-GB', { 
        day: '2-digit', 
        month: 'short' 
      }).toUpperCase();
    }
  };

  return (
    <div className="bg-background">
      <div className="px-3 sm:px-4 pt-2 pb-1">
        {/* Light tab row: text tabs + independent calendar action on the right */}
        <div className="flex w-full items-center border-b border-border">
          <div className="relative min-w-0 flex-1">
            <div className="overflow-x-auto scrollbar-hide">
              <div className="inline-flex items-center gap-1">
              {filterOptions.map((filter) => {
                const active = activeFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    onClick={() => onFilterChange(filter.id)}
                     className={`whitespace-nowrap rounded-md px-2.5 sm:px-3 py-2.5 mb-1.5 text-[11px] sm:text-[12px] transition-colors shrink-0 ${
                      active
                        ? 'bg-[#191919] text-white font-semibold'
                        : 'text-muted-foreground hover:text-foreground font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {filter.id === 'all' && <LayoutGrid size={12} strokeWidth={2} aria-hidden="true" />}
                      {filter.id === 'top-leagues' && <Trophy size={12} strokeWidth={2} aria-hidden="true" />}
                      {filter.id === 'competitions' && <Medal size={12} strokeWidth={2} aria-hidden="true" />}
                      {filter.id === 'live' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-destructive animate-pulse"></span>
                      )}
                      {filter.label}
                    </span>
                  </button>
                );
              })}
              </div>
            </div>
          </div>

          {/* Calendar: independent action, visually separate from the tabs */}
          <div className="relative shrink-0 ml-2 mb-1.5 pl-2 border-l border-border">
            <button
              onClick={() => setIsCalendarModalOpen(true)}
              aria-label={`Choose date (${selectedDate ? formatDate(selectedDate) : 'TODAY'})`}
              className="flex items-center gap-1.5 rounded-md border border-border bg-card text-foreground p-1.5 sm:px-2.5 sm:py-1 font-semibold text-[10px] sm:text-[11px] hover:bg-muted transition-colors"
            >
              <Calendar size={13} strokeWidth={2.2} />
              <span className="hidden sm:inline">{selectedDate ? formatDate(selectedDate) : 'TODAY'}</span>
            </button>

            {/* Calendar Modal */}
            <CalendarModal
              isOpen={isCalendarModalOpen}
              onClose={() => setIsCalendarModalOpen(false)}
              selectedDate={selectedDate || new Date()}
              onDateSelect={(date) => {
                onDateChange?.(date);
                setIsCalendarModalOpen(false);
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
