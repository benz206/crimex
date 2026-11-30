"use client";

import { useAccessToken } from "@/lib/useAccessToken";
import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { NavBar } from "@/components/NavBar";
import { Notice, type NoticeMessage } from "@/components/Notice";
import { Skeleton } from "@/components/Skeleton";
import { Term } from "@/components/Term";
import { fetchJson } from "@/lib/fetchJson";
import {
  MARKET_TYPE_LABEL,
  marketStatusClass,
  marketStatusLabel,
} from "@/lib/marketDisplay";
import { dollarsToCents, formatCents } from "@/lib/money";
import { formatTorontoDateTime } from "@/lib/time";

type Market = {
  id: string;
  title: string;
  status: string;
  marketType?: "orderbook" | "parimutuel";
  createdBy: string;
  createdByDisplay?: string;
  description?: string | null;
  category?: string | null;
  openTimeMs?: number | null;
  closeTimeMs?: number | null;
  createdAtMs?: number;
};

type Top = {
  bestBidYes: number | null;
  bestAskYes: number | null;
  bestBidNo: number | null;
  bestAskNo: number | null;
};

type Pool = {
  marketId: string;
  yesPoolCents: number;
  noPoolCents: number;
  updatedAtMs: number;
};

type Order = {
  id: string;
  outcome: "YES" | "NO";
  side: "buy" | "sell";
  priceCents: number;
  qty: number;
  remainingQty: number;
  status: string;
  createdAtMs: number;
};

type OrderbookTrade = {
  id: string;
  outcome: "YES" | "NO";
  priceCents?: number;
  price_cents?: number;
  qty: number;
};

type Position = {
  outcome: "YES" | "NO";
  qty: number;
};

type Trade = {
  id: string;
  outcome: "YES" | "NO";
  price_cents: number;
  qty: number;
  created_at: string;
};

type Bet = {
  id: string;
  outcome: "YES" | "NO";
  amount_cents: number;
  created_at: string;
};

type Busy = "order" | "bet" | "cancel" | "resolve" | null;

const ORDER_STATUS_LABEL: Record<string, string> = {
  open: "Waiting for a match",
  partially_filled: "Partly matched",
  filled: "Fully matched",
  cancelled: "Cancelled",
};

function cents(v: number | null | undefined): string {
  return v == null ? "—" : `${v}¢`;
}

const TradeRow = memo(function TradeRow({ trade }: { trade: Trade }) {
  return (
    <li className="ui-card flex items-center justify-between gap-2 text-[12px] text-white/80">
      <span className="font-semibold text-white/90">
        {trade.qty} {trade.outcome} {trade.qty === 1 ? "share" : "shares"} at{" "}
        {trade.price_cents}¢
      </span>
      <span className="text-[11px] text-white/60">
        {formatTorontoDateTime(Date.parse(trade.created_at))}
      </span>
    </li>
  );
});

const BetRow = memo(function BetRow({ bet }: { bet: Bet }) {
  return (
    <li className="ui-card flex items-center justify-between gap-2 text-[12px] text-white/80">
      <span className="font-semibold text-white/90">
        {formatCents(Number(bet.amount_cents))} on {bet.outcome}
      </span>
      <span className="text-[11px] text-white/60">
        {formatTorontoDateTime(Date.parse(bet.created_at))}
      </span>
    </li>
  );
});

function SectionTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-[13px] font-semibold text-white/90">
      {children}
    </h2>
  );
}

function LoadingShell() {
  return (
    <div
      className="mt-4 flex flex-col gap-3"
      aria-busy="true"
      aria-label="Loading market"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="ui-panel p-4">
          <Skeleton className="h-3.5 w-28" />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        </div>
        <div className="ui-panel p-4">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="mt-3 h-6 w-28" />
        </div>
      </div>
      <div className="ui-panel p-4">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="mt-3 h-3 w-3/4" />
        <Skeleton className="mt-2 h-3 w-1/2" />
      </div>
      <div className="ui-panel p-4">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="mt-3 h-10" />
      </div>
    </div>
  );
}

