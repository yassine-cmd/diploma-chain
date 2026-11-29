const hre = require("hardhat");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const API_URL = "http://127.0.0.1:4000";

function assert(cond, msg) {
  if (!cond) throw new Error("ASSERTION FAILED: " + msg);
}

async function main() {
  const deployment = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "frontend", "src", "contracts", "deployment.json"), "utf8")
  );
  const [admin, _issuer2, student1] = await hre.ethers.getSigners();
  const registry = await hre.ethers.getContractAt("DiplomaRegistry", deployment.address);

  // 1. Health check backend
  const health = await (await fetch(`${API_URL}/api/health`)).json();
  assert(health.status === "ok", "Backend health check");
  assert(health.storageCount === 4, `Expected 4 seeded records, got ${health.storageCount}`);
  console.log("[PASS] E2E 1: Backend health & 4 seeded records verified");

  // 2. Public verification without wallet (Valid #1, Revoked #4, Tampered)
  const d1 = await registry.getDiploma(1n);
  const v1 = await registry.verify(1n, d1.diplomaHash);
  assert(v1.isValid === true && Number(v1.status) === 1, "Diploma #1 should be VALID");
  const sig1 = await registry.verifySignature(1n);
  assert(sig1.hasSignature === true && sig1.isValidSignature === true, "ECDSA signature #1 should be valid");

  const d4 = await registry.getDiploma(4n);
  const v4 = await registry.verify(4n, d4.diplomaHash);
  assert(v4.isValid === false && Number(v4.status) === 2 && Number(v4.revocationReason) === 3, "Diploma #4 should be REVOKED (Plagiarism)");

  const fakeHash = "0x" + "de".repeat(32);
  const vFake = await registry.verify(1n, fakeHash);
  assert(vFake.isValid === false, "Tampered hash must be INVALID");
  console.log("[PASS] E2E 2: Public verification (Valid #1 + ECDSA, Revoked #4 Plagiat, Tampered Invalid)");

  // 3. Full Emission flow: PDF -> SHA-256 -> Off-chain upload -> ECDSA sign -> On-chain tx -> Link -> Public verifyByHash
  const pdfBuffer = Buffer.from("%PDF-1.4\n%% E2E Live Diploma ENSA Fes 2026 - Amine Benali\n%%EOF\n");
  const clientSha256 = "0x" + crypto.createHash("sha256").update(pdfBuffer).digest("hex");

  const form = new FormData();
  form.append("pdf", new Blob([pdfBuffer], { type: "application/pdf" }), "diplome_amine_benali.pdf");
  form.append("studentName", "Amine Benali");
  form.append("studentAddress", student1.address);
  form.append("degreeTitle", "Diplome d'Ingenieur d'Etat en 3IACN");
  form.append("year", "2026");
  form.append("mention", "Tres Bien");
  form.append("institutionName", "ENSA Fes - Universite Sidi Mohamed Ben Abdellah");
  form.append("issuerAddress", admin.address);

  const upRes = await fetch(`${API_URL}/api/upload`, { method: "POST", body: form });
  assert(upRes.ok, "Off-chain upload failed");
  const uploaded = await upRes.json();
  assert(uploaded.diplomaHash === clientSha256, "Client & server SHA-256 mismatch");

  const digest = await registry.getSignatureDigest(
    uploaded.diplomaHash,
    uploaded.metadataHash,
    student1.address
  );
  const signature = await admin.signMessage(hre.ethers.getBytes(digest));
  const tx = await registry.connect(admin).issueDiplomaWithProof(
    student1.address,
    uploaded.diplomaHash,
    uploaded.metadataHash,
    uploaded.metadataURI,
    signature
  );
  const receipt = await tx.wait();
  const newId = Number(await registry.hashToDiplomaId(uploaded.diplomaHash));
  assert(newId === 5, `Expected diplomaId 5, got ${newId}`);

  const linkRes = await fetch(`${API_URL}/api/records/${uploaded.recordId}/link`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Record-Token": uploaded.writeToken,
    },
    body: JSON.stringify({ diplomaId: newId, txHash: receipt.hash, issuerSignature: signature }),
  });
  assert(linkRes.ok, "Off-chain link failed");

  const byHash = await registry.verifyByHash(clientSha256);
  assert(byHash.exists === true && byHash.isValid === true && Number(byHash.diplomaId) === 5, "verifyByHash #5 failed");
  console.log("[PASS] E2E 3: Full Emission flow (PDF -> SHA-256 -> Off-chain -> ECDSA -> On-chain #5 -> verifyByHash)");

  // 4. W3C Verifiable Credential JSON-LD export
  const vc = await (await fetch(`${API_URL}/api/vc/${uploaded.recordId}`)).json();
  assert(vc.type.includes("VerifiableCredential"), "VC type invalid");
  assert(vc.evidence[0].diplomaId === 5, "VC evidence diplomaId invalid");
  assert(vc.proof.jws === signature, "VC proof signature mismatch");
  console.log("[PASS] E2E 4: W3C Verifiable Credential JSON-LD verified");

  // 5. On-Chain Events History (F5 / F9)
  const issuedEvents = await registry.queryFilter(registry.filters.Issued());
  const revokedEvents = await registry.queryFilter(registry.filters.Revoked());
  assert(issuedEvents.length === 5, `Expected 5 Issued events, got ${issuedEvents.length}`);
  assert(revokedEvents.length === 1, `Expected 1 Revoked event, got ${revokedEvents.length}`);
  console.log("[PASS] E2E 5: On-chain event log verified (5 Issued, 1 Revoked)");

  // 6. GDPR Art. 17 Off-Chain Erasure while keeping on-chain hash intact
  const eraseRes = await (
    await fetch(`${API_URL}/api/metadata/${uploaded.recordId}/gdpr-erase`, {
      method: "DELETE",
      headers: { "X-Record-Token": uploaded.writeToken },
    })
  ).json();
  assert(eraseRes.erased === true, "GDPR erase failed");
  const erasedMeta = await (await fetch(`${API_URL}/api/metadata/${uploaded.recordId}`)).json();
  assert(
    erasedMeta.studentName === "[EFFACE - RGPD ART. 17]" &&
      erasedMeta.studentAddress === "" &&
      erasedMeta.pdfURL === null,
    "PII not erased"
  );
  const stillVerifiable = await registry.verifyByHash(clientSha256);
  assert(stillVerifiable.isValid === true, "On-chain hash should remain valid after off-chain GDPR erasure");
  console.log("[PASS] E2E 6: GDPR Art. 17 off-chain erasure verified (PII removed, on-chain hash intact)");

  console.log("\nALL 6 FULL-STACK E2E INTEGRATION TESTS PASSED!");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
