import { LinkBreakIcon, PlugsIcon } from '@phosphor-icons/react';
import type { ComponentType } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { IS_MOCK, type AppConfig, type PublicView } from '@/config';
import { useTranslation } from '../i18n';
import { BookingView } from './BookingView';

// The screens a public view can open, by the `route` it declares. The route
// comes from the platform, not from the address, so a map is enough: no router.
const SCREENS: Record<string, ComponentType> = {
  '/public/booking': BookingView,
};

interface PublicScreenProps {
  config: AppConfig;
  publicView: PublicView;
}

export function PublicScreen({ config, publicView }: PublicScreenProps) {
  const t = useTranslation();

  if (!IS_MOCK && !config.syncEnabled) {
    return (
      <EmptyState
        icon={<PlugsIcon size={28} weight="duotone" />}
        title={t.booking.noContext.title}
        description={t.booking.noContext.description}
      />
    );
  }

  const Screen = SCREENS[publicView.route];
  if (!Screen) {
    return (
      <EmptyState
        icon={<LinkBreakIcon size={28} weight="duotone" />}
        title={t.booking.unknownView.title}
        description={t.booking.unknownView.description}
      />
    );
  }
  return <Screen />;
}
