import { useState } from 'react';
import { Check, Copy, AlertCircle, Lock, HelpCircle, MinusCircle, Info } from 'lucide-react';
import type { CollectionStatus, DataField } from '../types/netvision';
import { copyToClipboard } from '../services/api';

const STATUS_META: Record<
  CollectionStatus,
  { label: string; colorClass: string; Icon: typeof Info }
> = {
  collected: {
    label: 'Collected',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
    Icon: Check,
  },
  inferred: {
    label: 'Inferred',
    colorClass: 'text-amber-600 dark:text-amber-400',
    Icon: Info,
  },
  unavailable: {
    label: 'Not available',
    colorClass: 'text-slate-500 dark:text-slate-400',
    Icon: MinusCircle,
  },
  access_denied: {
    label: 'Access denied',
    colorClass: 'text-rose-600 dark:text-rose-400',
    Icon: Lock,
  },
  unsupported: {
    label: 'Unsupported',
    colorClass: 'text-slate-500 dark:text-slate-400',
    Icon: HelpCircle,
  },
  failed: {
    label: 'Collection failed',
    colorClass: 'text-rose-600 dark:text-rose-400',
    Icon: AlertCircle,
  },
  not_scanned: {
    label: 'Not yet scanned',
    colorClass: 'text-slate-500 dark:text-slate-400',
    Icon: MinusCircle,
  },
};

export function StatusIndicator({ status, reason }: { status: CollectionStatus; reason?: string }) {
  const meta = STATUS_META[status];
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium ${meta.colorClass}`}
      title={reason || meta.label}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function FieldValue({
  field,
  formatter,
  mono = true,
  copyable = true,
}: {
  field: DataField<any> | undefined;
  formatter?: (val: any) => string;
  mono?: boolean;
  copyable?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  if (!field) {
    return <span className="text-xs text-slate-500 dark:text-slate-400">Not available</span>;
  }

  const hasValue =
    field.value !== null &&
    field.value !== undefined &&
    field.value !== '' &&
    (field.status === 'collected' || field.status === 'inferred');

  const displayText = hasValue
    ? formatter
      ? formatter(field.value)
      : typeof field.value === 'boolean'
        ? field.value
          ? 'Yes'
          : 'No'
        : String(field.value)
    : STATUS_META[field.status].label;

  const handleCopy = async () => {
    if (!hasValue) return;
    const ok = await copyToClipboard(displayText);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`text-sm break-all ${
            hasValue
              ? `${mono ? 'font-mono tabular-nums' : ''} text-slate-900 dark:text-slate-100 font-medium`
              : `${STATUS_META[field.status].colorClass} font-normal`
          }`}
        >
          {displayText}
        </span>
        {field.status === 'inferred' && (
          <span className="text-[11px] text-amber-600 dark:text-amber-400 shrink-0">· Inferred</span>
        )}
        {hasValue && copyable && (
          <button
            type="button"
            onClick={handleCopy}
            className="p-1 text-slate-400 hover:text-sky-500 dark:hover:text-sky-400 transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 shrink-0"
            title="Copy value"
            aria-label={`Copy ${displayText}`}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
      {(!hasValue || field.status === 'inferred') && field.reason && (
        <span className="text-xs text-slate-500 dark:text-slate-400 leading-snug">{field.reason}</span>
      )}
    </div>
  );
}

export function PropertyRow({
  label,
  field,
  formatter,
  mono = true,
}: {
  label: string;
  field: DataField<any> | undefined;
  formatter?: (val: any) => string;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 py-2.5 border-b border-slate-200/80 dark:border-slate-800/80 last:border-b-0 items-start">
      <div className="sm:col-span-4 text-xs font-medium text-slate-500 dark:text-slate-400 pt-0.5">
        {label}
      </div>
      <div className="sm:col-span-6 min-w-0">
        <FieldValue field={field} formatter={formatter} mono={mono} />
      </div>
      <div className="sm:col-span-2 sm:text-right">
        {field && <StatusIndicator status={field.status} reason={field.reason} />}
      </div>
    </div>
  );
}
