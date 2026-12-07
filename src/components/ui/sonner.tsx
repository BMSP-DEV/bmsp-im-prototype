import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { useStore } from '@/store';

/* shadcn's Toaster, reading the theme from the prototype's store instead of next-themes. */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useStore();

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'var(--surface)',
          '--normal-text': 'var(--text)',
          '--normal-border': 'var(--line-2)',
          '--border-radius': '8px',
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
