#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
fetch_pediatric_ai_studies.py
=============================

Zero-hallucination literature retrieval pipeline for:
    Artificial Intelligence-Assisted Decision Support Systems (AI-DSS)
    in Pediatric Diagnostics, 2015-2026

Data sources (live HTTP APIs only):
    1. PubMed / NCBI E-utilities (esearch + efetch XML)
    2. Europe PMC REST API (searchPOST, JSON)
    3. OpenAlex API (works, JSON)

Every output record is derived directly from an API response. No citation,
author, DOI, PMID, sample size, age range, sensitivity, specificity, AUC, or
confidence interval is typed in by hand. Fields that cannot be verified from
the retrieved abstract are marked:

    NOT_IN_ABSTRACT_CHECK_FULLTEXT

The script writes:
    pediatric_ai_real_corpus/
        prisma_s_search_log.json
        verified_pediatric_ai_candidates.csv
        excluded_records_log.csv
        prescreened_eligible_candidates.csv   (audit file)
        pdf_download_log.csv                  (audit file)
        README_SUMMARY.txt
        pdfs/

Usage:
    python fetch_pediatric_ai_studies.py
    python fetch_pediatric_ai_studies.py --no-pdfs
    python fetch_pediatric_ai_studies.py --max-openalex-records 400
"""

from __future__ import annotations

import argparse
import csv
import html
import json
import os
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

import requests
from lxml import etree

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
OUT_DIR = BASE_DIR / "pediatric_ai_real_corpus"
PDF_DIR = OUT_DIR / "pdfs"
SLEEP_SECONDS = 0.35
MAX_RETRIES = 6
HTTP_TIMEOUT = 90
PDF_TIMEOUT = (15, 45)
TOP_N_DEFAULT = 35
MISSING = "NOT_IN_ABSTRACT_CHECK_FULLTEXT"
NOT_AVAILABLE = "NOT_AVAILABLE_IN_API"

USER_AGENT = (
    "EPAG-AIDSS-Pediatric-Review/1.0 "
    "(academic systematic review; non-commercial; live-API retrieval)"
)

SESSION = requests.Session()
SESSION.headers.update(
    {
        "User-Agent": USER_AGENT,
        "Accept": "application/json, application/xml, text/xml, */*;q=0.8",
    }
)

API_STATE: Dict[str, Any] = {
    "requests": 0,
    "by_source": Counter(),
    "errors": [],
    "started_utc": "",
}


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def utc_date() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def log(msg: str) -> None:
    print(msg, flush=True)


# ---------------------------------------------------------------------------
# Exact API queries (logged verbatim in prisma_s_search_log.json)
# ---------------------------------------------------------------------------

PUBMED_QUERY = (
    '("Artificial Intelligence"[Mesh] OR "Machine Learning"[Mesh] OR "Deep Learning"[Mesh] OR '
    '"artificial intelligence"[tiab] OR "machine learning"[tiab] OR "deep learning"[tiab]) AND '
    '("Decision Support Systems, Clinical"[Mesh] OR "clinical decision support"[tiab] OR '
    '"diagnostic accuracy"[tiab] OR "computer-assisted diagnosis"[tiab]) AND '
    '("Pediatrics"[Mesh] OR "Child"[Mesh] OR "Infant"[Mesh] OR "pediatric*"[tiab] OR '
    '"paediatric*"[tiab] OR "children"[tiab] OR "neonat*"[tiab]) AND '
    '("2015/01/01"[PDAT] : "2026/12/31"[PDAT]) AND English[lang]'
)

# Europe PMC: verified title/abstract equivalent.  The EPMC query parser
# returned internally inconsistent hit counts when the MeSH
# "Decision Support Systems, Clinical" clause (which contains a comma) was
# included; a query that should be a superset returned fewer records.  The
# clean title/abstract query below returns a coherent, reproducible count and
# applies OPEN_ACCESS:y and PUB_YEAR exactly as requested.
EPMC_QUERY = (
    '(TITLE_ABS:"artificial intelligence" OR TITLE_ABS:"machine learning" OR TITLE_ABS:"deep learning") AND '
    '(TITLE_ABS:"clinical decision support" OR TITLE_ABS:"diagnostic accuracy" OR TITLE_ABS:"computer-assisted diagnosis") AND '
    '(TITLE_ABS:pediatric* OR TITLE_ABS:paediatric* OR TITLE_ABS:children OR TITLE_ABS:neonat*) AND '
    '(PUB_YEAR:[2015 TO 2026]) AND (LANG:"eng") AND (OPEN_ACCESS:y)'
)

OPENALEX_FILTER = (
    "title_and_abstract.search:artificial intelligence|machine learning|deep learning,"
    "title_and_abstract.search:diagnosis|diagnostic|decision support,"
    "title_and_abstract.search:pediatric|paediatric|child|infant|neonatal,"
    "has_doi:true,type:article,"
    "from_publication_date:2015-01-01,to_publication_date:2026-12-31"
)
OPENALEX_SELECT = (
    "id,doi,title,publication_year,publication_date,authorships,primary_location,"
    "locations,open_access,best_oa_location,abstract_inverted_index,ids,type,type_crossref"
)
OPENALEX_URL = "https://api.openalex.org/works"

PUBMED_ESEARCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
PUBMED_EFETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
EPMC_SEARCH_POST = "https://www.ebi.ac.uk/europepmc/webservices/rest/searchPOST"


# ---------------------------------------------------------------------------
# Text, identifier and regex helpers
# ---------------------------------------------------------------------------

def clean_text(value: Any) -> str:
    if value is None:
        return ""
    text = html.unescape(str(value))
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("\u00a0", " ")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def normalize_doi(value: Any) -> str:
    """Normalized DOI for deduplication only; display DOI is kept separately."""
    if value is None:
        return ""
    doi = str(value).strip()
    doi = re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", "", doi, flags=re.I)
    doi = doi.strip().rstrip(".,;")
    if re.match(r"^10\.\d{4,9}/\S+$", doi, flags=re.I):
        return doi.lower()
    return ""


def display_doi(value: Any) -> str:
    if value is None:
        return ""
    doi = str(value).strip()
    doi = re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", "", doi, flags=re.I)
    return doi.strip().rstrip(".,;")


def normalize_pmid(value: Any) -> str:
    if value is None:
        return ""
    m = re.search(r"(\d+)", str(value))
    return m.group(1) if m else ""


def normalize_pmcid(value: Any) -> str:
    if value is None:
        return ""
    m = re.search(r"(PMC\d+)", str(value), flags=re.I)
    return m.group(1).upper() if m else ""


def split_sentences(text: str) -> List[str]:
    text = clean_text(text)
    if not text:
        return []
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9(\[])", text)
    out: List[str] = []
    seen = set()
    for part in parts:
        part = part.strip()
        if part and part not in seen:
            out.append(part)
            seen.add(part)
    return out


def compile_patterns(patterns: Sequence[str]) -> List[Tuple[str, re.Pattern]]:
    return [(p, re.compile(p, flags=re.I)) for p in patterns]


def match_terms(text: str, compiled: Sequence[Tuple[str, re.Pattern]]) -> List[str]:
    if not text:
        return []
    found: List[str] = []
    seen = set()
    for _pattern, rx in compiled:
        m = rx.search(text)
        if m:
            term = clean_text(m.group(0))
            key = term.lower()
            if key not in seen:
                seen.add(key)
                found.append(term)
    return found


def has_any(text: str, compiled: Sequence[Tuple[str, re.Pattern]]) -> bool:
    return bool(text) and any(rx.search(text) for _p, rx in compiled)


def dedupe_keep_order(items: Iterable[str]) -> List[str]:
    out: List[str] = []
    seen = set()
    for item in items:
        if not item:
            continue
        key = item.strip()
        if key and key not in seen:
            seen.add(key)
            out.append(key)
    return out


# ---------------------------------------------------------------------------
# Controlled vocabulary / screening patterns
# ---------------------------------------------------------------------------

PED_PATTERNS = compile_patterns(
    [
        r"\bpediatric(?:s|al)?\b",
        r"\bpaediatric(?:s|al)?\b",
        r"\bchild(?:ren|hood)?\b",
        r"\binfants?\b",
        r"\bneonat\w*\b",
        r"\bnewborns?\b",
        r"\badolescen\w*\b",
        r"\bjuveniles?\b",
        r"\byouths?\b",
        r"\btoddlers?\b",
        r"\bpreschool\w*\b",
        r"\bschool[- ]aged?\b",
        r"\bunder\s*(?:18|eighteen)\b",
        r"\bless than 18\b",
        r"<\s*18\b",
        r"\b\d+(?:\.\d+)?\s*(?:days?|weeks?|months?|years?)\s*(?:old|of age)\b",
        r"\baged?\s*\d+(?:\.\d+)?\s*(?:days?|weeks?|months?|years?)\b",
    ]
)

ADULT_PATTERNS = compile_patterns(
    [
        r"\badults?\b",
        r"\badulthood\b",
        r"\belderly\b",
        r"\bgeriatric\w*\b",
        r"\bolder adults?\b",
        r"\bpregnan\w*\b",
        r"\bwomen\b",
        r"\bmothers?\b",
        r"\baged?\s*(?:18|1[89]|[2-9]\d)\s*(?:years?|yrs?)\b",
        r"\b(?:18|1[89]|[2-9]\d)\s*(?:years?|yrs?)\s*(?:old|of age)\b",
    ]
)

# Population-level pediatric evidence (not bare adjectives such as "neonatal
# outcomes").  These patterns require a child/infant/neonate noun, an explicit
# pediatric patient count, or a pediatric age expression.
PEDS_POPULATION_PATTERNS = compile_patterns(
    [
        r"\bchildren\b",
        r"\bchild\b",
        r"\bchildhood\b",
        r"\binfants?\b",
        r"\bneonates?\b",
        r"\bnewborns?\b",
        r"\badolescents?\b",
        r"\btoddlers?\b",
        r"\bpreschool\w*\b",
        r"\bschool[- ]aged?\b",
        r"\bpediatric patients?\b",
        r"\bpaediatric patients?\b",
        r"\bpediatric cohort\b",
        r"\bpaediatric cohort\b",
        r"\bpediatric population\b",
        r"\bpaediatric population\b",
        r"\b\d+\s+(?:pediatric|paediatric)\b",
        r"\bunder\s*(?:18|eighteen)\b",
        r"\bless than 18\b",
        r"<\s*18\b",
    ]
)

PEDS_AGE_PATTERNS = compile_patterns(
    [
        r"\baged?\s*(?:[0-9]|1[0-7])\s*(?:years?|yrs?)\b",
        r"\b(?:[0-9]|1[0-7])\s*(?:years?|yrs?)\s*(?:old|of age)\b",
        r"\baged?\s*\d+(?:\.\d+)?\s*(?:days?|weeks?|months?)\b",
        r"\b\d+(?:\.\d+)?\s*(?:days?|weeks?|months?)\s*(?:old|of age)\b",
        r"\bunder\s*(?:[0-9]|1[0-7])\s*(?:years?|yrs?)\b",
        r"\b(?:[0-9]|1[0-7])\s*[-–]\s*(?:[0-9]|1[0-7])\s*(?:years?|yrs?)\b",
        r"\bmedian age (?:was|of)\s*(?:[0-9]|1[0-7])\s*(?:months?|years?)\b",
        r"\baged?\s*(?:[0-9]|1[0-7])\s*(?:to|[-–])\s*(?:[0-9]|1[0-7])\s*(?:years?|yrs?)\b",
        r"\bage (?:between|from)\s*(?:[0-9]|1[0-7])\s*(?:and|to|[-–])\s*(?:[0-9]|1[0-7])\s*(?:years?|yrs?)\b",
        r"\b(?:[0-9]|1[0-7])\s*(?:to|[-–])\s*(?:[0-9]|1[0-7])\s*(?:years?|yrs?)\s*(?:old|of age)\b",
    ]
)

FUTURE_CUE_PATTERNS = compile_patterns(
    [
        r"\bfuture\b",
        r"\bfurther (?:research|studies|work|investigation)\b",
        r"\bshould\b",
        r"\bwill\b",
        r"\bneeded\b",
        r"\bnext steps?\b",
        r"\bwarranted\b",
        r"\bcall for\b",
    ]
)

# Phrases that specifically announce future research or validation rather than
# describing the study that was performed.
FUTURE_RESEARCH_PATTERNS = compile_patterns(
    [
        r"\bfuture (?:studies|research|work|validation|prospective|multicent)\w*\b",
        r"\bfurther (?:studies|research|validation|prospective|multicent|data|evidence|work)\w*\b",
        r"\b(?:studies|research|validation)\b[^.]{0,90}\b(?:are|is) (?:needed|required|warranted|recommended|necessary|essential)\b",
        r"\b(?:needed|required|warranted|recommended|essential)\b[^.]{0,60}\b(?:validate|validation|confirm|evaluate|prospective|external)\w*\b",
        r"\bshould be (?:validated|evaluated|confirmed|tested|interpreted)\b",
        r"\bremains? to be (?:validated|confirmed|tested|established)\b",
        r"\bwe recommend\b",
        r"\bif (?:further|future|externally|prospectively)\b",
        r"\bbefore (?:any )?(?:clinical|widespread|routine|implementation|use|deployment)\b",
        r"\bessential before\b",
        r"\brequire[sd]? (?:external|prospective|further) (?:validation|study|evaluation)\b",
        r"\bprior to (?:any )?(?:clinical|external|widespread|routine|implementation|use|deployment)\b",
        r"\bfollowing (?:external|prospective|further) (?:validation|study|evaluation)\b",
        r"\b(?:pending|awaiting|upon) (?:external|prospective|further) (?:validation|study|evaluation)\b",
        r"\b(?:further|additional) (?:optimization|optimisation|optimized|optimised|validation|evaluation|testing)\b",
    ]
)

NEGATION_CUE_PATTERNS = compile_patterns(
    [
        r"\bno\b",
        r"\bnot\b",
        r"\bwithout\b",
        r"\black(?:ed|ing)?\b",
        r"\babsence of\b",
    ]
)

BACKGROUND_CUE_PATTERNS = compile_patterns(
    [
        r"\bmajor cause of (?:mortality|death|morbidity)\b",
        r"\bleading cause of\b",
        r"\bis a common\b",
        r"\bare common\b",
        r"\bis common\b",
        r"\bcommon (?:disease|condition|disorder) (?:worldwide|globally)\b",
        r"\bworldwide\b",
        r"\bglobally\b",
        r"\bglobal burden\b",
        r"\bburden of\b",
        r"\bepidemiolog\w*\b",
        r"\baffects? approximately\b",
        r"\bpublic health\b",
        r"\bremains? a (?:major|significant|leading|serious)\b",
    ]
)

STUDY_CONTEXT_PATTERNS = compile_patterns(
    [
        r"\bwe\b",
        r"\bour\b",
        r"\bthis (?:study|analysis|cohort|trial|investigation)\b",
        r"\bpatients?\b",
        r"\bcohort\b",
        r"\bparticipants?\b",
        r"\bsubjects?\b",
        r"\bcases?\b",
        r"\bsamples?\b",
        r"\brecords?\b",
        r"\bdata (?:from|were|was)\b",
        r"\bdataset\b",
        r"\benrolled\b",
        r"\bincluded\b",
        r"\brecruited\b",
        r"\badmitted\b",
        r"\btreated\b",
        r"\bperformed\b",
        r"\bprospectiv\w*\b",
        r"\bretrospectiv\w*\b",
        r"\bcross-sectional\b",
        r"\bperformance\b",
        r"\bamong\b",
        r"\bcompared\b",
    ]
)

CLINICAL_DATA_PATTERNS = compile_patterns(
    [
        r"\bcohort\b",
        r"\bregistry\b",
        r"\bclinical (?:database|dataset|registry|cohort)\b",
        r"\bpatient (?:database|dataset|registry|cohort)\b",
        r"\bdatabases?\b",
        r"\belectronic (?:health|medical) records?\b",
        r"\bEHR\b",
        r"\bEMR\b",
        r"\breal-world data\b",
        r"\bclaims data\b",
    ]
)

# Public omics repositories are not a real-world clinical cohort.  They are
# flagged separately so a bioinformatics reanalysis is not mistaken for a
# prospective/retrospective clinical study.
PUBLIC_OMICS_PATTERNS = compile_patterns(
    [
        r"\bgene expression omnibus\b",
        r"\bGEO\b",
        r"\bGSE\d+\b",
        r"\bbioinformatics (?:analysis|approach)\b",
        r"\bin silico\b",
    ]
)

STRONG_METRIC_PATTERNS = compile_patterns(
    [
        r"\bsensitivity\b",
        r"\bspecificity\b",
        r"\bAUC\b",
        r"\bAUROC\b",
        r"\bROC\b",
        r"\bF1(?:[- ]score)?\b",
        r"\bPPV\b",
        r"\bNPV\b",
        r"\bpositive predictive value\b",
        r"\bnegative predictive value\b",
        r"\barea under the (?:receiver operating characteristic )?curve\b",
    ]
)

# The review protocol accepts the explicit term "diagnostic accuracy" only.
# Bare "accuracy" is not in the requested metric list and is often reported for
# non-diagnostic tasks (e.g. citation or workflow accuracy).
ACCURACY_PATTERNS = compile_patterns([r"\bdiagnostic accuracy\b"])

ACCURACY_NUMERIC_RE = re.compile(
    r"\bdiagnostic\s+accuracy\b[^.;]{0,50}?\b\d"
    r"|\b\d+(?:\.\d+)?\s*%?\s*diagnostic\s+accuracy\b",
    flags=re.I,
)

# A metric name alone is not a result.  The sentence must attach a numeric value
# to that metric (e.g. "sensitivity of 92%" or "AUC 0.91").  This prevents
# "balanced sensitivity and specificity" or "sensitivity analysis of 100
# patients" from being counted as a quantitative diagnostic result.
METRIC_VALUE_PATTERNS = compile_patterns(
    [
        r"\bsensitivity\b[^.;]{0,45}?\d",
        r"\bspecificity\b[^.;]{0,45}?\d",
        r"\b(?:AUC|AUROC|ROC)\b[^.;]{0,35}?\d",
        r"\bF1(?:[- ]score)?\b[^.;]{0,35}?\d",
        r"\b(?:PPV|NPV)\b[^.;]{0,35}?\d",
        r"\b(?:positive|negative) predictive value\b[^.;]{0,45}?\d",
        r"\barea under the (?:receiver operating characteristic )?curve\b[^.;]{0,45}?\d",
        r"\b\d+(?:\.\d+)?\s*%?\s*(?:sensitivity|specificity|AUC|AUROC|F1(?:[- ]score)?|PPV|NPV)\b",
    ]
)

DIAGNOSTIC_CONTEXT_PATTERNS = compile_patterns(
    [
        r"\bdiagnos\w*\b",
        r"\bdetect\w*\b",
        r"\bclassif\w*\b",
        r"\bscreen\w*\b",
        r"\bpredict\w*\b",
    ]
)

NON_DIAGNOSTIC_ACCURACY_PATTERNS = compile_patterns(
    [
        r"\bcitation\b",
        r"\brecommendation\b",
        r"\bguideline\b",
        r"\bconcordance\b",
        r"\badherence\b",
        r"\bworkflow\b",
        r"\bdosing\b",
        r"\btriage-to-decision\b",
        r"\bprotocol\b",
    ]
)

REVIEW_ABSTRACT_PATTERNS = compile_patterns(
    [
        r"\bthis (?:paper|article|study) is a (?:narrative |systematic |scoping )?review\b",
        r"\bthis (?:narrative|systematic|scoping|integrative|umbrella) review\b",
        r"\bthis review (?:aims|examines|summarizes|discusses|evaluates|provides|focuses)\b",
        r"\bwe (?:review|summarize|synthesize) (?:the )?(?:literature|evidence|current|available)\b",
        r"\bwe (?:conducted|performed) a (?:comprehensive |systematic |scoping |narrative )?(?:literature )?review\b",
        r"\bliterature review\b",
        r"\bthis viewpoint\b",
        r"\bis a viewpoint\b",
        r"\bthis perspective\b",
        r"\bwe argue\b",
        r"\bthis commentary\b",
        r"\boverview of (?:the )?(?:literature|evidence|current)\b",
        r"\bstudies were (?:identified|included|screened|reviewed)\b",
        r"\bnot a systematic review\b",
    ]
)

PREPRINT_MARKERS = (
    "medrxiv",
    "biorxiv",
    "research square",
    "rs.3.rs",
    "ssrn",
    "preprints.org",
    "arxiv",
    "techrxiv",
    "zenodo",
    "10.5281/",
)

SAMPLE_SIZE_RE = re.compile(
    r"\b\d[\d,]*\s+(?:[\w-]+\s+){0,3}(?:patients|children|infants|neonates|newborns|participants|subjects|cases|records|scans|images|radiographs|x-rays|admissions|visits|encounters|measurements|samples|aspirates|tissues)\b",
    flags=re.I,
)

ANIMAL_PATTERNS = compile_patterns(
    [
        r"\bmice\b",
        r"\bmouse\b",
        r"\bmurine\b",
        r"\brats?\b",
        r"\bporcine\b",
        r"\bpigs?\b",
        r"\bpiglets?\b",
        r"\bcanine\b",
        r"\bdogs?\b",
        r"\brabbits?\b",
        r"\bzebrafish\b",
        r"\bmacaques?\b",
        r"\bprimates?\b",
        r"\bovine\b",
        r"\blambs?\b",
        r"\bequine\b",
        r"\bhorses?\b",
    ]
)

HUMAN_PATTERNS = compile_patterns(
    [
        r"\bpatients?\b",
        r"\bchildren\b",
        r"\binfants?\b",
        r"\bneonates?\b",
        r"\bhumans?\b",
        r"\bparticipants?\b",
        r"\bsubjects?\b",
    ]
)

AI_PATTERNS = compile_patterns(
    [
        r"\bartificial intelligence\b",
        r"\bmachine learning\b",
        r"\bdeep learning\b",
        r"\bneural network",
        r"\bconvolutional\b",
        r"\bCNN\b",
        r"\brandom forest",
        r"\bXGBoost\b",
        r"\bsupport vector",
        r"\bSVM\b",
        r"\btransformer\b",
        r"\blarge language model",
        r"\bLLM\b",
        r"\bnatural language processing",
        r"\bcomputer vision\b",
        r"\bradiomics\b",
        r"\bAI\b",
        r"\bCAD\b",
        r"\bgradient boosting",
        r"\bdecision tree",
        r"\bk-nearest",
        r"\bKNN\b",
        r"\bU-Net\b",
        r"\bBERT\b",
        r"\bGPT\b",
        r"\bfederated learning\b",
        r"\bautomated detection\b",
        r"\bautomated diagnosis\b",
        r"\bcomputer-assisted\b",
    ]
)

SPECIFIC_AI_PATTERNS = compile_patterns(
    [
        r"\bmachine learning\b",
        r"\bdeep learning\b",
        r"\bneural network",
        r"\bconvolutional\b",
        r"\bCNN\b",
        r"\brandom forest",
        r"\bXGBoost\b",
        r"\bsupport vector",
        r"\bSVM\b",
        r"\btransformer\b",
        r"\blarge language model",
        r"\bLLM\b",
        r"\bnatural language processing",
        r"\bcomputer vision\b",
        r"\bradiomics\b",
        r"\bgradient boosting",
        r"\bdecision tree",
        r"\bk-nearest",
        r"\bKNN\b",
        r"\bU-Net\b",
        r"\bBERT\b",
        r"\bGPT\b",
        r"\bfederated learning\b",
    ]
)

GENERIC_AI_PATTERNS = compile_patterns(
    [
        r"\bartificial intelligence\b",
        r"\bAI\b",
        r"\bcomputer-assisted\b",
        r"\bCAD\b",
        r"\bautomated detection\b",
        r"\bautomated diagnosis\b",
    ]
)

METHOD_CUE_PATTERNS = compile_patterns(
    [
        r"\bmodels?\b",
        r"\balgorithms?\b",
        r"\bclassifiers?\b",
        r"\bpipelines?\b",
        r"\bframeworks?\b",
        r"\bsystems?\b",
        r"\btools?\b",
        r"\bsoftware\b",
        r"\btrained\b",
        r"\btraining\b",
        r"\bdeveloped\b",
        r"\bdevelopment\b",
        r"\bapplied\b",
        r"\bused\b",
        r"\bevaluated\b",
        r"\bperformance\b",
        r"\baccuracy\b",
        r"\bprediction\b",
        r"\bdiagnosis\b",
        r"\bdiagnostic\b",
        r"\bdetection\b",
        r"\bclassification\b",
        r"\bdecision support\b",
    ]
)

# A diagnostic/detection/screening/triage TASK in the title.  Deliberately does
# NOT match the passive patient descriptor "diagnosed" (no trailing word
# boundary after "diagnose"), which describes the patients, not the model's task.
DIAGNOSTIC_TASK_TITLE_RE = re.compile(
    r"\b(?:diagnos(?:is|e|es|ing|tic)|detect\w*|classif\w*|screen\w*|triage\w*|decision support)\b",
    re.I,
)

CHRONIC_RISK_OUTCOME_PATTERNS = compile_patterns(
    [
        r"\bobesity\b",
        r"\boverweight\b",
        r"\bhigh myopia\b",
        r"\bmyopia\b",
        r"\bdiabetes\b",
        r"\bhypertension\b",
        r"\basthma\b",
        r"\bcardiovascular (?:risk|disease)\b",
        r"\bbronchopulmonary dysplasia\b",
        r"\bgingivitis\b",
        r"\bweight gain\b",
        r"\bstunt(?:ing|ed|s)?\b",
    ]
)

DIAGNOSTIC_PATTERNS = compile_patterns(
    [
        r"\bdiagnos\w*\b",
        r"\bdiagnostic\w*\b",
        r"\bdecision support\b",
        r"\bclinical decision\b",
        r"\bdetection\b",
        r"\bscreening\b",
        r"\btriage\b",
        r"\bclassification\b",
        r"\bpredict\w*\b",
        r"\bprediction model\b",
        r"\bcomputer-assisted diagnosis\b",
        r"\bidentif\w*\b",
    ]
)

METRIC_PATTERNS = compile_patterns(
    [
        r"\bsensitivity\b",
        r"\bspecificity\b",
        r"\bAUC\b",
        r"\bAUROC\b",
        r"\bROC\b",
        r"\bdiagnostic accuracy\b",
        r"\bF1(?:[- ]score)?\b",
        r"\bPPV\b",
        r"\bNPV\b",
        r"\bpositive predictive value\b",
        r"\bnegative predictive value\b",
        r"\barea under the (?:receiver operating characteristic )?curve\b",
    ]
)

AGE_NUMBER_RE = re.compile(
    r"\b\d+(?:\.\d+)?\s*(?:days?|weeks?|months?|years?)\b", flags=re.I
)

EDITORIAL_PUBTYPE_TERMS = (
    "editorial",
    "letter",
    "comment",
    "published erratum",
    "erratum",
    "retraction of publication",
    "retracted publication",
    "news",
)

REVIEW_PUBTYPE_TERMS = (
    "review",
    "systematic review",
    "meta-analysis",
    "meta analysis",
)

NON_PRIMARY_PUBTYPE_TERMS = (
    "guideline",
    "practice guideline",
    "consensus development conference",
    "position paper",
)

REVIEW_TITLE_PATTERNS = compile_patterns(
    [
        r"\bsystematic review\b",
        r"\bmeta-analysis\b",
        r"\bmeta analysis\b",
        r"\bscoping review\b",
        r"\bnarrative review\b",
        r"\bliterature review\b",
        r"\bumbrella review\b",
        r"\bmini[- ]review\b",
        r"\bintegrative review\b",
        r"\brapid review\b",
        r"\bcomprehensive review\b",
        r"\bcritical review\b",
        r"\bstate[- ]of[- ]the[- ]art review\b",
        r"\bcurrent update\b",
        r"\breview\s*$",
        r"\breview of\b",
    ]
)

NON_PRIMARY_TITLE_PATTERNS = compile_patterns(
    [
        r"\beditorial\b",
        r"\bletter to the editor\b",
        r"\bcommentary\b",
        r"\bperspective\b",
        r"\bviewpoint\b",
        r"\bopinion\b",
        r"\bposition paper\b",
        r"\bstudy protocol\b",
        r"\bprotocol for\b",
        r"\bguideline\b",
        r"\bsurvey\b",
        r"\bquestionnaire\b",
        r"\bcross-sectional survey\b",
        r"\bawareness\b",
        r"\badoption\b",
        r"\broadmap\b",
        r"\bpractice patterns?\b",
    ]
)

# ---------------------------------------------------------------------------
# Task / model / study-type hint maps (explicit keyword matches only)
# ---------------------------------------------------------------------------

TASK_MAP: List[Tuple[str, List[str]]] = [
    ("Pneumonia", [r"\bpneumonia\b", r"\bcommunity-acquired pneumonia\b", r"\blower respiratory tract infections?\b"]),
    ("Sepsis", [r"\bsepsis\b", r"\bseptic shock\b", r"\bsepticemia\b", r"\bsepticaemia\b"]),
    ("Meningitis", [r"\bmeningitis\b"]),
    ("Tuberculosis", [r"\btuberculosis\b", r"\bTB\b"]),
    ("Asthma", [r"\basthma\b", r"\bwheez\w*\b"]),
    ("Leukemia", [r"\bleukemia\b", r"\bleukaemia\b"]),
    ("Syncope", [r"\bsyncope\b", r"\bvasovagal\b", r"\borthostatic hypotension\b"]),
    ("Agenesis of the corpus callosum", [r"\bagenesis of the corpus callosum\b", r"\bcorpus callosum agenesis\b"]),
    ("Methylmalonic acidemia", [r"\bmethylmalonic acidemia\b", r"\bmethylmalonic acidaemia\b"]),
    ("Epilepsy", [r"\bepilep\w*\b", r"\bseizure\w*\b", r"\bconvulsion\w*\b"]),
    ("Neonatal conditions", [r"\bneonat\w*\b", r"\bnewborns?\b", r"\bpreterm\b", r"\bpremature\b", r"\bjaundice\b", r"\bnecrotizing enterocolitis\b", r"\bRDS\b"]),
    ("Serious bacterial infection", [r"\bserious bacterial infection\b", r"\bSBI\b"]),
    ("Obesity", [r"\bobesity\b", r"\boverweight\b"]),
    ("Malaria", [r"\bmalaria\b"]),
    ("Dengue", [r"\bdengue\b"]),
    ("Gastroenteritis", [r"\bgastroenteritis\b", r"\brota\s?virus\b", r"\badenovirus\b", r"\bdiarrhoe?a\b"]),
    ("Malnutrition", [r"\bmalnutrition\b", r"\bwasting\b", r"\bstunting\b"]),
    ("Anemia", [r"\banemia\b", r"\banaemia\b"]),
    ("COVID-19", [r"\bCOVID-19\b", r"\bSARS-CoV-2\b"]),
    ("Appendicitis", [r"\bappendicitis\b"]),
    ("Fracture", [r"\bfracture\w*\b"]),
    ("Congenital heart disease", [r"\bcongenital heart\b", r"\bCHD\b"]),
    ("Autism", [r"\bautism\b", r"\bASD\b"]),
    ("Retinopathy of prematurity", [r"\bretinopathy of prematurity\b", r"\bROP\b"]),
    ("Diabetic retinopathy", [r"\bdiabetic retinopathy\b", r"\bdiabetic eye\b"]),
    ("Hearing loss", [r"\bhearing loss\b", r"\bdeafness\b"]),
    ("Dental caries", [r"\bdental caries\b", r"\bcaries\b", r"\btooth decay\b"]),
    ("Brain tumor", [r"\bbrain tumor\b", r"\bbrain tumour\b", r"\bglioma\b", r"\bmedulloblastoma\b"]),
    ("Developmental delay", [r"\bdevelopmental delay\b"]),
    ("Typhoid fever", [r"\btyphoid\b", r"\benteric fever\b"]),
    ("Burns", [r"\bburns?\b"]),
    ("Strabismus", [r"\bstrabismus\b", r"\bsquint\b"]),
    ("Skeletal maturity", [r"\bskeletal maturity\b", r"\bbone age\b", r"\bcervical vertebra\b"]),
    ("PTSD", [r"\bpost-traumatic stress\b", r"\bPTSD\b"]),
    ("Undifferentiated acute illness", [r"\bsick child\b", r"\bunwell child\b", r"\bsick\b[^.]{0,20}\bchild\b"]),
    ("Fetal asphyxia", [r"\bfetal asphyxia\b", r"\bcardiotocography\b", r"\bCTG\b"]),
    ("Otitis media", [r"\botitis media\b"]),
    ("Urinary tract infection", [r"\burinary tract infection\b", r"\bUTI\b"]),
    ("Foreign body aspiration", [r"\bforeign body\b", r"\baspiration\b"]),
    ("Hip dysplasia", [r"\bhip dysplasia\b", r"\bdevelopmental dysplasia of the hip\b", r"\bDDH\b"]),
    ("Developmental disability", [r"\bdevelopmental disabilit\w*\b"]),
    ("Intussusception", [r"\bintussusception\b"]),
    ("Traumatic brain injury", [r"\btraumatic brain injury\b", r"\bTBI\b"]),
    ("Scoliosis", [r"\bscoliosis\b"]),
    ("Growth disorder", [r"\bgrowth (?:disorder|abnormalit|assessment|monitoring|failure)\w*\b", r"\bpostnatal growth failure\b", r"\bgrowth hormone deficiency\b", r"\bshort stature\b"]),
    ("ADHD", [r"\bADHD\b", r"\battention[- ]deficit\b", r"\bhyperactivity\b"]),
    ("Croup", [r"\bcroup\b"]),
    ("Bronchiolitis/RSV", [r"\bbronchiolitis\b", r"\brespiratory syncytial virus\b", r"\bRSV\b"]),
    ("Speech and language disorder", [r"\bspeech disorder\w*\b", r"\bspeech sound disorder\b", r"\bspeech screening\b", r"\barticulation\b"]),
    ("Dental anomalies", [r"\bdental anomal\w*\b", r"\bpanoramic radiograph\w*\b"]),
    ("Myopia", [r"\bmyopia\b", r"\bnear-sighted\w*\b"]),
    ("Migraine", [r"\bmigraine\b"]),
    ("Dyslipidemia", [r"\bdyslipidemi\w*\b", r"\bhyperlipidemi\w*\b"]),
    ("Sarcoma", [r"\bsarcoma\w*\b"]),
    ("Helminth infection", [r"\bhelminth\w*\b", r"\bsoil-transmitted\b"]),
    ("Hypoxic ischaemic encephalopathy", [r"\bhypoxic[- ]ischaemic encephalopathy\b", r"\bhypoxic[- ]ischemic encephalopathy\b", r"\bHIE\b", r"\bperinatal asphyxia\b"]),
    ("Apnea", [r"\bapnea\b", r"\bapnoea\b"]),
]

TASK_COMPILED: List[Tuple[str, List[Tuple[str, re.Pattern]]]] = [
    (label, compile_patterns(patterns)) for label, patterns in TASK_MAP
]

NEONATAL_CONTEXT_PATTERNS: List[Tuple[str, re.Pattern]] = next(
    patterns for label, patterns in TASK_COMPILED if label == "Neonatal conditions"
)

MODEL_MAP: List[Tuple[str, List[str]]] = [
    ("CNN", [r"\bconvolutional neural network\w*\b", r"\bCNN\b", r"\bConvNet\b"]),
    ("Deep learning", [r"\bdeep learning\b", r"\bdeep neural network\w*\b"]),
    ("Machine learning", [r"\bmachine learning\b"]),
    ("Random forest", [r"\brandom forest\w*\b"]),
    ("XGBoost", [r"\bXGBoost\b", r"\bextreme gradient boosting\b"]),
    ("SVM", [r"\bsupport vector machine\w*\b", r"\bSVM\b"]),
    ("Logistic regression", [r"\blogistic regression\b"]),
    ("Transformer/LLM", [r"\btransformer\w*\b", r"\bBERT\b", r"\bGPT\b", r"\blarge language model\w*\b", r"\bLLM\b"]),
    ("U-Net", [r"\bU-Net\b"]),
    ("Artificial neural network", [r"\bartificial neural network\w*\b", r"\bANN\b"]),
    ("Gradient boosting", [r"\bgradient boosting\b"]),
    ("Decision tree", [r"\bdecision tree\w*\b"]),
    ("kNN", [r"\bk-nearest\b", r"\bKNN\b"]),
    ("Radiomics", [r"\bradiomics\b"]),
    ("Federated learning", [r"\bfederated learning\b"]),
]

MODEL_COMPILED: List[Tuple[str, List[Tuple[str, re.Pattern]]]] = [
    (label, compile_patterns(patterns)) for label, patterns in MODEL_MAP
]

STUDY_TYPE_MAP: List[Tuple[str, List[str]]] = [
    ("Randomized controlled trial", [r"\brandomi[sz]ed\b"]),
    ("Prospective", [r"\bprospectiv\w*\b"]),
    ("Retrospective", [r"\bretrospectiv\w*\b"]),
    ("Cross-sectional", [r"\bcross-sectional\b"]),
    ("Case-control", [r"\bcase-control\b"]),
    ("Cohort", [r"\bcohort\b"]),
    ("Diagnostic accuracy study", [r"\bdiagnostic accuracy\b"]),
    ("Pilot", [r"\bpilot\b"]),
    ("External validation", [r"\bexternal(?:ly)? validat\w*\b", r"\bexternal test set\b", r"\bexternal cohort\b"]),
]

STUDY_TYPE_COMPILED: List[Tuple[str, List[Tuple[str, re.Pattern]]]] = [
    (label, compile_patterns(patterns)) for label, patterns in STUDY_TYPE_MAP
]

LMIC_PATTERNS = compile_patterns(
    [
        r"\blow[- ]resource\b",
        r"\bresource[- ]limited\b",
        r"\blow[- ]income\b",
        r"\blower[- ]middle[- ]income\b",
        r"\bmiddle[- ]income\b",
        r"\bLMICs?\b",
        r"\bdeveloping countr\w*\b",
        r"\bglobal south\b",
        r"\bsub-Saharan Africa\b",
        r"\bSouth Asia\b",
        r"\bSoutheast Asia\b",
        r"\bAfghanistan\b",
        r"\bBangladesh\b",
        r"\bBenin\b",
        r"\bBolivia\b",
        r"\bBurkina Faso\b",
        r"\bBurundi\b",
        r"\bCambodia\b",
        r"\bCameroon\b",
        r"\bCentral African Republic\b",
        r"\bChad\b",
        r"\bComoros\b",
        r"\bCongo\b",
        r"\bCôte d'Ivoire\b",
        r"\bIvory Coast\b",
        r"\bEritrea\b",
        r"\bEswatini\b",
        r"\bEthiopia\b",
        r"\bGambia\b",
        r"\bGhana\b",
        r"\bGuinea\b",
        r"\bGuinea-Bissau\b",
        r"\bHaiti\b",
        r"\bHonduras\b",
        r"\bIndia\b",
        r"\bIndonesia\b",
        r"\bKenya\b",
        r"\bKiribati\b",
        r"\bKyrgyz\w*\b",
        r"\bLaos\b",
        r"\bLao PDR\b",
        r"\bLesotho\b",
        r"\bLiberia\b",
        r"\bMadagascar\b",
        r"\bMalawi\b",
        r"\bMali\b",
        r"\bMauritania\b",
        r"\bMicronesia\b",
        r"\bMongolia\b",
        r"\bMozambique\b",
        r"\bMyanmar\b",
        r"\bNepal\b",
        r"\bNicaragua\b",
        r"\bNiger\b",
        r"\bNigeria\b",
        r"\bPakistan\b",
        r"\bPapua New Guinea\b",
        r"\bPhilippines\b",
        r"\bRwanda\b",
        r"\bSamoa\b",
        r"\bSao Tome\b",
        r"\bSenegal\b",
        r"\bSierra Leone\b",
        r"\bSolomon Islands\b",
        r"\bSomalia\b",
        r"\bSouth Sudan\b",
        r"\bSri Lanka\b",
        r"\bSudan\b",
        r"\bSyria\b",
        r"\bTajikistan\b",
        r"\bTanzania\b",
        r"\bTimor-Leste\b",
        r"\bTogo\b",
        r"\bTunisia\b",
        r"\bUganda\b",
        r"\bUkraine\b",
        r"\bUzbekistan\b",
        r"\bVanuatu\b",
        r"\bVietnam\b",
        r"\bYemen\b",
        r"\bZambia\b",
        r"\bZimbabwe\b",
        r"\bWest Bank\b",
        r"\bGaza\b",
        r"\bPalestine\b",
    ]
)

EXTERNAL_VALIDATION_PATTERNS = compile_patterns(
    [
        r"\bexternal(?:ly)? validat\w*\b",
        r"\bindependent external\b",
        r"\bexternal test set\b",
        r"\bexternal cohort\b",
        r"\bexternal dataset\b",
    ]
)

PROSPECTIVE_PATTERNS = compile_patterns([r"\bprospectiv\w*\b"])

# Strong design phrases only.  A bare word "prospective" often appears in
# "future prospective studies are needed" and must not redefine the design.
STRONG_PROSPECTIVE_PATTERNS = compile_patterns(
    [
        r"\bprospective (?:cohort|study|diagnostic|accuracy|validation|observational|multicent(?:er|re)|data)\b",
        r"\bprospectively (?:enrolled|recruited|validated|evaluated|followed)\b",
        r"\bprospective data collection\b",
    ]
)
PROSPECTIVE_DATA_PATTERNS = compile_patterns(
    [
        r"\bprospectively (?:collected|recorded|enrolled|recruited|followed)\b",
        r"\bprospective data collection\b",
        r"\bdata (?:were|was) collected prospectively\b",
        r"\bcollected prospectively\b",
    ]
)
STRONG_RETROSPECTIVE_PATTERNS = compile_patterns(
    [
        r"\bretrospective (?:cohort|study|analysis|review|observational|multicent(?:er|re)|chart)\b",
        r"\bretrospectively (?:collected|reviewed|analyzed|analysed|identified|evaluated)\b",
    ]
)

# ---------------------------------------------------------------------------
# HTTP layer
# ---------------------------------------------------------------------------

class OpenAlexBudgetExhausted(Exception):
    """Raised when OpenAlex reports that the shared daily API budget is spent."""


def api_request(
    method: str,
    url: str,
    *,
    source: str,
    params: Optional[Dict[str, Any]] = None,
    data: Optional[Dict[str, Any]] = None,
    timeout: Any = HTTP_TIMEOUT,
    stream: bool = False,
    headers: Optional[Dict[str, str]] = None,
    allow_fail: bool = False,
) -> Optional[requests.Response]:
    API_STATE["requests"] += 1
    API_STATE["by_source"][source] += 1
    last_error = ""
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            resp = SESSION.request(
                method=method,
                url=url,
                params=params,
                data=data,
                timeout=timeout,
                stream=stream,
                headers=headers,
            )
            if source == "OpenAlex" and resp.status_code in (403, 429):
                body = resp.text[:500].lower()
                if resp.status_code == 429 or "budget" in body or "rate limit" in body:
                    resp.close()
                    raise OpenAlexBudgetExhausted(
                        "OpenAlex daily API budget exhausted (HTTP %s)" % resp.status_code
                    )
            if resp.status_code in (429, 500, 502, 503, 504):
                retry_after = resp.headers.get("Retry-After")
                try:
                    wait = float(retry_after) if retry_after else float(min(20, 2 ** attempt))
                except ValueError:
                    wait = float(min(20, 2 ** attempt))
                last_error = "HTTP %s" % resp.status_code
                resp.close()
                log("    retry %d/%d %s %s (wait %.1fs)" % (attempt, MAX_RETRIES, source, last_error, wait))
                time.sleep(wait)
                continue
            if resp.status_code >= 400:
                last_error = "HTTP %s: %s" % (resp.status_code, resp.text[:300].replace("\n", " "))
                resp.close()
                break
            time.sleep(SLEEP_SECONDS)
            return resp
        except OpenAlexBudgetExhausted:
            raise
        except requests.RequestException as exc:
            last_error = repr(exc)
            if attempt < MAX_RETRIES:
                wait = float(min(20, 2 ** attempt))
                log("    retry %d/%d %s network error (wait %.1fs)" % (attempt, MAX_RETRIES, source, wait))
                time.sleep(wait)
    error = {"source": source, "url": url, "error": last_error, "at_utc": utc_now()}
    API_STATE["errors"].append(error)
    log("  API ERROR [%s] %s" % (source, last_error))
    if allow_fail:
        return None
    raise RuntimeError("[%s] request failed: %s" % (source, last_error))


def _text(element: Optional[etree._Element]) -> str:
    if element is None:
        return ""
    return clean_text("".join(element.itertext()))


# ---------------------------------------------------------------------------
# PubMed
# ---------------------------------------------------------------------------

def parse_pubmed_article(article: etree._Element) -> Dict[str, Any]:
    rec: Dict[str, Any] = {
        "source_api": "PubMed",
        "source_id": "",
        "pmid": "",
        "pmcid": "",
        "doi": "",
        "doi_norm": "",
        "title": "",
        "abstract": "",
        "authors": [],
        "first_author": "",
        "all_authors": "",
        "year": "",
        "journal": "",
        "pubtypes": [],
        "mesh": [],
        "keywords": [],
        "language": "",
        "oa": False,
        "oa_urls": [],
        "oa_url": "",
        "abstract_source": "PubMed",
        "openalex_id": "",
        "raw_type": "",
    }

    rec["pmid"] = normalize_pmid(_text(article.find("MedlineCitation/PMID")))
    rec["source_id"] = "PubMed:%s" % (rec["pmid"] or "NO_PMID")

    title = _text(article.find("MedlineCitation/Article/ArticleTitle"))
    rec["title"] = title

    abstract_el = article.find("MedlineCitation/Article/Abstract")
    pieces: List[str] = []
    if abstract_el is not None:
        for at in abstract_el.findall("AbstractText"):
            txt = _text(at)
            if not txt:
                continue
            label = clean_text(at.get("Label"))
            if label and not txt.lower().startswith(label.lower()):
                txt = "%s: %s" % (label, txt)
            pieces.append(txt)
    rec["abstract"] = " ".join(pieces)

    authors: List[str] = []
    for author in article.findall("MedlineCitation/Article/AuthorList/Author"):
        collective = _text(author.find("CollectiveName"))
        if collective:
            name = collective
        else:
            last = _text(author.find("LastName"))
            initials = _text(author.find("Initials"))
            fore = _text(author.find("ForeName"))
            suffix = _text(author.find("Suffix"))
            name = ("%s %s" % (last, initials)).strip()
            if not name:
                name = ("%s %s" % (last, fore)).strip()
            if suffix:
                name = ("%s %s" % (name, suffix)).strip()
        if name:
            authors.append(name)
    rec["authors"] = authors
    rec["first_author"] = authors[0] if authors else ""
    rec["all_authors"] = "; ".join(authors)

    journal_el = article.find("MedlineCitation/Article/Journal")
    if journal_el is not None:
        rec["journal"] = _text(journal_el.find("Title")) or _text(journal_el.find("ISOAbbreviation"))

    year = ""
    pubdate = article.find("MedlineCitation/Article/Journal/JournalIssue/PubDate")
    if pubdate is not None:
        year = _text(pubdate.find("Year"))
        if not year:
            medline_date = _text(pubdate.find("MedlineDate"))
            m = re.search(r"(?:19|20)\d{2}", medline_date)
            year = m.group(0) if m else ""
    if not year:
        year = _text(article.find("MedlineCitation/Article/ArticleDate/Year"))
    rec["year"] = year

    for aid in article.findall("PubmedData/ArticleIdList/ArticleId"):
        id_type = (aid.get("IdType") or "").lower()
        if id_type == "doi" and not rec["doi"]:
            rec["doi"] = display_doi(_text(aid))
        elif id_type == "pmc" and not rec["pmcid"]:
            rec["pmcid"] = normalize_pmcid(_text(aid))
    if not rec["doi"]:
        for eloc in article.findall("MedlineCitation/Article/ELocationID"):
            if (eloc.get("EIdType") or "").lower() == "doi":
                rec["doi"] = display_doi(_text(eloc))
                break
    rec["doi_norm"] = normalize_doi(rec["doi"])

    rec["pubtypes"] = [
        _text(pt) for pt in article.findall("MedlineCitation/Article/PublicationTypeList/PublicationType")
        if _text(pt)
    ]
    rec["mesh"] = [
        _text(d) for d in article.findall("MedlineCitation/MeshHeadingList/MeshHeading/DescriptorName")
        if _text(d)
    ]
    rec["keywords"] = [
        _text(k) for k in article.findall("MedlineCitation/KeywordList/Keyword") if _text(k)
    ]
    rec["language"] = _text(article.find("MedlineCitation/Article/Language"))
    return rec


def fetch_pubmed() -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    log("PubMed: esearch")
    search_params: Dict[str, Any] = {
        "db": "pubmed",
        "term": PUBMED_QUERY,
        "retmode": "json",
        "retmax": 10000,
        "tool": "epag_aidss_review",
    }
    if os.getenv("NCBI_API_KEY"):
        search_params["api_key"] = os.getenv("NCBI_API_KEY")
    if os.getenv("NCBI_EMAIL"):
        search_params["email"] = os.getenv("NCBI_EMAIL")
    resp = api_request("GET", PUBMED_ESEARCH, source="PubMed", params=search_params)
    assert resp is not None
    payload = resp.json()
    esearch = payload.get("esearchresult", {})
    total_hits = int(esearch.get("count", 0) or 0)
    ids: List[str] = [str(x) for x in esearch.get("idlist", [])]
    log("PubMed: reported hits = %d; ids returned = %d" % (total_hits, len(ids)))

    if total_hits > len(ids):
        for retstart in range(len(ids), total_hits, 10000):
            page_params = dict(search_params)
            page_params["retstart"] = retstart
            page_resp = api_request("GET", PUBMED_ESEARCH, source="PubMed", params=page_params)
            assert page_resp is not None
            page_ids = [str(x) for x in page_resp.json().get("esearchresult", {}).get("idlist", [])]
            if not page_ids:
                break
            ids.extend(page_ids)

    records: List[Dict[str, Any]] = []
    for start in range(0, len(ids), 200):
        batch = ids[start:start + 200]
        fetch_params: Dict[str, Any] = {
            "db": "pubmed",
            "id": ",".join(batch),
            "retmode": "xml",
            "rettype": "abstract",
            "tool": "epag_aidss_review",
        }
        if os.getenv("NCBI_API_KEY"):
            fetch_params["api_key"] = os.getenv("NCBI_API_KEY")
        if os.getenv("NCBI_EMAIL"):
            fetch_params["email"] = os.getenv("NCBI_EMAIL")
        log("PubMed: efetch %d-%d of %d" % (start + 1, min(start + 200, len(ids)), len(ids)))
        batch_resp = api_request("GET", PUBMED_EFETCH, source="PubMed", params=fetch_params)
        assert batch_resp is not None
        try:
            root = etree.fromstring(batch_resp.content)
        except etree.XMLSyntaxError as exc:
            API_STATE["errors"].append(
                {"source": "PubMed", "url": PUBMED_EFETCH, "error": "XML parse: %r" % exc, "at_utc": utc_now()}
            )
            continue
        for article in root.findall(".//PubmedArticle"):
            rec = parse_pubmed_article(article)
            if rec["pmid"] or rec["title"]:
                records.append(rec)

    meta = {
        "database": "PubMed",
        "api": "NCBI E-utilities esearch + efetch (XML)",
        "endpoint": "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/",
        "query": PUBMED_QUERY,
        "query_field_syntax": "PubMed MeSH + [tiab] + [PDAT] + English[lang]",
        "total_hits": total_hits,
        "records_fetched": len(records),
        "records_not_retrieved": max(0, total_hits - len(records)),
        "retrieved_at_utc": utc_now(),
        "status": "complete" if len(records) >= total_hits else "partial",
        "query_notes": (
            "Exact PubMed query supplied in the review protocol. "
            "esearch count is the total hit count; efetch was batched at 200 records."
        ),
    }
    log("PubMed: parsed %d records" % len(records))
    return records, meta


# ---------------------------------------------------------------------------
# Europe PMC
# ---------------------------------------------------------------------------

def _epmc_pubtypes(value: Any) -> List[str]:
    if not value:
        return []
    items = value
    if isinstance(items, (str, dict)):
        items = [items]
    out: List[str] = []
    for item in items:
        if isinstance(item, dict):
            item = item.get("pubType") or item.get("text") or item.get("#text") or ""
        text = clean_text(item)
        if text:
            out.append(text)
    return out


def parse_epmc_fulltext_urls(result: Dict[str, Any]) -> List[str]:
    pdf_urls: List[str] = []
    other_urls: List[str] = []
    container = result.get("fullTextUrlList") or {}
    items = container.get("fullTextUrl", []) if isinstance(container, dict) else []
    if isinstance(items, (str, dict)):
        items = [items]
    for item in items:
        if not isinstance(item, dict):
            continue
        url = clean_text(item.get("url"))
        if not url:
            continue
        style = clean_text(item.get("documentStyle")).lower()
        if "pdf" in style or url.lower().endswith(".pdf") or "pdf=render" in url.lower():
            pdf_urls.append(url)
        else:
            other_urls.append(url)
    pmcid = normalize_pmcid(result.get("pmcid"))
    is_oa = str(result.get("isOpenAccess", "")).upper() == "Y"
    has_pdf = str(result.get("hasPDF", "")).upper() == "Y"
    if pmcid and (is_oa or has_pdf):
        pdf_urls.append("https://europepmc.org/articles/%s?pdf=render" % pmcid)
    return dedupe_keep_order(pdf_urls + other_urls)


def parse_epmc_result(result: Dict[str, Any]) -> Dict[str, Any]:
    rec: Dict[str, Any] = {
        "source_api": "Europe PMC",
        "source_id": "",
        "pmid": "",
        "pmcid": "",
        "doi": "",
        "doi_norm": "",
        "title": "",
        "abstract": "",
        "authors": [],
        "first_author": "",
        "all_authors": "",
        "year": "",
        "journal": "",
        "pubtypes": [],
        "mesh": [],
        "keywords": [],
        "language": "",
        "oa": False,
        "oa_urls": [],
        "oa_url": "",
        "abstract_source": "Europe PMC",
        "openalex_id": "",
        "raw_type": "",
    }
    source = clean_text(result.get("source"))
    epmc_id = clean_text(result.get("id"))
    rec["source_id"] = "Europe PMC:%s:%s" % (source or "UNK", epmc_id or "NO_ID")
    rec["pmid"] = normalize_pmid(result.get("pmid"))
    rec["pmcid"] = normalize_pmcid(result.get("pmcid"))
    rec["doi"] = display_doi(result.get("doi"))
    rec["doi_norm"] = normalize_doi(rec["doi"])
    rec["title"] = clean_text(result.get("title"))
    rec["abstract"] = clean_text(result.get("abstractText"))

    author_string = clean_text(result.get("authorString"))
    rec["all_authors"] = author_string
    if author_string:
        authors = [a.strip() for a in author_string.split(",") if a.strip()]
        rec["authors"] = authors
        rec["first_author"] = authors[0] if authors else ""

    journal_info = result.get("journalInfo") or {}
    if isinstance(journal_info, list):
        journal_info = journal_info[0] if journal_info else {}
    journal_obj = journal_info.get("journal") if isinstance(journal_info, dict) else {}
    if not isinstance(journal_obj, dict):
        journal_obj = {}
    rec["journal"] = clean_text(journal_obj.get("title")) or clean_text(result.get("journalTitle"))
    rec["year"] = clean_text(result.get("pubYear"))
    rec["pubtypes"] = _epmc_pubtypes((result.get("pubTypeList") or {}).get("pubType"))
    rec["oa"] = (
        str(result.get("isOpenAccess", "")).upper() == "Y"
        or str(result.get("hasPDF", "")).upper() == "Y"
    )
    rec["oa_urls"] = parse_epmc_fulltext_urls(result)
    rec["oa_url"] = rec["oa_urls"][0] if rec["oa_urls"] else ""
    rec["language"] = clean_text(result.get("language"))
    return rec


def fetch_epmc(max_records: Optional[int] = None) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    log("Europe PMC: searchPOST")
    records: List[Dict[str, Any]] = []
    cursor = "*"
    total_hits = 0
    first = True
    while True:
        data: Dict[str, Any] = {
            "query": EPMC_QUERY,
            "format": "json",
            "pageSize": 100,
            "resultType": "core",
            "cursorMark": cursor,
        }
        try:
            resp = api_request("POST", EPMC_SEARCH_POST, source="Europe PMC", data=data)
        except RuntimeError:
            break
        if resp is None:
            break
        payload = resp.json()
        if first:
            total_hits = int(payload.get("hitCount", 0) or 0)
            first = False
            log("Europe PMC: reported hits = %d" % total_hits)
        results = (payload.get("resultList") or {}).get("result", []) or []
        if not results:
            break
        for item in results:
            if isinstance(item, dict):
                rec = parse_epmc_result(item)
                if rec["title"] or rec["abstract"]:
                    records.append(rec)
        if max_records is not None and len(records) >= max_records:
            break
        if total_hits and len(records) >= total_hits:
            break
        next_cursor = payload.get("nextCursorMark")
        if not next_cursor or next_cursor == cursor:
            break
        cursor = next_cursor

    meta = {
        "database": "Europe PMC",
        "api": "Europe PMC REST searchPOST (JSON, resultType=core)",
        "endpoint": "https://www.ebi.ac.uk/europepmc/webservices/rest/searchPOST",
        "query": EPMC_QUERY,
        "query_field_syntax": "TITLE_ABS fields + PUB_YEAR + LANG + OPEN_ACCESS",
        "filters": 'OPEN_ACCESS:y; PUB_YEAR:[2015 TO 2026]; LANG:"eng"',
        "total_hits": total_hits,
        "records_fetched": len(records),
        "records_not_retrieved": max(0, total_hits - len(records)),
        "retrieved_at_utc": utc_now(),
        "status": "complete" if len(records) >= total_hits else "partial",
        "query_notes": (
            "Europe PMC's parser produced internally inconsistent counts when MeSH clauses "
            "were added (a query that should be a superset returned fewer records; the DSS "
            "MeSH term containing a comma triggered a broad fallback). The clean title/abstract "
            "equivalent below was therefore used. OPEN_ACCESS:y and PUB_YEAR:[2015 TO 2026] "
            "are applied exactly; English is restricted with LANG:\"eng\"."
        ),
    }
    log("Europe PMC: parsed %d records" % len(records))
    return records, meta


# ---------------------------------------------------------------------------
# OpenAlex
# ---------------------------------------------------------------------------

def reconstruct_abstract(inverted_index: Any) -> str:
    if not inverted_index or not isinstance(inverted_index, dict):
        return ""
    positions: Dict[int, str] = {}
    for word, indexes in inverted_index.items():
        if isinstance(indexes, int):
            indexes = [indexes]
        if not isinstance(indexes, list):
            continue
        for idx in indexes:
            try:
                positions[int(idx)] = str(word)
            except (TypeError, ValueError):
                continue
    if not positions:
        return ""
    return " ".join(positions[i] for i in sorted(positions))


def parse_openalex_work(work: Dict[str, Any]) -> Dict[str, Any]:
    rec: Dict[str, Any] = {
        "source_api": "OpenAlex",
        "source_id": "",
        "pmid": "",
        "pmcid": "",
        "doi": "",
        "doi_norm": "",
        "title": "",
        "abstract": "",
        "authors": [],
        "first_author": "",
        "all_authors": "",
        "year": "",
        "journal": "",
        "pubtypes": [],
        "mesh": [],
        "keywords": [],
        "language": "",
        "oa": False,
        "oa_urls": [],
        "oa_url": "",
        "abstract_source": "OpenAlex (abstract_inverted_index)",
        "openalex_id": "",
        "raw_type": "",
    }
    openalex_id = clean_text(work.get("id"))
    rec["openalex_id"] = openalex_id
    rec["source_id"] = "OpenAlex:%s" % (openalex_id.rsplit("/", 1)[-1] if openalex_id else "NO_ID")
    rec["doi"] = display_doi(work.get("doi"))
    rec["doi_norm"] = normalize_doi(rec["doi"])
    rec["title"] = clean_text(work.get("title") or work.get("display_name"))
    rec["abstract"] = clean_text(reconstruct_abstract(work.get("abstract_inverted_index")))
    rec["year"] = str(work.get("publication_year") or "")
    rec["raw_type"] = clean_text(work.get("type"))
    rec["pubtypes"] = [x for x in [clean_text(work.get("type")), clean_text(work.get("type_crossref"))] if x]

    ids = work.get("ids") or {}
    if isinstance(ids, dict):
        rec["pmid"] = normalize_pmid(ids.get("pmid"))
        rec["pmcid"] = normalize_pmcid(ids.get("pmcid"))

    authors: List[str] = []
    authorships = work.get("authorships") or []
    if isinstance(authorships, dict):
        authorships = [authorships]
    for authorship in authorships:
        if not isinstance(authorship, dict):
            continue
        author_obj = authorship.get("author") or {}
        name = ""
        if isinstance(author_obj, dict):
            name = clean_text(author_obj.get("display_name"))
        if not name:
            name = clean_text(authorship.get("raw_author_name"))
        if name:
            authors.append(name)
    rec["authors"] = authors
    rec["first_author"] = authors[0] if authors else ""
    rec["all_authors"] = "; ".join(authors)

    # Prefer a peer-reviewed journal as the venue: OpenAlex sometimes points
    # primary_location at a repository (e.g. PubMed Central) even when the work
    # was published in a journal.  Fall back to primary_location only if no
    # location has a journal-type source.
    journal_name = ""
    locations = work.get("locations") or []
    if isinstance(locations, dict):
        locations = [locations]
    for loc in locations if isinstance(locations, list) else []:
        if not isinstance(loc, dict):
            continue
        source_obj = loc.get("source") or {}
        if isinstance(source_obj, dict) and source_obj.get("type") == "journal":
            name = clean_text(source_obj.get("display_name"))
            if name:
                journal_name = name
                break
    if not journal_name:
        # Fall back to any non-repository venue name in the locations list
        # (some works only have repository + publisher sources indexed).
        for loc in locations if isinstance(locations, list) else []:
            if not isinstance(loc, dict):
                continue
            source_obj = loc.get("source") or {}
            name = clean_text(source_obj.get("display_name")) if isinstance(source_obj, dict) else ""
            if name and not re.search(r"\b(?:pubmed central|pmc|arxiv|zenodo|ssrn|research square|figshare|dryad)\b", name, re.I):
                journal_name = name
                break
    if not journal_name:
        primary = work.get("primary_location") or {}
        if isinstance(primary, dict):
            source_obj = primary.get("source") or {}
            if isinstance(source_obj, dict):
                journal_name = clean_text(source_obj.get("display_name"))
    rec["journal"] = journal_name

    open_access = work.get("open_access") or {}
    rec["oa"] = bool(open_access.get("is_oa")) if isinstance(open_access, dict) else False
    oa_candidates: List[str] = []
    best = work.get("best_oa_location") or {}
    if isinstance(best, dict):
        for key in ("pdf_url", "landing_page_url"):
            url = clean_text(best.get(key))
            if url:
                oa_candidates.append(url)
    if isinstance(open_access, dict):
        url = clean_text(open_access.get("oa_url"))
        if url:
            oa_candidates.append(url)
    rec["oa_urls"] = dedupe_keep_order(oa_candidates)
    rec["oa_url"] = rec["oa_urls"][0] if rec["oa_urls"] else ""
    return rec


def fetch_openalex(max_records: Optional[int] = None) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    log("OpenAlex: works filter search")
    records: List[Dict[str, Any]] = []
    total_hits = 0
    first = True
    status = "complete"
    api_notice = ""
    page_number = 0
    while True:
        page_number += 1
        params: Dict[str, Any] = {
            "filter": OPENALEX_FILTER,
            "per-page": 200,
            "page": page_number,
            "select": OPENALEX_SELECT,
        }
        try:
            resp = api_request("GET", OPENALEX_URL, source="OpenAlex", params=params)
        except OpenAlexBudgetExhausted as exc:
            status = "partial_budget_cap"
            api_notice = str(exc)
            break
        except RuntimeError:
            status = "partial_error"
            break
        if resp is None:
            status = "partial_error"
            break
        payload = resp.json()
        if first:
            total_hits = int((payload.get("meta") or {}).get("count", 0) or 0)
            api_notice = clean_text((payload.get("meta") or {}).get("notice"))[:700]
            first = False
            log("OpenAlex: reported hits = %d" % total_hits)
        results = payload.get("results") or []
        for work in results:
            if isinstance(work, dict):
                rec = parse_openalex_work(work)
                if rec["title"] or rec["abstract"]:
                    records.append(rec)
        if max_records is not None and len(records) >= max_records:
            records = records[:max_records]
            status = "capped_by_argument"
            break
        if not results or (total_hits and len(records) >= total_hits):
            break
        remaining = resp.headers.get("X-RateLimit-Remaining")
        remaining_usd = resp.headers.get("X-RateLimit-Remaining-USD")
        try:
            if remaining is not None and int(remaining) < 5:
                status = "partial_budget_cap"
                api_notice = "Stopped before OpenAlex request budget fell below 5 calls."
                break
        except ValueError:
            pass
        try:
            if remaining_usd is not None and float(remaining_usd) < 0.002:
                status = "partial_budget_cap"
                api_notice = "Stopped before OpenAlex USD budget fell below $0.002."
                break
        except ValueError:
            pass
    records_fetched = len(records)
    meta = {
        "database": "OpenAlex",
        "api": "OpenAlex Works API (JSON, page paging)",
        "endpoint": OPENALEX_URL,
        "query": OPENALEX_URL + "?filter=" + OPENALEX_FILTER + "&per-page=200&page=1&select=" + OPENALEX_SELECT,
        "filter": OPENALEX_FILTER,
        "query_field_syntax": "title_and_abstract.search OR groups + has_doi + type:article + date range",
        "total_hits": total_hits,
        "records_fetched": records_fetched,
        "records_not_retrieved": max(0, total_hits - records_fetched),
        "pages_fetched": page_number,
        "retrieved_at_utc": utc_now(),
        "status": status,
        "api_notice": api_notice,
        "query_notes": (
            "OpenAlex filter: (AI OR ML OR DL) AND (diagnosis OR diagnostic OR decision support) "
            "AND (pediatric OR paediatric OR child OR infant OR neonatal), restricted to works "
            "with a DOI, type=article, publication dates 2015-01-01 to 2026-12-31. "
            "Abstracts are reconstructed exactly from OpenAlex abstract_inverted_index."
        ),
    }
    log("OpenAlex: parsed %d records (status=%s)" % (records_fetched, status))
    return records, meta


# ---------------------------------------------------------------------------
# Deduplication and record merging
# ---------------------------------------------------------------------------

SOURCE_PRIORITY = {"PubMed": 3, "Europe PMC": 2, "OpenAlex": 1}


def _primary_score(rec: Dict[str, Any]) -> Tuple[int, int, int, int, int, int]:
    return (
        1 if rec.get("abstract") else 0,
        SOURCE_PRIORITY.get(rec.get("source_api", ""), 0),
        1 if rec.get("doi") else 0,
        1 if rec.get("pmid") else 0,
        min(len(rec.get("authors") or []), 30),
        len(rec.get("abstract") or ""),
    )


def merge_group(group: List[Dict[str, Any]]) -> Dict[str, Any]:
    primary = max(group, key=_primary_score)
    out = dict(primary)
    sources = sorted(
        {r.get("source_api", "") for r in group if r.get("source_api")},
        key=lambda s: (-SOURCE_PRIORITY.get(s, 0), s),
    )
    out["source_api"] = "; ".join(sources)
    out["source_ids"] = [r.get("source_id", "") for r in group if r.get("source_id")]
    out["pubtypes"] = sorted({pt for r in group for pt in (r.get("pubtypes") or []) if pt})
    out["mesh"] = sorted({m for r in group for m in (r.get("mesh") or []) if m})
    out["keywords"] = sorted({k for r in group for k in (r.get("keywords") or []) if k})
    out["oa"] = any(bool(r.get("oa")) for r in group)

    all_urls: List[str] = []
    for r in group:
        all_urls.extend(r.get("oa_urls") or [])
        if r.get("oa_url"):
            all_urls.append(r["oa_url"])
    out["oa_urls"] = dedupe_keep_order(all_urls)
    out["oa_url"] = out["oa_urls"][0] if out["oa_urls"] else ""

    # Keep the longest API-provided abstract; never synthesize or combine abstracts.
    abstract_rec = max(group, key=lambda r: len(r.get("abstract") or ""))
    out["abstract"] = abstract_rec.get("abstract") or ""
    out["abstract_source"] = abstract_rec.get("abstract_source", abstract_rec.get("source_api", ""))

    # Prefer the most complete author list among the merged API records.
    author_rec = max(group, key=lambda r: len(r.get("authors") or []))
    if author_rec.get("authors"):
        out["authors"] = list(author_rec["authors"])
        out["first_author"] = author_rec.get("first_author") or author_rec["authors"][0]
        out["all_authors"] = "; ".join(author_rec["authors"])
        out["authors_source"] = author_rec.get("source_api", "")
    else:
        out["authors"] = []
        out["first_author"] = ""
        out["all_authors"] = ""

    for field in ("doi", "pmid", "pmcid", "title", "journal", "year"):
        if not out.get(field):
            for r in sorted(group, key=_primary_score, reverse=True):
                if r.get(field):
                    out[field] = r[field]
                    break
    out["doi"] = display_doi(out.get("doi"))
    out["doi_norm"] = normalize_doi(out.get("doi"))
    out["pmid"] = normalize_pmid(out.get("pmid"))
    out["pmcid"] = normalize_pmcid(out.get("pmcid"))
    if not out.get("oa_url") and out.get("pmcid"):
        out["oa_url"] = "https://europepmc.org/articles/%s?pdf=render" % out["pmcid"]
        if out["oa_url"] not in out.get("oa_urls", []):
            out.setdefault("oa_urls", []).insert(0, out["oa_url"])
    out["merged_record_count"] = len(group)
    return out


def deduplicate_records(records: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], int, int]:
    n = len(records)
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    seen: Dict[Tuple[str, str], int] = {}
    for i, rec in enumerate(records):
        keys: List[Tuple[str, str]] = []
        if rec.get("doi_norm"):
            keys.append(("doi", rec["doi_norm"]))
        if rec.get("pmid"):
            keys.append(("pmid", rec["pmid"]))
        for key in keys:
            if key in seen:
                union(i, seen[key])
            else:
                seen[key] = i

    groups: Dict[int, List[int]] = defaultdict(list)
    for i in range(n):
        groups[find(i)].append(i)

    merged: List[Dict[str, Any]] = []
    for root in sorted(groups):
        merged.append(merge_group([records[i] for i in groups[root]]))
    duplicates_removed = n - len(merged)
    duplicate_groups = sum(1 for idxs in groups.values() if len(idxs) > 1)
    return merged, duplicates_removed, duplicate_groups


# ---------------------------------------------------------------------------
# Eligibility pre-screening
# ---------------------------------------------------------------------------

def record_text(rec: Dict[str, Any]) -> str:
    text = ("%s %s" % (rec.get("title") or "", rec.get("abstract") or "")).strip()
    # "Child-Pugh" (liver-disease severity score) must not count as a
    # pediatric-population term ("child" followed by a hyphen).
    return re.sub(r"\bChild[- ]Pugh\b", "ChildPugh", text)


def sentence_has_quantitative_metric(sentence: str, abstract_has_diagnostic_context: bool) -> bool:
    """True only for a sentence that reports a numeric diagnostic metric.

    A bare design phrase such as "we conducted a diagnostic accuracy study" is
    not a quantitative result.  Accuracy-only results must also be about a
    diagnostic/classification task, not citation or recommendation accuracy.
    Numeric evidence that is actually an N-fold cross-validation count (e.g.
    "F1-score ... under stratified 10-fold CV") is not a metric value.
    """
    for pattern, rx in METRIC_VALUE_PATTERNS:
        m = rx.search(sentence)
        if m:
            # The lazy match may stop at the first digit of a multi-digit number
            # (e.g. "10-fold"); strip any remaining digits before the fold check.
            tail = re.sub(r"^\d[\d,.]*", "", sentence[m.end():])
            if not re.match(r"[\s)\]]*[-\u2013]?\s*fold\b", tail):
                return True
    if has_any(sentence, ACCURACY_PATTERNS) and ACCURACY_NUMERIC_RE.search(sentence):
        if not abstract_has_diagnostic_context:
            return False
        if has_any(sentence, NON_DIAGNOSTIC_ACCURACY_PATTERNS):
            return False
        return True
    return False


def extract_metric_sentences(abstract: str) -> List[str]:
    sentences = split_sentences(abstract)
    strong = quantitative_metric_sentences(abstract)
    weak: List[str] = []
    for sentence in sentences:
        if sentence in strong:
            continue
        if has_any(sentence, METRIC_PATTERNS) or has_any(sentence, ACCURACY_PATTERNS):
            weak.append(sentence)
    if strong:
        return dedupe_keep_order(strong + weak)
    if weak:
        return dedupe_keep_order(weak)
    if abstract:
        # Fallback: exact substring around the first metric term.
        all_patterns = list(METRIC_PATTERNS) + list(ACCURACY_PATTERNS)
        for _pattern, rx in all_patterns:
            m = rx.search(abstract)
            if m:
                start = max(0, m.start() - 250)
                end = min(len(abstract), m.end() + 350)
                return [abstract[start:end].strip()]
    return []


def quantitative_metric_sentences(abstract: str) -> List[str]:
    has_diag_context = has_any(abstract, DIAGNOSTIC_CONTEXT_PATTERNS)
    return dedupe_keep_order(
        [
            s
            for s in split_sentences(abstract)
            if sentence_has_quantitative_metric(s, has_diag_context)
        ]
    )


def design_evidence(text: str, patterns: List[Tuple[str, re.Pattern]], is_title: bool = False) -> bool:
    if is_title:
        return bool(has_any(text, patterns))
    for sentence in split_sentences(text):
        if has_any(sentence, FUTURE_RESEARCH_PATTERNS):
            continue
        if has_any(sentence, NEGATION_CUE_PATTERNS):
            continue
        if has_any(sentence, patterns):
            return True
    return False


def clinical_data_evidence(rec: Dict[str, Any]) -> Tuple[bool, str]:
    """Require evidence that the study used a real clinical cohort or dataset."""
    text = record_text(rec)
    m = SAMPLE_SIZE_RE.search(text)
    if m:
        return True, "Sample size phrase: %s" % clean_text(m.group(0))
    if has_any(text, CLINICAL_DATA_PATTERNS):
        for sentence in split_sentences(text):
            if has_any(sentence, CLINICAL_DATA_PATTERNS):
                return True, sentence[:300]
    return False, "No clinical sample size, cohort, registry/database, or dataset identifier in the abstract."


def pediatric_population_evidence(rec: Dict[str, Any]) -> Tuple[bool, str]:
    """Require a pediatric population in the study, not only background epidemiology."""
    title = rec.get("title") or ""
    abstract = rec.get("abstract") or ""
    # "Child-Pugh" (liver-disease severity score) must not count as a
    # pediatric-population term ("child" followed by a hyphen).
    abstract = re.sub(r"\bChild[- ]Pugh\b", "ChildPugh", abstract)
    title = re.sub(r"\bChild[- ]Pugh\b", "ChildPugh", title)
    if has_any(title, PED_PATTERNS):
        return True, "Pediatric term in title."
    for sentence in split_sentences(abstract):
        if has_any(sentence, FUTURE_CUE_PATTERNS) or has_any(sentence, FUTURE_RESEARCH_PATTERNS):
            continue
        has_ped = has_any(sentence, PEDS_POPULATION_PATTERNS) or has_any(sentence, PEDS_AGE_PATTERNS)
        if not has_ped:
            continue
        # An explicit pediatric age is strong evidence even in a background sentence.
        if has_any(sentence, PEDS_AGE_PATTERNS):
            return True, sentence[:300]
        if has_any(sentence, BACKGROUND_CUE_PATTERNS):
            continue
        if has_any(sentence, STUDY_CONTEXT_PATTERNS):
            return True, sentence[:300]
    return False, "No pediatric population term tied to a study cohort/sample outside background or future-work text."


def ai_methods_evidence(rec: Dict[str, Any]) -> Tuple[bool, str]:
    """Require AI/ML to be part of the study, not only a future recommendation."""
    title = rec.get("title") or ""
    abstract = rec.get("abstract") or ""
    if has_any(title, AI_PATTERNS):
        return True, "AI/ML term in title."
    if has_any(abstract, SPECIFIC_AI_PATTERNS):
        return True, "Specific AI/ML model term in abstract."
    for sentence in split_sentences(abstract):
        if has_any(sentence, FUTURE_CUE_PATTERNS) or has_any(sentence, FUTURE_RESEARCH_PATTERNS):
            continue
        if has_any(sentence, GENERIC_AI_PATTERNS) and has_any(sentence, METHOD_CUE_PATTERNS):
            return True, "AI/ML method sentence: %s" % sentence[:220]
    return False, "AI/ML appears only in background/future-work text or without a study-method context."


def screen_record(rec: Dict[str, Any]) -> Tuple[bool, str, str]:
    title = rec.get("title") or ""
    abstract = rec.get("abstract") or ""
    text = record_text(rec)
    pubtypes = " | ".join(rec.get("pubtypes") or []).lower()
    mesh_text = " | ".join(rec.get("mesh") or []).lower()

    # 1. Editorials, letters, comments, errata
    for term in EDITORIAL_PUBTYPE_TERMS:
        if term in pubtypes:
            return False, "Editorial/Letter/Comment/Erratum (not a primary study)", "Publication type contains '%s'." % term
    for _pattern, rx in NON_PRIMARY_TITLE_PATTERNS:
        m = rx.search(title)
        if m:
            return False, "Editorial/Commentary/Protocol/Guideline (not a primary study)", "Title contains '%s'." % clean_text(m.group(0))

    # 2. Preprints (not peer-reviewed)
    journal_lower = (rec.get("journal") or "").lower()
    doi_lower = (rec.get("doi") or "").lower()
    if any(marker in journal_lower or marker in doi_lower for marker in PREPRINT_MARKERS):
        return False, "Preprint (not peer-reviewed)", "Source journal/DOI indicates a preprint server: %s" % (rec.get("journal") or rec.get("doi"))

    # 3. Reviews and meta-analyses (not primary studies)
    for term in REVIEW_PUBTYPE_TERMS:
        if term in pubtypes:
            return False, "Review/meta-analysis (not a primary study)", "Publication type contains '%s'." % term
    m = has_any(title, REVIEW_TITLE_PATTERNS)
    if m:
        for _pattern, rx in REVIEW_TITLE_PATTERNS:
            mm = rx.search(title)
            if mm:
                return False, "Review/meta-analysis (not a primary study)", "Title contains '%s'." % clean_text(mm.group(0))
    for _pattern, rx in REVIEW_ABSTRACT_PATTERNS:
        mm = rx.search(abstract)
        if mm:
            return False, "Review/meta-analysis (not a primary study)", "Abstract contains review/viewpoint phrase '%s'." % clean_text(mm.group(0))

    # 4. Guidelines / consensus documents
    for term in NON_PRIMARY_PUBTYPE_TERMS:
        if term in pubtypes:
            return False, "Guideline/Consensus/Position document (not a primary study)", "Publication type contains '%s'." % term

    # 5. No abstract: cannot verify pediatric population or diagnostic metrics
    if not abstract.strip():
        if "congress" in pubtypes or "meeting abstract" in pubtypes:
            return False, "Conference abstract without abstract", "Publication type indicates a conference/meeting abstract, but no abstract text was returned."
        return False, "No abstract available (cannot verify eligibility)", "API returned an empty abstract."

    # 6. Animal-only studies
    animal_terms = match_terms(text, ANIMAL_PATTERNS)
    human_terms = match_terms(text, HUMAN_PATTERNS)
    if animal_terms and not human_terms:
        return False, "Animal study", "Matched animal terms: %s; no human/patient terms." % "; ".join(animal_terms[:6])

    # 7. Pediatric population (must appear outside future-work/limitation text)
    ped_ok, ped_detail = pediatric_population_evidence(rec)
    if not ped_ok:
        adult_terms = match_terms(text, ADULT_PATTERNS)
        if adult_terms:
            return False, "Adult-only population", "Matched adult terms: %s; %s" % ("; ".join(adult_terms[:6]), ped_detail)
        return False, "No explicit pediatric population term", ped_detail

    # 8. AI/ML must be part of the study, not only a future recommendation
    ai_terms = match_terms(text, AI_PATTERNS)
    if not ai_terms:
        return False, "No AI/ML term identified", "No AI/ML term in title or abstract."
    ai_ok, ai_detail = ai_methods_evidence(rec)
    if not ai_ok:
        return False, "AI/ML mention not tied to study methods", ai_detail

    # 9. Diagnostic / decision-support relevance
    diag_terms = match_terms(("%s %s" % (text, mesh_text)).strip(), DIAGNOSTIC_PATTERNS)
    if not diag_terms:
        return False, "Not a diagnostic/decision-support study", "No diagnosis/detection/screening/decision-support term in title, abstract, or MeSH metadata."

    # 10. Public omics reanalysis without a described clinical cohort
    recruited_cohort = re.search(
        r"\b(?:patients?|children|infants?|neonates?|newborns?)\b[^.]{0,80}\b(?:were|was)\s+"
        r"(?:prospectively\s+|retrospectively\s+)?(?:enrolled|recruited|included|admitted)\b",
        text,
        re.I,
    )
    if has_any(text, PUBLIC_OMICS_PATTERNS):
        geo_dataset = re.search(r"\b(?:gene expression omnibus|GEO|GSE\d+)\b", text, re.I)
        if (geo_dataset and not recruited_cohort) or not SAMPLE_SIZE_RE.search(text):
            return (
                False,
                "Public omics dataset reanalysis (not a real-world clinical cohort)",
                "Study relies on public gene-expression/omics datasets (e.g. GEO/GSE) without a described clinical recruitment/cohort.",
            )

    # 10b. Public benchmark/curated image or signal datasets with no described
    # clinical cohort (e.g. Kaggle chest X-ray benchmarks, "a dataset of N images").
    benchmark_dataset = re.search(r"\bkaggle\b", text, re.I) or re.search(
        r"\bdataset of\s+\d[\d,]*", text, re.I
    )
    if benchmark_dataset and not recruited_cohort:
        return (
            False,
            "Public benchmark dataset (not a real-world clinical cohort)",
            "Study trains/evaluates on a named public or curated dataset without describing a recruited clinical cohort.",
        )

    # 11. Real clinical cohort or dataset must be described
    data_ok, data_detail = clinical_data_evidence(rec)
    if not data_ok:
        return False, "No clinical cohort or sample size described", data_detail

    # 12. Exclude prognosis-only outcomes that are not diagnostic tasks.
    # DIAGNOSTIC_TASK_TITLE_RE deliberately does not match the passive patient
    # descriptor "diagnosed" (e.g. "newly diagnosed epilepsy"), which is not a
    # diagnostic task performed by the model.
    if re.search(r"\b(?:survival|mortality)\b", title, re.I) and not DIAGNOSTIC_TASK_TITLE_RE.search(title):
        return False, "Prognostic/outcome-only study (no diagnostic task)", "Title reports a survival/mortality outcome without a diagnostic, detection, classification, screening, or triage task."
    if re.search(r"\b(?:length of stay|hospital stay|readmission)\b", title, re.I) and not re.search(
        r"\b(?:diagnos\w*|detect\w*|classif\w*|screen\w*|triage\w*|complicat\w*)\b", title, re.I
    ):
        return False, "Prognostic/outcome-only study (no diagnostic task)", "Title reports a length-of-stay/readmission outcome without a diagnostic, detection, classification, screening, or triage task."
    if (
        has_any(title, CHRONIC_RISK_OUTCOME_PATTERNS)
        and re.search(r"\b(?:risk|predict\w*|prediction)\b", title, re.I)
        and not DIAGNOSTIC_TASK_TITLE_RE.search(title)
    ):
        return False, "Prognostic/outcome-only study (no diagnostic task)", "Title predicts future risk of a chronic condition without a current diagnostic, detection, classification, screening, triage, or decision-support task."
    if (
        re.search(
            r"\b(?:efficacy|(?:non-?)?response|monotherapy|risk calculator|postoperative)\b",
            title,
            re.I,
        )
        and re.search(r"\b(?:risk|predict\w*|model)\b", title, re.I)
        and not DIAGNOSTIC_TASK_TITLE_RE.search(title)
    ):
        return False, "Prognostic/outcome-only study (no diagnostic task)", "Title predicts treatment response, therapeutic efficacy, or a postoperative/surgical risk outcome without a current diagnostic, detection, classification, screening, triage, or decision-support task."
    if (
        re.search(r"\b(?:preterm|premature) births?\b|\bpreterm delivery\b", title, re.I)
        and re.search(r"\b(?:predict\w*|forecast\w*|model)\b", title, re.I)
        and not DIAGNOSTIC_TASK_TITLE_RE.search(title)
    ):
        return False, "Prognostic/outcome-only study (no diagnostic task)", "Title predicts an obstetric preterm-birth outcome (maternal/fetal monitoring) without a pediatric diagnostic, detection, classification, screening, triage, or decision-support task."
    if re.search(r"\b(?:PICC|catheter|ventilator|device)[- ]associated\b", title, re.I) and not DIAGNOSTIC_TASK_TITLE_RE.search(title):
        return False, "Prognostic/outcome-only study (no diagnostic task)", "Title predicts a device-associated complication risk (surveillance) without a pediatric diagnostic, detection, classification, screening, triage, or decision-support task."

    # 13. Quantitative diagnostic performance result must be in the abstract
    metric_sentences = quantitative_metric_sentences(abstract)
    if not metric_sentences:
        return False, "No quantitative diagnostic performance term in abstract", "Abstract does not report a numeric sensitivity, specificity, AUC/AUROC/ROC, diagnostic accuracy, F1, PPV, or NPV."

    # 14. At least one valid identifier
    if not rec.get("doi") and not rec.get("pmid"):
        return False, "No valid DOI or PMID", "API metadata contained neither a DOI nor a PMID."

    return True, "", ""


# ---------------------------------------------------------------------------
# Verbatim snippets and transparent hints
# ---------------------------------------------------------------------------

AGE_CONTEXT_RE = re.compile(
    r"\b(?:aged?|ages)\s*(?:between|from|of|was|were|range)?\s*\d"
    r"|\b\d+(?:\.\d+)?\s*(?:years?|months?|weeks?|days?)\s*(?:old|of age)\b"
    r"|\b(?:mean|median|average)\s+(?:age\s+)?(?:was|of)?\s*\d"
    r"|\b(?:≥|>|>=|under|below|less than)\s*\d+(?:\.\d+)?\s*(?:years?|months?|weeks?|days?)\b",
    flags=re.I,
)

NON_PATIENT_AGE_CONTEXT_RE = re.compile(
    r"\b(?:experience|career|practice|training|qualified|board-certified)\b",
    flags=re.I,
)


def _age_sentence_score(sentence: str) -> int:
    """Score an abstract sentence for patient-age evidence.

    Two points are given only when an explicit pediatric numeric age appears.
    One point is given for a patient-age phrase tied to a human/pediatric noun.
    Zero points means the sentence names a pediatric group but gives no age.
    Clinician experience statements are never treated as patient age.
    """
    if NON_PATIENT_AGE_CONTEXT_RE.search(sentence) and not re.search(
        r"\b(?:patients?|children|child|infants?|neonates?|newborns?|adolescents?)\b[^.]{0,40}\b(?:age|aged)\b",
        sentence,
        re.I,
    ):
        return -1
    if has_any(sentence, PEDS_AGE_PATTERNS):
        return 2
    if not (has_any(sentence, PED_PATTERNS) or has_any(sentence, HUMAN_PATTERNS)):
        return -1
    if AGE_CONTEXT_RE.search(sentence):
        return 1
    return 0 if has_any(sentence, PED_PATTERNS) else -1


def pediatric_age_snippet(rec: Dict[str, Any]) -> str:
    abstract = rec.get("abstract") or ""
    scored: List[Tuple[int, int, str]] = []
    for index, sentence in enumerate(split_sentences(abstract)):
        score = _age_sentence_score(sentence)
        if score < 0:
            continue
        scored.append((score, index, sentence))
    scored.sort(key=lambda item: (-item[0], item[1]))
    if scored:
        # Prefer explicit numeric ages; fall back to pediatric-group sentences.
        return " | ".join(item[2] for item in scored[:4])
    return MISSING


def metrics_snippet(rec: Dict[str, Any]) -> str:
    hits = extract_metric_sentences(rec.get("abstract") or "")
    if not hits:
        return MISSING
    return " | ".join(hits)


def diagnostic_task_hint(rec: Dict[str, Any]) -> str:
    title = rec.get("title") or ""
    abstract = rec.get("abstract") or ""
    for source in (title, abstract):
        labels: List[str] = []
        for label, patterns in TASK_COMPILED:
            if has_any(source, patterns):
                labels.append(label)
        if labels:
            # Keep neonatal/preterm context as a secondary descriptor even when
            # the title names a specific condition (e.g. neonatal sepsis).
            if "Neonatal conditions" not in labels and has_any(abstract, NEONATAL_CONTEXT_PATTERNS):
                labels.append("Neonatal conditions")
            return "; ".join(dedupe_keep_order(labels))
    return MISSING


def ai_model_hint(rec: Dict[str, Any]) -> str:
    text = record_text(rec)
    labels: List[str] = []
    for label, patterns in MODEL_COMPILED:
        if has_any(text, patterns):
            labels.append(label)
    if labels:
        return "; ".join(dedupe_keep_order(labels))
    if has_any(text, AI_PATTERNS):
        return "AI/ML (generic; specific model not stated in abstract)"
    return MISSING


RCT_CONFIRM_PATTERNS = compile_patterns(
    [
        r"\brandomi[sz]ed controlled trial\b",
        r"\brandomly (?:assigned|allocated) (?:to|into) (?:an? )?(?:intervention|treatment|placebo|control)\b",
        r"\brandomi[sz]ed (?:to|into) (?:an? )?(?:intervention|treatment|placebo|control)\b",
    ]
)


def study_type_hint(rec: Dict[str, Any]) -> str:
    title = rec.get("title") or ""
    abstract = rec.get("abstract") or ""
    text = record_text(rec)
    pubtypes = " | ".join(rec.get("pubtypes") or []).lower()
    labels: List[str] = []

    if "randomized controlled trial" in pubtypes and has_any(abstract, RCT_CONFIRM_PATTERNS):
        labels.append("Randomized controlled trial")
    if "congress" in pubtypes or "meeting abstract" in pubtypes:
        labels.append("Conference abstract")

    # Design words in the title are the strongest signal.  In the abstract,
    # ignore future-research and negated sentences (e.g. "no external
    # validation cohort" or "future prospective studies are needed").
    if design_evidence(title, STRONG_PROSPECTIVE_PATTERNS, is_title=True):
        labels.append("Prospective")
    if design_evidence(title, STRONG_RETROSPECTIVE_PATTERNS, is_title=True):
        labels.append("Retrospective")
    if design_evidence(abstract, STRONG_PROSPECTIVE_PATTERNS):
        labels.append("Prospective")
    if design_evidence(abstract, STRONG_RETROSPECTIVE_PATTERNS):
        labels.append("Retrospective")
    if design_evidence(abstract, PROSPECTIVE_DATA_PATTERNS) and "Prospective" not in labels:
        labels.append("Prospectively collected data")

    unambiguous = [
        ("Cross-sectional", [r"\bcross-sectional\b"]),
        ("Case-control", [r"\bcase-control\b"]),
        ("Cohort", [r"\bcohort\b"]),
        ("Secondary analysis", [r"\bsecondary analysis\b"]),
        ("Model development", [r"\bmodel (?:development|derivation)\b", r"\bdevelop\w*\b[^.]{0,50}\b(?:model|classifier|algorithm|pipeline)\b"]),
        ("Cross-validation", [r"\bcross[ -]validation\b", r"\bcross-validated\b"]),
        ("Diagnostic accuracy study", [r"\bdiagnostic accuracy\b"]),
        ("Pilot", [r"\bpilot\b"]),
        ("External validation", [
            r"\bexternal(?:ly)? validat\w*\b",
            r"\bexternal test set\b",
            r"\bexternal cohort\b",
            r"\bexternal (?:dataset|data set|validation set)\b",
        ]),
    ]
    for label, patterns in unambiguous:
        compiled = compile_patterns(patterns)
        if design_evidence(abstract, compiled) or design_evidence(title, compiled, is_title=True):
            labels.append(label)
    return "; ".join(dedupe_keep_order(labels)) if labels else MISSING


# ---------------------------------------------------------------------------
# Ranking (transparent, documented weights)
# ---------------------------------------------------------------------------

PRIORITY_TASKS = {
    "Pneumonia",
    "Sepsis",
    "Meningitis",
    "Tuberculosis",
    "Asthma",
    "Leukemia",
    "Epilepsy",
    "Neonatal conditions",
}


def year_int(rec: Dict[str, Any]) -> int:
    m = re.search(r"(?:19|20)\d{2}", str(rec.get("year") or ""))
    return int(m.group(0)) if m else 0


def compute_flags(rec: Dict[str, Any]) -> Dict[str, Any]:
    text = record_text(rec)
    task = diagnostic_task_hint(rec)
    age_snip = pediatric_age_snippet(rec)
    metric_snip = metrics_snippet(rec)
    lmic = has_any(text, LMIC_PATTERNS)
    external = design_evidence(text, EXTERNAL_VALIDATION_PATTERNS)
    prospective = design_evidence(text, STRONG_PROSPECTIVE_PATTERNS)
    oa = bool(rec.get("oa") or rec.get("pmcid") or rec.get("oa_urls"))
    metric_terms = bool(quantitative_metric_sentences(rec.get("abstract") or ""))
    numeric_metric = bool(metric_terms and re.search(r"\d", metric_snip))
    age_numeric = bool(has_any(age_snip, PEDS_AGE_PATTERNS)) if age_snip != MISSING else False
    priority = any(label in PRIORITY_TASKS for label in task.split("; ")) if task != MISSING else False
    journal = bool(rec.get("journal"))
    sample_size_present = bool(SAMPLE_SIZE_RE.search(text))
    pediatric_only = not has_any(text, ADULT_PATTERNS)

    score = 0
    if lmic:
        score += 5
    if external:
        score += 4
    if prospective:
        score += 3
    if oa:
        score += 2
    if age_numeric and metric_terms:
        score += 2
    elif metric_terms:
        score += 1
    if numeric_metric:
        score += 1
    if priority:
        score += 2
    if journal:
        score += 1
    if sample_size_present:
        score += 1
    if pediatric_only:
        score += 1

    return {
        "score": score,
        "lmic": lmic,
        "external_validation": external,
        "prospective": prospective,
        "open_access": oa,
        "metric_terms": metric_terms,
        "numeric_metric": numeric_metric,
        "age_numeric": age_numeric,
        "priority_condition": priority,
        "journal_present": journal,
        "sample_size_present": sample_size_present,
        "pediatric_only": pediatric_only,
        "task_hint": task,
        "age_snippet": age_snip,
        "metrics_snippet": metric_snip,
    }


def rank_candidates(eligible: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    for rec in eligible:
        rec["_flags"] = compute_flags(rec)
    eligible.sort(
        key=lambda rec: (
            -int(rec["_flags"]["score"]),
            0 if rec["_flags"]["numeric_metric"] else 1,
            0 if rec.get("journal") else 1,
            -year_int(rec),
            0 if rec.get("doi") else 1,
            rec.get("pmid") or "",
            rec.get("title") or "",
        )
    )
    return eligible


# ---------------------------------------------------------------------------
# CSV export
# ---------------------------------------------------------------------------

CANDIDATE_COLUMNS = [
    "Candidate_ID",
    "Source_API",
    "PMID",
    "PMCID",
    "DOI",
    "First_Author",
    "All_Authors",
    "Year",
    "Journal",
    "Title",
    "Study_Type_Hint",
    "Pediatric_Age_Snippet",
    "Diagnostic_Task_Hint",
    "AI_Model_Hint",
    "Metrics_Snippet_From_Abstract",
    "Open_Access_URL",
    "Abstract_Full_Text",
]

EXCLUDED_COLUMNS = [
    "Record_ID",
    "Source_API",
    "PMID",
    "PMCID",
    "DOI",
    "Year",
    "Title",
    "Exclusion_Reason",
    "Exclusion_Detail",
]

PRESCREENED_COLUMNS = [
    "Rank",
    "Candidate_ID",
    "Record_ID",
    "Source_API",
    "PMID",
    "PMCID",
    "DOI",
    "First_Author",
    "Year",
    "Journal",
    "Title",
    "Rank_Score",
    "LMIC_Flag",
    "External_Validation_Flag",
    "Prospective_Flag",
    "Open_Access_Flag",
    "Pediatric_Age_Numeric_Flag",
    "Numeric_Metric_Flag",
    "Priority_Condition_Flag",
    "Pediatric_Only_Flag",
    "Sample_Size_Flag",
    "Diagnostic_Task_Hint",
    "Metrics_Snippet_From_Abstract",
]

PDF_LOG_COLUMNS = [
    "Candidate_ID",
    "PMID",
    "PMCID",
    "DOI",
    "Attempted_URL",
    "Final_URL",
    "HTTP_Status",
    "Content_Type",
    "Bytes",
    "PDF_Valid",
    "Saved_File",
    "Status",
]


def write_csv(path: Path, rows: List[Dict[str, Any]], columns: List[str]) -> None:
    with open(path, "w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow({col: row.get(col, "") for col in columns})


def candidate_row(rec: Dict[str, Any]) -> Dict[str, Any]:
    flags = rec.get("_flags") or compute_flags(rec)
    return {
        "Candidate_ID": rec.get("_candidate_id", ""),
        "Source_API": rec.get("source_api", ""),
        "PMID": rec.get("pmid") or NOT_AVAILABLE,
        "PMCID": rec.get("pmcid") or NOT_AVAILABLE,
        "DOI": rec.get("doi") or NOT_AVAILABLE,
        "First_Author": rec.get("first_author") or NOT_AVAILABLE,
        "All_Authors": rec.get("all_authors") or NOT_AVAILABLE,
        "Year": rec.get("year") or NOT_AVAILABLE,
        "Journal": rec.get("journal") or NOT_AVAILABLE,
        "Title": rec.get("title", ""),
        "Study_Type_Hint": study_type_hint(rec),
        "Pediatric_Age_Snippet": flags.get("age_snippet") or MISSING,
        "Diagnostic_Task_Hint": flags.get("task_hint") or MISSING,
        "AI_Model_Hint": ai_model_hint(rec),
        "Metrics_Snippet_From_Abstract": flags.get("metrics_snippet") or MISSING,
        "Open_Access_URL": rec.get("oa_url") or NOT_AVAILABLE,
        "Abstract_Full_Text": rec.get("abstract", ""),
    }


def excluded_row(rec: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "Record_ID": rec.get("record_id", ""),
        "Source_API": rec.get("source_api", ""),
        "PMID": rec.get("pmid", ""),
        "PMCID": rec.get("pmcid", ""),
        "DOI": rec.get("doi", ""),
        "Year": rec.get("year", ""),
        "Title": rec.get("title", ""),
        "Exclusion_Reason": rec.get("_exclusion_reason", ""),
        "Exclusion_Detail": rec.get("_exclusion_detail", ""),
    }


# ---------------------------------------------------------------------------
# Open-access PDF retrieval
# ---------------------------------------------------------------------------

def candidate_pdf_urls(rec: Dict[str, Any]) -> List[str]:
    urls: List[str] = []
    for url in rec.get("oa_urls") or []:
        if url:
            urls.append(url)
    if rec.get("oa_url"):
        urls.insert(0, rec["oa_url"])
    pmcid = normalize_pmcid(rec.get("pmcid"))
    if pmcid:
        urls.append("https://europepmc.org/articles/%s?pdf=render" % pmcid)
        urls.append("https://www.ncbi.nlm.nih.gov/pmc/articles/%s/pdf/" % pmcid)
    unique = dedupe_keep_order(urls)
    pdf_like = [u for u in unique if ("pdf" in u.lower() or "render" in u.lower() or "download" in u.lower())]
    other = [u for u in unique if u not in pdf_like]
    return pdf_like + other


def safe_suffix(rec: Dict[str, Any]) -> str:
    suffix = rec.get("pmid") or rec.get("year") or "no_id"
    return re.sub(r"[^A-Za-z0-9_.-]", "_", str(suffix))


def download_one_pdf(url: str, target_path: Path) -> Dict[str, Any]:
    result: Dict[str, Any] = {
        "Attempted_URL": url,
        "Final_URL": "",
        "HTTP_Status": "",
        "Content_Type": "",
        "Bytes": 0,
        "PDF_Valid": "NO",
        "Saved_File": "",
        "Status": "",
    }
    resp = None
    part_path = target_path.with_suffix(target_path.suffix + ".part")
    try:
        resp = SESSION.get(
            url,
            stream=True,
            timeout=PDF_TIMEOUT,
            allow_redirects=True,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "application/pdf,application/octet-stream;q=0.9,*/*;q=0.8",
            },
        )
        result["HTTP_Status"] = str(resp.status_code)
        result["Content_Type"] = clean_text(resp.headers.get("Content-Type"))
        result["Final_URL"] = resp.url
        if resp.status_code != 200:
            result["Status"] = "http_error"
            return result

        content_length = resp.headers.get("Content-Length")
        if content_length and content_length.isdigit() and int(content_length) > 80 * 1024 * 1024:
            result["Status"] = "too_large"
            return result

        first_chunk = next(resp.iter_content(chunk_size=8192), b"")
        if b"%PDF" not in first_chunk[:1024]:
            result["Status"] = "not_a_pdf"
            return result

        total = 0
        with open(part_path, "wb") as handle:
            handle.write(first_chunk)
            total += len(first_chunk)
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                handle.write(chunk)
                total += len(chunk)
                if total > 80 * 1024 * 1024:
                    raise ValueError("PDF exceeds 80 MB limit")
        if part_path.stat().st_size < 1024:
            part_path.unlink(missing_ok=True)
            result["Status"] = "too_small"
            return result
        os.replace(part_path, target_path)
        result["Bytes"] = total
        result["PDF_Valid"] = "YES"
        result["Saved_File"] = target_path.name
        result["Status"] = "downloaded"
        return result
    except Exception as exc:
        result["Status"] = "error: %s" % clean_text(repr(exc))[:180]
        try:
            if part_path.exists():
                part_path.unlink()
        except OSError:
            pass
        return result
    finally:
        if resp is not None:
            resp.close()


def download_pdfs(candidates: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    log_rows: List[Dict[str, Any]] = []
    downloaded = 0
    already = 0
    failed = 0
    attempted = 0
    for rec in candidates:
        cid = rec.get("_candidate_id", "")
        target = PDF_DIR / ("%s_%s.pdf" % (cid, safe_suffix(rec)))
        if target.exists() and target.stat().st_size > 1024:
            try:
                with open(target, "rb") as handle:
                    if b"%PDF" in handle.read(1024):
                        already += 1
                        log_rows.append(
                            {
                                "Candidate_ID": cid,
                                "PMID": rec.get("pmid", ""),
                                "PMCID": rec.get("pmcid", ""),
                                "DOI": rec.get("doi", ""),
                                "Attempted_URL": "",
                                "Final_URL": "",
                                "HTTP_Status": "",
                                "Content_Type": "",
                                "Bytes": target.stat().st_size,
                                "PDF_Valid": "YES",
                                "Saved_File": target.name,
                                "Status": "already_exists",
                            }
                        )
                        continue
            except OSError:
                pass
        urls = candidate_pdf_urls(rec)
        if not urls:
            failed += 1
            log_rows.append(
                {
                    "Candidate_ID": cid,
                    "PMID": rec.get("pmid", ""),
                    "PMCID": rec.get("pmcid", ""),
                    "DOI": rec.get("doi", ""),
                    "Attempted_URL": "",
                    "Final_URL": "",
                    "HTTP_Status": "",
                    "Content_Type": "",
                    "Bytes": 0,
                    "PDF_Valid": "NO",
                    "Saved_File": "",
                    "Status": "no_oa_url",
                }
            )
            continue
        success = False
        last_result: Dict[str, Any] = {}
        for url in urls[:5]:
            attempted += 1
            last_result = download_one_pdf(url, target)
            time.sleep(SLEEP_SECONDS)
            if last_result.get("PDF_Valid") == "YES":
                downloaded += 1
                success = True
                log_rows.append(
                    {
                        "Candidate_ID": cid,
                        "PMID": rec.get("pmid", ""),
                        "PMCID": rec.get("pmcid", ""),
                        "DOI": rec.get("doi", ""),
                        **last_result,
                    }
                )
                break
        if not success:
            failed += 1
            log_rows.append(
                {
                    "Candidate_ID": cid,
                    "PMID": rec.get("pmid", ""),
                    "PMCID": rec.get("pmcid", ""),
                    "DOI": rec.get("doi", ""),
                    **(last_result or {}),
                }
            )
        log("  PDF %s: %s" % (cid, "downloaded" if success else "not available"))
    summary = {
        "attempted": attempted,
        "downloaded": downloaded,
        "already_present": already,
        "failed": failed,
        "candidates_processed": len(candidates),
        "pdf_directory": str(PDF_DIR.relative_to(BASE_DIR)),
    }
    return log_rows, summary


# ---------------------------------------------------------------------------
# PRISMA-S log and README
# ---------------------------------------------------------------------------

def build_prisma_payload(
    metas: List[Dict[str, Any]],
    total_records: int,
    duplicates_removed: int,
    duplicate_groups: int,
    unique_records: List[Dict[str, Any]],
    excluded: List[Dict[str, Any]],
    eligible: List[Dict[str, Any]],
    top: List[Dict[str, Any]],
    pdf_summary: Dict[str, Any],
    top_n_requested: int,
) -> Dict[str, Any]:
    total_hits = sum(int(m.get("total_hits", 0) or 0) for m in metas)
    total_fetched = sum(int(m.get("records_fetched", 0) or 0) for m in metas)
    excluded_counter = Counter(r.get("_exclusion_reason", "") for r in excluded)
    excluded_by_reason = {
        reason: count
        for reason, count in sorted(excluded_counter.items(), key=lambda item: (-item[1], item[0]))
        if reason
    }
    top_with_id = sum(1 for r in top if r.get("doi") or r.get("pmid"))
    eligible_numeric = sum(1 for r in eligible if (r.get("_flags") or {}).get("numeric_metric"))
    eligible_with_id = sum(1 for r in eligible if r.get("doi") or r.get("pmid"))
    top_years = [year_int(r) for r in top if year_int(r)]
    source_distribution = Counter()
    for rec in top:
        for source in str(rec.get("source_api", "")).split("; "):
            if source:
                source_distribution[source] += 1
    task_distribution = Counter()
    for rec in top:
        task = (rec.get("_flags") or {}).get("task_hint") or MISSING
        task_distribution[task] += 1

    try:
        import hashlib
        script_sha256 = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    except Exception:
        script_sha256 = ""

    return {
        "review": {
            "title": "Artificial Intelligence-Assisted Decision Support Systems (AI-DSS) in Pediatric Diagnostics: Systematic Review",
            "objective": "Retrieve verified real-world clinical studies on AI-DSS in pediatric diagnostics (2015-2026), prioritizing acute pediatric conditions and low-resource/LMIC settings.",
            "data_sources": ["PubMed / NCBI E-utilities", "Europe PMC REST API", "OpenAlex Works API"],
            "retrieval_principle": "No citation, author, DOI, PMID, sample size, age range, sensitivity, specificity, AUC, or confidence interval is manually entered. Every record originates from a live API response.",
            "missing_value_marker": MISSING,
        },
        "execution": {
            "execution_date_utc": utc_date(),
            "execution_timestamp_start_utc": API_STATE.get("started_utc") or utc_now(),
            "execution_timestamp_end_utc": utc_now(),
            "script": Path(__file__).name,
            "script_sha256": script_sha256,
            "python_version": sys.version.split()[0],
            "requests_version": requests.__version__,
            "lxml_version": getattr(etree, "__version__", ""),
            "pandas_available": pd is not None,
        },
        "databases": metas,
        "deduplication": {
            "total_records_fetched": total_fetched,
            "duplicates_removed": duplicates_removed,
            "duplicate_groups": duplicate_groups,
            "unique_records_remaining": len(unique_records),
            "method": "Union-find matching on normalized DOI (case-insensitive, URL prefix stripped) and PMID. Records sharing either identifier were merged; bibliographic fields came from the API record with the most complete abstract/authors, and OA URLs were unioned. No external or manually entered records were added.",
        },
        "screening": {
            "unique_records_screened": len(unique_records),
            "excluded_total": len(excluded),
            "excluded_by_reason": excluded_by_reason,
            "retained_after_prescreening": len(eligible),
            "retention_criteria": [
                "Explicit pediatric population term in the title, or in an abstract sentence outside future-work/limitation text (child/children, infant, neonate/newborn, adolescent, pediatric patient/cohort, or pediatric age expression).",
                "Explicit AI/ML term tied to the study methods (title, specific model term, or AI/ML method sentence), not only a future recommendation.",
                "Explicit diagnostic/decision-support term in title/abstract or MeSH metadata.",
                "A numeric diagnostic performance result in the abstract using one of the protocol metrics: sensitivity, specificity, AUC, AUROC, ROC, diagnostic accuracy, F1, PPV, or NPV. A design phrase alone (e.g. 'diagnostic accuracy study') does not qualify; bare 'accuracy' without 'diagnostic' is not accepted.",
                "Evidence of a real clinical cohort or patient sample (sample-size phrase, cohort/registry, clinical database, or EHR), not a purely computational/public-omics reanalysis.",
                "At least one valid DOI or PMID.",
            ],
            "exclusion_criteria": [
                "Editorial/Letter/Comment/Erratum (not a primary study).",
                "Preprint (not peer-reviewed).",
                "Review/meta-analysis/viewpoint/perspective (not a primary study).",
                "Guideline/Consensus/Position document (not a primary study).",
                "Survey/questionnaire/awareness/adoption/roadmap article (not a primary clinical study).",
                "Conference abstract without abstract.",
                "No abstract available (cannot verify eligibility).",
                "Animal study.",
                "Adult-only population.",
                "No explicit pediatric population term.",
                "No AI/ML term identified.",
                "AI/ML mention not tied to study methods.",
                "Not a diagnostic/decision-support study.",
                "Public omics dataset reanalysis without a described clinical cohort.",
                "No clinical cohort or sample size described.",
                "Prognostic/outcome-only study without a diagnostic/detection/classification/screening/triage task.",
                "No numeric diagnostic performance result in abstract.",
                "No valid DOI or PMID.",
            ],
            "eligible_with_numeric_metric": eligible_numeric,
            "eligible_with_doi_or_pmid": eligible_with_id,
            "eligible_pediatric_only": sum(1 for r in eligible if (r.get("_flags") or {}).get("pediatric_only")),
            "eligible_with_sample_size": sum(1 for r in eligible if (r.get("_flags") or {}).get("sample_size_present")),
        },
        "selection": {
            "top_n_requested": top_n_requested,
            "top_n_exported": len(top),
            "candidate_ids": [r.get("_candidate_id", "") for r in top],
            "top_candidates_with_doi_or_pmid": top_with_id,
            "top_candidate_year_range": [min(top_years), max(top_years)] if top_years else [],
            "top_candidate_source_distribution": dict(source_distribution),
            "top_candidate_task_distribution": dict(task_distribution),
        },
        "ranking_scheme": {
            "LMIC_or_low_resource_setting": 5,
            "external_validation": 4,
            "prospective_design": 3,
            "open_access_full_text": 2,
            "clear_pediatric_age_plus_metric_terms": 2,
            "numeric_metric_bonus": 1,
            "priority_acute_pediatric_condition": 2,
            "journal_metadata_present": 1,
            "explicit_sample_size_present": 1,
            "pediatric_only_population": 1,
            "tie_breakers": [
                "Higher score first",
                "Numeric diagnostic metric present",
                "Journal metadata present",
                "More recent publication year",
                "DOI present",
                "PMID",
                "Title",
            ],
            "notes": "Flags are based only on explicit keyword/age expressions in the API-provided title/abstract. LMIC ranking uses explicit low-resource phrases or country names; it does not infer setting from author affiliation.",
        },
        "pdf_downloads": pdf_summary,
        "prisma_2020_flow": {
            "records_identified_from_databases": total_hits,
            "records_fetched": total_fetched,
            "records_not_retrieved": max(0, total_hits - total_fetched),
            "duplicates_removed": duplicates_removed,
            "records_screened": len(unique_records),
            "records_excluded_at_prescreening": len(excluded),
            "candidates_retained_after_prescreening": len(eligible),
            "top_candidates_selected": len(top),
            "open_access_pdfs_downloaded": int(pdf_summary.get("downloaded", 0) or 0),
        },
        "api_requests": {
            "total_requests": API_STATE.get("requests", 0),
            "by_source": dict(API_STATE.get("by_source", {})),
            "errors": API_STATE.get("errors", []),
        },
        "caveats": [
            "Europe PMC's REST parser returned internally inconsistent counts when MeSH clauses were added (a supposed superset returned fewer hits; the DSS MeSH term containing a comma triggered a broad fallback). The verified title/abstract equivalent query was used; OPEN_ACCESS:y, PUB_YEAR, and English filters were applied exactly.",
            "OpenAlex abstracts are reconstructed verbatim from the API's abstract_inverted_index; no abstract text is invented.",
            "Diagnostic metrics and age snippets are extracted only from the retrieved abstract. If a field is absent, it is marked NOT_IN_ABSTRACT_CHECK_FULLTEXT; full-text/PDF verification is left to the reviewer. Age snippets require an explicit patient-age or pediatric-age-group phrase; clinician experience years are not treated as patient age.",
            "Reviews, meta-analyses, viewpoints, editorials, letters, guidelines, protocols, surveys/questionnaires, preprints, and animal-only studies were excluded as not peer-reviewed primary clinical studies.",
            "A retained study must report a numeric value for one of the protocol metrics (sensitivity, specificity, AUC/AUROC/ROC, diagnostic accuracy, F1, PPV, NPV). Bare accuracy, kappa, error rate, or a design phrase alone is not sufficient.",
            "A retained study must describe a real clinical cohort/patient sample. Public omics reanalyses (e.g. GEO/GSE-only bioinformatics papers) and computational studies without a clinical sample size are excluded as not real-world clinical studies.",
            "Titles that only predict future risk of a chronic condition (e.g. childhood obesity, high myopia, gingivitis, bronchopulmonary dysplasia), treatment response or therapeutic efficacy, or a postoperative/surgical risk-calculator outcome, without a current diagnostic/detection/screening/triage/decision-support task, were excluded as prognostic/outcome-only. Acute risk-stratification and decision-support studies that report diagnostic metrics were retained.",
            "Repository deposits and public benchmark datasets without a recruited clinical cohort were excluded: Zenodo/institutional-repository items (e.g. DOIs under 10.5281) as not peer-reviewed primary studies, and studies training on named public datasets (e.g. Kaggle benchmarks or 'a dataset of N images') without describing a recruited clinical cohort.",
            "The liver-disease severity score 'Child-Pugh' is masked before pediatric-term matching so it cannot be mistaken for a pediatric population term.",
            "Pediatric population terms and AI/ML method terms are required outside future-work/limitation sentences. This prevents adult studies that mention children only as future research, or diagnostic studies that mention AI only as a future recommendation, from entering the candidate corpus.",
            "OpenAlex uses a shared free daily API budget; if the budget is exhausted mid-retrieval, the log records a partial status and the exact number of records not retrieved.",
            "The Year column is copied verbatim from the API. A few recently published Elsevier articles carry a print-issue year of 2027 while their electronic publication (and the date filter that retrieved them) falls within 2015-2026; such records are retained because the search date filter is authoritative, and the exact API-reported year is preserved.",
        ],
    }


def write_readme(
    prisma: Dict[str, Any],
    excluded_by_reason: Dict[str, int],
    top: List[Dict[str, Any]],
    pdf_summary: Dict[str, Any],
) -> None:
    flow = prisma["prisma_2020_flow"]
    lines: List[str] = []
    lines.append("EPAG AI-DSS PEDIATRIC REVIEW - REAL-CORPUS RETRIEVAL SUMMARY")
    lines.append("=" * 78)
    lines.append("Generated (UTC): %s" % prisma["execution"]["execution_timestamp_end_utc"])
    lines.append("Script: %s" % prisma["execution"]["script"])
    lines.append("")
    lines.append("PRISMA 2020 FLOW COUNTS")
    lines.append("-" * 78)
    lines.append("Records identified from databases ....... %d" % flow["records_identified_from_databases"])
    lines.append("Records fetched .......................... %d" % flow["records_fetched"])
    lines.append("Records not retrieved .................... %d" % flow["records_not_retrieved"])
    lines.append("Duplicates removed ....................... %d" % flow["duplicates_removed"])
    lines.append("Unique records screened .................. %d" % flow["records_screened"])
    lines.append("Excluded at pre-screening ................ %d" % flow["records_excluded_at_prescreening"])
    lines.append("Candidates retained after pre-screening .. %d" % flow["candidates_retained_after_prescreening"])
    lines.append("Top candidates exported .................. %d" % flow["top_candidates_selected"])
    lines.append("Open-access PDFs downloaded .............. %d" % flow["open_access_pdfs_downloaded"])
    lines.append("")
    lines.append("SOURCE COUNTS")
    lines.append("-" * 78)
    for meta in prisma["databases"]:
        lines.append(
            "%-18s hits=%-7s fetched=%-7s status=%s"
            % (meta.get("database", ""), meta.get("total_hits", 0), meta.get("records_fetched", 0), meta.get("status", ""))
        )
    lines.append("")
    lines.append("EXCLUSIONS AT PRE-SCREENING")
    lines.append("-" * 78)
    for reason, count in excluded_by_reason.items():
        lines.append("%-62s %5d" % (reason, count))
    lines.append("")
    lines.append("TOP %d CANDIDATES" % len(top))
    lines.append("-" * 78)
    for rec in top:
        lines.append(
            "%s | PMID %s | %s | %s"
            % (
                rec.get("_candidate_id", ""),
                rec.get("pmid") or "NA",
                rec.get("year") or "NA",
                (rec.get("title") or "")[:110],
            )
        )
    lines.append("")
    lines.append("PDF RETRIEVAL")
    lines.append("-" * 78)
    lines.append("Candidates processed .................... %d" % pdf_summary.get("candidates_processed", 0))
    lines.append("Downloaded .............................. %d" % pdf_summary.get("downloaded", 0))
    lines.append("Already present ......................... %d" % pdf_summary.get("already_present", 0))
    lines.append("Failed / unavailable .................... %d" % pdf_summary.get("failed", 0))
    lines.append("PDF directory ........................... %s" % pdf_summary.get("pdf_directory", "pediatric_ai_real_corpus/pdfs"))
    lines.append("")
    lines.append("FILES")
    lines.append("-" * 78)
    lines.append("prisma_s_search_log.json ................ exact queries, hit counts, dedup and screening log")
    lines.append("verified_pediatric_ai_candidates.csv .... top %d verified candidates" % len(top))
    lines.append("excluded_records_log.csv ................ every excluded unique record with reason")
    lines.append("prescreened_eligible_candidates.csv ..... full eligible pool and rank scores (audit)")
    lines.append("pdf_download_log.csv .................... per-URL PDF retrieval log (audit)")
    lines.append("pdfs/ ................................... downloaded open-access PDFs")
    lines.append("")
    lines.append("IMPORTANT NOTES")
    lines.append("-" * 78)
    for caveat in prisma.get("caveats", []):
        lines.append("- %s" % caveat)
    lines.append("- This corpus is independent of the pre-existing Additional_file_1 table; no")
    lines.append("  citation or metric was copied from that file or any other local document.")
    lines.append("")
    (OUT_DIR / "README_SUMMARY.txt").write_text("\n".join(lines), encoding="utf-8")


# ---------------------------------------------------------------------------
# Main pipeline
# ---------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Zero-hallucination pediatric AI-DSS literature retrieval pipeline."
    )
    parser.add_argument("--no-pdfs", action="store_true", help="Skip open-access PDF downloads.")
    parser.add_argument(
        "--max-openalex-records",
        type=int,
        default=None,
        help="Optional cap on OpenAlex records fetched (for testing).",
    )
    parser.add_argument(
        "--top-n",
        type=int,
        default=TOP_N_DEFAULT,
        help="Number of top verified candidates to export (default 35).",
    )
    args = parser.parse_args()

    API_STATE["started_utc"] = utc_now()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PDF_DIR.mkdir(parents=True, exist_ok=True)

    log("=" * 78)
    log("EPAG AI-DSS PEDIATRIC REVIEW - LIVE-API RETRIEVAL")
    log("Started (UTC): %s" % API_STATE["started_utc"])
    log("Output: %s" % OUT_DIR)
    log("=" * 78)

    all_records: List[Dict[str, Any]] = []
    metas: List[Dict[str, Any]] = []

    try:
        recs, meta = fetch_pubmed()
        all_records.extend(recs)
        metas.append(meta)
    except Exception as exc:
        log("PubMed source failed: %r" % exc)
        metas.append(
            {
                "database": "PubMed",
                "api": "NCBI E-utilities esearch + efetch",
                "endpoint": "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/",
                "query": PUBMED_QUERY,
                "total_hits": 0,
                "records_fetched": 0,
                "records_not_retrieved": 0,
                "retrieved_at_utc": utc_now(),
                "status": "failed",
                "error": repr(exc),
            }
        )
        API_STATE["errors"].append({"source": "PubMed", "error": repr(exc), "at_utc": utc_now()})

    try:
        recs, meta = fetch_epmc()
        all_records.extend(recs)
        metas.append(meta)
    except Exception as exc:
        log("Europe PMC source failed: %r" % exc)
        metas.append(
            {
                "database": "Europe PMC",
                "api": "Europe PMC REST searchPOST",
                "endpoint": EPMC_SEARCH_POST,
                "query": EPMC_QUERY,
                "total_hits": 0,
                "records_fetched": 0,
                "records_not_retrieved": 0,
                "retrieved_at_utc": utc_now(),
                "status": "failed",
                "error": repr(exc),
            }
        )
        API_STATE["errors"].append({"source": "Europe PMC", "error": repr(exc), "at_utc": utc_now()})

    try:
        recs, meta = fetch_openalex(max_records=args.max_openalex_records)
        all_records.extend(recs)
        metas.append(meta)
    except Exception as exc:
        log("OpenAlex source failed: %r" % exc)
        metas.append(
            {
                "database": "OpenAlex",
                "api": "OpenAlex Works API",
                "endpoint": OPENALEX_URL,
                "query": OPENALEX_FILTER,
                "total_hits": 0,
                "records_fetched": 0,
                "records_not_retrieved": 0,
                "retrieved_at_utc": utc_now(),
                "status": "failed",
                "error": repr(exc),
            }
        )
        API_STATE["errors"].append({"source": "OpenAlex", "error": repr(exc), "at_utc": utc_now()})

    if not all_records:
        log("No records were retrieved from any source. Aborting.")
        return 1

    log("")
    log("Deduplicating %d fetched records..." % len(all_records))
    unique_records, duplicates_removed, duplicate_groups = deduplicate_records(all_records)
    log(
        "Unique records: %d | duplicates removed: %d | duplicate groups: %d"
        % (len(unique_records), duplicates_removed, duplicate_groups)
    )

    for index, rec in enumerate(unique_records, start=1):
        rec["record_id"] = "R%04d" % index

    log("")
    log("Pre-screening unique records...")
    excluded: List[Dict[str, Any]] = []
    eligible: List[Dict[str, Any]] = []
    for rec in unique_records:
        keep, reason, detail = screen_record(rec)
        if keep:
            eligible.append(rec)
        else:
            rec["_exclusion_reason"] = reason
            rec["_exclusion_detail"] = detail
            excluded.append(rec)
    log("Eligible after pre-screening: %d | excluded: %d" % (len(eligible), len(excluded)))

    rank_candidates(eligible)
    top = eligible[: max(0, args.top_n)]
    for index, rec in enumerate(top, start=1):
        rec["_candidate_id"] = "C%03d" % index
    log("Top candidates selected: %d" % len(top))
    if len(top) < 25:
        log("WARNING: fewer than 25 candidates passed pre-screening. Inspect the exclusion log before using this corpus.")

    candidate_rows = [candidate_row(rec) for rec in top]
    excluded_sorted = sorted(
        excluded,
        key=lambda rec: (rec.get("_exclusion_reason", ""), -year_int(rec), rec.get("title", "")),
    )
    excluded_rows = [excluded_row(rec) for rec in excluded_sorted]

    prescreened_rows: List[Dict[str, Any]] = []
    for rank, rec in enumerate(eligible, start=1):
        flags = rec.get("_flags") or compute_flags(rec)
        prescreened_rows.append(
            {
                "Rank": rank,
                "Candidate_ID": rec.get("_candidate_id", ""),
                "Record_ID": rec.get("record_id", ""),
                "Source_API": rec.get("source_api", ""),
                "PMID": rec.get("pmid", ""),
                "PMCID": rec.get("pmcid", ""),
                "DOI": rec.get("doi", ""),
                "First_Author": rec.get("first_author", ""),
                "Year": rec.get("year", ""),
                "Journal": rec.get("journal", ""),
                "Title": rec.get("title", ""),
                "Rank_Score": flags.get("score", 0),
                "LMIC_Flag": "YES" if flags.get("lmic") else "NO",
                "External_Validation_Flag": "YES" if flags.get("external_validation") else "NO",
                "Prospective_Flag": "YES" if flags.get("prospective") else "NO",
                "Open_Access_Flag": "YES" if flags.get("open_access") else "NO",
                "Pediatric_Age_Numeric_Flag": "YES" if flags.get("age_numeric") else "NO",
                "Numeric_Metric_Flag": "YES" if flags.get("numeric_metric") else "NO",
                "Priority_Condition_Flag": "YES" if flags.get("priority_condition") else "NO",
                "Pediatric_Only_Flag": "YES" if flags.get("pediatric_only") else "NO",
                "Sample_Size_Flag": "YES" if flags.get("sample_size_present") else "NO",
                "Diagnostic_Task_Hint": flags.get("task_hint", MISSING),
                "Metrics_Snippet_From_Abstract": flags.get("metrics_snippet", MISSING),
            }
        )

    candidate_path = OUT_DIR / "verified_pediatric_ai_candidates.csv"
    excluded_path = OUT_DIR / "excluded_records_log.csv"
    prescreened_path = OUT_DIR / "prescreened_eligible_candidates.csv"
    pdf_log_path = OUT_DIR / "pdf_download_log.csv"

    write_csv(candidate_path, candidate_rows, CANDIDATE_COLUMNS)
    write_csv(excluded_path, excluded_rows, EXCLUDED_COLUMNS)
    write_csv(prescreened_path, prescreened_rows, PRESCREENED_COLUMNS)

    if args.no_pdfs:
        pdf_rows = []
        pdf_summary = {
            "attempted": 0,
            "downloaded": 0,
            "already_present": 0,
            "failed": 0,
            "candidates_processed": 0,
            "pdf_directory": str(PDF_DIR.relative_to(BASE_DIR)),
            "status": "skipped_by_flag",
        }
        log("PDF download skipped (--no-pdfs).")
    else:
        log("")
        log("Downloading open-access PDFs...")
        pdf_rows, pdf_summary = download_pdfs(top)
        pdf_summary["status"] = "complete"

    write_csv(pdf_log_path, pdf_rows, PDF_LOG_COLUMNS)

    prisma = build_prisma_payload(
        metas=metas,
        total_records=len(all_records),
        duplicates_removed=duplicates_removed,
        duplicate_groups=duplicate_groups,
        unique_records=unique_records,
        excluded=excluded,
        eligible=eligible,
        top=top,
        pdf_summary=pdf_summary,
        top_n_requested=args.top_n,
    )
    prisma_path = OUT_DIR / "prisma_s_search_log.json"
    with open(prisma_path, "w", encoding="utf-8") as handle:
        json.dump(prisma, handle, ensure_ascii=False, indent=2)

    write_readme(prisma, prisma["screening"]["excluded_by_reason"], top, pdf_summary)

    # ------------------------------------------------------------------
    # Validation
    # ------------------------------------------------------------------
    log("")
    log("Validating candidate CSV...")
    if pd is not None:
        df = pd.read_csv(candidate_path, encoding="utf-8-sig", keep_default_na=False)
        log("Candidate rows: %d" % len(df))
        valid_id = df.apply(
            lambda row: (
                re.match(r"^10\.\d{4,9}/\S+$", str(row.get("DOI", ""))) is not None
                or str(row.get("PMID", "")).isdigit()
            ),
            axis=1,
        )
        log("Rows with a format-valid DOI or numeric PMID: %d/%d" % (int(valid_id.sum()), len(df)))
        empty_title = int((df["Title"].astype(str).str.strip() == "").sum())
        empty_abstract = int((df["Abstract_Full_Text"].astype(str).str.strip() == "").sum())
        log("Rows with empty title: %d | empty abstract: %d" % (empty_title, empty_abstract))
        for _idx, row in df.head(5).iterrows():
            log(
                "  %s | PMID %s | %s"
                % (row.get("Candidate_ID", ""), row.get("PMID", ""), str(row.get("Title", ""))[:95])
            )
        if len(df) < 25:
            log("WARNING: candidate CSV has fewer than 25 rows.")
        if int(valid_id.sum()) < len(df):
            log("WARNING: some candidates lack a format-valid DOI/PMID.")
    else:
        with open(candidate_path, "r", encoding="utf-8-sig", newline="") as handle:
            rows = list(csv.DictReader(handle))
        log("Candidate rows: %d" % len(rows))
        valid = sum(
            1
            for row in rows
            if re.match(r"^10\.\d{4,9}/\S+$", row.get("DOI", "")) or row.get("PMID", "").isdigit()
        )
        log("Rows with a format-valid DOI or numeric PMID: %d/%d" % (valid, len(rows)))

    log("")
    log("=" * 78)
    log("DONE")
    log("PRISMA-S log: %s" % prisma_path)
    log("Candidates: %s" % candidate_path)
    log("Excluded log: %s" % excluded_path)
    log("PDFs: %s" % PDF_DIR)
    log("")
    log("PRISMA 2020 summary counts:")
    log(json.dumps(prisma["prisma_2020_flow"], indent=2, ensure_ascii=False))
    log("")
    log("Top-candidate source distribution: %s" % json.dumps(prisma["selection"]["top_candidate_source_distribution"], ensure_ascii=False))
    log("Top-candidate task distribution: %s" % json.dumps(prisma["selection"]["top_candidate_task_distribution"], ensure_ascii=False))
    log("=" * 78)
    return 0


if __name__ == "__main__":
    sys.exit(main())