export function MarketClient({
  marketId,
  initialMarket = null,
}: {
  marketId: string;
  initialMarket?: Market | null;
}) {
  const token = useAccessToken();
  const authHeaders = useMemo<Record<string, string> | undefined>(
    () => (token ? { Authorization: `Bearer ${token}` } : undefined),
    [token],
  );

  const [market, setMarket] = useState<Market | null>(initialMarket);
  const [top, setTop] = useState<Top | null>(null);
  const [pool, setPool] = useState<Pool | null>(null);
  const [wallet, setWallet] = useState<{ balanceCents: number } | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [fills, setFills] = useState<OrderbookTrade[]>([]);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [activity, setActivity] = useState<{
    trades: Trade[];
    bets: Bet[];
  } | null>(null);
  const [loadError, setLoadError] = useState<{
    status: number;
    message: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [outcome, setOutcome] = useState<"YES" | "NO">("YES");
  const [priceInput, setPriceInput] = useState("50");
  const [qtyInput, setQtyInput] = useState("1");
  const [betAmount, setBetAmount] = useState("10");
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<NoticeMessage | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const marketFetch = fetchJson<{ market: Market; top?: Top; pool?: Pool }>(
      `/api/markets/${marketId}`,
      { headers: authHeaders, cache: "no-store" },
      "We couldn't load this market. Please try again in a moment.",
    ).then((r) => {
      if (!r.ok) {
        setLoadError({ status: r.status, message: r.message });
        return;
      }
      setLoadError(null);
      setMarket((prev) => ({
        ...r.data.market,
        createdByDisplay:
          prev?.createdByDisplay ?? r.data.market.createdByDisplay,
      }));
      setTop(r.data.top ?? null);
      setPool(r.data.pool ?? null);
    });

    const activityFetch = fetchJson<{ trades?: Trade[]; bets?: Bet[] }>(
      `/api/markets/${marketId}/activity`,
      { cache: "no-store" },
    ).then((r) => {
      if (r.ok)
        setActivity({ trades: r.data.trades ?? [], bets: r.data.bets ?? [] });
    });

    if (!authHeaders) setWallet(null);
    const walletFetch = authHeaders
      ? fetchJson<{ wallet: { balanceCents: number } }>("/api/me/wallet", {
          headers: authHeaders,
          cache: "no-store",
        }).then((r) => {
          if (r.ok)
            setWallet({ balanceCents: Number(r.data.wallet.balanceCents) });
        })
      : null;

    await Promise.all([marketFetch, activityFetch, walletFetch]);
    setLoading(false);
  }, [authHeaders, marketId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const retry = useCallback(() => {
    void load();
  }, [load]);

  const priceCents = Number(priceInput);
  const qty = Number(qtyInput);
  const priceValid =
    Number.isInteger(priceCents) && priceCents >= 1 && priceCents <= 99;
  const qtyValid = Number.isInteger(qty) && qty >= 1;
  const isOpen = market?.status === "open";
  const isParimutuel = market?.marketType === "parimutuel";

  const clientOrderIdRef = useRef<string | null>(null);
  useEffect(() => {
    clientOrderIdRef.current = null;
  }, [side, outcome, priceInput, qtyInput]);

  const submit = useCallback(async () => {
    if (!token || busy) return;
    setMsg(null);
    if (!priceValid) {
      setMsg({
        tone: "error",
        text: "Price per share must be a whole number from 1 to 99 cents.",
      });
      return;
    }
    if (!qtyValid) {
      setMsg({
        tone: "error",
        text: "Number of shares must be a whole number of at least 1.",
      });
      return;
    }
    setBusy("order");
    clientOrderIdRef.current ??=
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;
    const clientOrderId = clientOrderIdRef.current;
    const r = await fetchJson<{
      order?: Order;
      trades?: OrderbookTrade[];
      positions?: Position[];
      wallet?: { balanceCents: number } | null;
    }>(
      "/api/orders",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
        body: JSON.stringify({
          clientOrderId,
          marketId,
          outcome,
          side,
          priceCents,
          qty,
        }),
      },
      "Your order didn't go through. Please try again.",
    );
    if (!r.ok) {
      setBusy(null);
      setMsg({ tone: "error", text: r.message });
      return;
    }
    clientOrderIdRef.current = null;
    if (r.data.order) setLastOrder(r.data.order);
    setFills(r.data.trades ?? []);
    setPositions(r.data.positions ?? []);
    if (r.data.wallet)
      setWallet({ balanceCents: Number(r.data.wallet.balanceCents) });
    await load();
    setBusy(null);
    setMsg({
      tone: "success",
      text: `Order placed: ${side} ${qty} ${outcome} ${qty === 1 ? "share" : "shares"} at ${priceCents}¢ each.`,
    });
  }, [
    token,
    busy,
    priceValid,
    qtyValid,
    authHeaders,
    marketId,
    outcome,
    side,
    priceCents,
    qty,
    load,
  ]);

  const cancelLast = useCallback(async () => {
    if (!token || !lastOrder?.id || busy) return;
    setMsg(null);
    setBusy("cancel");
    const r = await fetchJson(
      `/api/orders/${lastOrder.id}/cancel`,
      { method: "POST", headers: authHeaders },
      "We couldn't cancel that order. Please try again.",
    );
    if (!r.ok) {
      setBusy(null);
      setMsg({ tone: "error", text: r.message });
      return;
    }
    setLastOrder((o) =>
      o ? { ...o, status: "cancelled", remainingQty: 0 } : o,
    );
    await load();
    setBusy(null);
    setMsg({
      tone: "success",
      text: "Order cancelled. Any unused play money is back in your wallet.",
    });
  }, [token, lastOrder, busy, authHeaders, load]);

  const resolve = useCallback(
    async (resolvedOutcome: "YES" | "NO") => {
      if (!token || busy) return;
      setMsg(null);
      setBusy("resolve");
      const r = await fetchJson(
        `/api/markets/${marketId}/resolve`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authHeaders ?? {}),
          },
          body: JSON.stringify({
            resolvedOutcome,
            marketType: market?.marketType,
          }),
        },
        "We couldn't settle this market. It may already be settled, or your account may not have admin access.",
      );
      if (!r.ok) {
        setBusy(null);
        setMsg({ tone: "error", text: r.message });
        return;
      }
      await load();
      setBusy(null);
      setMsg({
        tone: "success",
        text: `Market settled as ${resolvedOutcome}.`,
      });
    },
    [token, busy, marketId, authHeaders, market?.marketType, load],
  );

  const placeBet = useCallback(async () => {
    if (!token || busy) return;
    setMsg(null);
    const amountCents = dollarsToCents(betAmount);
    if (!Number.isInteger(amountCents)) {
      setMsg({
        tone: "error",
        text: "Enter a bet amount in dollars, like 5 or 12.50.",
      });
      return;
    }
    setBusy("bet");
    const r = await fetchJson<{
      wallet?: { balanceCents: number } | null;
      pool?: Pool | null;
    }>(
      `/api/markets/${marketId}/parimutuel/bet`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
        body: JSON.stringify({ outcome, amountCents }),
      },
      "Your bet didn't go through. Please try again.",
    );
    setBusy(null);
    if (!r.ok) {
      setMsg({ tone: "error", text: r.message });
      return;
    }
    if (r.data.wallet)
      setWallet({ balanceCents: Number(r.data.wallet.balanceCents) });
    if (r.data.pool) setPool(r.data.pool);
    setMsg({
      tone: "success",
      text: `Bet placed: ${formatCents(amountCents)} on ${outcome}.`,
    });
    void load();
  }, [token, busy, betAmount, marketId, authHeaders, outcome, load]);

  const onSubmitOrder = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void submit();
    },
    [submit],
  );

  const onSubmitBet = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void placeBet();
    },
    [placeBet],
  );

  const yesPool = Number(pool?.yesPoolCents ?? 0);
  const noPool = Number(pool?.noPoolCents ?? 0);
  const poolTotal = yesPool + noPool;
  const yesShare =
    poolTotal > 0 ? Math.round((yesPool / poolTotal) * 100) : null;

  const subtitle = market ? (
    <span className="flex flex-wrap items-center gap-2">
      <span
        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${marketStatusClass(market.status)}`}
      >
        {marketStatusLabel(market.status)}
      </span>
      {market.marketType && (
        <span>{MARKET_TYPE_LABEL[market.marketType]} market</span>
      )}
      {market.closeTimeMs ? (
        <span>Closes {formatTorontoDateTime(market.closeTimeMs)}</span>
      ) : null}
    </span>
  ) : undefined;

  if (!market) {
    return (
      <div className="min-h-dvh w-full bg-black">
        <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
          <NavBar
            title={loadError ? "Market unavailable" : "Loading market…"}
            backHref="/markets"
            backLabel="Markets"
          />
          {loadError ? (
            <div className="mt-4 flex flex-col gap-3">
              <Notice
                tone="error"
                onRetry={
                  loadError.status === 404 || loadError.status === 400
                    ? undefined
                    : retry
                }
              >
                {loadError.status === 404 || loadError.status === 400
                  ? "This market doesn't exist or has been removed."
                  : loadError.message}
              </Notice>
              <Link href="/markets" className="ui-btn self-start">
                See all markets
              </Link>
            </div>
          ) : (
            <LoadingShell />
          )}
        </div>
      </div>
    );
  }

  const tradeDisabled = !token || !isOpen || busy !== null;

  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
        <NavBar
          title={market.title}
          subtitle={subtitle}
          backHref="/markets"
          backLabel="Markets"
        />

        {loadError && (
          <Notice tone="error" className="mt-4" onRetry={retry}>
            {loadError.message}
          </Notice>
        )}

        {msg && (
          <Notice tone={msg.tone} className="mt-4">
            {msg.text}
          </Notice>
        )}

        <div className="mt-4 grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          {!isParimutuel ? (
            <section className="ui-panel p-4">
              <SectionTitle>
                Current prices on the <Term term="orderBook">order book</Term>
              </SectionTitle>
              <div className="mt-3 grid grid-cols-2 gap-3 text-[12px] text-white/75">
                {(["YES", "NO"] as const).map((o) => (
                  <div key={o} className="ui-card">
                    <div className="text-[11px] font-semibold text-white/70">
                      {o}
                    </div>
                    {loading && !top ? (
                      <Skeleton className="mt-2 h-3 w-3/4" />
                    ) : (
                      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
                        <dt>
                          <Term term="bid">Best bid</Term>
                        </dt>
                        <dd className="text-right tabular-nums text-white/90">
                          {cents(
                            o === "YES" ? top?.bestBidYes : top?.bestBidNo,
                          )}
                        </dd>
                        <dt>
                          <Term term="ask">Best ask</Term>
                        </dt>
                        <dd className="text-right tabular-nums text-white/90">
                          {cents(
                            o === "YES" ? top?.bestAskYes : top?.bestAskNo,
                          )}
                        </dd>
                      </dl>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-4 text-white/60">
                A price of 42¢ means players think there&apos;s about a 42%
                chance. &quot;—&quot; means no offers yet.
              </p>
            </section>
          ) : (
            <section className="ui-panel p-4">
              <SectionTitle>
                The <Term term="pool">pool</Term>
              </SectionTitle>
              <div className="mt-3 grid grid-cols-2 gap-3 text-[12px] text-white/75">
                <div className="ui-card">
                  <div className="text-[11px] font-semibold text-white/70">
                    YES pot
                  </div>
                  <div className="mt-1 text-[15px] font-semibold tabular-nums text-white/95">
                    {formatCents(yesPool)}
                  </div>
                </div>
                <div className="ui-card">
                  <div className="text-[11px] font-semibold text-white/70">
                    NO pot
                  </div>
                  <div className="mt-1 text-[15px] font-semibold tabular-nums text-white/95">
                    {formatCents(noPool)}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[11px] leading-4 text-white/60">
                {yesShare == null
                  ? "No bets yet. Be the first."
                  : `${yesShare}% of the money is on YES, so players think YES has about a ${yesShare}% chance.`}
              </p>
            </section>
          )}

          <section className="ui-panel p-4">
            <SectionTitle>
              Your <Term term="playMoney">play money</Term>
            </SectionTitle>
            {!token ? (
              <p className="mt-2 text-[12px] leading-5 text-white/70">
                <Link
                  href={`/login?redirectTo=/markets/${marketId}`}
                  className="text-white/90 underline underline-offset-2"
                >
                  Sign in
                </Link>{" "}
                to trade in this market.
              </p>
            ) : wallet ? (
              <div className="mt-2 text-[24px] font-semibold tabular-nums text-white/95">
                {formatCents(wallet.balanceCents)}
              </div>
            ) : loading ? (
              <Skeleton className="mt-3 h-6 w-28" />
            ) : (
              <p className="mt-2 text-[12px] text-white/60">
                Balance unavailable.{" "}
                <Link href="/markets" className="underline underline-offset-2">
                  Open your wallet
                </Link>
              </p>
            )}
          </section>
        </div>

        <section className="mt-3 ui-panel p-4">
          <SectionTitle>About this market</SectionTitle>
          <p className="mt-2 text-[12px] leading-5 text-white/75">
            {market.description ||
              "No extra details were given for this market."}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
            <div className="ui-card">
              <dt className="ui-label">Category</dt>
              <dd className="mt-1 text-white/85">{market.category || "—"}</dd>
            </div>
            <div className="ui-card">
              <dt className="ui-label">Created by</dt>
              <dd className="mt-1 truncate text-white/85">
                {market.createdByDisplay ?? "—"}
              </dd>
            </div>
            <div className="ui-card">
              <dt className="ui-label">Opens</dt>
              <dd className="mt-1 text-white/85">
                {market.openTimeMs
                  ? formatTorontoDateTime(market.openTimeMs)
                  : "—"}
              </dd>
            </div>
            <div className="ui-card">
              <dt className="ui-label">Closes</dt>
              <dd className="mt-1 text-white/85">
                {market.closeTimeMs
                  ? formatTorontoDateTime(market.closeTimeMs)
                  : "—"}
              </dd>
            </div>
          </dl>
        </section>

        {!isParimutuel ? (
          <section className="mt-3 ui-panel p-4">
            <SectionTitle>Place an order</SectionTitle>
            <form onSubmit={onSubmitOrder}>
              <div className="mt-3 grid grid-cols-2 items-end gap-2 md:grid-cols-4">
                <div>
                  <label htmlFor="order-side" className="ui-label">
                    Buy or sell
                  </label>
                  <select
                    id="order-side"
                    className="ui-select mt-1"
                    value={side}
                    onChange={(e) =>
                      setSide(e.target.value === "sell" ? "sell" : "buy")
                    }
                    disabled={tradeDisabled}
                  >
                    <option value="buy">Buy</option>
                    <option value="sell">Sell</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="order-outcome" className="ui-label">
                    Answer
                  </label>
                  <select
                    id="order-outcome"
                    className="ui-select mt-1"
                    value={outcome}
                    onChange={(e) =>
                      setOutcome(e.target.value === "NO" ? "NO" : "YES")
                    }
                    disabled={tradeDisabled}
                  >
                    <option value="YES">YES</option>
                    <option value="NO">NO</option>
                  </select>
                </div>
                <div>
                  <span className="ui-label">
                    <Term term="pricePerShare">Price per share (1–99¢)</Term>
                  </span>
                  <input
                    className="ui-input mt-1"
                    type="number"
                    inputMode="numeric"
                    aria-label="Price per share in cents"
                    aria-invalid={!priceValid}
                    min={1}
                    max={99}
                    step={1}
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    disabled={tradeDisabled}
                  />
                </div>
                <div>
                  <span className="ui-label">
                    <Term term="shares">Shares</Term>
                  </span>
                  <input
                    className="ui-input mt-1"
                    type="number"
                    inputMode="numeric"
                    aria-label="Number of shares"
                    aria-invalid={!qtyValid}
                    min={1}
                    step={1}
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    disabled={tradeDisabled}
                  />
                </div>
              </div>
              <p
                className="mt-2 text-[11px] leading-4 text-white/60"
                aria-live="polite"
              >
                {!priceValid || !qtyValid
                  ? "Prices are whole cents from 1¢ to 99¢, and you need at least 1 share."
                  : side === "buy"
                    ? `Costs up to ${formatCents(priceCents * qty)}. Pays ${formatCents(qty * 100)} if ${outcome} turns out right.`
                    : `You'd get up to ${formatCents(priceCents * qty)} if someone buys. Selling shares you don't own sets some play money aside until the market settles.`}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="ui-btn-primary"
                  disabled={tradeDisabled || !priceValid || !qtyValid}
                >
                  {busy === "order" && (
                    <span className="ui-spinner" aria-hidden />
                  )}
                  {busy === "order" ? "Placing order…" : "Place order"}
                </button>
                {!token ? (
                  <span className="text-[11px] text-white/60">
                    Sign in to place an order.
                  </span>
                ) : !isOpen ? (
                  <span className="text-[11px] text-white/60">
                    This market isn&apos;t open for trading.
                  </span>
                ) : null}
              </div>
            </form>
          </section>
        ) : (
          <section className="mt-3 ui-panel p-4">
            <SectionTitle>Place a bet</SectionTitle>
            <form onSubmit={onSubmitBet}>
              <div className="mt-3 grid grid-cols-2 items-end gap-2 md:grid-cols-3">
                <div>
                  <label htmlFor="bet-outcome" className="ui-label">
                    Answer
                  </label>
                  <select
                    id="bet-outcome"
                    className="ui-select mt-1"
                    value={outcome}
                    onChange={(e) =>
                      setOutcome(e.target.value === "NO" ? "NO" : "YES")
                    }
                    disabled={tradeDisabled}
                  >
                    <option value="YES">YES</option>
                    <option value="NO">NO</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="bet-amount" className="ui-label">
                    Amount (dollars)
                  </label>
                  <input
                    id="bet-amount"
                    className="ui-input mt-1"
                    inputMode="decimal"
                    value={betAmount}
                    onChange={(e) => setBetAmount(e.target.value)}
                    disabled={tradeDisabled}
                  />
                </div>
                <button
                  type="submit"
                  className="ui-btn-primary col-span-2 md:col-span-1"
                  disabled={tradeDisabled || !betAmount.trim()}
                >
                  {busy === "bet" && (
                    <span className="ui-spinner" aria-hidden />
                  )}
                  {busy === "bet" ? "Placing bet…" : "Place bet"}
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-4 text-white/60">
                {!token
                  ? "Sign in to place a bet."
                  : isOpen
                    ? `If ${outcome} wins, everyone who bet ${outcome} splits the whole pot in proportion to their bets.`
                    : "This market isn't open for bets."}
              </p>
            </form>
          </section>
        )}

        {!isParimutuel && token && (
          <section className="mt-3 ui-panel p-4">
            <SectionTitle>Your last order</SectionTitle>
            {!lastOrder ? (
              <p className="mt-2 text-[12px] text-white/60">
                Orders you place on this page show up here.
              </p>
            ) : (
              <div className="mt-3 ui-card text-[12px] text-white/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-white/90">
                      {lastOrder.side === "buy" ? "Buy" : "Sell"}{" "}
                      {lastOrder.qty} {lastOrder.outcome} at{" "}
                      {lastOrder.priceCents}¢
                    </div>
                    <div className="mt-1 text-[11px] text-white/60">
                      {ORDER_STATUS_LABEL[lastOrder.status] ?? lastOrder.status}{" "}
                      · {lastOrder.remainingQty} still waiting ·{" "}
                      {formatTorontoDateTime(lastOrder.createdAtMs)}
                    </div>
                    {fills.length > 0 && (
                      <div className="mt-1 text-[11px] text-white/70">
                        Matched right away:{" "}
                        {fills
                          .map(
                            (t) =>
                              `${t.qty} at ${t.priceCents ?? t.price_cents}¢`,
                          )
                          .join(", ")}
                      </div>
                    )}
                    {positions.length > 0 && (
                      <div className="mt-1 text-[11px] text-white/70">
                        You now hold:{" "}
                        {positions
                          .map((p) => `${p.qty} ${p.outcome}`)
                          .join(", ")}
                      </div>
                    )}
                  </div>
                  {(lastOrder.status === "open" ||
                    lastOrder.status === "partially_filled") && (
                    <button
                      type="button"
                      className="ui-btn h-9 px-3 text-[13px]"
                      onClick={() => void cancelLast()}
                      disabled={busy !== null}
                    >
                      {busy === "cancel" && (
                        <span className="ui-spinner" aria-hidden />
                      )}
                      {busy === "cancel" ? "Cancelling…" : "Cancel order"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="mt-3 ui-panel p-4">
          <SectionTitle>
            {isParimutuel ? "Recent bets" : "Recent trades"}
          </SectionTitle>
          {!activity ? (
            loading ? (
              <div className="mt-3 flex flex-col gap-2" aria-busy="true">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            ) : (
              <p className="mt-2 text-[12px] text-white/60">
                Recent activity couldn&apos;t be loaded.
              </p>
            )
          ) : isParimutuel ? (
            activity.bets.length === 0 ? (
              <p className="mt-2 text-[12px] text-white/60">No bets yet.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {activity.bets.map((b) => (
                  <BetRow key={b.id} bet={b} />
                ))}
              </ul>
            )
          ) : activity.trades.length === 0 ? (
            <p className="mt-2 text-[12px] text-white/60">No trades yet.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {activity.trades.map((t) => (
                <TradeRow key={t.id} trade={t} />
              ))}
            </ul>
          )}
        </section>

        {token &&
          market.status !== "resolved" &&
          market.status !== "cancelled" && (
            <section className="mt-3 ui-panel p-4">
              <SectionTitle>Settle this market</SectionTitle>
              <p className="mt-1 text-[11px] leading-4 text-white/60">
                Admins only. Settling pays out winners and can&apos;t be undone.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="ui-btn"
                  onClick={() => void resolve("YES")}
                  disabled={busy !== null}
                >
                  Settle as YES
                </button>
                <button
                  type="button"
                  className="ui-btn"
                  onClick={() => void resolve("NO")}
                  disabled={busy !== null}
                >
                  Settle as NO
                </button>
                {busy === "resolve" && (
                  <span
                    className="inline-flex items-center gap-2 text-[11px] text-white/60"
                    role="status"
                  >
                    <span className="ui-spinner" aria-hidden />
                    Settling…
                  </span>
                )}
              </div>
            </section>
          )}
      </div>
    </div>
  );
}
