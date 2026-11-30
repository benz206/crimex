"use client";

import { useAccessToken } from "@/lib/useAccessToken";
import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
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
import {
  formatTorontoDateTime,
  parseTorontoDatetimeLocalToMs,
} from "@/lib/time";

type Market = {
  id: string;
  title: string;
  status: string;
  createdAtMs: number;
  closeTimeMs?: number | null;
  marketType?: "orderbook" | "parimutuel";
};

type WalletResponse = {
  wallet: { balanceCents?: number; balance_cents?: number };
};

type Busy = "fund" | "bonus" | "create" | null;

const MarketRow = memo(function MarketRow({ market }: { market: Market }) {
  return (
    <Link
      href={`/markets/${market.id}`}
      className="ui-card flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
    >
      <div className="min-w-0">
        <div className="text-[13px] font-semibold leading-5 text-white/90">
          {market.title}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] leading-4 text-white/60">
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${marketStatusClass(market.status)}`}
          >
            {marketStatusLabel(market.status)}
          </span>
          {market.marketType && (
            <span>{MARKET_TYPE_LABEL[market.marketType]}</span>
          )}
        </div>
      </div>
      <div className="shrink-0 text-[11px] text-white/60">
        {market.closeTimeMs
          ? `Closes ${formatTorontoDateTime(market.closeTimeMs)}`
          : `Created ${formatTorontoDateTime(market.createdAtMs)}`}
      </div>
    </Link>
  );
});

export function MarketsClient() {
  const token = useAccessToken();
  const authHeaders = useMemo<Record<string, string> | undefined>(
    () => (token ? { Authorization: `Bearer ${token}` } : undefined),
    [token],
  );

  const [markets, setMarkets] = useState<Market[]>([]);
  const [marketsError, setMarketsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<{ balanceCents: number } | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [openTime, setOpenTime] = useState("");
  const [closeTime, setCloseTime] = useState("");
  const [fundAmount, setFundAmount] = useState("100");
  const [marketType, setMarketType] = useState<"orderbook" | "parimutuel">(
    "orderbook",
  );
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<NoticeMessage | null>(null);

  const loadMarkets = useCallback(async () => {
    setLoading(true);
    const r = await fetchJson<{ markets?: Market[] }>(
      "/api/markets",
      { cache: "no-store" },
      "We couldn't load the markets. Please try again in a moment.",
    );
    if (r.ok) {
      setMarkets(r.data.markets ?? []);
      setMarketsError(null);
    } else {
      setMarketsError(r.message);
    }
    setLoading(false);
  }, []);

  const loadWallet = useCallback(async () => {
    if (!authHeaders) {
      setWallet(null);
      return;
    }
    setWalletError(null);
    const r = await fetchJson<WalletResponse>(
      "/api/me/wallet",
      { headers: authHeaders, cache: "no-store" },
      "We couldn't load your balance.",
    );
    if (r.ok) {
      setWallet({
        balanceCents: Number(
          r.data.wallet.balanceCents ?? r.data.wallet.balance_cents ?? 0,
        ),
      });
    } else {
      setWalletError(r.message);
    }
  }, [authHeaders]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadMarkets();
    }, 0);
    return () => clearTimeout(t);
  }, [loadMarkets]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadWallet();
    }, 0);
    return () => clearTimeout(t);
  }, [loadWallet]);

  const retryMarkets = useCallback(() => {
    void loadMarkets();
  }, [loadMarkets]);

  const retryWallet = useCallback(() => {
    void loadWallet();
  }, [loadWallet]);

  const create = useCallback(async () => {
    if (!token || busy) return;
    setMsg(null);
    const openTimeMs = openTime.trim()
      ? parseTorontoDatetimeLocalToMs(openTime)
      : null;
    const closeTimeMs = closeTime.trim()
      ? parseTorontoDatetimeLocalToMs(closeTime)
      : null;
    if (
      openTimeMs != null &&
      closeTimeMs != null &&
      closeTimeMs <= openTimeMs
    ) {
      setMsg({
        tone: "error",
        text: "The closing time has to be after the opening time.",
      });
      return;
    }
    setBusy("create");
    const r = await fetchJson<{ market?: Market }>(
      "/api/markets",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() ? description.trim() : null,
          category: category.trim() ? category.trim() : null,
          openTimeMs,
          closeTimeMs,
          marketType,
        }),
      },
      "We couldn't create the market. Please try again.",
    );
    setBusy(null);
    if (!r.ok) {
      setMsg({ tone: "error", text: r.message });
      return;
    }
    setTitle("");
    setDescription("");
    setCategory("");
    setOpenTime("");
    setCloseTime("");
    setMarketType("orderbook");
    setMsg({ tone: "success", text: "Market created." });
    await loadMarkets();
  }, [
    token,
    busy,
    authHeaders,
    title,
    description,
    category,
    openTime,
    closeTime,
    marketType,
    loadMarkets,
  ]);

  const fund = useCallback(async () => {
    if (!token || busy) return;
    setMsg(null);
    const amountCents = dollarsToCents(fundAmount);
    if (!Number.isInteger(amountCents)) {
      setMsg({
        tone: "error",
        text: "Enter a dollar amount greater than zero, like 25 or 12.50.",
      });
      return;
    }
    setBusy("fund");
    const r = await fetchJson<WalletResponse>(
      "/api/me/wallet",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
        body: JSON.stringify({ amountCents }),
      },
      "We couldn't add play money. Please try again.",
    );
    setBusy(null);
    if (!r.ok) {
      setMsg({ tone: "error", text: r.message });
      return;
    }
    setWallet({ balanceCents: Number(r.data.wallet.balanceCents ?? 0) });
    setMsg({
      tone: "success",
      text: `Added ${formatCents(amountCents)} of play money.`,
    });
  }, [token, busy, authHeaders, fundAmount]);

  const claimBonus = useCallback(async () => {
    if (!token || busy) return;
    setMsg(null);
    setBusy("bonus");
    const r = await fetchJson<WalletResponse>(
      "/api/me/bonus",
      { method: "POST", headers: { ...(authHeaders ?? {}) } },
      "We couldn't claim your bonus. Please try again.",
    );
    setBusy(null);
    if (!r.ok) {
      setMsg({ tone: "error", text: r.message });
      return;
    }
    setWallet({ balanceCents: Number(r.data.wallet.balanceCents ?? 0) });
    setMsg({
      tone: "success",
      text: "Daily bonus claimed. $10.00 of play money added.",
    });
  }, [token, busy, authHeaders]);

  const onSubmitFund = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void fund();
    },
    [fund],
  );

  const onSubmitCreate = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void create();
    },
    [create],
  );

  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
        <NavBar
          title="Markets"
          subtitle="Predict what happens in Halton using play money. Nothing here is real money."
        />

        {msg && (
          <Notice tone={msg.tone} className="mt-4">
            {msg.text}
          </Notice>
        )}

        <div className="mt-4 grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          <section className="ui-panel p-4" aria-labelledby="wallet-title">
            <h2
              id="wallet-title"
              className="text-[13px] font-semibold text-white/90"
            >
              Your <Term term="playMoney">play money</Term>
            </h2>
            {!token ? (
              <p className="mt-2 text-[12px] leading-5 text-white/70">
                <Link
                  href="/login?redirectTo=/markets"
                  className="text-white/90 underline underline-offset-2"
                >
                  Sign in
                </Link>{" "}
                to get a play-money wallet and start trading.
              </p>
            ) : walletError ? (
              <Notice tone="error" className="mt-3" onRetry={retryWallet}>
                {walletError}
              </Notice>
            ) : (
              <div className="mt-2" aria-live="polite" aria-busy={!wallet}>
                {wallet ? (
                  <div className="text-[24px] font-semibold tabular-nums text-white/95">
                    {formatCents(wallet.balanceCents)}
                  </div>
                ) : (
                  <Skeleton className="my-1.5 h-6 w-28" />
                )}
              </div>
            )}
            {token && (
              <div className="mt-3 flex flex-col gap-2">
                <form className="flex flex-col gap-1" onSubmit={onSubmitFund}>
                  <label htmlFor="fund-amount" className="ui-label">
                    Add play money (dollars)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="fund-amount"
                      className="ui-input"
                      inputMode="decimal"
                      placeholder="100"
                      value={fundAmount}
                      onChange={(e) => setFundAmount(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="ui-btn-primary shrink-0"
                      disabled={!fundAmount.trim() || busy !== null}
                    >
                      {busy === "fund" && (
                        <span className="ui-spinner" aria-hidden />
                      )}
                      {busy === "fund" ? "Adding…" : "Add"}
                    </button>
                  </div>
                </form>
                <button
                  type="button"
                  className="ui-btn"
                  onClick={() => void claimBonus()}
                  disabled={busy !== null}
                >
                  {busy === "bonus" && (
                    <span className="ui-spinner" aria-hidden />
                  )}
                  {busy === "bonus" ? "Claiming…" : "Claim free daily $10"}
                </button>
              </div>
            )}
          </section>

          <section className="ui-panel p-4" aria-labelledby="create-title">
            <h2
              id="create-title"
              className="text-[13px] font-semibold text-white/90"
            >
              Create a market
            </h2>
            {!token ? (
              <p className="mt-2 text-[12px] leading-5 text-white/70">
                Ask a yes-or-no question about something that will happen in
                Halton.{" "}
                <Link
                  href="/login?redirectTo=/markets"
                  className="text-white/90 underline underline-offset-2"
                >
                  Sign in
                </Link>{" "}
                to create one.
              </p>
            ) : (
              <form
                className="mt-3 grid grid-cols-1 gap-3"
                onSubmit={onSubmitCreate}
              >
                <div>
                  <label htmlFor="market-title" className="ui-label">
                    Yes-or-no question
                  </label>
                  <input
                    id="market-title"
                    className="ui-input mt-1"
                    placeholder="Will there be 5+ thefts in Oakville this week?"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="market-description" className="ui-label">
                    How it&apos;s decided (optional)
                  </label>
                  <input
                    id="market-description"
                    className="ui-input mt-1"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="market-category" className="ui-label">
                    Category (optional)
                  </label>
                  <input
                    id="market-category"
                    className="ui-input mt-1"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="market-open" className="ui-label">
                      Opens (Toronto time, optional)
                    </label>
                    <input
                      id="market-open"
                      className="ui-input mt-1"
                      type="datetime-local"
                      value={openTime}
                      onChange={(e) => setOpenTime(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="market-close" className="ui-label">
                      Closes (Toronto time, optional)
                    </label>
                    <input
                      id="market-close"
                      className="ui-input mt-1"
                      type="datetime-local"
                      value={closeTime}
                      onChange={(e) => setCloseTime(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="market-type" className="ui-label">
                    How people play
                  </label>
                  <select
                    id="market-type"
                    className="ui-select mt-1"
                    value={marketType}
                    onChange={(e) =>
                      setMarketType(
                        e.target.value as "orderbook" | "parimutuel",
                      )
                    }
                  >
                    <option value="orderbook">Order book</option>
                    <option value="parimutuel">Pool</option>
                  </select>
                  <p className="mt-1 text-[11px] leading-4 text-white/60">
                    {marketType === "orderbook"
                      ? "Players buy and sell YES and NO shares with each other."
                      : "Players bet into a YES pot and a NO pot, and the winners split the pot."}
                  </p>
                </div>
                <button
                  type="submit"
                  className="ui-btn-primary"
                  disabled={!title.trim() || busy !== null}
                >
                  {busy === "create" && (
                    <span className="ui-spinner" aria-hidden />
                  )}
                  {busy === "create" ? "Creating…" : "Create market"}
                </button>
              </form>
            )}
          </section>
        </div>

        <section
          className="mt-3 ui-panel p-4"
          aria-labelledby="all-markets-title"
        >
          <h2
            id="all-markets-title"
            className="text-[13px] font-semibold text-white/90"
          >
            All markets
          </h2>
          <div
            className="mt-3 flex flex-col gap-2"
            aria-busy={loading}
            aria-live="polite"
          >
            {marketsError ? (
              <Notice tone="error" onRetry={retryMarkets}>
                {marketsError}
              </Notice>
            ) : loading && markets.length === 0 ? (
              Array.from({ length: 3 }, (_, i) => (
                <div className="ui-card" key={`skel-${i}`}>
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="mt-2 h-3 w-1/3" />
                </div>
              ))
            ) : markets.length === 0 ? (
              <div className="ui-card text-[12px] leading-5 text-white/70">
                No markets yet.{" "}
                {token
                  ? "Create the first one above."
                  : "Sign in to create the first one."}
              </div>
            ) : (
              markets.map((m) => <MarketRow key={m.id} market={m} />)
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
