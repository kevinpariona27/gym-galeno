import type { ReactNode } from 'react';
import { ChevronDownIcon, CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from 'lucide-react';
import { cn } from 'cn';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';

/** Pieces that the member app, Reception and the dashboards share. */

export function AppBar({ className, children }: { className?: string; children?: ReactNode }) {
  return <header className="border-b bg-background">
    <div className={cn('mx-auto flex min-h-16 w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-2.5 md:px-8', className)}>
      <strong className="font-display text-2xl leading-none sm:text-3xl font-semibold">Gym Galeno</strong>{children}
    </div>
  </header>;
}

export function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <label className={cn('grid content-start gap-2 font-medium [&_input]:font-normal [&_select]:font-normal [&_textarea]:font-normal', className)}>
    <span>{label}</span>{children}</label>;
}

export function SolesInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return <span className="relative block">
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 inline-flex items-center text-muted-foreground">S/</span>
    <Input {...props} inputMode="decimal" className={cn('pl-10 tabular-nums', className)} />
  </span>;
}

export function CheckField({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return <label className="flex cursor-pointer items-start gap-3">
    <Checkbox className="mt-0.5" required checked={checked} onCheckedChange={value => onChange(value === true)} /><span>{children}</span></label>;
}

const notices = { success: CircleCheckIcon, warning: TriangleAlertIcon, destructive: CircleAlertIcon };
export function Notice({ kind, className, action, children }: {
  kind: keyof typeof notices; className?: string; action?: ReactNode; children: ReactNode;
}) {
  const Icon = notices[kind];
  return <Alert variant={kind} className={className}><Icon aria-hidden="true" />
    <AlertDescription className="block">{children}{action && <div className="mt-3">{action}</div>}</AlertDescription></Alert>;
}

export function Panel({ className, ...props }: React.ComponentProps<typeof Card>) {
  return <Card className={cn('gap-5 p-5 md:p-6', className)} {...props} />;
}

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return <details className="group border-t">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-display text-2xl leading-none font-semibold [&::-webkit-details-marker]:hidden">
      {title}<ChevronDownIcon aria-hidden="true" className="size-6 transition-transform group-open:rotate-180" /></summary>
    <div className="grid gap-10 pt-2 pb-8 md:grid-cols-2 md:gap-14">{children}</div>
  </details>;
}
