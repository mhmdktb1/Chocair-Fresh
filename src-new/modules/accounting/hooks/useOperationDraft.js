import { useEffect, useRef, useState } from 'react';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';
import { useRefresh } from './useAccountingData';

const newClientId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`);

// Live preview of what an operation will change, plus a safe (idempotent) save.
export function useOperationDraft({ type, data, ready, editId }) {
  const { refresh } = useRefresh();
  const [preview, setPreview] = useState({ loading: false, ok: null, error: '', operation: null });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const clientId = useRef(newClientId());
  const key = JSON.stringify([type, data, editId || null]);

  useEffect(() => {
    if (!ready) {
      setPreview({ loading: false, ok: null, error: '', operation: null });
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const [previewType, previewData, previewEditId] = JSON.parse(key);
      setPreview((current) => ({ ...current, loading: true }));
      try {
        const { data: response } = await accountingApi.post('/operations/preview', {
          type: previewType,
          data: previewData,
          editingId: previewEditId || undefined,
        });
        if (!cancelled) setPreview({ loading: false, ok: response.ok, error: response.error || '', operation: response.operation || null });
      } catch (requestError) {
        if (!cancelled) setPreview({ loading: false, ok: false, error: accountingErrorMessage(requestError), operation: null });
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, ready]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const { data: response } = editId
        ? await accountingApi.put(`/operations/${editId}`, { data })
        : await accountingApi.post('/operations', { type, data, clientId: clientId.current });
      setResult({ ...response, edited: Boolean(editId) });
      clientId.current = newClientId();
      refresh();
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return { preview, saving, error, result, setResult, save };
}
