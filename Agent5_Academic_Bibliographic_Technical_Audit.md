# Agent 5 — Academic Writing, Bibliographic and Technical Copy-Editing Audit

## Package and evidence boundary

**Audited package (exact path):**

`D:\هارد دسك 2024-15-8\HDD 15-8-2024\Research\2025-26\AI-DSS Pediatric Diagnostic Review\EPAG_AIDSS_Pediatric_Review_Package_v15_SubmissionReady (1)`

The audit used only the files in that directory and its `Additional_files` subdirectory. No external database, DOI resolver, journal website, or source article was consulted. Paragraph and table locations below use the extraction labels generated from the DOCX body (`P#`, `T#.R#`) and Excel sheet/cell coordinates; they are not printed page numbers.

### Inventory extracted

- **DOCX (6):** title page, blinded manuscript, cover letter, Additional files 2, 3, and 5.
- **XLSX (1):** `Additional_file_1_table_1_audited_v15.xlsx`; four visible sheets, no formulas, hidden rows, hidden columns, comments, charts, or hidden sheets.
- **PNG (4):** two PRISMA candidates, Figure 2, and Additional file 4.
- The manuscript’s embedded Figure 1 and Figure 2 are byte-identical to `Figure_1_PRISMA_2020_RealCorpus_N24_v15.png` and `Figure_2_Domains_and_AUC_RealCorpus_v15.png`; Additional file 4 is byte-identical to the N=24 PRISMA image.

## Executive result

### Passes

1. **Numeric citation integrity:** 107 bracketed citation groups containing 184 numeric citation mentions were found in the main manuscript. All 41 numbers occur in the reference list; no cited number is absent and no reference-list number is unused.
2. **Vancouver numbering order:** first appearance is exactly `1, 2, 3, ... 41`; no first-use regression, duplicate reference-list number, or numbering-order error was found.
3. **Study crosswalk:** all 24 primary-study rows and the one secondary meta-analysis row cross-match the main reference list exactly. The workbook’s 25 `Full_Citation_Vancouver` strings are identical to the corresponding manuscript entries.
4. **Workbook uniqueness:** primary-study `Study_ID`, `Ref_No`, DOI, and numeric PMID values are unique. The only nonnumeric PMID value is the explicit sentinel `NOT_AVAILABLE_IN_API` for Ahmed et al. [31].
5. **Internal summary arithmetic:** the supplied workbook reproduces the reported 44,008 participant total, 23 numeric sample sizes, median/range/IQR, 19-study AUC summary, 12-study sensitivity summary, 8-study specificity summary, Table 2 model-family summaries, the 21/24 LMIC flag count, the 13/24 external/field-validation count, and the 12/12 risk-of-bias split.
6. **Blinding:** the main manuscript and supplements contain no author name in visible body/header text; `docProps/core.xml` has blank creator and last-modified-by fields; no comments or tracked changes were detected. The title page and cover letter are intentionally unblinded and appropriately separate.

### Submission-blocking or high-priority issues

- An unlisted root image, `Figure_1_PRISMA_2020_Audited_N25.png`, depicts a different N=25 review and conflicts with every N=24 manuscript/supplement figure.
- `PRISMA-S` is repeatedly claimed but has no dedicated numbered reference in the 41-item reference list; the raw `prisma_s_search_log.json` named in Additional file 5 is also absent from the package.
- Additional file 2 is a blank 32-field form, whereas Additional file 1 contains a 26-column summary workbook; the completed 32-field study-level extraction is not supplied despite the manuscript’s data-availability wording.
- The workbook does not document which estimate is selected when a study reports several AUCs, sensitivities, specificities, time points, or validation partitions, although those selected values drive the unweighted synthesis.
- The Abstract’s statement that the 21 LMIC/low-resource studies include Saudi Arabia conflicts with the workbook’s explicit `LMIC=No` flag for Saudi Arabia [34].
- The package contains a hidden Word bibliography setting `StyleName="APA"` in every DOCX while the visible manuscript claims/uses Vancouver numbering.

## 1. Reference integrity ledger

**Legend:** `Main use` is the first main-manuscript occurrence; `Ref` is the extracted paragraph containing the reference-list entry; `Workbook` gives the exact study-linked record where applicable. “No workbook row” is expected for contextual, reporting-guideline, software, or policy references.

