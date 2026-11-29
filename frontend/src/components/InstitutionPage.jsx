import React, { useState, useEffect, useRef } from "react";
import { ethers } from "ethers";
import {
  Building2,
  FileUp,
  Send,
  Ban,
  UserPlus,
  RefreshCw,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Search,
  ListChecks,
  Shield,
  UploadCloud,
  Layers,
  Trash2,
} from "lucide-react";
import {
  API_URL,
  DEMO_ACCOUNTS,
  getReadContract,
  getWriteContract,
  sha256File,
  shortAddr,
  formatDate,
  REASON_LABELS,
  fetchOffchainMetadata,
} from "../lib/blockchain";

export default function InstitutionPage({ signer, account, onDataChanged }) {
  const [subTab, setSubTab] = useState("issue");
  const [isIssuer, setIsIssuer] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [institutionName, setInstitutionName] = useState("");
  const [issuedList, setIssuedList] = useState([]);
  const [issuers, setIssuers] = useState([]);
  const [tableSearch, setTableSearch] = useState("");
  const [tableStatusFilter, setTableStatusFilter] = useState("ALL");

  // Formulaire F6 : Émission unitaire & lot (F4 Batch)
  const [issueMode, setIssueMode] = useState("single");
  const [pdfFile, setPdfFile] = useState(null);
  const [computedHash, setComputedHash] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [studentAddress, setStudentAddress] = useState(
    "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
  );
  const [studentName, setStudentName] = useState("");
  const [degreeTitle, setDegreeTitle] = useState("Diplôme d'Ingénieur d'État en 3IACN");
  const [year, setYear] = useState("2026");
  const [mention, setMention] = useState("Très Bien");
  const [signWithEcdsa, setSignWithEcdsa] = useState(true);
  const [batchItems, setBatchItems] = useState([]);
  const [batchManifestMap, setBatchManifestMap] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [progressStep, setProgressStep] = useState("");
  const [feedback, setFeedback] = useState(null);
  const fileRef = useRef(null);
  const batchFileRef = useRef(null);

  // Formulaire F2 : Révocation
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revokeReason, setRevokeReason] = useState("1");
  const [revokeDetail, setRevokeDetail] = useState("");

  // Formulaire F4 Admin : Émetteurs & Rotation
  const [newIssuerAddr, setNewIssuerAddr] = useState("");
  const [newIssuerName, setNewIssuerName] = useState("");
  const [rotateOldAddr, setRotateOldAddr] = useState("");
  const [rotateNewAddr, setRotateNewAddr] = useState("");

  const studentPresets = DEMO_ACCOUNTS.filter((a) => a.id.startsWith("student"));

  useEffect(() => {
    refreshState();
  }, [account]);

  async function refreshState() {
    try {
      const contract = getReadContract();
      const pausedState = await contract.paused();
      setIsPaused(pausedState);

      const regIssuers = await contract.getRegisteredIssuers();
      const issuerRows = await Promise.all(
        regIssuers.map(async (addr) => {
          const info = await contract.getInstitution(addr);
          return {
            address: addr,
            name: info.name,
            active: info.active,
            issuedCount: Number(info.issuedCount),
            registeredAt: Number(info.registeredAt),
          };
        })
      );
      setIssuers(issuerRows);

      if (!account) {
        setIsIssuer(false);
        setIsAdmin(false);
        setIssuedList([]);
        return;
      }

      const issuerRole = await contract.ISSUER_ROLE();
      const adminRole = await contract.DEFAULT_ADMIN_ROLE();
      const [hasIss, hasAdm] = await Promise.all([
        contract.hasRole(issuerRole, account),
        contract.hasRole(adminRole, account),
      ]);
      setIsIssuer(hasIss);
      setIsAdmin(hasAdm);
      if (!hasIss && hasAdm) {
        setSubTab("admin");
      }

      const instInfo = await contract.getInstitution(account);
      setInstitutionName(instInfo.name || "Institution");

      const total = Number(await contract.totalDiplomas());
      const ids = Array.from({ length: total }, (_, idx) => total - idx);
      const rawDiplomas = await Promise.all(
        ids.map(async (id) => ({ id, d: await contract.getDiploma(BigInt(id)) }))
      );

      const uniqueIssuers = [...new Set(rawDiplomas.map((item) => item.d.issuer))];
      const currentIssuerMap = new Map();
      await Promise.all(
        uniqueIssuers.map(async (orig) => {
          let current = orig;
          try {
            current = await contract.resolveCurrentIssuer(orig);
          } catch {
            // Fallback si contrat pré-rotation
          }
          currentIssuerMap.set(orig.toLowerCase(), current.toLowerCase());
        })
      );

      const visible = rawDiplomas.filter(({ d }) => {
        if (hasAdm) return true;
        const origLower = d.issuer.toLowerCase();
        const acctLower = account.toLowerCase();
        return origLower === acctLower || currentIssuerMap.get(origLower) === acctLower;
      });

      const list = await Promise.all(
        visible.map(async ({ id, d }) => {
          const meta = await fetchOffchainMetadata(d.metadataURI);
          return {
            id,
            student: d.student,
            issuer: d.issuer,
            diplomaHash: d.diplomaHash,
            status: Number(d.status),
            issuedAt: Number(d.issuedAt),
            revocationReason: Number(d.revocationReason),
            revocationDetail: d.revocationDetail,
            metadata: meta,
          };
        })
      );
      setIssuedList(list);
    } catch (err) {
      console.error(err);
    }
  }

  async function onPdfChange(file) {
    if (!file) return;
    setPdfFile(file);
    setFeedback(null);
    const hash = await sha256File(file);
    setComputedHash(hash);
  }

  async function onBatchFilesChange(fileList) {
    if (!fileList || fileList.length === 0) return;
    setFeedback(null);
    const files = Array.from(fileList);
    const nextManifest = { ...batchManifestMap };

    for (const f of files) {
      if (f.name.toLowerCase().endsWith(".json")) {
        try {
          const parsed = JSON.parse(await f.text());
          if (Array.isArray(parsed)) {
            for (const entry of parsed) {
              if (entry.fileName) nextManifest[entry.fileName] = entry;
              if (entry.sha256) nextManifest[entry.sha256.toLowerCase()] = entry;
            }
          }
        } catch {
          setFeedback({ type: "error", text: `Fichier JSON invalide : ${f.name}` });
        }
      }
    }
    setBatchManifestMap(nextManifest);

    const pdfs = files.filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    const added = await Promise.all(
      pdfs.map(async (f) => {
        const hash = await sha256File(f);
        const m = nextManifest[f.name] || nextManifest[hash.toLowerCase()] || {};
        return {
          id: `${f.name}-${hash.slice(0, 10)}`,
          file: f,
          fileName: f.name,
          hash,
          studentName: m.studentName || "",
          studentAddress: m.studentAddress || "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
          degreeTitle: m.degreeTitle || "Diplôme d'Ingénieur d'État en 3IACN",
          year: m.year || "2026",
          mention: m.mention || "Très Bien",
        };
      })
    );

    setBatchItems((prev) => {
      const merged = [...prev];
      for (const item of added) {
        if (!merged.some((x) => x.hash === item.hash)) {
          merged.push(item);
        }
      }
      return merged.map((row) => {
        const m = nextManifest[row.fileName] || nextManifest[row.hash.toLowerCase()];
        if (!m) return row;
        return {
          ...row,
          studentName: row.studentName || m.studentName || "",
          studentAddress: m.studentAddress || row.studentAddress,
          degreeTitle: m.degreeTitle || row.degreeTitle,
          year: m.year || row.year,
          mention: m.mention || row.mention,
        };
      });
    });
  }

  function updateBatchItem(idx, field, value) {
    setBatchItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  }

  function removeBatchItem(idx) {
    setBatchItems((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleBatchIssue(e) {
    e.preventDefault();
    if (!signer) {
      setFeedback({ type: "error", text: "Connectez un compte émetteur (MetaMask ou Mode Démo)." });
      return;
    }
    if (batchItems.length === 0 || batchItems.length > 50) {
      setFeedback({ type: "error", text: "Le lot doit contenir entre 1 et 50 diplômes PDF." });
      return;
    }
    for (const item of batchItems) {
      if (!item.studentName.trim()) {
        setFeedback({ type: "error", text: `Nom du diplômé manquant pour ${item.fileName}.` });
        return;
      }
      if (!ethers.isAddress(item.studentAddress)) {
        setFeedback({ type: "error", text: `Adresse Ethereum invalide pour ${item.fileName}.` });
        return;
      }
    }

    setSubmitting(true);
    setFeedback(null);
    const uploadedRecords = [];

    try {
      setProgressStep(`1/3 · Téléversement off-chain de ${batchItems.length} PDF(s)...`);
      for (const item of batchItems) {
        const formData = new FormData();
        formData.append("pdf", item.file);
        formData.append("studentName", item.studentName);
        formData.append("studentAddress", item.studentAddress);
        formData.append("degreeTitle", item.degreeTitle);
        formData.append("year", item.year);
        formData.append("mention", item.mention);
        formData.append("institutionName", institutionName);
        formData.append("issuerAddress", account);

        const uploadRes = await fetch(`${API_URL}/api/upload`, {
          method: "POST",
          body: formData,
        });
        const uploadJson = await uploadRes.json();
        if (!uploadRes.ok) {
          throw new Error(uploadJson.error || `Échec upload pour ${item.fileName}`);
        }
        uploadedRecords.push({ item, uploadJson });
      }

      setProgressStep("2/3 · Transaction groupée issueDiplomaBatch on-chain...");
      const writeContract = getWriteContract(signer);
      const tx = await writeContract.issueDiplomaBatch(
        uploadedRecords.map((r) => r.item.studentAddress),
        uploadedRecords.map((r) => r.uploadJson.diplomaHash),
        uploadedRecords.map((r) => r.uploadJson.metadataHash),
        uploadedRecords.map((r) => r.uploadJson.metadataURI)
      );
      const receipt = await tx.wait();

      setProgressStep("3/3 · Liaison des IDs on-chain...");
      for (const { uploadJson } of uploadedRecords) {
        const diplomaId = Number(await writeContract.hashToDiplomaId(uploadJson.diplomaHash));
        const linkRes = await fetch(`${API_URL}/api/records/${uploadJson.recordId}/link`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-Record-Token": uploadJson.writeToken || "",
          },
          body: JSON.stringify({ diplomaId, txHash: receipt.hash, issuerSignature: null }),
        });
        if (!linkRes.ok) {
          throw new Error("Lot ancré on-chain, mais échec de liaison off-chain.");
        }
      }

      setFeedback({
        type: "success",
        text: `Lot de ${uploadedRecords.length} diplôme(s) émis en une transaction (tx: ${shortAddr(receipt.hash)}).`,
      });
      setBatchItems([]);
      if (batchFileRef.current) batchFileRef.current.value = "";
      await refreshState();
      onDataChanged?.();
    } catch (err) {
      for (const { uploadJson } of uploadedRecords) {
        if (uploadJson?.recordId && uploadJson?.writeToken) {
          await fetch(`${API_URL}/api/records/${uploadJson.recordId}`, {
            method: "DELETE",
            headers: { "X-Record-Token": uploadJson.writeToken },
          }).catch(() => {});
        }
      }
      setFeedback({
        type: "error",
        text: err.shortMessage || err.reason || err.message || "Émission par lot échouée.",
      });
    } finally {
      setSubmitting(false);
      setProgressStep("");
    }
  }

  async function handleIssue(e) {
    e.preventDefault();
    if (!signer) {
      setFeedback({ type: "error", text: "Connectez un compte émetteur (MetaMask ou Mode Démo)." });
      return;
    }
    if (!pdfFile) {
      setFeedback({ type: "error", text: "Veuillez sélectionner le fichier PDF du diplôme." });
      return;
    }
    if (!ethers.isAddress(studentAddress)) {
      setFeedback({ type: "error", text: "Adresse Ethereum de l'étudiant invalide." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    let uploadedRecord = null;

    try {
      setProgressStep("1/3 · Chiffrement SHA-256 et stockage off-chain...");
      const formData = new FormData();
      formData.append("pdf", pdfFile);
      formData.append("studentName", studentName);
      formData.append("studentAddress", studentAddress);
      formData.append("degreeTitle", degreeTitle);
      formData.append("year", year);
      formData.append("mention", mention);
      formData.append("institutionName", institutionName);
      formData.append("issuerAddress", account);

      const uploadRes = await fetch(`${API_URL}/api/upload`, {
        method: "POST",
        body: formData,
      });
      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok) {
        throw new Error(uploadJson.error || "Échec du téléversement off-chain.");
      }
      uploadedRecord = uploadJson;

      if (uploadJson.diplomaHash.toLowerCase() !== computedHash.toLowerCase()) {
        throw new Error("Incohérence entre le hash SHA-256 local et celui du serveur off-chain.");
      }

      setProgressStep(
        signWithEcdsa
          ? "2/3 · Signature ECDSA et ancrage on-chain..."
          : "2/3 · Ancrage de l'empreinte sur la blockchain..."
      );
      const writeContract = getWriteContract(signer);
      let tx;
      let signature = "";

      if (signWithEcdsa) {
        const digest = await writeContract.getSignatureDigest(
          uploadJson.diplomaHash,
          uploadJson.metadataHash,
          studentAddress
        );
        signature = await signer.signMessage(ethers.getBytes(digest));
        tx = await writeContract.issueDiplomaWithProof(
          studentAddress,
          uploadJson.diplomaHash,
          uploadJson.metadataHash,
          uploadJson.metadataURI,
          signature
        );
      } else {
        tx = await writeContract.issueDiploma(
          studentAddress,
          uploadJson.diplomaHash,
          uploadJson.metadataURI
        );
      }

      const receipt = await tx.wait();
      const diplomaId = Number(await writeContract.hashToDiplomaId(uploadJson.diplomaHash));

      setProgressStep("3/3 · Synchronisation de l'ID on-chain...");
      const linkRes = await fetch(`${API_URL}/api/records/${uploadJson.recordId}/link`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Record-Token": uploadJson.writeToken || "",
        },
        body: JSON.stringify({
          diplomaId,
          txHash: receipt.hash,
          issuerSignature: signature || null,
        }),
      });
      if (!linkRes.ok) {
        const linkErr = await linkRes.json().catch(() => ({}));
        throw new Error(linkErr.error || "Diplôme ancré on-chain, mais échec de la liaison off-chain.");
      }
      uploadedRecord = null;

      setFeedback({
        type: "success",
        text: `Diplôme #${diplomaId} émis et ancré on-chain avec succès (tx: ${shortAddr(receipt.hash)}).`,
      });
      setPdfFile(null);
      setComputedHash("");
      setStudentName("");
      if (fileRef.current) fileRef.current.value = "";
      await refreshState();
      onDataChanged?.();
    } catch (err) {
      if (uploadedRecord?.recordId && uploadedRecord?.writeToken) {
        await fetch(`${API_URL}/api/records/${uploadedRecord.recordId}`, {
          method: "DELETE",
          headers: { "X-Record-Token": uploadedRecord.writeToken },
        }).catch(() => {});
      }
      setFeedback({
        type: "error",
        text: err.shortMessage || err.reason || err.message || "Transaction rejetée.",
      });
    } finally {
      setSubmitting(false);
      setProgressStep("");
    }
  }

  async function handleRevoke(e) {
    e.preventDefault();
    if (!signer || !revokeTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const writeContract = getWriteContract(signer);
      const tx = await writeContract.revokeDiploma(
        BigInt(revokeTarget.id),
        Number(revokeReason),
        revokeDetail || "Révocation administrative"
      );
      await tx.wait();
      setFeedback({
        type: "success",
        text: `Diplôme #${revokeTarget.id} révoqué on-chain (${REASON_LABELS[Number(revokeReason)]}).`,
      });
      setRevokeTarget(null);
      setRevokeDetail("");
      await refreshState();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: "error", text: err.shortMessage || err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddIssuer(e) {
    e.preventDefault();
    if (!signer) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const tx = await getWriteContract(signer).addIssuer(newIssuerAddr.trim(), newIssuerName.trim());
      await tx.wait();
      setFeedback({ type: "success", text: `Institution "${newIssuerName}" autorisée.` });
      setNewIssuerAddr("");
      setNewIssuerName("");
      await refreshState();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: "error", text: err.shortMessage || err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemoveIssuer(addr) {
    if (!signer) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const tx = await getWriteContract(signer).removeIssuer(addr);
      await tx.wait();
      setFeedback({ type: "success", text: `Autorisation retirée pour ${shortAddr(addr)}.` });
      await refreshState();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: "error", text: err.shortMessage || err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRotateKey(e) {
    e.preventDefault();
    if (!signer) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const tx = await getWriteContract(signer).rotateIssuerKey(
        rotateOldAddr.trim(),
        rotateNewAddr.trim()
      );
      await tx.wait();
      setFeedback({
        type: "success",
        text: `Rotation effectuée : ${shortAddr(rotateOldAddr)} -> ${shortAddr(rotateNewAddr)}.`,
      });
      setRotateOldAddr("");
      setRotateNewAddr("");
      await refreshState();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: "error", text: err.shortMessage || err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePause() {
    if (!signer) return;
    setSubmitting(true);
    try {
      const contract = getWriteContract(signer);
      const tx = isPaused ? await contract.unpause() : await contract.pause();
      await tx.wait();
      await refreshState();
    } catch (err) {
      setFeedback({ type: "error", text: err.shortMessage || err.message });
    } finally {
      setSubmitting(false);
    }
  }

  if (!account) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2.5">
        <Building2 className="w-9 h-9 text-slate-400 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Connexion institution requise</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Connectez MetaMask ou sélectionnez <strong>Admin / ENSA Fès</strong> dans le sélecteur en haut à droite pour émettre ou révoquer des diplômes.
        </p>
      </div>
    );
  }

  if (!isIssuer && !isAdmin) {
    return (
      <div className="bg-white rounded-xl border border-amber-300 p-8 text-center space-y-2">
        <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Accès réservé aux institutions autorisées</h2>
        <p className="text-sm text-slate-600">
          L'adresse connectée (<span className="font-mono">{shortAddr(account)}</span>) ne possède ni le rôle ISSUER_ROLE ni DEFAULT_ADMIN_ROLE.
        </p>
      </div>
    );
  }

  const filteredIssued = issuedList.filter((d) => {
    if (tableStatusFilter === "VALID" && d.status !== 1) return false;
    if (tableStatusFilter === "REVOKED" && d.status !== 2) return false;
    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase();
      return (
        String(d.id).includes(q) ||
        d.student.toLowerCase().includes(q) ||
        (d.metadata?.studentName || "").toLowerCase().includes(q) ||
        (d.metadata?.degreeTitle || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* En-tête Institution + navigation secondaire intégrée */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--dc-seal)]">
            Espace Émetteur {isAdmin ? "· Administrateur" : ""}
          </p>
          <h1 className="font-serif-display text-3xl font-semibold text-[var(--dc-ink)] mt-1">
            {institutionName}
          </h1>
          <p className="text-xs font-mono text-[var(--dc-muted)] mt-0.5">{account}</p>
        </div>

        <div className="inline-flex dc-surface border p-1 rounded-lg shrink-0">
          {isIssuer && (
            <button
              type="button"
              onClick={() => setSubTab("issue")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition ${
                subTab === "issue"
                  ? "bg-[#0f294a] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileUp className="w-3.5 h-3.5" />
              Émettre
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab("list")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition ${
              subTab === "list"
                ? "bg-[#0f294a] text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            Registre ({issuedList.length})
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setSubTab("admin")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition ${
                subTab === "admin"
                  ? "bg-[#0f294a] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              Gouvernance ({issuers.length})
            </button>
          )}
        </div>
      </div>

      {isPaused && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <PauseCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>
            Le registre est actuellement en <strong>pause d'urgence</strong> : les nouvelles émissions et révocations sont bloquées.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-lg px-4 py-3 text-xs font-medium border flex items-center gap-2 animate-fade-in ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Sous-onglet 1 : Émission (Unitaire & Lot) */}
      {subTab === "issue" && isIssuer && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              {issueMode === "single"
                ? "Nouvelle attestation de diplôme"
                : "Émission groupée par lot (max 50)"}
            </h2>

            <div className="inline-flex bg-slate-100 p-0.5 rounded-md text-xs self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setIssueMode("single")}
                className={`px-3 py-1 rounded font-semibold transition ${
                  issueMode === "single"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Unitaire
              </button>
              <button
                type="button"
                onClick={() => setIssueMode("batch")}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded font-semibold transition ${
                  issueMode === "batch"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Lot (Batch)
              </button>
            </div>
          </div>

          {issueMode === "batch" ? (
            <form onSubmit={handleBatchIssue} className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  onBatchFilesChange(e.dataTransfer.files);
                }}
                onClick={() => batchFileRef.current?.click()}
                className={`cursor-pointer border border-dashed rounded-lg px-6 py-7 text-center transition ${
                  isDragging
                    ? "border-[#1d4e89] bg-blue-50/60"
                    : "border-slate-300 hover:border-slate-400 bg-slate-50/50"
                }`}
              >
                <input
                  ref={batchFileRef}
                  type="file"
                  multiple
                  accept="application/pdf,.pdf,.json,application/json"
                  onChange={(e) => onBatchFilesChange(e.target.files)}
                  className="hidden"
                />
                <Layers className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-800">
                  Déposez plusieurs fichiers PDF (+ optionnellement <code className="font-mono">batch-manifest.json</code>)
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Dossier prêt pour la démo : <code className="font-mono">diploma-chain/demo-batch/</code>
                </p>
              </div>

              {batchItems.length > 0 && (
                <div className="space-y-3">
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                    {batchItems.map((item, idx) => (
                      <div key={item.id} className="p-3.5 bg-white space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                              #{idx + 1}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {item.fileName}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
                              {item.hash.slice(0, 12)}...{item.hash.slice(-6)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeBatchItem(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600 transition shrink-0"
                            title="Retirer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                          <input
                            type="text"
                            required
                            placeholder="Nom complet"
                            value={item.studentName}
                            onChange={(e) => updateBatchItem(idx, "studentName", e.target.value)}
                            className="sm:col-span-3 rounded border border-slate-300 px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Adresse Ethereum 0x..."
                            value={item.studentAddress}
                            onChange={(e) => updateBatchItem(idx, "studentAddress", e.target.value)}
                            className="sm:col-span-4 rounded border border-slate-300 px-2.5 py-1.5 font-mono text-[11px]"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Intitulé du diplôme"
                            value={item.degreeTitle}
                            onChange={(e) => updateBatchItem(idx, "degreeTitle", e.target.value)}
                            className="sm:col-span-3 rounded border border-slate-300 px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Année"
                            value={item.year}
                            onChange={(e) => updateBatchItem(idx, "year", e.target.value)}
                            className="sm:col-span-1 rounded border border-slate-300 px-2 py-1.5 tabular-nums"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Mention"
                            value={item.mention}
                            onChange={(e) => updateBatchItem(idx, "mention", e.target.value)}
                            className="sm:col-span-1 rounded border border-slate-300 px-2 py-1.5"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting || isPaused}
                      className="inline-flex items-center gap-2 rounded-md bg-[#0f294a] hover:bg-[#1d4e89] text-white font-semibold px-4 py-2 text-xs sm:text-sm transition disabled:opacity-50"
                    >
                      <Layers className="w-4 h-4" />
                      {submitting
                        ? progressStep || "Ancrage du lot..."
                        : `Ancrer le lot (${batchItems.length}) on-chain`}
                    </button>
                  </div>
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={handleIssue} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Fichier PDF du diplôme (empreinte SHA-256 calculée localement)
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    onPdfChange(e.dataTransfer.files[0]);
                  }}
                  onClick={() => fileRef.current?.click()}
                  className={`cursor-pointer border border-dashed rounded-lg px-5 py-6 text-center transition ${
                    isDragging
                      ? "border-[#1d4e89] bg-blue-50/60"
                      : pdfFile
                      ? "border-emerald-500 bg-emerald-50/30"
                      : "border-slate-300 hover:border-slate-400 bg-slate-50/50"
                  }`}
                >
                  <input
                    ref={fileRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => onPdfChange(e.target.files[0])}
                    className="hidden"
                  />
                  <UploadCloud
                    className={`w-7 h-7 mx-auto mb-1.5 ${
                      pdfFile ? "text-emerald-600" : "text-slate-400"
                    }`}
                  />
                  <p className="text-xs font-semibold text-slate-800">
                    {pdfFile
                      ? `${pdfFile.name} (${Math.max(1, Math.round(pdfFile.size / 1024))} Ko)`
                      : "Glissez-déposez le PDF ici, ou cliquez pour sélectionner un fichier"}
                  </p>
                </div>
                {computedHash && (
                  <p className="mt-2 text-xs font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-1.5 break-all">
                    SHA-256 : {computedHash}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nom complet du diplômé (off-chain)
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Amine Benali"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-600">
                    Adresse Ethereum du titulaire
                  </label>
                  <div className="flex items-center gap-1">
                    {studentPresets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setStudentAddress(preset.address);
                          if (!studentName) setStudentName(preset.label.split(" (")[0]);
                        }}
                        className="text-[11px] px-1.5 py-0.5 rounded border border-slate-200 hover:border-[#1d4e89] text-slate-600 hover:text-[#1d4e89] font-medium transition"
                      >
                        {preset.label.split(" ")[0]}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  required
                  value={studentAddress}
                  onChange={(e) => setStudentAddress(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Intitulé du diplôme
                </label>
                <input
                  type="text"
                  required
                  value={degreeTitle}
                  onChange={(e) => setDegreeTitle(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Année</label>
                  <input
                    type="text"
                    required
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Mention</label>
                  <select
                    value={mention}
                    onChange={(e) => setMention(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
                  >
                    <option value="Très Bien">Très Bien</option>
                    <option value="Bien">Bien</option>
                    <option value="Assez Bien">Assez Bien</option>
                    <option value="Passable">Passable</option>
                  </select>
                </div>
              </div>

              <div className="md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={signWithEcdsa}
                    onChange={(e) => setSignWithEcdsa(e.target.checked)}
                    className="rounded border-slate-300 text-[#0f294a]"
                  />
                  <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                  Signer avec la clé ECDSA de l'institution
                </label>

                <button
                  type="submit"
                  disabled={submitting || isPaused}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0f294a] hover:bg-[#1d4e89] text-white font-semibold px-4 py-2 text-sm transition disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? progressStep || "Ancrage en cours..." : "Ancrer le diplôme on-chain"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Sous-onglet 2 : Registre des diplômes émis & Révocation */}
      {subTab === "list" && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden animate-fade-in">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">
              Diplômes émis ({filteredIssued.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Rechercher nom, ID, intitulé..."
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-md border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#1d4e89]"
                />
              </div>
              <select
                value={tableStatusFilter}
                onChange={(e) => setTableStatusFilter(e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
              >
                <option value="ALL">Tous les statuts</option>
                <option value="VALID">Valides uniquement</option>
                <option value="REVOKED">Révoqués uniquement</option>
              </select>
            </div>
          </div>

          {revokeTarget && (
            <form
              onSubmit={handleRevoke}
              className="m-4 p-4 rounded-lg bg-amber-50 border border-amber-200 space-y-3 animate-fade-in"
            >
              <p className="text-xs font-bold text-amber-900">
                Révoquer le diplôme #{revokeTarget.id} ({revokeTarget.metadata?.studentName || shortAddr(revokeTarget.student)})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <select
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  className="rounded-md border border-amber-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="1">Erreur de saisie</option>
                  <option value="2">Fraude</option>
                  <option value="3">Plagiat</option>
                  <option value="4">Autre motif</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Justification officielle (ex: Erreur de mention)"
                  value={revokeDetail}
                  onChange={(e) => setRevokeDetail(e.target.value)}
                  className="md:col-span-2 rounded-md border border-amber-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setRevokeTarget(null)}
                  className="px-3 py-1.5 rounded-md bg-white border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                >
                  Confirmer la révocation
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2.5 px-4">ID</th>
                  <th className="py-2.5 px-3">Titulaire</th>
                  <th className="py-2.5 px-3">Intitulé</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Statut</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredIssued.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold tabular-nums">#{d.id}</td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">
                        {d.metadata?.studentName || shortAddr(d.student)}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">{shortAddr(d.student)}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-700">{d.metadata?.degreeTitle || "-"}</td>
                    <td className="py-3 px-3 text-slate-600 tabular-nums">{formatDate(d.issuedAt)}</td>
                    <td className="py-3 px-3">
                      {d.status === 1 ? (
                        <span className="inline-block px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold">
                          Valide
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 font-semibold">
                          Révoqué ({REASON_LABELS[d.revocationReason]})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {d.status === 1 && (
                        <button
                          type="button"
                          disabled={isPaused}
                          onClick={() => setRevokeTarget(d)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition disabled:opacity-40"
                        >
                          <Ban className="w-3 h-3" /> Révoquer
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sous-onglet 3 : Gouvernance */}
      {subTab === "admin" && isAdmin && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-6 animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Gouvernance des institutions (DEFAULT_ADMIN_ROLE)
              </h2>
              <p className="text-xs text-slate-500">
                Autorisez, retirez ou effectuez la rotation d'urgence d'une clé compromise.
              </p>
            </div>
            <button
              type="button"
              onClick={handleTogglePause}
              disabled={submitting}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition ${
                isPaused
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-slate-900 hover:bg-slate-800 text-white"
              }`}
            >
              {isPaused ? (
                <>
                  <PlayCircle className="w-4 h-4" /> Réactiver le contrat
                </>
              ) : (
                <>
                  <PauseCircle className="w-4 h-4" /> Pause d'urgence
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <form onSubmit={handleAddIssuer} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-[#1d4e89]" />
                Autoriser une nouvelle institution
              </p>
              <input
                type="text"
                required
                placeholder="Adresse Ethereum (0x...)"
                value={newIssuerAddr}
                onChange={(e) => setNewIssuerAddr(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
              />
              <input
                type="text"
                required
                placeholder="Nom officiel (ex: EST Fès - USMBA)"
                value={newIssuerName}
                onChange={(e) => setNewIssuerName(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-[#0f294a] hover:bg-[#1d4e89] text-white py-2 text-xs font-semibold transition"
              >
                Ajouter l'émetteur
              </button>
            </form>

            <form onSubmit={handleRotateKey} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <RefreshCw className="w-4 h-4 text-amber-600" />
                Rotation d'urgence d'une clé compromise
              </p>
              <input
                type="text"
                required
                placeholder="Ancienne adresse compromise (0x...)"
                value={rotateOldAddr}
                onChange={(e) => setRotateOldAddr(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
              />
              <input
                type="text"
                required
                placeholder="Nouvelle adresse sécurisée (0x...)"
                value={rotateNewAddr}
                onChange={(e) => setRotateNewAddr(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-amber-600 hover:bg-amber-700 text-white py-2 text-xs font-semibold transition"
              >
                Exécuter la rotation de clé
              </button>
            </form>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
            {issuers.map((inst) => (
              <div
                key={inst.address}
                className="flex items-center justify-between px-4 py-3 bg-white text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900">{inst.name}</span>
                  <span className="ml-2 font-mono text-slate-500">{shortAddr(inst.address)}</span>
                  <span className="ml-2 text-slate-500 tabular-nums">· {inst.issuedCount} diplôme(s)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      inst.active
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-slate-100 border-slate-200 text-slate-600"
                    }`}
                  >
                    {inst.active ? "Actif" : "Révoqué"}
                  </span>
                  {inst.active && inst.address.toLowerCase() !== account.toLowerCase() && (
                    <button
                      type="button"
                      onClick={() => handleRemoveIssuer(inst.address)}
                      className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold"
                    >
                      Retirer
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
