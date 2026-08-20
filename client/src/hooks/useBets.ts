import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

// Simple bet data interface
export interface BetData {
  betType: 'single' | 'accumulator';
  selections: Array<{
    eventName: string;
    selection: string;
    odds: string;
    externalEventId?: string;
    marketType?: string;
    marketName?: string;
    homeTeam?: string;
    awayTeam?: string;
  }>;
  totalStake: string;
  potentialReturn: string;
  currency: string;
}

export interface UserBet {
  id: number;
  userId: number;
  betType: string;
  selections: string;
  totalStake: string;
  potentialReturn: string;
  actualReturn: string | null;
  currency: string;
  status: string;
  placedAt: Date | null;
  settledAt: Date | null;
}

// Simplified hooks - just the essentials
export function usePlaceBet() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (betData: BetData) => {
      return await apiRequest('POST', '/api/user/bets/place', betData);
    },
    onSuccess: () => {
      // Invalidate and refetch user balance
      queryClient.invalidateQueries({ queryKey: ['/api/user/balance'] });
      queryClient.invalidateQueries({ queryKey: ['/api/auth/me'] });
      // Refresh the My Bets badge immediately after a successful placement
      // instead of waiting for its next background poll.
      queryClient.invalidateQueries({ queryKey: ['/api/user/bets'] });
    },
  });
}

export function useBalance() {
  return useQuery({
    queryKey: ['/api/user/balance'],
    enabled: true,
  });
}

export function useTransactions(limit?: number) {
  return useQuery({
    queryKey: ['/api/user/transactions', limit],
    enabled: true,
  });
}