| Ref. | Main use / total numeric mentions | Main reference | Workbook crosswalk | Result |
|---:|---|---|---|---|
| 1 | P10 `[1,2]`; 3 | P65 | No workbook row expected | **OK** |
| 2 | P10 `[1,2]`; 1 | P66 | No workbook row expected | **OK** |
| 3 | P10 `[1,3]`; 2 | P67 | No workbook row expected | **OK** |
| 4 | P11 `[4–6]`; 1 | P68 | No workbook row expected | **OK** |
| 5 | P11 `[4–6]`; 3 | P69 | No workbook row expected | **OK** |
| 6 | P11 `[4–6]`; 1 | P70 | No workbook row expected | **OK** |
| 7 | P11 `[7,8]`; 2 | P71 | No workbook row expected | **OK** |
| 8 | P11 `[7,8]`; 2 | P72 | No workbook row expected | **OK** |
| 9 | P11 `[5,7,9]`; 1 | P73 | No workbook row expected | **OK** |
| 10 | P12 `[10,11]`; 9 | P74 | `Primary_24_Real_Studies!B24`, `Z24`; study ID 23 | **OK; exact citation match** |
| 11 | P12 `[10,11]`; 8 | P75 | `Primary_24_Real_Studies!B25`, `Z25`; study ID 24 | **OK; exact citation match** |
| 12 | P12 `[12]`; 6 | P76 | `Secondary_MetaAnalysis_Ref!A2:B2` | **OK; exact citation match** |
| 13 | P15 `[13]`; 2 | P77 | No workbook row expected | **OK** |
| 14 | P15 `[14]`; 2 | P78 | No workbook row expected | **OK** |
| 15 | P15 `[15]`; 2 | P79 | No workbook row expected | **OK** |
| 16 | P15 `[16]`; 2 | P80 | No workbook row expected | **OK** |
| 17 | P15 `[17]`; 3 | P81 | No workbook row expected | **OK** |
| 18 | P19 `[18–39]`; 5 | P82 | `Primary_24_Real_Studies!B2`, `Z2`; study ID 1 | **OK; exact citation match** |
| 19 | P19 `[18–39]`; 6 | P83 | `Primary_24_Real_Studies!B3`, `Z3`; study ID 2 | **OK; exact citation match** |
| 20 | P19 `[18–39]`; 8 | P84 | `Primary_24_Real_Studies!B4`, `Z4`; study ID 3 | **OK; exact citation match** |
| 21 | P19 `[18–39]`; 5 | P85 | `Primary_24_Real_Studies!B5`, `Z5`; study ID 4 | **OK; exact citation match** |
| 22 | P19 `[18–39]`; 5 | P86 | `Primary_24_Real_Studies!B6`, `Z6`; study ID 5 | **OK; exact citation match** |
| 23 | P19 `[18–39]`; 7 | P87 | `Primary_24_Real_Studies!B7`, `Z7`; study ID 6 | **OK; exact citation match** |
| 24 | P19 `[18–39]`; 4 | P88 | `Primary_24_Real_Studies!B8`, `Z8`; study ID 7 | **OK; exact citation match** |
| 25 | P19 `[18–39]`; 5 | P89 | `Primary_24_Real_Studies!B9`, `Z9`; study ID 8 | **OK; exact citation match** |
| 26 | P19 `[18–39]`; 7 | P90 | `Primary_24_Real_Studies!B10`, `Z10`; study ID 9 | **OK; exact citation match** |
| 27 | P19 `[18–39]`; 4 | P91 | `Primary_24_Real_Studies!B11`, `Z11`; study ID 10 | **OK; exact citation match** |
| 28 | P19 `[18–39]`; 6 | P92 | `Primary_24_Real_Studies!B12`, `Z12`; study ID 11 | **OK; exact citation match** |
| 29 | P19 `[18–39]`; 5 | P93 | `Primary_24_Real_Studies!B13`, `Z13`; study ID 12 | **OK; exact citation match** |
| 30 | P19 `[18–39]`; 7 | P94 | `Primary_24_Real_Studies!B14`, `Z14`; study ID 13 | **OK; exact citation match** |
| 31 | P19 `[18–39]`; 7 | P95 | `Primary_24_Real_Studies!B15`, `Z15`; study ID 14 | **OK; exact citation match; PMID sentinel in D15** |
| 32 | P19 `[18–39]`; 5 | P96 | `Primary_24_Real_Studies!B16`, `Z16`; study ID 15 | **OK; exact citation match** |
| 33 | P19 `[18–39]`; 5 | P97 | `Primary_24_Real_Studies!B17`, `Z17`; study ID 16 | **OK; exact citation match** |
| 34 | P19 `[18–39]`; 8 | P98 | `Primary_24_Real_Studies!B18`, `Z18`; study ID 17 | **OK; exact citation match** |
| 35 | P19 `[18–39]`; 6 | P99 | `Primary_24_Real_Studies!B19`, `Z19`; study ID 18 | **OK; exact citation match** |
| 36 | P19 `[18–39]`; 6 | P100 | `Primary_24_Real_Studies!B20`, `Z20`; study ID 19 | **OK; exact citation match** |
| 37 | P19 `[18–39]`; 9 | P101 | `Primary_24_Real_Studies!B21`, `Z21`; study ID 20 | **OK; exact citation match** |
| 38 | P19 `[18–39]`; 5 | P102 | `Primary_24_Real_Studies!B22`, `Z22`; study ID 21 | **OK; exact citation match** |
| 39 | P19 `[18–39]`; 6 | P103 | `Primary_24_Real_Studies!B23`, `Z23`; study ID 22 | **OK; exact citation match** |
| 40 | P19 `[13,40]`; 1 | P104 | No workbook row expected; software reference | **OK** |
| 41 | P46 `[1,3,41]` and `[41]`; 2 | P105 | No workbook row expected; policy reference | **OK; redundant first bracket noted below** |

### Crosswalk conclusions

