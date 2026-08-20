import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ChevronDown, Trophy } from "lucide-react";

interface Country {
  id: string;
  name: string;
  flag: string;
  leagues: string[];
}

interface CountriesSectionProps {
  selectedCategory?: string;
  onBetClick: (eventName: string, selection: string, odds: string) => void;
}

export function CountriesSection({ selectedCategory = 'top-countries', onBetClick }: CountriesSectionProps) {
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);

  // Fetch top countries from API
  const { data: topCountriesData } = useQuery({
    queryKey: ['/api/countries/top'],
    enabled: selectedCategory === 'top-countries'
  });

  const topCountries: Country[] = Array.isArray(topCountriesData) ? topCountriesData : [];

  // Fetch international competitions from API
  const { data: internationalData } = useQuery({
    queryKey: ['/api/international/competitions'],
    enabled: selectedCategory === 'international'
  });

  const internationalCompetitions: Country[] = internationalData && Array.isArray(internationalData) ? [
    { 
      id: 'international', 
      name: 'All International Leagues', 
      flag: '🌍', 
      leagues: internationalData.map((comp: any) => comp.name)
    }
  ] : [];

  // Fetch other countries from API
  const { data: otherCountriesData } = useQuery({
    queryKey: ['/api/countries/other'],
    enabled: selectedCategory === 'other-countries'
  });

  const otherCountries: Country[] = Array.isArray(otherCountriesData) ? otherCountriesData : [];

  const getCountriesByCategory = () => {
    switch (selectedCategory) {
      case 'international':
        return internationalCompetitions;
      case 'other-countries':
        return otherCountries;
      default:
        return topCountries;
    }
  };

  const countries = getCountriesByCategory();

  return (
    <div className="space-y-3">
      {/* Country/Competition List */}
      {countries.map((country) => {
        const isExpanded = selectedCountry === country.id;
        return (
          <div
            key={country.id}
            className="bg-card rounded-2xl border border-border overflow-hidden transition-colors"
          >
            <Button
              variant="ghost"
              className="w-full justify-between text-left p-4 h-auto hover:bg-accent"
              onClick={() => setSelectedCountry(isExpanded ? null : country.id)}
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">{country.flag}</span>
                <div>
                  <div className="font-semibold text-foreground">{country.name}</div>
                  <div className="text-sm text-muted-foreground">{country.leagues.length} competitions</div>
                </div>
              </div>
              <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
            </Button>
            
            {/* Expanded Leagues */}
            {isExpanded && (
              <div className="px-3 pb-3 space-y-2">
                {country.leagues.map((league, index) => (
                  <div
                    key={index}
                    className="flex items-center px-4 py-3 text-foreground bg-card rounded-xl border border-border hover:bg-accent transition-colors cursor-pointer"
                  >
                    <Trophy className="w-4 h-4 mr-3 text-muted-foreground" />
                    {league}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}