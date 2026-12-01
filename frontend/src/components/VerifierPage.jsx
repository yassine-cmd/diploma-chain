import React, { useState, useEffect, useRef } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  UploadCloud,
  Search,
  FileText,
  ExternalLink,
  Copy,
  Check,
  KeyRound,
  RotateCcw,
} from "lucide-react";
import {
  getReadContract,
  sha256File,
  shortAddr,
  formatDate,
  REASON_LABELS,
  fetchOffchainMetadata,
} from "../lib/blockchain";

export default function VerifierPage({ initialId, initialHash }) {
  const [diplomaId, setDiplomaId] = useState(initialId || "");
  const [hashInput, setHashInput] = useState(initialHash || "");
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (initialId || initialHash) {
      setDiplomaId(initialId || "");
      setHashInput(initialHash || "");
      runVerification(initialId || "", initialHash || "");
    }
  }, [initialId, initialHash]);

  async function handleFileSelect(file) {
    if (!file) return;
    setError("");
    setFileName(file.name);
    setFileSize(file.size);
    try {
      const computedHash = await sha256File(file);
      setHashInput(computedHash);
      await runVerification(diplomaId, computedHash);
    } catch {
      setError("Impossible de calculer le hash SHA-256 du fichier.");
    }
  }

  function resetAll() {
    setDiplomaId("");
    setHashInput("");
    setFileName("");
    setFileSize(0);
    setResult(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function runVerification(idVal, hashVal) {
    const cleanHash = (hashVal || "").trim();
    const cleanId = String(idVal || "").trim();
    if (!cleanHash) {
      setError("Veuillez déposer un fichier PDF ou saisir une empreinte SHA-256.");
      return;
    }
    if (!/^0x[0-9a-fA-F]{64}$/.test(cleanHash)) {
      setError("Format SHA-256 invalide (attendu : 0x suivi de 64 caractères hexadécimaux).");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const contract = getReadContract();
      let verdict = "invalid";
      let resolvedId = cleanId ? Number(cleanId) : 0;
      let issuer = "";
      let issuedAt = 0;
      let status = 0;
      let revocationReason = 0;
      let metadataURI = "";
      let revocationDetail = "";
      let revokedAt = 0;
      let institutionName = "";
      let signatureInfo = { hasSignature: false, isValidSignature: false, recoveredSigner: "" };
      let hashMatches = false;

      if (cleanId) {
        const res = await contract.verify(BigInt(cleanId), cleanHash);
        const isValid = res[0];
        status = Number(res[3]);

        if (status !== 0) {
          const full = await contract.getDiploma(BigInt(cleanId));
          hashMatches = full.diplomaHash.toLowerCase() === cleanHash.toLowerCase();
          if (hashMatches) {
            issuer = res[1];
            issuedAt = Number(res[2]);
            revocationReason = Number(res[4]);
            metadataURI = res[5];
            revocationDetail = full.revocationDetail;
            revokedAt = Number(full.revokedAt);
          }
        }

        if (!hashMatches) {
          verdict = "invalid";
        } else if (status === 2) {
          verdict = "revoked";
        } else if (isValid) {
          verdict = "valid";
        } else {
          verdict = "invalid";
        }
      } else {
        const res = await contract.verifyByHash(cleanHash);
        const exists = res[0];
        resolvedId = Number(res[1]);
        const isValid = res[2];
        issuer = res[3];
        issuedAt = Number(res[4]);
        status = Number(res[5]);
        revocationReason = Number(res[6]);
        metadataURI = res[7];
        hashMatches = exists;

        if (!exists) {
          verdict = "invalid";
        } else if (status === 2) {
          verdict = "revoked";
        } else if (isValid) {
          verdict = "valid";
        }
      }

      if (hashMatches && resolvedId > 0 && status !== 0) {
        try {
          if (!revocationDetail && status === 2) {
            const full = await contract.getDiploma(BigInt(resolvedId));
            revocationDetail = full.revocationDetail;
            revokedAt = Number(full.revokedAt);
          }
          const inst = await contract.getInstitution(issuer);
          institutionName = inst.name;
          const sig = await contract.verifySignature(BigInt(resolvedId));
          signatureInfo = {
            hasSignature: sig[0],
            isValidSignature: sig[1],
            recoveredSigner: sig[2],
          };
        } catch {
          // Lecture partielle si ID absent
        }
      }

      const metadata = hashMatches && metadataURI ? await fetchOffchainMetadata(metadataURI) : null;

      setResult({
        verdict,
        diplomaId: hashMatches ? resolvedId : 0,
        diplomaHash: cleanHash,
        issuer,
        institutionName,
        issuedAt,
        revokedAt,
        status,
        revocationReason,
        revocationDetail,
        metadataURI,
        metadata,
        signatureInfo,
      });
    } catch (err) {
      setError(`Erreur RPC lors de la vérification : ${err.shortMessage || err.message}`);
    } finally {
      setLoading(false);
    }
  }

  async function quickTest(mode) {
    setError("");
    setFileName("");
    setFileSize(0);
    try {
      const contract = getReadContract();
      if (mode === "valid") {
        const d = await contract.getDiploma(1n);
        setDiplomaId("1");
        setHashInput(d.diplomaHash);
        await runVerification("1", d.diplomaHash);
      } else if (mode === "revoked") {
        const d = await contract.getDiploma(4n);
        setDiplomaId("4");
        setHashInput(d.diplomaHash);
        await runVerification("4", d.diplomaHash);
      } else {
        const fakeHash = "0x" + "ab".repeat(32);
        setDiplomaId("1");
        setHashInput(fakeHash);
        await runVerification("1", fakeHash);
      }
    } catch {
      setError("Exécutez le script de seed local pour tester les diplômes d'exemple.");
    }
  }

  function copyHash(val) {
    navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      {/* En-tête éditorial sobre */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--dc-seal)]">
            Contrôle public · Sans compte ni wallet
          </p>
          <h1 className="font-serif-display text-3xl font-semibold text-[var(--dc-ink)] mt-1">
            Vérifier l'authenticité d'un diplôme
          </h1>
          <p className="text-sm text-[var(--dc-muted)] mt-1">
            L'empreinte SHA-256 du PDF est calculée localement dans votre navigateur puis comparée au registre immuable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
          <span className="text-[var(--dc-muted)] mr-1">Exemples :</span>
          <button
            type="button"
            onClick={() => quickTest("valid")}
            className="px-2.5 py-1 rounded border border-[var(--dc-border)] bg-[var(--dc-surface)] hover:border-emerald-600 hover:text-emerald-800 text-[var(--dc-ink)] font-medium transition"
          >
            #1 Valide
          </button>
          <button
            type="button"
            onClick={() => quickTest("revoked")}
            className="px-2.5 py-1 rounded border border-[var(--dc-border)] bg-[var(--dc-surface)] hover:border-amber-600 hover:text-amber-800 text-[var(--dc-ink)] font-medium transition"
          >
            #4 Révoqué
          </button>
          <button
            type="button"
            onClick={() => quickTest("tampered")}
            className="px-2.5 py-1 rounded border border-[var(--dc-border)] bg-[var(--dc-surface)] hover:border-rose-600 hover:text-rose-800 text-[var(--dc-ink)] font-medium transition"
          >
            Falsifié
          </button>
          {(result || hashInput || fileName) && (
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 px-2 py-1 text-[var(--dc-muted)] hover:text-[var(--dc-ink)] transition"
              title="Réinitialiser"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Surface de dépôt et recherche */}
      <div className="dc-surface rounded-lg border p-5 sm:p-6 space-y-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFileSelect(e.dataTransfer.files[0]);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer border border-dashed rounded-lg px-6 py-8 text-center transition ${
            isDragging
              ? "border-[#1d4e89] bg-blue-50/60"
              : fileName
              ? "border-emerald-500 bg-emerald-50/30"
              : "border-slate-300 hover:border-slate-400 bg-slate-50/50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => handleFileSelect(e.target.files[0])}
          />
          <UploadCloud
            className={`w-8 h-8 mx-auto mb-2.5 ${
              fileName ? "text-emerald-600" : "text-slate-400"
            }`}
          />
          <p className="text-sm font-semibold text-slate-800">
            {fileName
              ? `${fileName} (${Math.max(1, Math.round(fileSize / 1024))} Ko)`
              : "Déposez le fichier PDF du diplôme ici, ou cliquez pour parcourir"}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Calcul SHA-256 local via Web Crypto API — le fichier n'est jamais envoyé sur le réseau.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runVerification(diplomaId, hashInput);
          }}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1"
        >
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              ID Diplôme (optionnel)
            </label>
            <input
              type="number"
              min="1"
              placeholder="Ex: 1"
              value={diplomaId}
              onChange={(e) => setDiplomaId(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
            />
          </div>
          <div className="md:col-span-7">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Empreinte SHA-256 du PDF (bytes32)
            </label>
            <input
              type="text"
              placeholder="0x..."
              value={hashInput}
              onChange={(e) => setHashInput(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
            />
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0f294a] hover:bg-[#1d4e89] text-white font-semibold px-4 py-2 text-sm transition disabled:opacity-50"
            >
              <Search className="w-4 h-4" />
              {loading ? "Analyse..." : "Vérifier"}
            </button>
          </div>
        </form>

        {error && (
          <div className="rounded-md bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
      </div>

      {/* Attestation de résultat (style document d'archive notarié) */}
      {result && (
        <div
          data-testid="verification-result"
          className={`dc-surface rounded-lg border overflow-hidden animate-fade-in border-t-4 ring-1 ring-inset ring-black/[0.03] ${
            result.verdict === "valid"
              ? "border-t-emerald-700"
              : result.verdict === "revoked"
              ? "border-t-amber-600"
              : "border-t-rose-700"
          }`}
        >
          {/* En-tête du verdict */}
          <div className="px-6 py-4 border-b border-[var(--dc-border)] bg-[var(--dc-surface-subtle)] flex items-start sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3">
              {result.verdict === "valid" && (
                <ShieldCheck className="w-7 h-7 text-emerald-700 shrink-0" />
              )}
              {result.verdict === "revoked" && (
                <ShieldAlert className="w-7 h-7 text-amber-700 shrink-0" />
              )}
              {result.verdict === "invalid" && (
                <ShieldX className="w-7 h-7 text-rose-700 shrink-0" />
              )}
              <div>
                <h2 className="font-serif-display text-xl font-semibold text-[var(--dc-ink)]">
                  {result.verdict === "valid" && "VALIDE : Diplôme authentique et certifié on-chain"}
                  {result.verdict === "revoked" && "RÉVOQUÉ : Titre invalidé par l'institution émettrice"}
                  {result.verdict === "invalid" && "INVALIDE : Aucune correspondance authentique dans le registre"}
                </h2>
                <p className="text-xs text-[var(--dc-muted)] mt-0.5">
                  {result.verdict === "valid" &&
                    "L'empreinte SHA-256 soumise correspond exactement à l'enregistrement immuable."}
                  {result.verdict === "revoked" &&
                    `Motif officiel : ${REASON_LABELS[result.revocationReason] || "Inconnu"}${
                      result.revocationDetail ? ` — ${result.revocationDetail}` : ""
                    }`}
                  {result.verdict === "invalid" &&
                    "Le document a été modifié ou ne correspond à aucun enregistrement pour cet identifiant."}
                </p>
              </div>
            </div>

            {result.signatureInfo.hasSignature && (
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium shrink-0 ${
                  result.signatureInfo.isValidSignature
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-rose-50 text-rose-800 border border-rose-200"
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                {result.signatureInfo.isValidSignature ? "ECDSA vérifiée" : "ECDSA invalide"}
              </span>
            )}
          </div>

          {/* Détails structurés sans boîtes imbriquées */}
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            <div className="p-6 space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Preuve cryptographique on-chain
              </h3>
              <dl className="divide-y divide-slate-100 text-sm">
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500">Identifiant</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {result.diplomaId > 0 ? `#${result.diplomaId}` : "Non trouvé"}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500">Institution</dt>
                  <dd className="font-medium text-slate-900 text-right">
                    {result.institutionName || (result.issuer ? shortAddr(result.issuer) : "-")}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500">Adresse émetteur</dt>
                  <dd className="font-mono text-xs text-slate-700">
                    {result.issuer ? shortAddr(result.issuer) : "-"}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500">Date d'émission</dt>
                  <dd className="text-slate-900 tabular-nums">{formatDate(result.issuedAt)}</dd>
                </div>
                {result.revokedAt > 0 && (
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-amber-700 font-medium">Date de révocation</dt>
                    <dd className="font-semibold text-amber-800 tabular-nums">
                      {formatDate(result.revokedAt)}
                    </dd>
                  </div>
                )}
                <div className="pt-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-slate-500">Empreinte SHA-256 soumise</span>
                    <button
                      type="button"
                      onClick={() => copyHash(result.diplomaHash)}
                      className="inline-flex items-center gap-1 text-xs text-[#1d4e89] hover:underline"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copied ? "Copié" : "Copier"}
                    </button>
                  </div>
                  <p className="font-mono text-xs text-slate-700 break-all bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                    {result.diplomaHash}
                  </p>
                </div>
              </dl>
            </div>

            <div className="p-6 space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Métadonnées off-chain (RGPD)
              </h3>
              {result.metadata ? (
                <div className="space-y-4">
                  <dl className="divide-y divide-slate-100 text-sm">
                    <div className="py-2 flex justify-between gap-4">
                      <dt className="text-slate-500">Titulaire</dt>
                      <dd className="font-semibold text-slate-900">{result.metadata.studentName}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-4">
                      <dt className="text-slate-500">Intitulé</dt>
                      <dd className="font-medium text-slate-900 text-right">
                        {result.metadata.degreeTitle}
                      </dd>
                    </div>
                    <div className="py-2 flex justify-between gap-4">
                      <dt className="text-slate-500">Promotion</dt>
                      <dd className="text-slate-900 tabular-nums">{result.metadata.year}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-4">
                      <dt className="text-slate-500">Mention</dt>
                      <dd className="font-semibold text-[#1d4e89]">{result.metadata.mention}</dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {result.metadata.pdfURL && (
                      <a
                        href={result.metadata.pdfURL}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Consulter le PDF
                      </a>
                    )}
                    {result.metadata.vcURL && !result.metadata.gdprErased && (
                      <a
                        href={result.metadata.vcURL}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f294a] text-white text-xs font-semibold hover:bg-[#1d4e89] transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        W3C Verifiable Credential
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500 py-4">
                  {result.verdict === "invalid"
                    ? "Les métadonnées restent masquées tant que l'empreinte cryptographique ne correspond pas."
                    : "Aucune métadonnée off-chain disponible pour cet enregistrement."}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