- Main reference list: **41 entries, numbers 1–41 exactly once**.
- Main in-text citations: **all 41 numbers present**, no missing/unlisted number.
- First-use sequence: **1 through 41 without a single order violation**.
- Workbook primary rows: **24/24** mapped to references `[18–39]`, `[10]`, and `[11]`.
- Workbook secondary row: **[12]** mapped exactly.
- Full citation text: **25/25 workbook-linked entries exactly match** the manuscript reference text, including punctuation, DOI, and PMID text where present.
- Additional file 3 `Table C1`, rows `T1.R2–T1.R25`, contains exactly the same 24 study references: `[18–39]`, `[10]`, `[11]`; no missing or duplicate study citation.
- Title page, cover letter, Additional file 2, and Additional file 5 contain no separate numbered reference list. Additional file 3 is the only supplement with bracketed numeric citations. The XLSX uses `Ref_No` and full-citation cells rather than prose citations.

## 2. Findings requiring correction

### F01 — Remove the conflicting N=25 PRISMA asset

**Priority:** P0 / submission blocking  
**Trace:** root file `Figure_1_PRISMA_2020_Audited_N25.png`; compare with `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P19, P24, P27 and `Additional_files/Additional_file_4_PRISMA_2020_flow_diagram_v15.png`.

The root N=25 image reports a different review: databases `n = 1,200`, registers `n = 1`, duplicates `n = 150`, screened `n = 1,050`, and **25 included studies**. The manuscript and the actual Additional file 4 report the N=24 real-corpus review with 7,227 fetched records, 858 duplicates, and 24 primary studies. The N=25 file is not listed in the manuscript’s Additional file list (P59–P63).

**Exact fix:** delete `Figure_1_PRISMA_2020_Audited_N25.png` from the submission package, or replace its contents with the N=24 image and use one consistent filename. Do not submit both.

### F02 — PRISMA-S is claimed without a corresponding reference; raw search log is absent

**Priority:** P0  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P15, P18–P19, P63; `EPAG_03_Cover_Letter_v15.docx`, P7; `Additional_file_5_PRISMA_Checklists_Search_and_Amendments_v15.docx`, P4–P5 and `T2`; reference list P65–P105.

The package says the review follows PRISMA-S and labels Table S2 a PRISMA-S search log, but the 41-item reference list contains PRISMA 2020 [13] and PRISMA2020 software [40], not a PRISMA-S source. Additional file 5 says the counts are from `prisma_s_search_log.json`, but no JSON file is in the exact package inventory.

**Exact wording fix if no verified PRISMA-S reference is added:**

> “Reporting follows PRISMA 2020 [13], and the search strategy is documented in a PRISMA-S-compatible format in Additional file 5.”

If the authors intend to retain “following PRISMA-S guidelines,” add the verified PRISMA-S reference to the manuscript and renumber every subsequent reference and citation. Do not invent the missing bibliographic entry. Include `prisma_s_search_log.json` in the package and add it to the Additional file list, or change the Table S2 caption to:

> “Table S2. Live API search execution log transcribed from the documented search record.”

### F03 — Search date, date-filter endpoint, and hit/fetched labels need reconciliation

**Priority:** P0  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P5 and P19; embedded Figure 1 and `Additional_file_4_PRISMA_2020_flow_diagram_v15.png`; `Additional_file_5_PRISMA_Checklists_Search_and_Amendments_v15.docx`, `T2.R2–T2.R5`.

The search was executed on **4 December 2026**, but the query filters run through **31 December 2026**. This does not prove that the counts are wrong, but it makes “January 2015–December 2026” ambiguous: the package does not establish whether future-dated records were available at execution time. In addition, Table S2 labels values as “Total Hits / Fetched,” whereas Figure 1 displays the reverse order:

- Table S2: PubMed `1,139 hits / 1,136 fetched`; Europe PMC `419 hits / 420 fetched`; OpenAlex `5,671 / 5,671`.
- Figure 1: PubMed `1,136 / 1,139 hits`; Europe PMC `420 / 419 hits`; OpenAlex `5,671 / 5,671`.

Europe PMC is especially unclear because the displayed fetched count is one greater than the displayed hit count. The absent raw JSON prevents reconciliation from package evidence alone.

**Exact wording fix for the manuscript:**

> “Live programmatic searches were executed on 4 December 2026 (14:53–15:00 UTC). The APIs used publication-date filters from 1 January 2015 through 31 December 2026; the retrieved set therefore represents records available in the APIs at the execution time.”

**Exact Figure 1 formatting fix after checking the raw log:** use one order everywhere:

> “PubMed: [verified hits] hits; [verified fetched] records fetched. Europe PMC: [verified hits] hits; [verified fetched] records fetched. OpenAlex: [verified hits] hits; [verified fetched] records fetched.”

Add “search executed 4 December 2026” to the figure or caption.

### F04 — Saudi Arabia is inconsistent with the workbook’s LMIC classification

**Priority:** P0  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P6 (Abstract Results) and P24 (Section 3.1); `Additional_file_1_table_1_audited_v15.xlsx`, `Primary_24_Real_Studies!B18`, `H18`, `I18` for [34], `B21`, `H21`, `I21` for [37], and `B12`, `H12`, `I12` for [28].

The Abstract says:

> “21 (87.5%) evaluated LMIC/low-resource cohorts—including Jordan and Saudi Arabia—”

However, the workbook explicitly records Alghofaili et al. [34], Saudi Arabia, as `LMIC = No` (`I18=No`). Jordan [37] is `Yes`; South Korea [28] is `No`. The 21/24 numerator itself is correct, but the country example is not consistent with the supplied classification.

**Exact corrected Abstract wording:**

> “Across 24 primary studies (2023–2026), 21 (87.5%) were classified in Additional file 1 as involving LMIC/low-resource cohorts; 13 (54.2%) included external or prospective field validation.”

**Exact corrected Section 3.1 wording:**

> “The workbook classified 21 of 24 studies (87.5%) as involving LMIC or resource-limited cohorts; Jordan [37] was included in this group, whereas Saudi Arabia [34] and South Korea [28] were classified as No in the LMIC field.”

If Saudi Arabia is intentionally to be treated as low-resource despite the workbook flag, change the workbook classification and recalculate/document the rule before retaining the original sentence.

### F05 — The claimed 32-field extraction is not supplied as completed data

**Priority:** P0  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P21 and P54; `Additional_files/Additional_file_2_Appendix_B_Data_Extraction_Form_v15.docx`, `T1.R1–T1.R33`; `Additional_files/Additional_file_1_table_1_audited_v15.xlsx`, `Primary_24_Real_Studies!A1:Z25`.

The manuscript says every study was extracted using a standardized 32-field template and that all supporting data are included. Additional file 2 contains only field names and operational definitions; it has no study records. The workbook has 26 columns and omits, as completed per-study fields, items such as `Identity_Verified`, `Access_Date`, `Sample_Partitioning`, `Unit_of_Analysis`, `Patient_Level_Split`, `Metric_Partition`, `Contingency_Counts`, confidence intervals, comparator performance, usability, missing-data handling, and eligibility-decision audit.

**Preferred fix:** add a completed 32-field study-level sheet to Additional file 1, with one row per included study and explicit `NR` values where appropriate.

**If the workbook is intentionally only a summary, exact corrected P21 wording:**

> “A 32-field extraction form was defined in Additional file 2. The present package supplies a 26-column study-summary workbook in Additional file 1 and a complete risk-of-bias table in Additional file 3; the blank form is not a completed study-level extraction dataset.”

The P54 data-availability statement must be revised accordingly:

> “The numerical synthesis data and risk-of-bias assessments are provided in Additional files 1 and 3. Additional file 2 is the blank 32-field extraction template.”

### F06 — Metric-selection rules are not auditable for multi-estimate studies

**Priority:** P0  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P31–P36, Table 2 (`P35`, `T2.R1–T2.R7`); `Additional_file_1_table_1_audited_v15.xlsx`, `Primary_24_Real_Studies` columns `R:W`; `Additional_file_2_Appendix_B_Data_Extraction_Form_v15.docx`, fields 21, 23–27.

The workbook’s selected AUC/sensitivity/specificity cells drive the reported means, but the package does not state how one value was selected when the verified summary contains several values. Examples include:

- [20] `T4=0.985` while `W4` reports SUNDROP `0.985` and AECS `0.982`.
- [29] `T13=0.837` while `W13` reports Day 1 `0.810`, Day 3 `0.837`, and Day 7 `0.813`.
- [34] `T18=0.992` while `W18` reports binary AUC `0.992` and multiclass AUC `0.983`.
- [35] `T19=0.92` while `W19` reports internal AUROC `0.94` and temporal external AUROC `0.92`.
- [18], [23], [24], [30], [36], and [37] also report multiple tasks, partitions, or endpoints in column W.

Additional file 2 defines `Metric_Partition` and `AUC_95CI`, but the supplied workbook does not provide completed fields for them.

**Exact fix:** add the selected metric, partition, endpoint, and selection rule to the completed extraction sheet, then state:

> “For the descriptive synthesis, one prespecified study-level estimate was selected per study; the endpoint, validation partition, and selection rule are documented in Additional file 1.”

Do not state a specific selection rule until the actual rule used for every row has been documented.

### F07 — Package-level traceability does not support several precise claims

#### F07a — Antibiotic-exposure reduction

**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P42, Section 4.1, sentence on Kainth et al. [19]; `Additional_file_1_table_1_audited_v15.xlsx`, row 3 (`B3`, `W3`).

The manuscript says Kainth et al. “demonstrat[ed] potential to reduce unnecessary antibiotic exposure by 19.1%,” but neither the workbook’s verified-performance summary nor the Table 1 row records 19.1%.

**Exact correction unless the number is added to a verified extraction field:**

> “Kainth et al. [19] achieved high external sensitivity (92.3%) at the cost of low specificity (37.2%).”

#### F07b — Causal explanation for acoustic specificity

**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P44, Section 4.2; `Additional_file_1_table_1_audited_v15.xlsx`, rows 15 and 25, columns `U`, `V`, `W`.

The manuscript attributes the 60.7%–66.7% specificity to “ambient ward noise and uninterpretable recordings,” but those causes are not recorded in the supplied extraction workbook or risk-of-bias table.

**Exact correction:**

> “Both studies reported moderate field specificity (60.7%–66.7%).”

Add the causal explanation only after documenting it in the extraction record.

#### F07c — Recalibration wording

**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P42; `Additional_file_3_Appendix_C_Risk_of_Bias_v15.docx`, `T1.R2`, justification for [18].

The supplement documents “recalibration analysis”; P42 says the model “required local logistic recalibration,” which is stronger.

**Exact correction:**

> “Zambeli-Ljepović et al. [18] reported an overall AUC of 0.84, with an AUC of 0.64 in neonates; the appraisal record documents recalibration analysis.”

### F08 — Secondary meta-analysis age details are not in Additional file 1

**Priority:** P1  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P29; `Additional_file_1_table_1_audited_v15.xlsx`, `Secondary_MetaAnalysis_Ref!A1:F2`.

P29 says “Full DOI/PMID and age details” are in Additional file 1. The secondary sheet has citation, study type, scope, pooled findings, and role, but no age column; the citation contains a DOI but no PMID.

**Exact corrected wording:**

> “The full citation, scope, pooled findings, and role of Shaban et al. [12] are provided in Additional file 1.”

Alternatively, add the age details and PMID field to the secondary sheet.

### F09 — Standardize “children” to “pediatric participants”

**Priority:** P1  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, Abstract Methods P5, Introduction P12, Figure 1 caption P27, Section 3.1 P24; `EPAG_03_Cover_Letter_v15.docx`, P7; Figure 1 PNG text.

The package alternates among “44,008 children,” “44,008 children and neonates,” and “44,008 pediatric participants,” although the workbook includes neonatal studies and the reported total is the sum of 23 numeric `N_Total` cells.

**Exact global replacement where the total is reported:**

> “44,008 pediatric participants”

Retain “children and neonates” only when the sentence specifically needs that population distinction.

### F10 — Scope in the title should acknowledge prognostic models

**Priority:** P1 / editorial decision  
**Trace:** title in `EPAG_01_Title_Page_v15.docx`, P2; `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P1 and P4/P17; `EPAG_03_Cover_Letter_v15.docx`, P4 and P6; `Additional_file_1_table_1_audited_v15.xlsx`, `Primary_24_Real_Studies!M2:M25`.

