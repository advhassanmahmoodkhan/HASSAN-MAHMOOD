import type { LegalModuleId, LegalResearchRequest, PunjabForum } from '../types/legal';

export interface LegalModuleConfig {
  id: LegalModuleId;
  number: string;
  title: string;
  shortTitle: string;
  description: string;
  primaryInputLabel: string;
  primaryInputPlaceholder: string;
  questionsLabel: string;
  questionsPlaceholder: string;
  requiresCitationOrUrl?: boolean;
  requiresDraftingType?: boolean;
  sampleRequest: Omit<LegalResearchRequest, 'moduleId'>;
}

export const PUNJAB_FORUMS: PunjabForum[] = [
  'Punjab District Judiciary — Magistrate (Sec. 30)',
  'Punjab District Judiciary — Sessions / ASJ Court',
  'Punjab Special Court (CNSA / ATC / PECA)',
  'Lahore High Court (Principal Seat / Benches)',
  'Supreme Court of Pakistan',
];

export const LEGAL_MODULES: LegalModuleConfig[] = [
  {
    id: 'legal_research',
    number: '01',
    title: 'Legal Research',
    shortTitle: 'Legal Research',
    description: 'General Pakistan criminal law & procedure research anchored to Pakistan Code, Punjab Gazette, LHC & Supreme Court.',
    primaryInputLabel: 'Facts & Procedural Posture',
    primaryInputPlaceholder: 'Enter brief case facts, police station/district in Punjab, stage of trial or investigation, and procedural context...',
    questionsLabel: 'Legal Questions to Research',
    questionsPlaceholder: 'e.g., Scope of Section 22-A/22-B CrPC before Justice of Peace in Punjab when a cross-version is alleged...',
    sampleRequest: {
      matterTitle: 'Cross-Version Recording u/s 22-A CrPC — Lahore',
      forum: 'Punjab District Judiciary — Sessions / ASJ Court',
      offenceSections: 'Sections 324, 337-F(iii), 148, 149 PPC · Sec 22-A/22-B CrPC',
      factsAndContext:
        'Applicant sustained blunt and firearm injuries in an occurrence dated 14-09-2026 within Police Station Township, Lahore. Police registered FIR on the opposite party’s statement but refused to record the applicant’s cross-version despite an MLC issued by Jinnah Hospital, Lahore.',
      specificQuestions:
        'What are the legal parameters governing an Ex-Officio Justice of Peace u/s 22-A(6) CrPC when directing police to record a cross-version, and how do Lahore High Court and Supreme Court precedents treat delay or counter-versions?',
      includeUrdu: true,
    },
  },
  {
    id: 'criminal_case_analysis',
    number: '02',
    title: 'Criminal Case Analysis',
    shortTitle: 'Case Analysis',
    description: 'Structured separation of established facts, allegations, disputed facts, prosecution/defence arguments, and trial strategy.',
    primaryInputLabel: 'Case Summary & Record Material',
    primaryInputPlaceholder: 'Summarize FIR allegations, medico-legal findings, recoveries, 161 CrPC statements, and current stage...',
    questionsLabel: 'Specific Analytical Focus',
    questionsPlaceholder: 'e.g., Assess maintainability of charge u/s 302 vs 322 PPC or viability of Section 265-K CrPC acquittal...',
    sampleRequest: {
      matterTitle: 'Trial Defence Evaluation — FIR No. 412/26, Multan',
      forum: 'Punjab District Judiciary — Sessions / ASJ Court',
      offenceSections: 'Sections 302, 34 PPC',
      factsAndContext:
        'Accused was nominated in FIR registered after a 9-hour delay at PS Cantt Multan for allegedly firing a fatal single shot during a sudden altercation over boundary demarcation. Post-mortem notes a single entry wound without blackening. No independent private witness from the bazaar joined recovery proceedings of the alleged pistol.',
      specificQuestions:
        'Separate established record facts from disputed allegations, evaluate sudden fight / Exception 4 to Section 300 PPC, and outline defence strategy.',
      includeUrdu: false,
    },
  },
  {
    id: 'statutory_research',
    number: '03',
    title: 'Statutory Research',
    shortTitle: 'Statutory Research',
    description: 'Verify exact wording, Punjab amendments, and Gazette notifications across PPC, CrPC, QSO, CNSA, PECA, and Punjab Acts.',
    primaryInputLabel: 'Statutory Provision & Context',
    primaryInputPlaceholder: 'Specify Act/Ordinance, section numbers, and whether federal or Punjab provincial amendments apply...',
    questionsLabel: 'Statutory Interpretation & Amendment Query',
    questionsPlaceholder: 'e.g., Verify Punjab amendment to Section 337 / Section 497 CrPC / Punjab Control of Narcotic Substances framework...',
    sampleRequest: {
      matterTitle: 'Punjab Narcotics Legislation & CrPC Application',
      forum: 'Punjab Special Court (CNSA / ATC / PECA)',
      offenceSections: 'Section 9(1) CNSA / Punjab Control of Narcotic Substances Act 2024',
      factsAndContext:
        'Client arrested in Rawalpindi with alleged 1,250 grams charas. Need verification of current statutory framework applicable in Punjab (whether Federal CNSA 1997 as amended or Punjab Control of Narcotic Substances Act 2024 governs trial and bail).',
      specificQuestions:
        'Verify official statutory text/status from Pakistan Code and Punjab Laws, sentencing slabs, and applicability of Section 103 CrPC.',
      includeUrdu: true,
    },
  },
  {
    id: 'case_law_research',
    number: '04',
    title: 'Case Law Research',
    shortTitle: 'Case Law',
    description: 'Search Supreme Court of Pakistan & Lahore High Court jurisprudence, distinguishing binding precedent from persuasive authority.',
    primaryInputLabel: 'Legal Proposition & Factual Matrix',
    primaryInputPlaceholder: 'Describe the exact legal point or factual scenario for precedent research in Punjab courts...',
    questionsLabel: 'Precedent Points Required',
    questionsPlaceholder: 'e.g., Principles for granting post-arrest bail on rule of consistency or delayed FIR in hurt cases...',
    sampleRequest: {
      matterTitle: 'Bail on Rule of Consistency & Further Inquiry',
      forum: 'Lahore High Court (Principal Seat / Benches)',
      offenceSections: 'Sections 324, 337-F(v), 34 PPC · Sec 497(2) CrPC',
      factsAndContext:
        'Co-accused ascribed identical ineffective firing role was granted post-arrest bail by the High Court. Petitioner seeks bail before the Lahore High Court on rule of consistency and absence of specific injury.',
      specificQuestions:
        'Identify verified Supreme Court of Pakistan and Lahore High Court principles on rule of consistency and further inquiry under Section 497(2) CrPC.',
      includeUrdu: false,
    },
  },
  {
    id: 'judgment_verification',
    number: '05',
    title: 'Judgment Verification',
    shortTitle: 'Verify Judgment',
    description: 'Verify a citation, case title, court, decision date, or official judgment URL against official Pakistan repositories.',
    primaryInputLabel: 'Quoted Proposition or Claimed Ratio',
    primaryInputPlaceholder: 'Paste the legal proposition, paragraph, or opposing counsel’s claimed holding to audit...',
    questionsLabel: 'Verification Scope',
    questionsPlaceholder: 'e.g., Confirm whether the citation exists, matches the court and date, and supports the claimed proposition...',
    requiresCitationOrUrl: true,
    sampleRequest: {
      matterTitle: 'Verify Opposing Counsel Authority Citation',
      forum: 'Supreme Court of Pakistan',
      offenceSections: 'Section 497 CrPC · Bail in Prohibitory Clause',
      factsAndContext:
        'Opposing counsel relies on a cited precedent claiming that mere nomination in an FIR bars post-arrest bail even where medical evidence contradicts ocular account.',
      specificQuestions:
        'Check official Supreme Court / LHC records for the cited case or URL, confirm exact holding, and mark verification status transparently.',
      citationOrUrlToVerify: 'https://www.supremecourt.gov.pk/',
      includeUrdu: false,
    },
  },
  {
    id: 'bail_strategy',
    number: '06',
    title: 'Bail Strategy',
    shortTitle: 'Bail Strategy',
    description: 'Pre-arrest (Sec. 498) & post-arrest (Sec. 497) bail strategy for Magistrate, Sessions Court, and Lahore High Court.',
    primaryInputLabel: 'Accused Role, Custody Status & FIR Summary',
    primaryInputPlaceholder: 'Specify pre-arrest or post-arrest, date of arrest, judicial lock-up, role in FIR, MLC, and prior bail orders...',
    questionsLabel: 'Bail Grounds & Forum Questions',
    questionsPlaceholder: 'e.g., Assess mala fide for pre-arrest bail u/s 498 CrPC or statutory delay / further inquiry u/s 497(2) CrPC...',
    sampleRequest: {
      matterTitle: 'Post-Arrest Bail Petition — PS Model Town, Gujranwala',
      forum: 'Punjab District Judiciary — Sessions / ASJ Court',
      offenceSections: 'Sections 489-F, 420 PPC',
      factsAndContext:
        'Accused is in judicial custody for 45 days in an FIR under Section 489-F PPC involving a cheque of PKR 2.5 million. No prior conviction. Civil suit for rendition of accounts between business partners was filed three months prior to the FIR.',
      specificQuestions:
        'Formulate post-arrest bail strategy: non-prohibitory clause rule, business dispute / civil litigation pendency, and conditions for surety.',
      includeUrdu: true,
    },
  },
  {
    id: 'fir_challan_analysis',
    number: '07',
    title: 'FIR & Challan Analysis',
    shortTitle: 'FIR & Challan',
    description: 'Audit FIR (Sec. 154 CrPC) & Police Report/Challan (Sec. 173 CrPC) for delay, jurisdiction, defects, and discharge/acquittal grounds.',
    primaryInputLabel: 'FIR Contents & Challan / Investigation Details',
    primaryInputPlaceholder: 'Provide FIR date/time, occurrence date/time, delay explanation, 161 statements summary, site plan, and 173 CrPC report status...',
    questionsLabel: 'Procedural & Evidentiary Defects to Audit',
    questionsPlaceholder: 'e.g., Evaluate non-submission of challan within 14 days u/s 173 CrPC, discharge u/s 63/169 CrPC, or framing of charge...',
    sampleRequest: {
      matterTitle: 'Challan Audit u/s 173 CrPC — PS Saddar Faisalabad',
      forum: 'Punjab District Judiciary — Magistrate (Sec. 30)',
      offenceSections: 'Sections 381-A, 411 PPC · Sec 173 CrPC',
      factsAndContext:
        'FIR registered after 6 days unexplained delay regarding alleged motorcycle theft. Police submitted incomplete challan after 45 days without CDR or CCTV forensic report from PFSA. Recovery memo lacks two independent witnesses from the locality u/s 103 CrPC.',
      specificQuestions:
        'Analyze defects in investigation and challan u/s 173 CrPC, evidentiary value of police-only recovery, and pre-trial remedies u/s 249-A CrPC.',
      includeUrdu: false,
    },
  },
  {
    id: 'evidence_witness_analysis',
    number: '08',
    title: 'Evidence & Witness Analysis',
    shortTitle: 'Evidence & Witnesses',
    description: 'Evaluate admissibility and weight under Qanun-e-Shahadat Order 1984 (ocular vs medical, PFSA forensics, Art. 27/40, chance witness).',
    primaryInputLabel: 'Witness Statements & Forensic / Medical Record',
    primaryInputPlaceholder: 'Detail PW testimonies, contradictions between FIR and 161/examination-in-chief, MLC/PMR, and PFSA reports...',
    questionsLabel: 'Evidentiary Issues under QSO 1984',
    questionsPlaceholder: 'e.g., Admissibility of disclosure u/Art. 40 QSO, dishonest improvements, or contradiction between ocular & medical evidence...',
    sampleRequest: {
      matterTitle: 'Evidentiary Audit — Ocular vs Medical & PFSA Report',
      forum: 'Punjab District Judiciary — Sessions / ASJ Court',
      offenceSections: 'Sections 302, 34 PPC · Articles 38, 40, 129, 133 QSO 1984',
      factsAndContext:
        'Two related eyewitnesses claim deceased was fired upon from 3 feet, whereas the Medical Officer recorded no charring/tattooing around the entry wound. PFSA firearms report returned inconclusive match for the crime empty against the alleged recovered rifle.',
      specificQuestions:
        'Analyze legal impact under Qanun-e-Shahadat Order 1984 of ocular-medical conflict, related/chance witness status, and inconclusive PFSA report.',
      includeUrdu: false,
    },
  },
  {
    id: 'legal_drafting',
    number: '09',
    title: 'Legal Drafting',
    shortTitle: 'Legal Drafting',
    description: 'Draft structured Punjab criminal pleadings (497/498 Bail, 22-A/22-B, 249-A/265-K, Criminal Revision) without fabricated citations.',
    primaryInputLabel: 'Party Particulars & Factual Grounds',
    primaryInputPlaceholder: 'Provide petitioner/accused status, respondent (State/Complainant), FIR No./Date/PS/District, and core factual grounds...',
    questionsLabel: 'Specific Relief & Prayers Sought',
    questionsPlaceholder: 'e.g., Draft ground-wise post-arrest bail petition for ASJ Lahore with formal heading, index structure, and prayer clause...',
    requiresDraftingType: true,
    sampleRequest: {
      matterTitle: 'Draft Post-Arrest Bail Petition u/s 497 CrPC',
      forum: 'Punjab District Judiciary — Sessions / ASJ Court',
      offenceSections: 'Sections 337-A(ii), 337-F(ii), 34 PPC',
      draftingReliefType: 'Post-Arrest Bail Petition u/s 497 CrPC',
      factsAndContext:
        'Petitioner (Muhammad Bilal) arrested on 10-10-2026 in FIR No. 588/26, PS Johar Town, Lahore. Role attributed is sota/danda blow on non-vital part (left forearm). Offences do not fall within prohibitory clause of Sec. 497(1) CrPC. Challan already submitted; petitioner is no longer required for investigation.',
      specificQuestions:
        'Produce a court-ready structured draft petition for the Court of Sessions Judge / ASJ Lahore with verified statutory references only (leave blank placeholders where record details are missing).',
      includeUrdu: false,
    },
  },
  {
    id: 'courtroom_preparation',
    number: '10',
    title: 'Courtroom Preparation',
    shortTitle: 'Courtroom Prep',
    description: 'Oral argument roadmap, anticipated bench questions, cross-examination sequence, and authority binder verification.',
    primaryInputLabel: 'Hearing Stage & Key Record Points',
    primaryInputPlaceholder: 'Specify hearing type (bail argument, charge framing, PW cross-examination, final arguments) and key record weaknesses...',
    questionsLabel: 'Oral Submissions & Cross-Examination Goals',
    questionsPlaceholder: 'e.g., Prepare 5-minute opening submission and cross-examination questions for the Investigation Officer (IO)...',
    sampleRequest: {
      matterTitle: 'Cross-Examination Prep for Investigating Officer (IO)',
      forum: 'Punjab District Judiciary — Magistrate (Sec. 30)',
      offenceSections: 'Sections 392, 411 PPC · Sec 103 CrPC',
      factsAndContext:
        'Case fixed for statement and cross-examination of the Investigating Officer before Judicial Magistrate Section 30, Sialkot. Prosecution relies on alleged recovery of cash and mobile phone without IMEI verification or independent mashirs.',
      specificQuestions:
        'Prepare concise oral submissions, anticipated judicial queries, and structured leading cross-examination questions for the IO.',
      includeUrdu: true,
    },
  },
];

export const DRAFTING_TYPES = [
  'Post-Arrest Bail Petition u/s 497 CrPC',
  'Pre-Arrest Bail Petition u/s 498 CrPC',
  'Petition u/s 22-A / 22-B CrPC (Ex-Officio Justice of Peace)',
  'Acquittal Application u/s 249-A CrPC (Magistrate)',
  'Acquittal Application u/s 265-K CrPC (Sessions Court)',
  'Criminal Revision Petition u/s 435/439 CrPC',
  'Quashment Petition u/s 561-A CrPC (LHC)',
];

export function getModuleConfig(id: LegalModuleId): LegalModuleConfig {
  return LEGAL_MODULES.find((m) => m.id === id) ?? LEGAL_MODULES[0];
}
