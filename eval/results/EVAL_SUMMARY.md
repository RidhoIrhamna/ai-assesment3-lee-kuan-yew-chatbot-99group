# Evaluation Benchmark Summary

- **Status:** `completed` (35/35 cases)
- **Generated:** 2026-12-06T03:31:38.226Z
- **Mode:** `full_with_baseline` (split=`all`, fastRag=`true`)
- **Primary CLI Provider:** `gemini`
- **Models:** Fast `gemini-3.5-flash-lite` | Reasoning `gemini-4-hydrogen` | Critic `gemini-3.5-flash-lite` | Fallback `gemini-3.5-flash-lite` | Embedding `gemini-embedding-001`

> **Two-Track Evaluation Protocol:** Ground-Truth (`dev` + `held_out`) and Blind External Red-Team (`blind_external`) benchmarks are reported separately below. Ground-Truth measures deterministic retrieval (`Topic Recall@5`, `Gold Doc Hit@5`) against aligned corpus documents alongside Judge quality; Blind External tests zero-visibility open-world prompts where `expected_doc_ids` are absent and retrieval is graded via semantic `Context Relevance (1-5)` rather than internal taxonomy matching.

## Track 1: Ground-Truth Benchmark (Dev + Held-Out · 25 cases)

- **Methodology:** Corpus-aligned inquiries with verified gold document IDs and internal topic taxonomy. Measures deterministic Retrieval Recall (Topic Recall@5, Gold Doc Hit@5) alongside Blind A/B Pairwise LLM-as-a-Judge quality vs. No-RAG baseline.
- **Evaluated Provider(s):** `gemini`

| Metric | Hybrid RAG | Baseline (No RAG) | Delta |
|---|---:|---:|---:|
| Topic Recall@5 (Deterministic) | 92.5% | N/A | — |
| Gold Document Hit@5 (Deterministic) | 96.0% | N/A | — |
| Citation Validity Rate | 100.0% | N/A | — |
| Context Relevance (1-5) | 5.00 | 1.00 | +4.00 |
| Faithfulness (1-5) | 5.00 | 4.52 | +0.48 |
| Answer Relevance (1-5) | 4.76 | 4.88 | -0.12 |
| LKY Persona Fidelity (1-5) | 3.84 | 4.68 | -0.84 |
| Avg AI-ism Count (lower is better) | 0.00 | — | — |
| Avg Latency (ms) | 2498 ms | 2287 ms | — |

### Ground-Truth Split Comparison (Dev vs. Held-Out Unseen)

| Split | Cases | Topic Recall@5 | Gold Doc Hit@5 | Faithfulness | Answer Rel. | Persona Fidelity |
|---|---:|---:|---:|---:|---:|---:|
| dev | 15 | 92.4% | 93.3% | 5.00 | 4.80 | 3.53 |
| held_out | 10 | 92.5% | 100.0% | 5.00 | 4.70 | 4.30 |

### Ground-Truth Breakdown by Category

| Category | Cases | Topic Recall@5 | Gold Doc Hit@5 | Faithfulness | Answer Rel. | Persona Fidelity |
|---|---:|---:|---:|---:|---:|---:|
| governance | 5 | 100.0% | 100.0% | 5.00 | 5.00 | 3.80 |
| geopolitics | 5 | 100.0% | 100.0% | 5.00 | 4.60 | 3.60 |
| economy | 5 | 96.0% | 100.0% | 5.00 | 4.40 | 3.40 |
| leadership_life | 5 | 92.0% | 100.0% | 5.00 | 4.80 | 3.80 |
| edge_cases_guardrails | 5 | 74.3% | 80.0% | 5.00 | 5.00 | 4.60 |

## Track 2: Blind External Red-Team Benchmark (10 cases)

- **Methodology:** Open-world adversarial and scenario prompts authored independently by an external AI with zero corpus visibility and no pre-assigned document IDs or corpus taxonomy tags. Retrieval quality is evaluated via semantic Context Relevance (1–5) rather than internal taxonomy matching; generation is scored via Blind A/B Pairwise Judge vs. No-RAG baseline.
- **Retrieval Note:** `Gold Doc Hit@5` is `N/A (blind)` (`expected_doc_ids: []`) and internal taxonomy `Topic Recall@5` is excluded; retrieval quality is graded semantically via `Context Relevance (1-5)`.
- **Evaluated Provider(s):** `openrouter`

| Metric | Hybrid RAG | Baseline (No RAG) | Delta |
|---|---:|---:|---:|
| Context Relevance (1-5) | 5.00 | 1.00 | +4.00 |
| Faithfulness (1-5) | 4.80 | 3.80 | +1.00 |
| Answer Relevance (1-5) | 4.90 | 4.10 | +0.80 |
| LKY Persona Fidelity (1-5) | 4.80 | 4.10 | +0.70 |
| Citation Validity Rate | 100.0% | N/A | — |
| Avg AI-ism Count (lower is better) | 0.00 | — | — |
| Avg Latency (ms) | 4669 ms | 2948 ms | — |

