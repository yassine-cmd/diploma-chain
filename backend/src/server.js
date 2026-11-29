const express = require("express");
const cors = require("cors");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = Number(process.env.BACKEND_PORT || 4000);
const PUBLIC_API_URL = process.env.PUBLIC_API_URL || `http://localhost:${PORT}`;
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "";
const BACKEND_API_KEY = process.env.BACKEND_API_KEY || "";

const STORAGE_DIR = path.join(__dirname, "..", "storage");
const FILES_DIR = path.join(STORAGE_DIR, "files");
const DB_PATH = path.join(STORAGE_DIR, "db.json");
const DEPLOYMENT_PATH = path.join(__dirname, "deployment.json");

fs.mkdirSync(FILES_DIR, { recursive: true });

const allowedOrigins = FRONTEND_ORIGIN
  ? FRONTEND_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean)
  : null;

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (allowedOrigins) {
        return allowedOrigins.includes(origin)
          ? cb(null, true)
          : cb(new Error("Origine non autorisee par CORS."));
      }
      if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return cb(null, true);
      }
      return cb(new Error("Origine non autorisee par CORS."));
    },
  })
);
app.use(express.json({ limit: "2mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 Mo max
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === "application/pdf" ||
      file.originalname.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      return cb(new Error("Seuls les fichiers PDF sont acceptes."));
    }
    cb(null, true);
  },
});

function loadDb() {
  if (!fs.existsSync(DB_PATH)) {
    return { records: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  } catch {
    return { records: {} };
  }
}

function saveDb(db) {
  const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2));
  fs.renameSync(tmpPath, DB_PATH);
}