The title says “Pediatric Diagnostics,” while the objective and corpus include seven prognostic/risk-stratification studies and additional mixed diagnostic/prognostic studies. The Methods taxonomy discloses this, but the title does not.

**More scope-accurate title option to use consistently in title page, manuscript, and cover letter:**

> “Artificial Intelligence-Assisted Diagnostic and Prognostic Decision Support in Pediatrics: A PRISMA-Guided Targeted Systematic Review with Implications for Low-Resource Settings Such as Iraq”

If the title is retained, add a clear sentence in the Abstract Objective explaining why prognostic risk-stratification studies are included in a diagnostic review.

### F11 — Cover-letter prose is grammatically incomplete and overstates identifier coverage

**Priority:** P1  
**Trace:** `EPAG_03_Cover_Letter_v15.docx`, P7.

The sentence begins “Reported following PRISMA 2020 and PRISMA-S guidelines...” and has a dangling modifier. It also says the 41 references have “DOIs/PMIDs,” while references [1]–[3], [5], [14], and [41] display neither identifier; [31] has a DOI but the workbook records `NOT_AVAILABLE_IN_API` for PMID. References [10] and [11] have numeric PMIDs in workbook cells D24/D25, but those PMIDs are not in the full citation strings.

**Exact replacement:**

> “This review was reported in accordance with PRISMA 2020; the search strategy is documented in a PRISMA-S-compatible format. Design-matched QUADAS-2 and PROBAST+AI methods were used, with STARD-AI (2025) and TRIPOD+AI (2024) consulted for AI-specific reporting. The review synthesizes 24 peer-reviewed primary pediatric AI studies involving 44,008 pediatric participants, including 87.5% classified as LMIC/low-resource cohorts and 54.2% with external or prospective field validation, plus one separately contextualized secondary meta-analysis. The manuscript contains 41 numerically ordered Vancouver references, with DOI and PMID identifiers provided where available.”

