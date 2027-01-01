'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { authClient } from '@/lib/auth-client';
import {
  applyOnboardingChange,
  getOnboarding,
  updateOnboarding,
  type OnboardingChange,
  type OnboardingState,
} from '@/lib/onboarding-api';

const KEY = ['onboarding'];

interface OnboardingContextValue {
  /** Missing until it is loaded, and for guests. */
  state: OnboardingState | undefined;
  change: (change: OnboardingChange) => void;
}

const OnboardingContext = React.createContext<OnboardingContextValue>({
  state: undefined,
  change: () => undefined,
});

export function useOnboarding(): OnboardingContextValue {
  return React.useContext(OnboardingContext);
}

export function isTourOpen(state: OnboardingState | undefined): boolean {
  return state?.tour_status === 'not_started' || state?.tour_status === 'in_progress';
}

export function OnboardingProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const client = useQueryClient();
  const { data: session } = authClient.useSession();
  const { data: state } = useQuery({
    queryKey: KEY,
    queryFn: getOnboarding,
    enabled: Boolean(session?.user),
    // Only this tab changes it, and the changes are applied below.
    staleTime: Infinity,
  });
  // When saving fails, the tour still works, and is only not remembered.
  const { mutate } = useMutation({
    mutationFn: updateOnboarding,
    retry: 1,
    scope: { id: 'onboarding' },
    onMutate: (change) => {
      client.setQueryData<OnboardingState>(
        KEY,
        (current) => current && applyOnboardingChange(current, change),
      );
    },
  });
  const value = React.useMemo(
    () => ({ state: session?.user ? state : undefined, change: mutate }),
    [session?.user, state, mutate],
  );
  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}
