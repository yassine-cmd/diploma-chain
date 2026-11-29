const hre = require("hardhat");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/**
 * Genere un vrai fichier PDF minimal et valide (avec le texte du diplome)
 * sans dependance externe, afin de tester le hachage SHA-256 reel.
 */
function buildMinimalPdf({ title, studentName, degree, year, mention, institution }) {
  const lines = [
    "UNIVERSITE SIDI MOHAMED BEN ABDELLAH - FES",
    institution,
    "--------------------------------------------------",
    "ATTESTATION DE DIPLOME ACADEMIQUE",
    `Titulaire : ${studentName}`,
    `Intitule  : ${degree}`,
    `Promotion : ${year}`,
    `Mention   : ${mention}`,
    `Ref       : ${title}`,
  ];

  const streamBody = [
    "BT",
    "/F1 13 Tf",
    "50 760 Td",
    "20 TL",
    ...lines.map((l, idx) =>
      idx === 0
        ? `(${l.replace(/[()\\]/g, "")}) Tj`
        : `T* (${l.replace(/[()\\]/g, "")}) Tj`
    ),
    "ET",
  ].join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamBody, "utf8")} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

function sha256Hex(buf) {
  return "0x" + crypto.createHash("sha256").update(buf).digest("hex");
}

async function main() {
  const deploymentPath = path.join(
    __dirname,
    "..",
    "frontend",
    "src",
    "contracts",
    "deployment.json"
  );
  if (!fs.existsSync(deploymentPath)) {
    throw new Error("deployment.json introuvable. Executez d'abord deploy:local.");
  }
  const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
  const [admin, issuer2, student1, student2, student3] = await hre.ethers.getSigners();
  const registry = await hre.ethers.getContractAt("DiplomaRegistry", deployment.address);

  const storageDir = path.join(__dirname, "..", "backend", "storage");
  const filesDir = path.join(storageDir, "files");
  fs.mkdirSync(filesDir, { recursive: true });
  const dbPath = path.join(storageDir, "db.json");
  const db = { records: {} };

  const samples = [
    {
      recordId: "ensa2026001a1b2c",
      student: student1,
      studentName: "Yassine Elboukili",
      degreeTitle: "Diplome d'Ingenieur d'Etat en 3IACN",
      year: "2026",
      mention: "Tres Bien",
      institutionName: "ENSA Fes - Universite Sidi Mohamed Ben Abdellah",
      issuer: admin,
      revoke: false,
    },
    {
      recordId: "ensa2026002d3e4f",
      student: student1,
      studentName: "Yassine Elboukili",
      degreeTitle: "Certificat d'Excellence en Securite Blockchain",
      year: "2026",
      mention: "Tres Bien",
      institutionName: "ENSA Fes - Universite Sidi Mohamed Ben Abdellah",
      issuer: admin,
      revoke: false,
    },
    {
      recordId: "ensa2026003g5h6i",
      student: student2,
      studentName: "Salma Bennani",
      degreeTitle: "Diplome d'Ingenieur d'Etat en Genie Logiciel",
      year: "2026",
      mention: "Bien",
      institutionName: "ENSA Fes - Universite Sidi Mohamed Ben Abdellah",
      issuer: admin,
      revoke: false,
    },
    {
      recordId: "ensa2026004j7k8l",
      student: student3,
      studentName: "Karim Idrissi",
      degreeTitle: "Diplome d'Ingenieur d'Etat en Cybersecurite",
      year: "2025",
      mention: "Assez Bien",
      institutionName: "ENSA Fes - Universite Sidi Mohamed Ben Abdellah",
      issuer: admin,
      revoke: true,
      revokeReason: 3, // Plagiarism
      revokeDetail: "Plagiat confirme sur le memoire de PFE par la commission pedagogique",
    },
  ];

  // Ajout d'une deuxieme institution pour illustrer le multi-institutions
  const inst2 = await registry.getInstitution(issuer2.address);
  if (!inst2.active) {
    const txAdd = await registry.addIssuer(issuer2.address, "FST Fes - USMBA");
    await txAdd.wait();
    console.log("Institution secondaire ajoutee :", issuer2.address);
  }

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const pdfBuf = buildMinimalPdf({
      title: `ENSA-FES-${s.year}-00${i + 1}`,
      studentName: s.studentName,
      degree: s.degreeTitle,
      year: s.year,
      mention: s.mention,
      institution: s.institutionName,
    });

    const pdfPath = path.join(filesDir, `${s.recordId}.pdf`);
    fs.writeFileSync(pdfPath, pdfBuf);

    const diplomaHash = sha256Hex(pdfBuf);
    const canonicalMeta = JSON.stringify({
      studentName: s.studentName,
      degreeTitle: s.degreeTitle,
      year: s.year,
      mention: s.mention,
      institutionName: s.institutionName,
    });
    const metadataHash = sha256Hex(canonicalMeta);
    const metadataURI = `http://localhost:4000/api/metadata/${s.recordId}`;

    const digest = await registry.getSignatureDigest(
      diplomaHash,
      metadataHash,
      s.student.address
    );
    const signature = await s.issuer.signMessage(hre.ethers.getBytes(digest));

    const tx = await registry
      .connect(s.issuer)
      .issueDiplomaWithProof(
        s.student.address,
        diplomaHash,
        metadataHash,
        metadataURI,
        signature
      );
    const receipt = await tx.wait();
    const diplomaId = Number(await registry.hashToDiplomaId(diplomaHash));

    if (s.revoke) {
      const txRev = await registry
        .connect(s.issuer)
        .revokeDiploma(diplomaId, s.revokeReason, s.revokeDetail);
      await txRev.wait();
      console.log(`Diplome #${diplomaId} emis puis REVOQUE (${s.studentName})`);
    } else {
      console.log(`Diplome #${diplomaId} emis et signe (${s.studentName})`);
    }

    db.records[s.recordId] = {
      recordId: s.recordId,
      diplomaHash,
      metadataHash,
      metadataURI,
      pdfURL: `http://localhost:4000/api/pdf/${s.recordId}`,
      vcURL: `http://localhost:4000/api/vc/${s.recordId}`,
      diplomaId,
      txHash: receipt.hash,
      issuerSignature: signature,
      gdprErased: false,
      metadata: {
        studentName: s.studentName,
        studentAddress: s.student.address,
        degreeTitle: s.degreeTitle,
        year: s.year,
        mention: s.mention,
        institutionName: s.institutionName,
        issuerAddress: s.issuer.address,
        originalFileName: `diplome_${diplomaId}_${s.studentName.toLowerCase().replace(/\s+/g, "_")}.pdf`,
        fileSizeBytes: pdfBuf.length,
        createdAt: new Date().toISOString(),
      },
    };
  }

  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
  console.log("Seed termine : 4 diplomes crees (3 valides, 1 revoque) + stockage off-chain synchronise.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