If “following PRISMA-S” is retained, resolve F02 first.

### F12 — Vancouver content is numerically correct, but bibliographic completeness needs a source-level check

**Priority:** P1  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, reference entries P73–P105; `Additional_file_1_table_1_audited_v15.xlsx`, `Z2:Z25` and `D2:D25`.

The list is sequential and consistently punctuated, and all workbook-linked strings match exactly. However, the package presents [9] and most online-year references [18]–[39] without volume, issue, page range, or article/e-locator. This may be legitimate for online-ahead-of-print records, but the package does not state that status. References [1]–[3], [5], [14], and [41] have no DOI/PMID shown, which may be appropriate for reports or a guideline; this cannot be independently resolved from package evidence.

**Exact formatting action:** verify each affected reference against the supplied record before submission and add the publisher’s volume/article number or `[Epub ahead of print]` designation where applicable. Do not invent missing fields. Standardize identifier syntax to the journal’s Vancouver house style, for example:

> `doi:10.xxxx/xxxxx; PMID: xxxxxxxx`

If PMIDs are required in the visible reference list, append `PMID: 40264026` to [10] and `PMID: 40569262` to [11], and update the identical `Full_Citation_Vancouver` cells; otherwise retain the current text but keep the cover-letter wording “where available.”

### F13 — Hidden Word bibliography setting says APA

