import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';

const RefreshContext = createContext({ version: 0, refresh: () => {} });

export function AccountingDataProvider({ children }) {
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  const value = useMemo(() => ({ version, refresh }), [version, refresh]);
  return createElement(RefreshContext.Provider, { value }, children);
}

export const useRefresh = () => useContext(RefreshContext);

// Loads a GET endpoint and reloads it whenever any accounting operation changes the books.
export function useAccountingData(path, params) {
  const { version } = useRefresh();
  const key = JSON.stringify(params || {});
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const request = useRef(0);

  useEffect(() => {
    if (!path) return undefined;
    const id = request.current + 1;
    request.current = id;
    setState((current) => ({ ...current, loading: true, error: '' }));
    accountingApi.get(path, { params: JSON.parse(key) })
      .then(({ data }) => {
        if (request.current === id) setState({ data, loading: false, error: '' });
      })
      .catch((error) => {
        if (request.current === id) setState({ data: null, loading: false, error: accountingErrorMessage(error) });
      });
    return () => { request.current += 1; };
  }, [path, key, version]);

  return state;
}
