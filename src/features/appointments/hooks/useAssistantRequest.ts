import { useCallback, useEffect, useState } from 'react';
import { modelApi } from '@/services/modelApi';
import { APPOINTMENT_MODEL, type AppointmentRecord } from '../types';
import { needsReview } from '../utils/assistant';

const MODEL = APPOINTMENT_MODEL;

// The booking request the agent detected in this conversation, while it
// still needs a person: the agent keeps one record per conversation, linked
// by `requestChatId` (assistantWrite in MODELS.md). It has no `startsAt` until
// someone reviews it, so the agenda's sorted queries do not return it.
export function useAssistantRequest(chatId: string | null) {
  const [request, setRequest] = useState<AppointmentRecord | null>(null);

  const load = useCallback(async () => {
    if (!chatId) return;
    try {
      const page = await modelApi.query<AppointmentRecord>(MODEL, {
        where: [{ field: 'requestChatId', op: 'eq', value: chatId }],
        limit: 1,
      });
      const found = page.docs[0];
      setRequest(found && needsReview(found) ? found : null);
    } catch {
      // A help on top of the agenda, not part of it: without it the agenda still works.
      setRequest(null);
    }
  }, [chatId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { request, reload: load };
}
