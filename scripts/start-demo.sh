#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

HH_PID=""
BE_PID=""

cleanup() {
  echo ""
  echo "Arret des services..."
  if [[ -n "$BE_PID" ]]; then kill "$BE_PID" 2>/dev/null || true; fi
  if [[ -n "$HH_PID" ]]; then kill "$HH_PID" 2>/dev/null || true; fi
}
trap cleanup EXIT

echo "=== Demarrage de la plateforme DiplomaChain (mode demo locale) ==="

if ! command -v node >/dev/null 2>&1; then
  echo "[ERREUR] Node.js n'est pas installe ou absent du PATH."
  exit 1
fi

if [[ ! -d node_modules ]]; then
  echo "[1/5] Installation des dependances racine..."
  npm install --legacy-peer-deps
fi
if [[ ! -d backend/node_modules ]]; then
  echo "[1/5] Installation des dependances backend..."
  (cd backend && npm install)
fi
if [[ ! -d frontend/node_modules ]]; then
  echo "[1/5] Installation des dependances frontend..."
  (cd frontend && npm install)
fi

echo "[2/5] Demarrage du noeud Hardhat sur http://127.0.0.1:8545 ..."
npx hardhat node > hardhat-node.log 2>&1 &
HH_PID=$!

wait_for_rpc() {
  for _ in $(seq 1 30); do
    if node -e "fetch('http://127.0.0.1:8545',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_blockNumber',params:[]})}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

if ! wait_for_rpc; then
  echo "[ERREUR] Le noeud Hardhat n'a pas demarre. Consultez hardhat-node.log."
  exit 1
fi

echo "[3/5] Deploiement du contrat DiplomaRegistry..."
npx hardhat run scripts/deploy.js --network localhost

echo "[4/5] Initialisation des diplomes d'exemple et du stockage off-chain..."
npx hardhat run scripts/seed.js --network localhost

echo "[5/5] Demarrage du backend off-chain sur http://localhost:4000 ..."
node backend/src/server.js > backend.log 2>&1 &
BE_PID=$!

wait_for_backend() {
  for _ in $(seq 1 20); do
    if node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

if ! wait_for_backend; then
  echo "[ERREUR] Le backend n'a pas demarre. Consultez backend.log."
  exit 1
fi

echo ""
echo "Services actifs :"
echo "  - Noeud Hardhat RPC : http://127.0.0.1:8545  (log : hardhat-node.log)"
echo "  - Serveur Off-Chain : http://localhost:4000/api/health  (log : backend.log)"
echo "  - Interface dApp    : http://127.0.0.1:5173"
echo ""
echo "Appuyez sur Ctrl+C pour arreter tous les services."
echo ""

(cd frontend && npm run dev)