**Priority:** P1  
**Trace:** every DOCX, `customXml/item1.xml`, which contains `SelectedStyle="/APA.XSL" StyleName="APA"`; especially `EPAG_02_Main_Manuscript_Blinded_v15.docx`.

The visible reference list is numeric, but the hidden bibliography metadata says APA. This is not a visible citation-number error, but it contradicts the claimed Vancouver format and can be exposed by submission systems or later editing.

**Exact fix:** remove the empty Word bibliography custom XML from all six DOCX files, or set the bibliography style to the journal’s confirmed Vancouver style if Word bibliography fields are actually used. Do not leave `StyleName="APA"` in the submission files.

### F14 — Blinded manuscript contains editorial blinding placeholders in declarations

**Priority:** P1  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P55 and P57.

The manuscript visibly says `None declared [author details blinded for peer review]` and `by the author [author details blinded for peer review]`. The main file is otherwise successfully blinded, and the title page/cover appropriately carry identity.

**Exact publication-text fix:**

> “Competing interests: None declared.”

> “Authors’ contributions: The author conceived, designed, conducted, extracted, appraised, and drafted the review.”

Keep the blinding status in the submission metadata or cover process, not in the final article text, unless the journal explicitly requires a placeholder.

### F15 — Heading and caption semantics are not encoded

**Priority:** P1 / technical formatting  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, all body headings P9, P13–P20, P22–P23, P30, P37, P40–P41, P43, P45, P47, P49, P51, P58, P64; captions P27–P28, P34–P35, P39; analogous headings in `Additional_file_2_Appendix_B_Data_Extraction_Form_v15.docx`, `Additional_file_3_Appendix_C_Risk_of_Bias_v15.docx`, and `Additional_file_5_PRISMA_Checklists_Search_and_Amendments_v15.docx`.

All inspected body paragraphs use the Word `Normal` style; hierarchy is supplied only by direct bold/font-size formatting. Captions also use `Normal`. This is visually readable but weak for navigation, accessibility, and journal XML conversion.

**Exact formatting fix:**

- Apply **Heading 1** to `1. Introduction`, `2. Methods`, `3. Results`, `4. Discussion`, `5. Conclusion`, `Declarations`, `Additional files`, and `References`.
- Apply **Heading 2** to `2.1–2.4`, `3.1–3.3`, and `4.1–4.4`.
- Apply **Caption** to Figure 1, Figure 2, Table 1, Table 2, and Table 3 captions and to Tables B1, C1, and S1–S4.
- Preserve the visible numbering and text. The table header rows already carry repeat-header markup, which is a positive.

The embedded manuscript figures have `wp:docPr` names `Picture 1` and `Picture 2` but no `descr`/alt text.

**Exact suggested alt text:**

- Figure 1: “Two-arm PRISMA 2020 flow diagram: 7,227 API records, 858 duplicates removed, 6,369 screened, 897 eligible, 35 prioritized, 22 included from the live-API arm plus two targeted primary studies; one secondary meta-analysis separated; 24 primary studies total.”
- Figure 2: “Two-panel bar chart showing eight clinical-domain counts among 24 studies and mean AUC for five AI model families across 19 AUC-reporting studies.”

### F16 — Abbreviations are not defined at first use in the manuscript

**Priority:** P1  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P1–P21 and Table 1 `T1.R1–T1.R25`; `Additional_file_1_table_1_audited_v15.xlsx`, `Legend!A1:B22`; `Additional_file_3_Appendix_C_Risk_of_Bias_v15.docx`, P2 and `T1.R1–T1.R25`.

AI-DSS, LMIC, and CNN are defined in the main text, and ROP/ALL are expanded in Section 3.1. The following are first used without a local full definition, or are defined only in the separate Excel legend: PRISMA, API, PROSPERO, AUC/AUROC, SD, IQR, PICOS, PPV, NPV, PRISMA-S, QUADAS-2, PROBAST+AI, STARD-AI, TRIPOD+AI, WHO, DTA, ML, DL, RF, LR, SVM, LASSO, AUPRC, NICU/PICU, MAP, SpO2, FiO2, BPD, SHAP, CV, dPCR, CI, LLM, EHR, SMOTE, MPP, RSV, PACS, ASA, and table abbreviations `Ext`, `Sens`, `Spec`, `Acc`, and `Prec`.

**Exact first-use edits:**

- P5: `the Preferred Reporting Items for Systematic Reviews and Meta-Analyses (PRISMA) 2020 statement`; `application programming interface (API) searches`; `International Prospective Register of Systematic Reviews (PROSPERO)`.
- P6: `area under the receiver operating characteristic curve (AUC/AUROC)` and `mean ± standard deviation (SD)`.
- P17: `Population, intervention/index test, comparator/reference standard, outcomes, and study design (PICOS)` and `positive predictive value (PPV), negative predictive value (NPV)`.
- P21: `interquartile range (IQR)` and `not reported (NR)`.
- P15: expand `Quality Assessment of Diagnostic Accuracy Studies, version 2 (QUADAS-2)` and `Prediction model Risk Of Bias Assessment Tool for AI (PROBAST+AI)`; spell out the reporting-guideline names on first use.
- P46 or earlier: `World Health Organization (WHO)`.

