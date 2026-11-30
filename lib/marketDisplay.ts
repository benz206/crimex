const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  closed: "Betting closed",
  resolved: "Settled",
  cancelled: "Cancelled",
};

const STATUS_CLASS: Record<string, string> = {
  open: "text-(--success) border-(--success)/30",
  closed: "text-(--warning) border-(--warning)/30",
  resolved: "text-(--info) border-(--info)/30",
  cancelled: "text-white/60 border-white/15",
};

export const MARKET_TYPE_LABEL = {
  orderbook: "Order book",
  parimutuel: "Pool",
} as const;

export function marketStatusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

export function marketStatusClass(status: string): string {
  return STATUS_CLASS[status] ?? STATUS_CLASS.cancelled!;
}
