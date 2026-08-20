import { useQuery } from '@tanstack/react-query';

/**
 * The badge represents bets that have not reached a final settlement state.
 * The status comes from the server's detailed bet-history endpoint — the
 * client deliberately does not try to infer this from match dates or scores.
 */
const SETTLED_BET_STATUSES = new Set([
  'won',
  'lost',
  'half-won',
  'half-lost',
  'void',
  'refund',
  'rejected',
]);

interface BetStatusResponse {
  status: string;
}

export function useOpenBetsCount(isLoggedIn: boolean) {
  const { data: bets = [] } = useQuery<BetStatusResponse[]>({
    queryKey: ['/api/user/bets', 'open-count'],
    enabled: isLoggedIn,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const response = await fetch('/api/user/bets', { credentials: 'include' });
      if (!response.ok) {
        throw new Error('Could not load open bets');
      }
      return response.json();
    },
    retry: false,
  });

  return bets.filter((bet) => !SETTLED_BET_STATUSES.has(bet.status)).length;
}