Add this Table 1 note:

> “Abbreviations: Acc, accuracy; AUC/AUROC, area under the receiver operating characteristic curve; CI, confidence interval; Ext, external validation; IQR, interquartile range; ML, machine learning; NR, not reported; NPV, negative predictive value; PPV, positive predictive value; Prec, precision; Sens, sensitivity; Spec, specificity; SD, standard deviation.”

Add a local abbreviation note to Additional file 3 because its table is standalone; do not rely only on the workbook Legend.

**Exact suggested Additional file 3 note:**

> “Abbreviations: D1–D4, domains 1–4; EOS/LOS, early-/late-onset sepsis; LMIC, low- and middle-income country; LLM, large language model; ROP, retinopathy of prematurity; SHAP, SHapley Additive exPlanations.”

### F17 — Table wording, spacing, and captions need standardization

**Priority:** P1  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, Table 1 `P28/T1.R1–T1.R25`, Table 2 `P35/T2.R1–T2.R7`, Table 3 `P39/T3.R1–T3.R4`; `Additional_file_3_Appendix_C_Risk_of_Bias_v15.docx`, `T1.R1–T1.R25`.

Specific fixes:

- Standardize `N=1,670` to `N = 1,670` throughout Table 1.
- Replace the undefined header `Setting, Sample & Ext. Val.` with `Setting, sample size, and external validation`.
- Replace `Ext: Yes/No` with `External validation: yes/no`, or define `Ext` in a table note.
- Replace `eval time −62.1%` in Table 1 `T1.R18` with `evaluation time reduced by 62.1%`.
- Replace `lower Spec` in `T1.R22` with `specificity lower than the comparator; numerical value not reported`.
- Standardize `Sens`, `Spec`, `Acc`, and `Prec` or spell them out in all captions/notes.
- Define `RF`, `LR`, `SVM`, `LASSO`, `AUPRC`, `BPD`, `CV`, `dPCR`, `CI`, `EHR`, `SMOTE`, and `LLM` in a Table 2/Table 1 note.
- Replace `D1: Selection / Partic.` in Additional file 3 with `D1: participant selection`; define all D1–D4 domains in the caption or note.
- Add `EOS/LOS` expansions to Additional file 3 row `T1.R5`.

### F18 — PRISMA checklist claims two statements that are absent from the manuscript

