/**
 * React Query Key Factory
 *
 * Centralized query keys for all data fetching.
 * Use these keys for queryKey, invalidateQueries, and all cache operations.
 * Never hardcode string arrays.
 */

export const keys = {
  auth: {
    all: () => ['auth'] as const,
    me: () => [...keys.auth.all(), 'me'] as const,
  },
  gifts: {
    all: () => ['gifts'] as const,
    lists: () => [...keys.gifts.all(), 'list'] as const,
    list: (filters?: Record<string, any>) =>
      [...keys.gifts.lists(), { filters }] as const,
    details: () => [...keys.gifts.all(), 'detail'] as const,
    detail: (id: string) => [...keys.gifts.details(), id] as const,
  },
  orders: {
    all: () => ['orders'] as const,
    lists: () => [...keys.orders.all(), 'list'] as const,
    list: (filters?: Record<string, any>) =>
      [...keys.orders.lists(), { filters }] as const,
    details: () => [...keys.orders.all(), 'detail'] as const,
    detail: (id: string) => [...keys.orders.details(), id] as const,
  },
  redemptions: {
    all: () => ['redemptions'] as const,
    lists: () => [...keys.redemptions.all(), 'list'] as const,
    list: (filters?: Record<string, any>) =>
      [...keys.redemptions.lists(), { filters }] as const,
    details: () => [...keys.redemptions.all(), 'detail'] as const,
    detail: (id: string) => [...keys.redemptions.details(), id] as const,
  },
  refunds: {
    all: () => ['refunds'] as const,
    lists: () => [...keys.refunds.all(), 'list'] as const,
    list: (filters?: Record<string, any>) =>
      [...keys.refunds.lists(), { filters }] as const,
  },
  subscriptions: {
    all: () => ['subscriptions'] as const,
    current: () => [...keys.subscriptions.all(), 'current'] as const,
  },
  audit: {
    all: () => ['audit'] as const,
    logs: () => [...keys.audit.all(), 'logs'] as const,
    list: (filters?: Record<string, any>) =>
      [...keys.audit.logs(), { filters }] as const,
  },
  business: {
    all: () => ['business'] as const,
    me: () => [...keys.business.all(), 'me'] as const,
    settings: () => [...keys.business.all(), 'settings'] as const,
  },
} as const;
