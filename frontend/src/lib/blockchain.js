import { ethers } from "ethers";
import deployment from "../contracts/deployment.json";

export const RPC_URL = import.meta.env.VITE_RPC_URL || "http://127.0.0.1:8545";
export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
export const CONTRACT_ADDRESS = deployment.address;
export const CONTRACT_ABI = deployment.abi;
export const DEPLOYMENT_INFO = deployment;

// Comptes deverrouilles exposes par le noeud Hardhat local (aucune cle privee dans le code frontend)
export const DEMO_ACCOUNTS = [
  {
    id: "admin",
    label: "Admin / ENSA Fes (Emetteur #1)",
    role: "Administrateur & Emetteur",
    address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  },
  {
    id: "issuer2",
    label: "FST Fes - USMBA (Emetteur #2)",
    role: "Emetteur autorise",
    address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  },
  {
    id: "student1",
    label: "Yassine Elboukili (Etudiant #1)",
    role: "Titulaire de diplomes",
    address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  },
  {
    id: "student2",
    label: "Salma Bennani (Etudiant #2)",
    role: "Titulaire de diplomes",
    address: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
  },
];

export const STATUS_LABELS = {
  0: "Inexistant",
  1: "Valide",
  2: "Revoque",
};

export const REASON_LABELS = {
  0: "Aucun",
  1: "Erreur de saisie",
  2: "Fraude",
  3: "Plagiat",
  4: "Autre motif",
};

export function getReadProvider() {
  return new ethers.JsonRpcProvider(RPC_URL);
}

export function getReadContract() {
  return new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, getReadProvider());
}

export async function getDemoSigner(accountId) {
  const acc = DEMO_ACCOUNTS.find((a) => a.id === accountId);
  if (!acc) throw new Error("Compte demo introuvable.");
  const provider = getReadProvider();
  return await provider.getSigner(acc.address);
}

export async function connectMetaMask() {
  if (!window.ethereum) {
    throw new Error(
      "MetaMask n'est pas detecte. Utilisez le Mode Demo Local (Hardhat) ou installez MetaMask."
    );
  }
  const provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  const network = await provider.getNetwork();
  if (DEPLOYMENT_INFO.chainId && Number(network.chainId) !== Number(DEPLOYMENT_INFO.chainId)) {
    throw new Error(
      `Reseau MetaMask incorrect (chainId ${network.chainId}). Veuillez basculer sur ${DEPLOYMENT_INFO.network} (chainId ${DEPLOYMENT_INFO.chainId}).`
    );
  }
  const signer = await provider.getSigner();
  return { signer, address: await signer.getAddress() };
}

export function getWriteContract(signer) {
  return new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
}

export async function sha256File(file) {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return "0x" + hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256String(str) {
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(str));
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return "0x" + hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function shortAddr(addr) {
  if (!addr || addr.length < 12) return addr || "-";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function formatDate(unixSeconds) {
  if (!unixSeconds || Number(unixSeconds) === 0) return "-";
  return new Date(Number(unixSeconds) * 1000).toLocaleString("fr-FR", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function fetchOffchainMetadata(uri) {
  if (!uri) return null;
  try {
    const res = await fetch(uri);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