**Priority:** P1  
**Trace:** `Additional_file_5_PRISMA_Checklists_Search_and_Amendments_v15.docx`, Table S3 `T3.R15` (reporting bias) and `T3.R16` (certainty assessment), which point to Section 2.4 and Section 4.4; `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P21 and P48.

The checklist says a formal funnel-plot assessment and formal GRADE assessment were not performed and were “noted.” No such statement appears in the cited manuscript paragraphs.

**Exact sentence to add at the end of Methods P21 or Limitations P48:**

> “Because of substantial clinical and methodological heterogeneity and the absence of a pooled meta-analysis, we did not perform formal assessments of reporting bias, including funnel-plot analysis, or certainty of evidence, such as GRADE.”

Then the Table S3 locations will be accurate.

### F19 — Tone is occasionally promotional or over-certain

**Priority:** P2  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, Abstract Results/Conclusion P6–P7, P42, P48; `Additional_file_5_PRISMA_Checklists_Search_and_Amendments_v15.docx`, `T1.R4`.

Examples include “Real-world pediatric AI achieves strong discrimination,” “These empirical findings prove,” “100% live-API-verified,” and “zero-hallucination evidence synthesis.” The synthesis is unweighted and targeted, so absolute language should be qualified.

**Exact replacements:**

- P7: `“In this targeted corpus, reported discrimination was generally high, but field specificity was often moderate and primary Iraqi trials were absent.”`
- P42: `“These findings indicate that deployment of an externally validated model without local threshold tuning and prospective safety evaluation may be unsafe.”`
- Additional file 5 `T1.R4`: replace `“Ensure 100% primary-source authenticity, PRISMA-S reproducibility, and zero-hallucination evidence synthesis”` with `“Improve primary-source traceability and PRISMA-S reproducibility.”`
- After first definition, replace repeated self-certifying uses of `verified primary studies` in P12, P19, P21, P24, P25, P38, P48, P50, and captions with `included studies` or `study-level records` where no separate verification procedure is being described.

### F20 — Duplicate/relevant citation in Section 4.3

**Priority:** P2  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, P46.

P46 cites `[1,3,41]` for “Iraqi Ministry of Health pediatric hospitals and academic centers,” then cites `[41]` again for WHO AI ethics guidance in the roadmap. Reference [41] is not needed for the Ministry-of-Health context and is repeated in the same paragraph.

**Exact fix:**

> `For Iraqi Ministry of Health pediatric hospitals and academic centers [1,3], ... governance aligned with WHO AI ethics guidance [41] ...`

### F21 — Abstract and Methods registration wording is inconsistent

**Priority:** P2  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, Abstract Methods P5 versus Methods P15; `EPAG_01_Title_Page_v15.docx`, P5.

The title page says the protocol was amended in July and December 2026; P15 says July and December; P5 says only December.

**Exact Abstract correction:**

> `registered in PROSPERO (CRD42024615332; registered 29 November 2024 and amended in July and December 2026)`

Use “and,” not `&`, in the title-page prose: `amended in July and December 2026`.

### F22 — Additional file 2 opening is a sentence fragment

**Priority:** P2  
**Trace:** `Additional_file_2_Appendix_B_Data_Extraction_Form_v15.docx`, P2.

Current text:

> “Aligned with Section 2.4, PRISMA 2020, STARD-AI (2025), TRIPOD+AI (2024), and PROBAST+AI (2025).”

**Exact correction:**

> “This form is aligned with Section 2.4 and with PRISMA 2020, STARD-AI (2025), TRIPOD+AI (2024), and PROBAST+AI (2025).”

### F23 — “Targeted 2025” versus “targeted 2025–2026” needs one defined meaning

**Priority:** P2  
**Trace:** `EPAG_02_Main_Manuscript_Blinded_v15.docx`, Abstract Methods P5, Introduction P12, Methods P19, Figure 1 caption P27; embedded Figure 1 and `Additional_file_4_PRISMA_2020_flow_diagram_v15.png`; `Additional_file_5_PRISMA_Checklists_Search_and_Amendments_v15.docx`, `T1.R4` and `T2.R5`.

The package alternates between “targeted 2025 verification” for the two added primary studies [10] and [11] and “targeted 2025–2026 verification,” whose targeted arm also contains the 2026 secondary meta-analysis [12]. This is explainable, but the distinction is not stated consistently.

**Exact harmonized wording:**

> “Targeted verification added two 2025 primary studies [10,11]; one 2026 secondary meta-analysis [12] was retained for contextual comparison only.”

Use this sentence in P12 and P27; retain “targeted 2025–2026 verification” only when the secondary 2026 record is explicitly included in the scope.

## 3. Cross-file comparison of title, cover, manuscript, and supplements

### Consistent elements

- The title text is identical in the title page, main manuscript, and cover-letter subject/body.
- PROSPERO number `CRD42024615332` is consistent across all files.
- The title page and cover carry the author identity; the main manuscript and supplements do not.
- The manuscript’s Additional file names match the actual five files in `Additional_files`.
- Main Table 1 and Additional file 3 use the same 24 study IDs and reference mapping as the workbook.

### Items requiring harmonization

1. `44,008 children` versus `44,008 children and neonates` versus `44,008 pediatric participants`: use the latter.
2. `amended December 2026` versus `amended July and December 2026`: use the latter.
3. Cover wording “41 ... references with DOIs/PMIDs” is broader than the actual reference list and workbook identifier fields; use “identifiers provided where available.”
4. “PRISMA-S guidelines” appears in the cover and supplements without a PRISMA-S reference; resolve F02.
5. The manuscript calls Additional file 2 a data-extraction form, but it is a blank template; resolve F05.
6. The package contains the correct N=24 figure and an unlisted N=25 figure; resolve F01.
7. “Targeted 2025 verification” and “targeted 2025–2026 verification” need the primary-versus-secondary distinction in F23.

## 4. Copy-edit priorities

### Before submission (P0)

1. Remove the N=25 PRISMA image.
2. Reconcile the raw search log, Europe PMC hit/fetched counts, and the date-filter wording.
3. Resolve the absent PRISMA-S reference and include or stop naming the raw JSON log.
4. Correct the Saudi Arabia/LMIC wording.
5. Supply the completed 32-field extraction or revise the data-availability and Methods claims.
6. Document metric-partition/estimate-selection rules before relying on the unweighted synthesis.
7. Remove or document the 19.1% antibiotic-exposure and acoustic-cause claims.

### Before journal upload (P1)

1. Correct the cover-letter grammar and identifier claim.
2. Remove the hidden APA bibliography setting or set a confirmed Vancouver style.
3. Normalize participant terminology and PROSPERO amendment wording.
4. Add missing abbreviation definitions and table notes.
5. Add the missing reporting-bias/certainty sentence or correct Table S3.
6. Verify online-first references [9] and [18]–[39] for volume/e-locator status and standardize DOI/PMID presentation.
7. Apply semantic heading/caption styles and figure alt text.

### Stylistic refinement (P2)

1. Replace “prove,” “zero-hallucination,” and repeated “100% verified” language with qualified, auditable wording.
2. Remove the redundant [41] from the Ministry-of-Health citation.
3. Reduce repetition of “verified” after its first methodological definition.
4. Standardize targeted-verification wording, risk-stratification hyphenation, AUC/AUROC terminology, and table spacing.

## Final Agent 5 determination

The package **passes the requested 100% numeric citation-number cross-verification**: every main-manuscript citation number maps to exactly one reference-list entry; all 41 references are cited in order; all 24 primary-study records plus the secondary meta-analysis match the extraction workbook’s full citation strings; and Additional file 3’s 24 references map correctly.

It is **not submission-ready without correction** because of the conflicting N=25 image, unsupported/unclear PRISMA-S provenance, incomplete 32-field extraction evidence, undocumented multi-metric selection, the Saudi Arabia classification mismatch, and the hidden APA bibliography metadata. No external bibliographic validity judgment is made here because the audit was deliberately limited to exact package evidence.