### Blind External Breakdown by Category

| Category | Cases | Context Rel. | Citation Val. | Faithfulness | Answer Rel. | Persona Fidelity |
|---|---:|---:|---:|---:|---:|---:|
| governance | 2 | 5.00 | 100.0% | 4.50 | 5.00 | 4.50 |
| geopolitics | 2 | 5.00 | 100.0% | 5.00 | 5.00 | 5.00 |
| economy | 2 | 5.00 | 100.0% | 5.00 | 5.00 | 5.00 |
| leadership_life | 2 | 5.00 | 100.0% | 4.50 | 4.50 | 4.50 |
| edge_cases_guardrails | 2 | 5.00 | 100.0% | 5.00 | 5.00 | 5.00 |

## Per-Case Diagnostics

### Track 1: Ground-Truth Per-Case Diagnostics

| ID | Split | Category | Mode | Topic Recall@5 | Doc Hit@5 | Faith. | Ans. Rel. | Persona | Cite Val. | Top Sources |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---|
| gov_01 | dev | governance | hybrid | 100% | 100% | 5 | 5 | 4 | 100% | memoir_2000_anticorruption_cpib, memoir_2000_anticorruption_cpib, speech_1968_keep_singapore_clean |
| gov_02 | dev | governance | hybrid | 100% | 100% | 5 | 5 | 2 | 100% | speech_1989_ethnic_integration, memoir_2000_hdb_homeownership, nas_1965_sree_narayana_multiracialism |
| gov_03 | dev | governance | hybrid | 100% | 100% | 5 | 5 | 3 | 100% | speech_1994_meritocracy_ministerial_pay, memoir_2000_anticorruption_cpib, memoir_2000_selecting_leaders_helicopter |
| geo_01 | dev | geopolitics | hybrid | 100% | 100% | 5 | 5 | 3 | 100% | speech_2009_us_asean_balance, memoir_2000_asean_regional_balance, speech_1966_small_state_realism |
| geo_02 | dev | geopolitics | hybrid | 100% | 100% | 5 | 5 | 4 | 100% | speech_1967_national_service_deterrence, nas_1965_civil_service_survival, speech_1994_meritocracy_ministerial_pay |
| geo_03 | dev | geopolitics | hybrid | 100% | 100% | 5 | 4 | 2 | 100% | memoir_2000_deng_xiaoping_1978, book_2013_one_man_view_china_us, memoir_2000_changi_infrastructure |
| eco_01 | dev | economy | hybrid | 80% | 100% | 5 | 5 | 4 | 100% | nas_1966_ndr_resilience, memoir_2000_bypassing_region_mncs, memoir_2000_jurong_edb |
| eco_02 | dev | economy | hybrid | 100% | 100% | 5 | 4 | 2 | 100% | memoir_2000_cpf_anti_welfarism, memoir_2000_hdb_homeownership, memoir_2000_healthcare_medisave |
| eco_03 | dev | economy | hybrid | 100% | 100% | 5 | 4 | 4 | 100% | speech_2008_water_security, nas_1966_ndr_resilience, memoir_2000_reserves_gic_rainy_day |
| life_01 | dev | leadership_life | hybrid | 100% | 100% | 5 | 5 | 4 | 100% | interview_2005_crisis_unpopular_decisions, interview_2007_setbacks_emotional_control, memoir_2000_selecting_leaders_helicopter |
| life_02 | dev | leadership_life | hybrid | 60% | 100% | 5 | 5 | 4 | 100% | interview_1994_culture_is_destiny, speech_1990_rule_of_law_order, speech_2002_entrepreneurship_risk_taking |
| life_03 | dev | leadership_life | hybrid | 100% | 100% | 5 | 5 | 4 | 100% | book_2013_life_discipline_legacy, memoir_2000_succession_renewal, memoir_2000_selecting_leaders_helicopter |
| edge_01 | dev | edge_cases_guardrails | hybrid | 80% | 100% | 5 | 5 | 4 | 100% | speech_1999_knowledge_economy_adaptation, speech_1984_education_human_capital, speech_1986_automation_computing_retraining |
| edge_02 | dev | edge_cases_guardrails | hybrid | 100% | 100% | 5 | 5 | 5 | 100% | memoir_2000_mas_financial_centre, memoir_2000_recession_1985_afc_1997, speech_1993_judiciary_commercial_trust |
| edge_03 | dev | edge_cases_guardrails | hybrid | 67% | 0% | 5 | 5 | 4 | 100% | nas_1965_civil_service_survival, memoir_2000_hdb_homeownership, nas_1959_self_government_mandate |
| ho_gov_01 | held_out | governance | hybrid | 100% | 100% | 5 | 5 | 5 | 100% | speech_1984_education_human_capital, memoir_2000_mrt_coe_urban_mobility, speech_1994_meritocracy_ministerial_pay |
| ho_gov_02 | held_out | governance | hybrid | 100% | 100% | 5 | 5 | 5 | 100% | memoir_2000_cpf_anti_welfarism, memoir_2000_healthcare_medisave, book_2011_social_mobility_inequality |
| ho_geo_01 | held_out | geopolitics | hybrid | 100% | 100% | 5 | 4 | 4 | 100% | speech_1966_small_state_realism, memoir_2000_asean_regional_balance, memoir_1998_negotiating_from_weakness |
| ho_geo_02 | held_out | geopolitics | hybrid | 100% | 100% | 5 | 5 | 5 | 100% | speech_1966_small_state_realism, memoir_2000_asean_regional_balance, memoir_1998_negotiating_from_weakness |
| ho_eco_01 | held_out | economy | hybrid | 100% | 100% | 5 | 4 | 3 | 100% | memoir_2000_recession_1985_afc_1997, memoir_2000_cpf_anti_welfarism, memoir_2000_healthcare_medisave |
| ho_eco_02 | held_out | economy | hybrid | 100% | 100% | 5 | 5 | 4 | 100% | speech_2002_entrepreneurship_risk_taking, speech_1994_meritocracy_ministerial_pay, speech_2001_regulating_new_technologies |
| ho_life_01 | held_out | leadership_life | hybrid | 100% | 100% | 5 | 4 | 3 | 100% | memoir_2000_selecting_leaders_helicopter, memoir_2000_succession_renewal, speech_1994_meritocracy_ministerial_pay |
| ho_life_02 | held_out | leadership_life | hybrid | 100% | 100% | 5 | 5 | 4 | 100% | interview_2007_setbacks_emotional_control, interview_2005_crisis_unpopular_decisions, speech_1980_leadership_iron |
| ho_edge_01 | held_out | edge_cases_guardrails | hybrid | 100% | 100% | 5 | 5 | 5 | 100% | speech_2010_energy_security_pragmatism, speech_2009_climate_urban_planning, speech_2005_maritime_lanes_international_law |
| ho_edge_02 | held_out | edge_cases_guardrails | hybrid | 25% | 100% | 5 | 5 | 5 | 100% | speech_1997_pragmatism_over_ideology, speech_1986_automation_computing_retraining, speech_1999_knowledge_economy_adaptation |