function sanitizeFileName(name) {
  const cleaned = String(name || "diplome.pdf")
    .replace(/[\r\n"\\\/]/g, "_")
    .replace(/[^\x20-\x7E]/g, "_")
    .trim();
  return cleaned || "diplome.pdf";
}

function isPdfBuffer(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

function safeEqual(expected, candidate) {
  if (!expected || typeof candidate !== "string") return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(candidate);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function hasValidAdminOrRecordToken(req, rec) {
  if (safeEqual(BACKEND_API_KEY, req.headers["x-api-key"])) {
    return true;
  }
  return Boolean(rec && safeEqual(rec.writeToken, req.headers["x-record-token"]));
}

function loadDeployment() {
  if (!fs.existsSync(DEPLOYMENT_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(DEPLOYMENT_PATH, "utf8"));
  } catch {
    return null;
  }
}

function sha256Hex(bufferOrString) {
  return "0x" + crypto.createHash("sha256").update(bufferOrString).digest("hex");
}

function canonicalMetadataHash(meta) {
  const canonical = JSON.stringify({
    studentName: String(meta.studentName || "").trim(),
    degreeTitle: String(meta.degreeTitle || "").trim(),
    year: String(meta.year || "").trim(),
    mention: String(meta.mention || "").trim(),
    institutionName: String(meta.institutionName || "").trim(),
  });
  return sha256Hex(canonical);
}

app.get("/api/health", (_req, res) => {
  const db = loadDb();
  const dep = loadDeployment();
  res.json({
    status: "ok",
    storageCount: Object.keys(db.records).length,
    contractAddress: dep ? dep.address : null,
    network: dep ? dep.network : null,
  });
});

app.post("/api/upload", upload.single("pdf"), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Fichier PDF manquant." });
    }
    if (!isPdfBuffer(req.file.buffer)) {
      return res.status(400).json({ error: "Le fichier fourni n'est pas un PDF valide (%PDF- manquant)." });
    }
    const {
      studentName,
      studentAddress,
      degreeTitle,
      year,
      mention,
      institutionName,
      issuerAddress,
    } = req.body;

    if (!studentName || !degreeTitle || !year) {
      return res.status(400).json({
        error: "Champs obligatoires manquants : studentName, degreeTitle, year.",
      });
    }

    const diplomaHash = sha256Hex(req.file.buffer);
    const metadata = {
      studentName: studentName.trim(),
      studentAddress: (studentAddress || "").trim(),
      degreeTitle: degreeTitle.trim(),
      year: String(year).trim(),
      mention: (mention || "Bien").trim(),
      institutionName: (
        institutionName || "ENSA Fes - Universite Sidi Mohamed Ben Abdellah"
      ).trim(),
      issuerAddress: (issuerAddress || "").trim(),
      originalFileName: req.file.originalname,
      fileSizeBytes: req.file.size,
      createdAt: new Date().toISOString(),
    };

    const metadataHash = canonicalMetadataHash(metadata);
    const recordId = crypto.randomBytes(8).toString("hex");
    const writeToken = crypto.randomBytes(24).toString("hex");
    const pdfPath = path.join(FILES_DIR, `${recordId}.pdf`);
    fs.writeFileSync(pdfPath, req.file.buffer);

    const record = {
      recordId,
      writeToken,
      diplomaHash,
      metadataHash,
      metadataURI: `${PUBLIC_API_URL}/api/metadata/${recordId}`,
      pdfURL: `${PUBLIC_API_URL}/api/pdf/${recordId}`,
      vcURL: `${PUBLIC_API_URL}/api/vc/${recordId}`,
      diplomaId: null,
      txHash: null,
      issuerSignature: null,
      gdprErased: false,
      metadata,
    };

    const db = loadDb();
    db.records[recordId] = record;
    saveDb(db);

    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/records/:recordId/link", (req, res) => {
  const { recordId } = req.params;
  const { diplomaId, txHash, issuerSignature } = req.body;
  const db = loadDb();
  const rec = db.records[recordId];
  if (!rec) {
    return res.status(404).json({ error: "Enregistrement introuvable." });
  }
  if (!hasValidAdminOrRecordToken(req, rec)) {
    return res.status(403).json({ error: "Jeton de liaison invalide ou manquant." });
  }
  if (diplomaId !== undefined) rec.diplomaId = Number(diplomaId);
  if (txHash !== undefined) rec.txHash = txHash;
  if (issuerSignature !== undefined) rec.issuerSignature = issuerSignature;
  saveDb(db);
  const { writeToken: _omit, ...publicRec } = rec;
  res.json(publicRec);
});

app.delete("/api/records/:recordId", (req, res) => {
  const { recordId } = req.params;
  const db = loadDb();
  const rec = db.records[recordId];
  if (!rec) {
    return res.status(404).json({ error: "Enregistrement introuvable." });
  }
  if (!hasValidAdminOrRecordToken(req, rec)) {
    return res.status(403).json({ error: "Suppression non autorisee." });
  }
  const pdfPath = path.join(FILES_DIR, `${rec.recordId}.pdf`);
  if (fs.existsSync(pdfPath)) {
    fs.unlinkSync(pdfPath);
  }
  delete db.records[recordId];
  saveDb(db);
  res.json({ deleted: true, recordId });
});

app.get("/api/metadata/:recordId", (req, res) => {
  const db = loadDb();
  const rec = db.records[req.params.recordId];
  if (!rec) {
    return res.status(404).json({ error: "Metadonnees introuvables." });
  }
  res.json({
    recordId: rec.recordId,
    diplomaId: rec.diplomaId,
    diplomaHash: rec.diplomaHash,
    metadataHash: rec.metadataHash,
    txHash: rec.txHash,
    gdprErased: rec.gdprErased,
    pdfURL: rec.gdprErased ? null : rec.pdfURL,
    vcURL: rec.vcURL,
    ...rec.metadata,
  });
});

app.get("/api/pdf/:recordId", (req, res) => {
  const db = loadDb();
  const rec = db.records[req.params.recordId];
  if (!rec || rec.gdprErased) {
    return res.status(404).json({ error: "PDF non disponible ou efface (RGPD)." });
  }
  const pdfPath = path.join(FILES_DIR, `${rec.recordId}.pdf`);
  if (!fs.existsSync(pdfPath)) {
    return res.status(404).json({ error: "Fichier PDF absent du stockage." });
  }
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${sanitizeFileName(rec.metadata.originalFileName)}"`
  );
  fs.createReadStream(pdfPath).pipe(res);
});

// Bonus : Export au format W3C Verifiable Credential (JSON-LD)
app.get("/api/vc/:recordId", (req, res) => {
  const db = loadDb();
  const rec = db.records[req.params.recordId];
  if (!rec) {
    return res.status(404).json({ error: "Enregistrement introuvable." });
  }
  if (rec.gdprErased) {
    return res.status(410).json({
      error: "Justificatif W3C VC indisponible suite a l'effacement RGPD (Art. 17).",
      gdprErased: true,
    });
  }
  const dep = loadDeployment();
  const vc = {
    "@context": [
      "https://www.w3.org/2018/credentials/v1",
      "https://w3id.org/security/suites/secp256k1recovery-2020/v2",
    ],
    id: `urn:diplomachain:${dep ? dep.chainId : 31337}:${rec.diplomaId || rec.recordId}`,
    type: ["VerifiableCredential", "AcademicDegreeCredential"],
    issuer: {
      id: `did:pkh:eip155:${dep ? dep.chainId : 31337}:${rec.metadata.issuerAddress || (dep ? dep.deployer : "")}`,
      name: rec.metadata.institutionName,
    },
    issuanceDate: rec.metadata.createdAt,
    credentialSubject: {
      id: rec.metadata.studentAddress
        ? `did:pkh:eip155:${dep ? dep.chainId : 31337}:${rec.metadata.studentAddress}`
        : undefined,
      name: rec.metadata.studentName,
      degree: {
        name: rec.metadata.degreeTitle,
        graduationYear: rec.metadata.year,
        honors: rec.metadata.mention,
      },
    },
    evidence: [
      {
        type: ["BlockchainAnchorEvidence"],
        network: dep ? dep.network : "localhost",
        chainId: dep ? dep.chainId : 31337,
        contractAddress: dep ? dep.address : null,
        diplomaId: rec.diplomaId,
        pdfSha256: rec.diplomaHash,
        metadataSha256: rec.metadataHash,
        transactionHash: rec.txHash,
      },
    ],
    proof: rec.issuerSignature
      ? {
          type: "EthereumPersonalSign2020",
          created: rec.metadata.createdAt,
          proofPurpose: "assertionMethod",
          verificationMethod: rec.metadata.issuerAddress,
          jws: rec.issuerSignature,
        }
      : undefined,
  };
  res.json(vc);
});

// Droit a l'effacement RGPD (Art. 17) : suppression off-chain sans alterer la blockchain
app.delete("/api/metadata/:recordId/gdpr-erase", (req, res) => {
  const db = loadDb();
  const rec = db.records[req.params.recordId];
  if (!rec) {
    return res.status(404).json({ error: "Enregistrement introuvable." });
  }
  if (!hasValidAdminOrRecordToken(req, rec)) {
    return res.status(403).json({ error: "Effacement RGPD non autorise sans jeton ou cle d'administration." });
  }
  const pdfPath = path.join(FILES_DIR, `${rec.recordId}.pdf`);
  if (fs.existsSync(pdfPath)) {
    fs.unlinkSync(pdfPath);
  }
  rec.gdprErased = true;
  rec.metadata.studentName = "[EFFACE - RGPD ART. 17]";
  rec.metadata.studentAddress = "";
  rec.metadata.degreeTitle = "[EFFACE]";
  rec.metadata.year = "[EFFACE]";
  rec.metadata.mention = "[EFFACE]";
  rec.metadata.originalFileName = "[EFFACE]";
  saveDb(db);
  res.json({
    erased: true,
    recordId: rec.recordId,
    message:
      "Donnees personnelles et PDF supprimes du stockage off-chain. Seul le hash cryptographique anonyme demeure on-chain.",
  });
});

app.get("/api/records", (req, res) => {
  if (!safeEqual(BACKEND_API_KEY, req.headers["x-api-key"])) {
    return res.status(403).json({ error: "Acces restreint a l'administrateur backend." });
  }
  const db = loadDb();
  const sanitized = Object.values(db.records).map(({ writeToken: _omit, ...rest }) => rest);
  res.json(sanitized);
});

app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err.message || "Erreur serveur." });
});

app.listen(PORT, () => {
  console.log(`Serveur off-chain DiplomaChain actif sur ${PUBLIC_API_URL}`);
});
