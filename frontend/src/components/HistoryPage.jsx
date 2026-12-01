import React, { useState, useEffect } from "react";
import { History, RefreshCw, Search, Copy, Check } from "lucide-react";
import { getReadContract, shortAddr, formatDate, REASON_LABELS } from "../lib/blockchain";

export default function HistoryPage({ refreshKey, onSelectDiploma }) {
  const [events, setEvents] = useState([]);
  const [filterType, setFilterType] = useState("ALL");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [copiedTx, setCopiedTx] = useState("");

  useEffect(() => {
    loadEvents();
  }, [refreshKey]);

  async function loadEvents() {
    setLoading(true);
    try {
      const contract = getReadContract();
      const [issuedLogs, revokedLogs, addedLogs, rotatedLogs] = await Promise.all([
        contract.queryFilter(contract.filters.Issued()),
        contract.queryFilter(contract.filters.Revoked()),
        contract.queryFilter(contract.filters.IssuerAdded()),
        contract.queryFilter(contract.filters.IssuerKeyRotated()),
      ]);

      const normalized = [
        ...issuedLogs.map((ev) => ({
          type: "Issued",
          blockNumber: ev.blockNumber,
          logIndex: ev.index,
          txHash: ev.transactionHash,
          diplomaId: Number(ev.args.diplomaId),
          student: ev.args.student,
          issuer: ev.args.issuer,
          diplomaHash: ev.args.diplomaHash,
          timestamp: Number(ev.args.issuedAt),
          detail: `Diplôme #${ev.args.diplomaId} émis pour ${shortAddr(ev.args.student)}`,
        })),
        ...revokedLogs.map((ev) => ({
          type: "Revoked",
          blockNumber: ev.blockNumber,
          logIndex: ev.index,
          txHash: ev.transactionHash,
          diplomaId: Number(ev.args.diplomaId),
          issuer: ev.args.revokedBy,
          timestamp: Number(ev.args.revokedAt),
          detail: `Diplôme #${ev.args.diplomaId} révoqué (${REASON_LABELS[Number(ev.args.reason)]}) : ${ev.args.reasonDetail}`,
        })),
        ...addedLogs.map((ev) => ({
          type: "IssuerAdded",
          blockNumber: ev.blockNumber,
          logIndex: ev.index,
          txHash: ev.transactionHash,
          issuer: ev.args.issuer,
          timestamp: Number(ev.args.timestamp),
          detail: `Institution autorisée : ${ev.args.name} (${shortAddr(ev.args.issuer)})`,
        })),
        ...rotatedLogs.map((ev) => ({
          type: "IssuerKeyRotated",
          blockNumber: ev.blockNumber,
          logIndex: ev.index,
          txHash: ev.transactionHash,
          issuer: ev.args.newIssuer,
          timestamp: Number(ev.args.timestamp),
          detail: `Rotation de clé (${ev.args.name}) : ${shortAddr(ev.args.oldIssuer)} -> ${shortAddr(ev.args.newIssuer)}`,
        })),
      ];

      normalized.sort((a, b) =>
        b.blockNumber !== a.blockNumber ? b.blockNumber - a.blockNumber : b.logIndex - a.logIndex
      );
      setEvents(normalized);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  function copyTx(tx) {
    navigator.clipboard.writeText(tx);
    setCopiedTx(tx);
    setTimeout(() => setCopiedTx(""), 1600);
  }

  const counts = {
    ALL: events.length,
    Issued: events.filter((e) => e.type === "Issued").length,
    Revoked: events.filter((e) => e.type === "Revoked").length,
    IssuerAdded: events.filter((e) => e.type === "IssuerAdded").length,
    IssuerKeyRotated: events.filter((e) => e.type === "IssuerKeyRotated").length,
  };

  const filtered = events.filter((e) => {
    if (filterType !== "ALL" && e.type !== filterType) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        e.detail.toLowerCase().includes(q) ||
        (e.txHash && e.txHash.toLowerCase().includes(q)) ||
        (e.diplomaHash && e.diplomaHash.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const filterChips = [
    { id: "ALL", label: "Tous" },
    { id: "Issued", label: "Émissions" },
    { id: "Revoked", label: "Révocations" },
    { id: "IssuerAdded", label: "Institutions" },
    { id: "IssuerKeyRotated", label: "Rotations" },
  ];

  const badgeStyle = {
    Issued: "bg-emerald-50 text-emerald-800 border-emerald-200",
    Revoked: "bg-amber-50 text-amber-800 border-amber-200",
    IssuerAdded: "bg-blue-50 text-[#1d4e89] border-blue-200",
    IssuerKeyRotated: "bg-slate-100 text-slate-800 border-slate-300",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--dc-seal)]">
            Audit public · Événements Ethereum
          </p>
          <h1 className="font-serif-display text-3xl font-semibold text-[var(--dc-ink)] mt-1 flex items-center gap-2">
            <History className="w-5 h-5 text-[var(--dc-muted)]" />
            Journal immuable on-chain
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Filtrer par ID, hash, tx..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
            />
          </div>
          <button
            type="button"
            onClick={loadEvents}
            title="Actualiser"
            className="p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap gap-1.5 bg-slate-50/70">
          {filterChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilterType(chip.id)}
              className={`px-3 py-1 rounded-md text-xs font-semibold tabular-nums transition ${
                filterType === chip.id
                  ? "bg-[#0f294a] text-white"
                  : "text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              {chip.label} ({counts[chip.id]})
            </button>
          ))}
        </div>

        {loading ? (
          <div className="p-4 space-y-2">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-slate-500 py-10 text-center">Aucun événement correspondant.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((ev, idx) => (
              <div
                key={`${ev.txHash}-${ev.logIndex}-${idx}`}
                className="px-5 py-3.5 hover:bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                        badgeStyle[ev.type] || "bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {ev.type}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      Bloc #{ev.blockNumber}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatDate(ev.timestamp)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-900 font-medium">{ev.detail}</p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-mono text-slate-400 truncate">
                      {ev.txHash}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyTx(ev.txHash)}
                      className="text-slate-400 hover:text-[#1d4e89] p-0.5 shrink-0"
                      title="Copier le hash de transaction"
                    >
                      {copiedTx === ev.txHash ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>

                {ev.type === "Issued" && ev.diplomaHash && (
                  <button
                    type="button"
                    onClick={() => onSelectDiploma(String(ev.diplomaId), ev.diplomaHash)}
                    className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#1d4e89] text-xs font-semibold shrink-0 transition"
                  >
                    Vérifier #{ev.diplomaId}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
