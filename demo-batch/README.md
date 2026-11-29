# Mini-lot de demonstration (DiplomaChain)

Ce dossier contient des fichiers PDF prets pour la demonstration en direct :

1. **01_amine_benali_3iacn.pdf** — Amine Benali (0x3C44...93BC)
2. **02_khadija_mansouri_gl.pdf** — Khadija Mansouri (0x90F7...b906)
3. **03_omar_tazi_ia.pdf** — Omar Tazi (0x15d3...6A65)
4. **04_falsifie_demo.pdf** — Document non enregistre / modifie pour demontrer le rejet `INVALIDE` dans le Verificateur Public.
5. **batch-manifest.json** — Metadonnees associees aux 3 PDFs pour l'emission par lot (`issueDiplomaBatch`).

## Scenario de demonstration recommande
1. Allez dans **Espace Institution** -> connectez **Demo : Admin / ENSA Fes**.
2. Choisissez le mode **Emission par lot (Batch)**, selectionnez `01_...`, `02_...` et `03_...` (plus `batch-manifest.json` ou saisissez les noms), puis cliquez sur **Ancrer le lot on-chain**.
3. Allez dans **Verifier (Public)** et deposez `01_amine_benali_3iacn.pdf` -> **VALIDE**.
4. Deposez ensuite `04_falsifie_demo.pdf` -> **INVALIDE**.
