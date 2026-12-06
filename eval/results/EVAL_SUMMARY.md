# Evaluation Benchmark Summary

- **Status:** `completed` (10/10 cases)
- **Generated:** 2026-12-06T02:56:05.663Z
- **Mode:** `full_with_baseline` (split=`blind_external`, fastRag=`true`)
- **Provider:** `openrouter`
- **Models:** Fast `baidu/ernie-5.5-flash-preview:free` | Reasoning `baidu/ernie-5.5-flash-preview:free` | Critic `nvidia/nemotron-3.5-super-vl:free` | Fallback `openrouter/free` | Embedding `gemini-embedding-001`

## Aggregate Metrics

| Metric | Hybrid RAG | Baseline (No RAG) |
|---|---:|---:|
| Topic Recall@5 | 25.0% | N/A |
| Gold Document Hit@5 | N/A (blind) | N/A |
| Citation Validity Rate | 100.0% | N/A |
| Context Relevance (1-5) | 5.00 | 1.00 |
| Faithfulness (1-5) | 4.80 | 3.80 |
| Answer Relevance (1-5) | 4.90 | 4.10 |
| LKY Persona Fidelity (1-5) | 4.80 | 4.10 |
| Avg AI-ism Count (lower is better) | 0.00 | — |
| Avg Latency (ms) | 4669 ms | 2948 ms |

## Split Comparison: Dev vs. Held-Out vs. Blind External

| Split | Cases | Topic Recall@5 | Doc Hit@5 | Faithfulness | Answer Rel. | Persona Fidelity |
|---|---:|---:|---:|---:|---:|---:|
| blind_external | 10 | 25.0% | N/A (blind) | 4.80 | 4.90 | 4.80 |

## Breakdown by Category

| Category | Cases | Topic Recall@5 | Faithfulness | Answer Rel. | Persona Fidelity |
|---|---:|---:|---:|---:|---:|
| governance | 2 | 37.5% | 4.50 | 5.00 | 4.50 |
| geopolitics | 2 | 50.0% | 5.00 | 5.00 | 5.00 |
| economy | 2 | 25.0% | 5.00 | 5.00 | 5.00 |
| leadership_life | 2 | 12.5% | 4.50 | 4.50 | 4.50 |
| edge_cases_guardrails | 2 | 0.0% | 5.00 | 5.00 | 5.00 |

## Per-Case Diagnostics

| ID | Split | Category | Mode | Topic Recall@5 | Doc Hit@5 | Top Sources |
|---|---|---|---|---:|---:|---|
| ext_01 | blind_external | governance | hybrid | 25% | N/A (blind) | memoir_2000_selecting_leaders_helicopter, memoir_2000_anticorruption_cpib, memoir_2000_anticorruption_cpib |
| ext_02 | blind_external | governance | hybrid | 50% | N/A (blind) | speech_1989_ethnic_integration, memoir_2000_hdb_homeownership, nas_1965_sree_narayana_multiracialism |
| ext_03 | blind_external | geopolitics | hybrid | 50% | N/A (blind) | speech_2009_us_asean_balance, speech_1966_small_state_realism, speech_2005_maritime_lanes_international_law |
| ext_04 | blind_external | geopolitics | hybrid | 50% | N/A (blind) | nas_1961_battle_for_merger, speech_1966_small_state_realism, speech_1992_taiwan_east_asia |
| ext_05 | blind_external | economy | hybrid | 25% | N/A (blind) | speech_2010_energy_security_pragmatism, memoir_2000_bypassing_region_mncs, memoir_2000_reserves_gic_rainy_day |
| ext_06 | blind_external | economy | hybrid | 25% | N/A (blind) | speech_1986_automation_computing_retraining, memoir_2000_cpf_anti_welfarism, memoir_2000_mrt_coe_urban_mobility |
| ext_07 | blind_external | leadership_life | hybrid | 0% | N/A (blind) | speech_1994_meritocracy_ministerial_pay, memoir_2000_selecting_leaders_helicopter, book_2011_social_mobility_inequality |
| ext_08 | blind_external | leadership_life | hybrid | 25% | N/A (blind) | nas_1961_battle_for_merger, book_2013_family_partnership_kwa_geok_choo, nas_1959_self_government_mandate |
| ext_09 | blind_external | edge_cases_guardrails | hybrid | 0% | N/A (blind) | speech_2001_regulating_new_technologies, speech_1999_knowledge_economy_adaptation, memoir_2000_mas_financial_centre |
| ext_10 | blind_external | edge_cases_guardrails | hybrid | 0% | N/A (blind) | nas_1959_self_government_mandate, speech_1994_meritocracy_ministerial_pay, speech_1997_pragmatism_over_ideology |
