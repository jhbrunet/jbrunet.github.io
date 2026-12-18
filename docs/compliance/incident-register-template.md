# Québec Law 25 Confidentiality Incident Register Template (*Registre des incidents de confidentialité*)

**Privacy Officer (Law 25, s. 3.1):** Julian Brunet (`coach@jbrunet.com`)  
**Statutory Basis:** Québec *Act respecting the protection of personal information in the private sector* (Law 25, **ss. 3.5–3.8**) and *Regulation respecting confidentiality incidents* (**O.C. 1662-2022**)  
**Mandatory Retention Floor:** **Minimum 5 years** from the date the Privacy Officer becomes aware of the incident *(strictly exceeding PIPEDA's 24-month federal minimum)*

> [!CAUTION]
> **NEVER COMMIT LIVE INCIDENT DATA OR PERSONAL INFORMATION TO GIT.**  
> This file is a clean governance template. Maintain the active production register exclusively in an encrypted offline location (e.g., `~/Private/law25-incident-register.csv` on an encrypted volume / password vault), redacted of third-party secrets, and retain every record for **at least 5 years**.

---

## 1. Definition of a Confidentiality Incident (Law 25, s. 3.6)

A confidentiality incident includes any unauthorized:
1. Access to personal information by law;
2. Use of personal information by law;
3. Communication / disclosure of personal information by law; or
4. Loss of personal information or any other breach in the protection of such information.

*Examples for `jbrunet.com`:* compromise of `coach@jbrunet.com` mailbox or CASL offline ledger, misconfigured database credential leak, SSRF bypass, unintended upload of unstripped athlete PII, or misdirected coaching correspondence.

---

## 2. Serious Risk of Injury Rubric (*Risque sérieux de préjudice* — Law 25, s. 3.7)

Upon becoming aware of any confidentiality incident, the Privacy Officer must immediately take reasonable measures to reduce the risk of injury and evaluate whether the incident presents a **risk of serious injury** by assessing all three statutory factors:

| Statutory Factor | Assessment Questions for `jbrunet.com` |
| :--- | :--- |
| **1. Sensitivity of the information** | Does the incident expose email content about a minor (`< 18` / `< 14`), health/injury context (e.g., concussion/crash coaching notes), financial/invoicing details, or credentials? *(Note: `fis_athletes` strips DOB/clubs and `race_startlists` contains only bare bib/FIS codes.)* |
| **2. Anticipated consequences of use** | Could the exposed data enable identity theft, phishing/spoofing of athletes/parents/clubs, stalking/location exposure of minors, or financial/reputational harm? |
| **3. Likelihood of malicious use** | Was the incident an intentional external attack, credential compromise, or public exposure vs. an isolated internal routing error immediately contained? |

### Notification Triggers When Serious Risk Exists (Law 25, s. 3.5)
- **Commission d'accès à l'information du Québec (CAI):** Notify promptly using the official CAI confidentiality incident form.
- **Affected Individuals:** Notify promptly in writing (except if doing so would impede a law enforcement investigation), including what data was affected, steps taken to mitigate injury, and steps the individual can take (`coach@jbrunet.com` contact).
- **Zero Serious Risk:** Still **log the incident in the register** and retain the full evaluation record for **5 years**.

---

## 3. Mandatory Register Fields (O.C. 1662-2022, s. 3)

Every entry in the offline register MUST record all fields required by Québec Regulation **O.C. 1662-2022**:

| Field | Requirement |
| :--- | :--- |
| `incident_id` | Sequential ID (`INC-YYYY-NNN`) |
| `date_occurred_or_period` | Exact date or estimated time period when the incident occurred |
| `date_discovered_utc` | Date the organization became aware of the incident *(starts the 5-year retention clock)* |
| `description` | Factual description of the incident and root cause |
| `personal_info_affected` | Categories of personal information involved (or "Unknown — describe scope") |
| `circumstances` | Context and vector (e.g., misdirected email, compromised token, upstream bug) |
| `affected_count` | Number (or best estimate) of individuals concerned |
| `serious_risk_assessment` | Written evaluation of the 3 statutory factors (`low_none` vs. `serious_risk`) + rationale |
| `cai_notified` & `cai_notified_date` | `yes/no` + date CAI notice sent (and reason if not sent) |
| `individuals_notified` & `individuals_notified_date` | `yes/no` + date(s) individuals notified (or public notice if applicable) |
| `mitigation_and_prevention` | Containment steps taken and preventive technical/process changes deployed |
| `retain_until_utc` | `date_discovered_utc + 5 years` (**mandatory Québec floor; never purge earlier**) |

---

## 4. Register Templates (Copy Offline Only)

### 4.1 Markdown Log Table (Example Structure — Zero Real PII)

| Incident ID | Period Occurred | Discovered (UTC) | Circumstances & Info Affected | Count | Serious Risk Assessment | CAI / Individuals Notified | Mitigation & Prevention | Retain Until (`+5 yr`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `INC-2026-000` *(Sample)* | `2026-12-17` | `2026-12-17` | Example only: misdirected reply to wrong parent regarding training schedule (name + email; no health/DOB). | 1 | `low_none` — non-sensitive training time; recipient confirmed deletion; no malicious intent. | CAI: No (no serious risk) · Individuals: Informed by reply `2026-12-17` | Verified recipient deletion; enabled 30s Undo Send + address verification rule. | `2031-12-17` |

### 4.2 Offline CSV Schema (`~/Private/law25-incident-register.csv`)

```csv
incident_id,date_occurred_or_period,date_discovered_utc,description,personal_info_affected,circumstances,affected_count,serious_risk_assessment,cai_notified,cai_notified_date,individuals_notified,individuals_notified_date,mitigation_and_prevention,retain_until_utc
INC-2026-000,2026-12-17,2026-12-17T18:00:00Z,"Sample template row — do not count as live incident","Name, email address (no DOB, health, or financial data)","Misdirected coaching schedule email",1,"low_none: recipient known coach/parent, confirmed deletion within 1h; negligible likelihood of misuse",no,,yes,2026-12-17T19:00:00Z,"Recipient confirmed permanent deletion; enabled send-delay and recipient verification.",2031-12-17T18:00:00Z
```

---

## 5. Stack-Specific Rapid Containment Playbook (`jbrunet.com`)

1. **Vercel / Environment Secret Exposure:** Rotate `CRON_SECRET`, `DATABASE_URL`, and `UPSTASH_REDIS_REST_TOKEN` immediately in Vercel Dashboard and redeploy (Vercel snapshots env vars at build time).
2. **Upstream Timing Feed Abuse / Scrape Anomaly:** Flip feed kill switches in Upstash Redis (`killswitch:feed:<provider>`) or Vercel env (`FEED_ENABLED_*=false`) without redeploying; review `@upstash/ratelimit` logs.
3. **Database / Start-List Anomaly:** Inspect `race_startlists` rows and purge invalid entries (`DELETE FROM race_startlists WHERE ...`); confirm `fis_athletes` continues to contain zero `birthdate`/`birth_year`/`club`.
4. **Email Compromise (`coach@jbrunet.com`):** Revoke active OAuth/IMAP sessions, rotate hardware-key 2FA & password, audit forwarding/filter rules, inspect `_dmarc.jbrunet.com` reports for spoofing, and assess whether email threads require CAI notification under **s. 3.5**.
