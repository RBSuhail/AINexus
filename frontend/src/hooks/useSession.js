import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './useApi.js';

export async function signIn(mode, values) {
  const session = await (mode === 'register' ? api.auth.register(values) : api.auth.login(values));
  return session.user_id;
}

export function useSession() {
  const queryClient = useQueryClient();
  const [userId, setUserId] = useState(undefined);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api.auth.refresh().then((data) => {
      if (!cancelled) setUserId(data?.user_id ?? null);
    }).catch(() => {
      if (!cancelled) setRestoreFailed(true);
    });
    return () => { cancelled = true; };
  }, [restoreAttempt]);

  const endSession = useCallback(() => {
    queryClient.clear();
    setUserId(null);
  }, [queryClient]);

  function retryRestore() {
    setRestoreFailed(false);
    setRestoreAttempt((count) => count + 1);
  }

  return { userId, setUserId, endSession, restoreFailed, retryRestore };
}
