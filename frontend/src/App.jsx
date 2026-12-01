import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  GraduationCap,
  Building2,
  History,
  Wallet,
  HelpCircle,
  X,
  LogOut,
  ChevronRight,
} from "lucide-react";
import VerifierPage from "./components/VerifierPage";
import StudentPage from "./components/StudentPage";
import InstitutionPage from "./components/InstitutionPage";
import HistoryPage from "./components/HistoryPage";
import {
  CONTRACT_ADDRESS,
  DEMO_ACCOUNTS,
  DEPLOYMENT_INFO,
  connectMetaMask,
  getDemoSigner,
  getReadContract,
  shortAddr,
} from "./lib/blockchain";

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const urlTab = params.get("tab");
  const urlId = params.get("id") || "";
  const urlHash = params.get("hash") || "";

  const [activeTab, setActiveTab] = useState(
    urlTab && ["verify", "student", "institution", "history"].includes(urlTab)
      ? urlTab
      : "verify"
  );
  const [verifyTarget, setVerifyTarget] = useState({ id: urlId, hash: urlHash });
  const [signer, setSigner] = useState(null);
  const [account, setAccount] = useState("");
  const [walletMode, setWalletMode] = useState("none");
  const [stats, setStats] = useState({ totalDiplomas: 0, totalIssuers: 0, connected: false });
  const [refreshKey, setRefreshKey] = useState(0);
  const [showGuide, setShowGuide] = useState(false);

  const isLocalNetwork =
    DEPLOYMENT_INFO.network === "localhost" || DEPLOYMENT_INFO.network === "hardhat";

  useEffect(() => {
    loadStats();
  }, [refreshKey]);

  useEffect(() => {
    if (!window.ethereum || walletMode !== "metamask") return;
    const onAccountsChanged = (accounts) => {
      if (!accounts || accounts.length === 0) {
        disconnectWallet();
      } else {
        handleMetaMask();
      }
    };
    const onChainChanged = () => {
      handleMetaMask();
    };
    window.ethereum.on("accountsChanged", onAccountsChanged);
    window.ethereum.on("chainChanged", onChainChanged);
    return () => {
      window.ethereum.removeListener("accountsChanged", onAccountsChanged);
      window.ethereum.removeListener("chainChanged", onChainChanged);
    };
  }, [walletMode]);

  async function loadStats() {
    try {
      const contract = getReadContract();
      const [total, issuers] = await Promise.all([
        contract.totalDiplomas(),
        contract.getRegisteredIssuers(),
      ]);
      setStats({
        totalDiplomas: Number(total),
        totalIssuers: issuers.length,
        connected: true,
      });
    } catch {
      setStats((prev) => ({ ...prev, connected: false }));
    }
  }

  function disconnectWallet() {
    setSigner(null);
    setAccount("");
    setWalletMode("none");
  }

  async function handleMetaMask() {
    try {
      const { signer: mmSigner, address } = await connectMetaMask();
      setSigner(mmSigner);
      setAccount(address);
      setWalletMode("metamask");
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleDemoSelect(accId) {
    if (!accId) {
      disconnectWallet();
      return;
    }
    const demoSigner = await getDemoSigner(accId);
    setSigner(demoSigner);
    setAccount(demoSigner.address);
    setWalletMode(accId);
  }

  function openVerify(id, hash) {
    setVerifyTarget({ id, hash });
    setActiveTab("verify");
  }

  const navItems = [
    { id: "verify", label: "Vérification", icon: ShieldCheck },
    { id: "student", label: "Étudiant", icon: GraduationCap },
    { id: "institution", label: "Institution", icon: Building2 },
    { id: "history", label: "Journal", icon: History },
  ];

  const activeDemoAccount = DEMO_ACCOUNTS.find((a) => a.id === walletMode);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--dc-bg)] text-[var(--dc-ink)]">
      {/* Header architectural sobre */}
      <header className="bg-[var(--dc-surface)] border-b border-[var(--dc-border)] sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          {/* Ligne 1 : Marque + Navigation + Wallet */}
          <div className="h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-5 min-w-0">
              <div className="flex items-center gap-3 shrink-0">
                <div className="w-8 h-8 rounded bg-[var(--dc-accent)] text-[#faf9f6] flex items-center justify-center font-serif-display font-bold text-base border border-[#9a6b16]/40">
                  DC
                </div>
                <div className="leading-none">
                  <span className="font-serif-display text-[18px] font-semibold tracking-tight text-[var(--dc-ink)] block">
                    DiplomaChain
                  </span>
                  <span className="text-[11px] text-[var(--dc-muted)]">
                    ENSA Fès · Registre USMBA
                  </span>
                </div>
              </div>

              <nav className="hidden lg:flex items-center gap-1 border-l border-[var(--dc-border)] pl-5 shrink-0">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap transition ${
                        active
                          ? "bg-[var(--dc-accent)] text-[#faf9f6]"
                          : "text-[var(--dc-muted)] hover:text-[var(--dc-ink)] hover:bg-[var(--dc-surface-subtle)]"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowGuide((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium transition ${
                  showGuide
                    ? "bg-slate-200 text-[var(--dc-ink)]"
                    : "text-[var(--dc-muted)] hover:bg-[var(--dc-surface-subtle)] hover:text-[var(--dc-ink)]"
                }`}
                title="Guide d'utilisation"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Guide</span>
              </button>

              {isLocalNetwork && (
                <select
                  aria-label="Compte de demonstration local"
                  value={walletMode === "metamask" ? "" : walletMode}
                  onChange={(e) => handleDemoSelect(e.target.value)}
                  className="max-w-[175px] sm:max-w-[215px] rounded bg-[var(--dc-surface-subtle)] border border-[var(--dc-border)] text-[var(--dc-ink)] text-xs px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
                >
                  <option value="">Mode Public (Sans wallet)</option>
                  {DEMO_ACCOUNTS.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      Démo : {acc.label}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={handleMetaMask}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--dc-border)] bg-[var(--dc-surface)] hover:bg-[var(--dc-surface-subtle)] text-[var(--dc-ink)] px-2.5 py-1.5 text-xs font-semibold transition"
              >
                <Wallet className="w-3.5 h-3.5 text-[var(--dc-muted)]" />
                <span className={account ? "font-mono" : ""}>
                  {account ? shortAddr(account) : "MetaMask"}
                </span>
              </button>

              {account && (
                <button
                  type="button"
                  onClick={disconnectWallet}
                  title="Revenir en mode public"
                  className="inline-flex items-center justify-center rounded border border-[var(--dc-border)] hover:bg-[var(--dc-surface-subtle)] text-[var(--dc-muted)] p-1.5 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Navigation tablette / mobile */}
          <nav className="flex lg:hidden overflow-x-auto gap-1 pb-2 border-t border-[var(--dc-border)] pt-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? "bg-[var(--dc-accent)] text-[#faf9f6]"
                      : "text-[var(--dc-muted)] hover:bg-[var(--dc-surface-subtle)]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bandeau d'état technique discret */}
        <div className="bg-[var(--dc-surface-subtle)] border-t border-[var(--dc-border)] text-[11px] text-[var(--dc-muted)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-4 tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--dc-ink)]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    stats.connected ? "bg-emerald-600" : "bg-rose-600"
                  }`}
                />
                {stats.connected ? `Réseau ${DEPLOYMENT_INFO.network}` : "Nœud hors ligne"}
              </span>
              <span>
                Contrat <strong className="font-mono text-[var(--dc-ink)] font-medium">{shortAddr(CONTRACT_ADDRESS)}</strong>
              </span>
              <span>
                <strong className="text-[var(--dc-ink)] font-semibold">{stats.totalDiplomas}</strong> diplôme(s)
              </span>
              <span>
                <strong className="text-[var(--dc-ink)] font-semibold">{stats.totalIssuers}</strong> institution(s)
              </span>
            </div>
            {activeDemoAccount ? (
              <span className="font-medium text-[var(--dc-accent)]">
                Session active : {activeDemoAccount.role}
              </span>
            ) : (
              <span>Lecture publique · RGPD-by-Design</span>
            )}
          </div>
        </div>
      </header>

      {/* Guide rapide discret */}
      {showGuide && (
        <div className="bg-white border-b border-slate-200 animate-fade-in">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Parcours de démonstration (3 étapes)
              </span>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("institution");
                  setShowGuide(false);
                }}
                className="text-left rounded-lg border border-slate-200 p-3 hover:border-[#1d4e89] transition flex items-start justify-between gap-2"
              >
                <div>
                  <p className="font-semibold text-slate-900">1. Émission (Institution)</p>
                  <p className="text-slate-600 mt-0.5">
                    Sélectionnez <strong>Admin / ENSA Fès</strong> en haut pour émettre un PDF ou un lot depuis <code className="text-[11px]">demo-batch/</code>.
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("student");
                  setShowGuide(false);
                }}
                className="text-left rounded-lg border border-slate-200 p-3 hover:border-[#1d4e89] transition flex items-start justify-between gap-2"
              >
                <div>
                  <p className="font-semibold text-slate-900">2. Partage (Étudiant)</p>
                  <p className="text-slate-600 mt-0.5">
                    Consultez les titres d'un diplômé, exportez le W3C VC ou générez le QR code de vérification.
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("verify");
                  setShowGuide(false);
                }}
                className="text-left rounded-lg border border-slate-200 p-3 hover:border-[#1d4e89] transition flex items-start justify-between gap-2"
              >
                <div>
                  <p className="font-semibold text-slate-900">3. Vérification (Public)</p>
                  <p className="text-slate-600 mt-0.5">
                    Déposez n'importe quel PDF : l'empreinte SHA-256 est calculée localement sans wallet.
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contenu principal */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7">
        {activeTab === "verify" && (
          <VerifierPage initialId={verifyTarget.id} initialHash={verifyTarget.hash} />
        )}
        {activeTab === "student" && (
          <StudentPage account={account} onOpenVerify={openVerify} />
        )}
        {activeTab === "institution" && (
          <InstitutionPage
            signer={signer}
            account={account}
            onDataChanged={() => setRefreshKey((k) => k + 1)}
          />
        )}
        {activeTab === "history" && (
          <HistoryPage refreshKey={refreshKey} onSelectDiploma={openVerify} />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-3.5 text-center text-[11px] text-slate-500">
        DiplomaChain · ENSA Fès (USMBA) · Empreintes SHA-256 on-chain, données personnelles off-chain (RGPD)
      </footer>
    </div>
  );
}