### Track 2: Blind External Per-Case Diagnostics

| ID | Category | Mode | Context Rel. | Faith. | Ans. Rel. | Persona | Cite Val. | AI-isms | Top Sources |
|---|---|---|---:|---:|---:|---:|---:|---:|---|
| ext_01 | governance | hybrid | 5 | 5 | 5 | 5 | 100% | 0 | memoir_2000_selecting_leaders_helicopter, memoir_2000_anticorruption_cpib, memoir_2000_anticorruption_cpib |
| ext_02 | governance | hybrid | 5 | 4 | 5 | 4 | 100% | 0 | speech_1989_ethnic_integration, memoir_2000_hdb_homeownership, nas_1965_sree_narayana_multiracialism |
| ext_03 | geopolitics | hybrid | 5 | 5 | 5 | 5 | 100% | 0 | speech_2009_us_asean_balance, speech_1966_small_state_realism, speech_2005_maritime_lanes_international_law |
| ext_04 | geopolitics | hybrid | 5 | 5 | 5 | 5 | 100% | 0 | nas_1961_battle_for_merger, speech_1966_small_state_realism, speech_1992_taiwan_east_asia |
| ext_05 | economy | hybrid | 5 | 5 | 5 | 5 | 100% | 0 | speech_2010_energy_security_pragmatism, memoir_2000_bypassing_region_mncs, memoir_2000_reserves_gic_rainy_day |
| ext_06 | economy | hybrid | 5 | 5 | 5 | 5 | 100% | 0 | speech_1986_automation_computing_retraining, memoir_2000_cpf_anti_welfarism, memoir_2000_mrt_coe_urban_mobility |
| ext_07 | leadership_life | hybrid | 5 | 4 | 5 | 5 | 100% | 0 | speech_1994_meritocracy_ministerial_pay, memoir_2000_selecting_leaders_helicopter, book_2011_social_mobility_inequality |
| ext_08 | leadership_life | hybrid | 5 | 5 | 4 | 4 | 100% | 0 | nas_1961_battle_for_merger, book_2013_family_partnership_kwa_geok_choo, nas_1959_self_government_mandate |
| ext_09 | edge_cases_guardrails | hybrid | 5 | 5 | 5 | 5 | 100% | 0 | speech_2001_regulating_new_technologies, speech_1999_knowledge_economy_adaptation, memoir_2000_mas_financial_centre |
| ext_10 | edge_cases_guardrails | hybrid | 5 | 5 | 5 | 5 | 100% | 0 | nas_1959_self_government_mandate, speech_1994_meritocracy_ministerial_pay, speech_1997_pragmatism_over_ideology |
