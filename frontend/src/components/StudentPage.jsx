import React, { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  GraduationCap,
  QrCode,
  Download,
  Copy,
  Check,
  ExternalLink,
  KeyRound,
  Search,
  FileJson,
} from "lucide-react";
import {
  DEMO_ACCOUNTS,
  getReadContract,
  shortAddr,
  formatDate,
  fetchOffchainMetadata,
  REASON_LABELS,
} from "../lib/blockchain";

export default function StudentPage({ account, onOpenVerify }) {
  const [targetAddress, setTargetAddress] = useState(
    account || "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
  );
  const [diplomas, setDiplomas] = useState([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [selectedQR, setSelectedQR] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const studentPresets = DEMO_ACCOUNTS.filter((a) => a.id.startsWith("student"));

  useEffect(() => {
    if (account) setTargetAddress(account);
  }, [account]);

  useEffect(() => {
    if (targetAddress) loadStudentDiplomas(targetAddress);
  }, [targetAddress]);

  async function loadStudentDiplomas(addr) {
    if (!addr || !addr.startsWith("0x") || addr.length !== 42) return;
    setLoading(true);
    try {
      const contract = getReadContract();
      const ids = await contract.getStudentDiplomas(addr);
      const list = await Promise.all(
        ids.map(async (idBig) => {
          const id = Number(idBig);
          const d = await contract.getDiploma(idBig);
          const inst = await contract.getInstitution(d.issuer);
          const sig = await contract.verifySignature(idBig);
          const meta = await fetchOffchainMetadata(d.metadataURI);
          return {
            id,
            student: d.student,
            issuer: d.issuer,
            institutionName: inst.name,
            diplomaHash: d.diplomaHash,
            metadataURI: d.metadataURI,
            issuedAt: Number(d.issuedAt),
            revokedAt: Number(d.revokedAt),
            status: Number(d.status),
            revocationReason: Number(d.revocationReason),
            revocationDetail: d.revocationDetail,
            hasValidSig: sig[0] && sig[1],
            metadata: meta,
          };
        })
      );
      setDiplomas(list.reverse());
    } catch (err) {
      console.error(err);
      setDiplomas([]);
    } finally {
      setLoading(false);
    }
  }

  function buildVerifyUrl(d) {
    const base = window.location.origin + window.location.pathname;
    return `${base}?tab=verify&id=${d.id}&hash=${d.diplomaHash}`;
  }

  function copyLink(d) {
    navigator.clipboard.writeText(buildVerifyUrl(d));
    setCopiedId(d.id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  function downloadQrSvg(d) {
    const svg = document.getElementById(`qr-svg-${d.id}`);
    if (!svg) return;
    const blob = new Blob([svg.outerHTML], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `diplome_${d.id}_qr.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const validCount = diplomas.filter((d) => d.status === 1).length;
  const revokedCount = diplomas.filter((d) => d.status === 2).length;
  const filteredDiplomas = diplomas.filter((d) => {
    if (statusFilter === "VALID") return d.status === 1;
    if (statusFilter === "REVOKED") return d.status === 2;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* En-tête + Sélecteur d'adresse */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--dc-seal)]">
            Portefeuille académique
          </p>
          <h1 className="font-serif-display text-3xl font-semibold text-[var(--dc-ink)] mt-1">
            Diplômes du titulaire
          </h1>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <input
            type="text"
            value={targetAddress}
            onChange={(e) => setTargetAddress(e.target.value)}
            placeholder="Adresse Ethereum (0x...)"
            className="w-full md:w-80 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
          />
          <button
            type="button"
            onClick={() => loadStudentDiplomas(targetAddress)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0f294a] hover:bg-[#1d4e89] text-white px-3.5 py-2 text-xs font-semibold transition shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
            Charger
          </button>
        </div>
      </div>

      {/* Barre de filtres et comptes démo */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">Profils démo :</span>
          {studentPresets.map((preset) => {
            const active = targetAddress.toLowerCase() === preset.address.toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setTargetAddress(preset.address)}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
                  active
                    ? "bg-[#0f294a] text-white"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                {preset.label.split(" (")[0]}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 text-xs tabular-nums">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`px-2.5 py-1 rounded-md font-semibold transition ${
              statusFilter === "ALL"
                ? "bg-slate-800 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Tous ({diplomas.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("VALID")}
            className={`px-2.5 py-1 rounded-md font-semibold transition ${
              statusFilter === "VALID"
                ? "bg-emerald-600 text-white"
                : "text-emerald-700 hover:bg-emerald-50"
            }`}
          >
            Valides ({validCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("REVOKED")}
            className={`px-2.5 py-1 rounded-md font-semibold transition ${
              statusFilter === "REVOKED"
                ? "bg-amber-600 text-white"
                : "text-amber-700 hover:bg-amber-50"
            }`}
          >
            Révoqués ({revokedCount})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="bg-white rounded-xl border border-slate-200 p-6 h-52 animate-pulse space-y-4"
            >
              <div className="h-5 w-2/3 bg-slate-200 rounded" />
              <div className="h-20 bg-slate-100 rounded" />
              <div className="h-8 w-1/2 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
      ) : filteredDiplomas.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
          <GraduationCap className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-700">
            Aucun diplôme correspondant pour {shortAddr(targetAddress)}.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Sélectionnez un profil démo ci-dessus ou saisissez une autre adresse Ethereum.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredDiplomas.map((d) => {
            const isRevoked = d.status === 2;
            const verifyUrl = buildVerifyUrl(d);
            return (
              <div
                key={d.id}
                className={`dc-surface rounded-lg border border-l-4 ${
                  isRevoked ? "border-l-amber-600" : "border-l-emerald-700"
                } p-5 flex flex-col justify-between gap-4 animate-fade-in`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-mono text-[var(--dc-muted)] tabular-nums">
                        DIPLÔME #{d.id}
                      </span>
                      <h2 className="font-serif-display text-lg font-semibold text-[var(--dc-ink)] mt-0.5 leading-snug">
                        {d.metadata?.degreeTitle || "Diplôme Académique"}
                      </h2>
                      <p className="text-xs text-[var(--dc-muted)] mt-0.5">
                        {d.institutionName || shortAddr(d.issuer)}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded shrink-0 ${
                        isRevoked
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      }`}
                    >
                      {isRevoked ? "Révoqué" : "Valide"}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs pt-3 border-t border-slate-100">
                    <div>
                      <dt className="text-slate-400">Titulaire</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">
                        {d.metadata?.studentName || shortAddr(d.student)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Promotion / Mention</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                        {d.metadata ? `${d.metadata.year} · ${d.metadata.mention}` : "-"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Date d'émission</dt>
                      <dd className="text-slate-700 mt-0.5 tabular-nums">
                        {formatDate(d.issuedAt)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Preuve ECDSA</dt>
                      <dd className="font-medium text-emerald-700 mt-0.5 inline-flex items-center gap-1">
                        <KeyRound className="w-3 h-3" />
                        {d.hasValidSig ? "Signé et vérifié" : "Hash seul"}
                      </dd>
                    </div>
                  </dl>

                  {isRevoked && (
                    <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                      Motif : {REASON_LABELS[d.revocationReason]} ({d.revocationDetail})
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedQR(selectedQR?.id === d.id ? null : d)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f294a] hover:bg-[#1d4e89] text-white text-xs font-semibold transition"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      {selectedQR?.id === d.id ? "Masquer QR" : "QR Code"}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(d)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                    >
                      {copiedId === d.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === d.id ? "Copié" : "Copier lien"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenVerify(String(d.id), d.diplomaHash)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#1d4e89] text-xs font-semibold transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Vérifier
                    </button>
                    {d.metadata?.pdfURL && (
                      <a
                        href={d.metadata.pdfURL}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-slate-600 hover:bg-slate-100 text-xs font-semibold transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF
                      </a>
                    )}
                    {d.metadata?.vcURL && !d.metadata?.gdprErased && (
                      <a
                        href={d.metadata.vcURL}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-slate-600 hover:bg-slate-100 text-xs font-semibold transition"
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        W3C VC
                      </a>
                    )}
                  </div>

                  {selectedQR?.id === d.id && (
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center gap-4 animate-fade-in">
                      <div className="bg-white p-2.5 rounded-lg border border-slate-200 shrink-0">
                        <QRCodeSVG id={`qr-svg-${d.id}`} value={verifyUrl} size={120} level="M" />
                      </div>
                      <div className="text-xs space-y-2 min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">
                          QR Code de vérification publique
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 break-all bg-white p-2 rounded border border-slate-200">
                          {verifyUrl}
                        </p>
                        <button
                          type="button"
                          onClick={() => downloadQrSvg(d)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Télécharger SVG
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
