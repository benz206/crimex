"use client";

import { useAccessToken } from "@/lib/useAccessToken";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { NavBar } from "@/components/NavBar";
import { Notice, type NoticeMessage } from "@/components/Notice";
import { formatCents } from "@/lib/money";
import { formatTorontoDateTime } from "@/lib/time";

type Market = {
  id: string;
  title: string;
  status: string;
  createdAtMs: number;
  marketType?: "orderbook" | "parimutuel";
};

function dollarsToCents(s: string) {
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  return Math.round(n * 100);
}

export function MarketsClient() {
  const token = useAccessToken();
  const authHeaders = useMemo<Record<string, string> | undefined>(
    () => (token ? { Authorization: `Bearer ${token}` } : undefined),
    [token],
  );

  const [markets, setMarkets] = useState<Market[]>([]);
  const [wallet, setWallet] = useState<{ balanceCents: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [openTime, setOpenTime] = useState("");
  const [closeTime, setCloseTime] = useState("");
  const [fundAmount, setFundAmount] = useState("100");
  const [marketType, setMarketType] = useState<"orderbook" | "parimutuel">("orderbook");
  const [msg, setMsg] = useState<NoticeMessage | null>(null);

  const load = useCallback(async () => {
    const marketsFetch = fetch("/api/markets", { cache: "no-store" })
      .then((res) => res.json())
      .then((j) => setMarkets(j.markets ?? []));

    if (token) {
      const walletFetch = fetch("/api/me/wallet", { headers: authHeaders, cache: "no-store" })
        .then((res) => res.json().then((j) => ({ ok: res.ok, j })))
        .then(({ ok, j }) => {
          if (ok) setWallet({ balanceCents: Number(j.wallet.balanceCents ?? j.wallet.balance_cents ?? 0) });
        });
      await Promise.all([marketsFetch, walletFetch]).finally(() => setLoading(false));
    } else {
      setWallet(null);
      await marketsFetch.finally(() => setLoading(false));
    }
  }, [authHeaders, token]);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const create = useCallback(async () => {
    if (!token) return;
    setMsg(null);
    const openTimeMs = openTime.trim() ? Date.parse(openTime) : null;
    const closeTimeMs = closeTime.trim() ? Date.parse(closeTime) : null;
    const res = await fetch("/api/markets", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
      body: JSON.stringify({
        title,
        description: description.trim() ? description.trim() : null,
        category: category.trim() ? category.trim() : null,
        openTimeMs: Number.isFinite(openTimeMs) ? openTimeMs : null,
        closeTimeMs: Number.isFinite(closeTimeMs) ? closeTimeMs : null,
        marketType,
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      setMsg({ tone: "error", text: j.message ?? "Failed to create market." });
      return;
    }
    setTitle("");
    setDescription("");
    setCategory("");
    setOpenTime("");
    setCloseTime("");
    setMarketType("orderbook");
    await load();
  }, [token, authHeaders, title, description, category, openTime, closeTime, marketType, load]);

  const fund = useCallback(async () => {
    if (!token) return;
    setMsg(null);
    const amountCents = dollarsToCents(fundAmount);
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
      setMsg({ tone: "error", text: "Enter a valid funding amount." });
      return;
    }
    const res = await fetch("/api/me/wallet", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
      body: JSON.stringify({ amountCents }),
    });
    const j = await res.json();
    if (!res.ok) {
      setMsg({ tone: "error", text: j.message ?? "Funding failed." });
      return;
    }
    setWallet({ balanceCents: Number(j.wallet.balanceCents ?? 0) });
    setMsg({ tone: "success", text: `Added ${formatCents(amountCents)} of play money.` });
  }, [token, authHeaders, fundAmount]);

  const claimBonus = useCallback(async () => {
    if (!token) return;
    setMsg(null);
    const res = await fetch("/api/me/bonus", {
      method: "POST",
      headers: { ...(authHeaders ?? {}) },
    });
    const j = await res.json();
    if (!res.ok) {
      setMsg({ tone: "error", text: j.message ?? "Bonus claim failed." });
      return;
    }
    setWallet({ balanceCents: Number(j.wallet.balanceCents ?? 0) });
    setMsg({ tone: "success", text: "Daily bonus claimed. $10.00 of play money added." });
  }, [token, authHeaders]);

  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
        <NavBar title="Markets" subtitle="Play-money Kalshi-style markets." />

        {msg && (
          <Notice tone={msg.tone} className="mt-4">
            {msg.text}
          </Notice>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="ui-panel p-4">
            <div className="text-[13px] font-semibold text-white/90">Wallet</div>
            <div className="mt-1 text-[11px] leading-4 text-white/60">
              {token
                ? wallet
                  ? `Balance: ${formatCents(wallet.balanceCents)}`
                  : <div className="mt-1 h-3 w-32 animate-pulse rounded bg-white/[0.08]" />
                : "Sign in to trade."}
            </div>
            {token && (
              <div className="mt-3 flex flex-col gap-2">
                <div className="flex gap-2">
                  <input
                    className="ui-input"
                    inputMode="decimal"
                    placeholder="Amount (USD)"
                    value={fundAmount}
                    onChange={(e) => setFundAmount(e.target.value)}
                  />
                  <button
                    type="button"
                    className="ui-btn-primary h-10 px-4"
                    onClick={() => void fund()}
                    disabled={!fundAmount.trim()}
                  >
                    Fund
                  </button>
                </div>
                <button type="button" className="ui-btn h-10 px-4" onClick={() => void claimBonus()}>
                  Claim daily $10
                </button>
              </div>
            )}
          </div>

          <div className="ui-panel p-4">
            <div className="text-[13px] font-semibold text-white/90">Create</div>
            {!token ? (
              <div className="mt-3 ui-card text-[12px] text-white/70">
                <Link href="/login" className="text-white/90 underline underline-offset-2">
                  Sign in
                </Link>{" "}
                to create a market.
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2">
                <input
                  className="ui-input"
                  placeholder="Market title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <input
                  className="ui-input"
                  placeholder="Description (optional)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <input
                  className="ui-input"
                  placeholder="Category (optional)"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    className="ui-input"
                    type="datetime-local"
                    value={openTime}
                    onChange={(e) => setOpenTime(e.target.value)}
                  />
                  <input
                    className="ui-input"
                    type="datetime-local"
                    value={closeTime}
                    onChange={(e) => setCloseTime(e.target.value)}
                  />
                </div>
                <select
                  className="ui-select"
                  value={marketType}
                  onChange={(e) => setMarketType(e.target.value as "orderbook" | "parimutuel")}
                >
                  <option value="orderbook">Orderbook</option>
                  <option value="parimutuel">Parimutuel</option>
                </select>
                <button
                  type="button"
                  className="ui-btn-primary"
                  onClick={() => void create()}
                  disabled={!title.trim()}
                >
                  Create market
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mt-3 ui-panel p-4">
          <div className="text-[13px] font-semibold text-white/90">All markets</div>
          <div className="mt-3 flex flex-col gap-2">
            {loading && markets.length === 0 ? (
              Array.from({ length: 3 }, (_, i) => (
                <div className="ui-card animate-pulse" key={`skel-${i}`}>
                  <div className="h-3 w-3/4 rounded bg-white/[0.08]" />
                  <div className="mt-2 h-2 w-1/3 rounded bg-white/[0.06]" />
                </div>
              ))
            ) : markets.length === 0 ? (
              <div className="ui-card text-[12px] text-white/70">No markets yet.</div>
            ) : (
              markets.map((m) => (
                <Link
                  key={m.id}
                  href={`/markets/${m.id}`}
                  className="ui-card flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-white/90">
                      {m.title}
                    </div>
                    <div className="mt-1 text-[11px] leading-4 text-white/60">
                      {m.status} {m.marketType ? `• ${m.marketType}` : ""}
                    </div>
                  </div>
                  <div className="text-[11px] text-white/50">
                    {formatTorontoDateTime(m.createdAtMs)}
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
