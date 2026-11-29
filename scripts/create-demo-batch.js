const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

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

function main() {
  const outDir = path.join(__dirname, "..", "demo-batch");
  fs.mkdirSync(outDir, { recursive: true });

  const institution = "ENSA Fes - Universite Sidi Mohamed Ben Abdellah";
  const items = [
    {
      fileName: "01_amine_benali_3iacn.pdf",
      ref: "ENSA-DEMO-2026-101",
      studentName: "Amine Benali",
      studentAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
      degreeTitle: "Diplome d'Ingenieur d'Etat en 3IACN",
      year: "2026",
      mention: "Tres Bien",
    },
    {
      fileName: "02_khadija_mansouri_gl.pdf",
      ref: "ENSA-DEMO-2026-102",
      studentName: "Khadija Mansouri",
      studentAddress: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
      degreeTitle: "Diplome d'Ingenieur d'Etat en Genie Logiciel",
      year: "2026",
      mention: "Tres Bien",
    },
    {
      fileName: "03_omar_tazi_ia.pdf",
      ref: "ENSA-DEMO-2026-103",
      studentName: "Omar Tazi",
      studentAddress: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
      degreeTitle: "Master Specialise en Intelligence Artificielle",
      year: "2026",
      mention: "Bien",
    },
  ];

  const manifest = [];
  for (const item of items) {
    const pdfBuf = buildMinimalPdf({
      title: item.ref,
      studentName: item.studentName,
      degree: item.degreeTitle,
      year: item.year,
      mention: item.mention,
      institution,
    });
    const filePath = path.join(outDir, item.fileName);
    fs.writeFileSync(filePath, pdfBuf);
    manifest.push({
      fileName: item.fileName,
      studentName: item.studentName,
      studentAddress: item.studentAddress,
      degreeTitle: item.degreeTitle,
      year: item.year,
      mention: item.mention,
      sha256: sha256Hex(pdfBuf),
    });
  }

  // PDF falsifie (non ancre on-chain) pour la demo de fraude
  const fakePdf = buildMinimalPdf({
    title: "FAKE-2026-999",
    studentName: "Amine Benali",
    degree: "Diplome d'Ingenieur d'Etat en 3IACN (FALSIFIE)",
    year: "2026",
    mention: "Tres Bien",
    institution,
  });
  fs.writeFileSync(path.join(outDir, "04_falsifie_demo.pdf"), fakePdf);

  fs.writeFileSync(
    path.join(outDir, "batch-manifest.json"),
    JSON.stringify(manifest, null, 2)
  );

  const readme = `# Mini-lot de demonstration (DiplomaChain)

Ce dossier contient des fichiers PDF prets pour la demonstration en direct :

1. **01_amine_benali_3iacn.pdf** — Amine Benali (0x3C44...93BC)
2. **02_khadija_mansouri_gl.pdf** — Khadija Mansouri (0x90F7...b906)
3. **03_omar_tazi_ia.pdf** — Omar Tazi (0x15d3...6A65)
4. **04_falsifie_demo.pdf** — Document non enregistre / modifie pour demontrer le rejet \`INVALIDE\` dans le Verificateur Public.
5. **batch-manifest.json** — Metadonnees associees aux 3 PDFs pour l'emission par lot (\`issueDiplomaBatch\`).

## Scenario de demonstration recommande
1. Allez dans **Espace Institution** -> connectez **Demo : Admin / ENSA Fes**.
2. Choisissez le mode **Emission par lot (Batch)**, selectionnez \`01_...\`, \`02_...\` et \`03_...\` (plus \`batch-manifest.json\` ou saisissez les noms), puis cliquez sur **Ancrer le lot on-chain**.
3. Allez dans **Verifier (Public)** et deposez \`01_amine_benali_3iacn.pdf\` -> **VALIDE**.
4. Deposez ensuite \`04_falsifie_demo.pdf\` -> **INVALIDE**.
`;
  fs.writeFileSync(path.join(outDir, "README.md"), readme);
  console.log("Demo batch generated in:", outDir);
}

main();
