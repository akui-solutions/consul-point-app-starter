import { SparkleIcon } from '@phosphor-icons/react';
import { useLocale } from '@/i18n';
import { useTranslation } from '../i18n';
import { formatMarkTime } from '../utils/assistant';

interface AssistantMarkProps {
  // When the agent wrote the value.
  at: string;
  // The fields it covers, already translated, when the mark is not next to one.
  fields?: string[];
}

// Marks a value the agent filled in from the conversation. It stays until a
// person changes the value: from then on the field is theirs.
export function AssistantMark({ at, fields }: AssistantMarkProps) {
  const t = useTranslation();
  const locale = useLocale();
  const time = formatMarkTime(at, new Date(), locale);

  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
      <SparkleIcon size={12} weight="fill" aria-hidden />
      {t.assistant.detectedAt(time)}
      {fields && fields.length > 0 ? <span className="font-normal text-ink-soft">: {fields.join(', ')}</span> : null}
    </span>
  );
}
