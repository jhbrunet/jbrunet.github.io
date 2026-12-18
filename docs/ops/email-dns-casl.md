# `coach@jbrunet.com` Email Authentication Cutover, DNS & CASL Compliance Runbook

**Owner / Privacy Officer:** Julian Brunet (`coach@jbrunet.com`)  
**Domain:** `jbrunet.com` (canonical web origin `https://www.jbrunet.com`)  
**Compliance Scope:** Canada's Anti-Spam Legislation (CASL, S.C. 2010, c. 23), Québec Law 25, & RFC 7208 / 6376 / 7489 / 8461  
**Plan Reference:** `docs/IMPLEMENTATION_PLAN.md` Sections 4.1, 4.2 & 8

---

## 1. Purpose & Why Domain Email Forwarding Must Be Retired

Previously, `coach@jbrunet.com` relied on registrar domain forwarding. Mail forwarding breaks modern email authentication and creates operational & compliance risks:

1. **SPF Alignment Failure:** Forwarders re-transmit messages from their own outbound IP without rewriting `RFC5322.From` (`@jbrunet.com`), failing SPF alignment and causing recipient MTAs (Gmail, Microsoft 365, FIS/association servers) to reject or quarantine legitimate coaching, timing-feed permission (`live.fis-ski.com`, MEC Timing, Split Second, VOLA), and Law 25 s. 32 privacy responses.
2. **No Native 2048-bit DKIM Signing:** Forwarding accounts lack dedicated domain-signed 2048-bit DKIM keys under `jbrunet.com`, preventing strict DMARC (`adkim=s; aspf=s; p=reject`).
3. **Spoofing & Brand Impersonation:** Without `DMARC p=reject`, attackers can spoof `coach@jbrunet.com` to athletes, parents, or ski clubs.
4. **Law 25 s. 17 Subprocessor Accuracy:** Migrating to a dedicated mailbox provider enables exact cross-border subprocessor disclosure in `/privacy` and `/fr/confidentialite` (`src/data/legalData.ts`, updated in `C09`).

---

## 2. Hosting Provider Choice & Zero-Downtime Cutover Procedure

Choose **one** dedicated mailbox provider (**Google Workspace** OR **Fastmail**). Never run both `MX` or both `SPF include:` targets simultaneously.

| Criterion | Google Workspace (Business Starter) | Fastmail (Standard / Duo) |
| :--- | :--- | :--- |
| **Native SPF** | `include:_spf.google.com` | `include:spf.messagingengine.com` |
| **2048-bit DKIM** | TXT (`google._domainkey`) — manual annual key rotation | 3× CNAME (`fm1`–`fm3._domainkey`) — auto-rotated |
| **DMARC Strict Alignment** | Full (`adkim=s; aspf=s`) | Full (`adkim=s; aspf=s`) |
| **Data Region / Law 25** | US / Global (disclosed in `src/data/legalData.ts`) | US / Australia (disclosed in `src/data/legalData.ts`) |
| **MFA Support** | Hardware Security Key (WebAuthn) + TOTP | Hardware Security Key (WebAuthn) + TOTP |

### Zero-Downtime Cutover Checklist

1. **T-48h (TTL Reduction):** Lower DNS TTL to `300` seconds on `jbrunet.com` `MX`, `TXT` (`@`, `_dmarc`, `_mta-sts`, `_smtp._tls`), and `CAA` records at the authoritative DNS registrar.
2. **T-24h (Provision Mailbox & Security):**
   - Create `coach@jbrunet.com` at the chosen provider and verify domain ownership via DNS `TXT`.
   - Enforce **phishing-resistant 2FA** (FIDO2/WebAuthn hardware key + backup TOTP) and disable legacy POP/IMAP password logins unless using per-app passwords.
   - Configure dedicated reporting aliases (or route via `+` sub-addressing / catch-all aliases): `dmarc@jbrunet.com` (DMARC `rua`), `tlsrpt@jbrunet.com` (TLS-RPT `rua`), and `abuse@jbrunet.com`.
   - Back up / export any archived messages from the forwarding destination mailbox before cutover.
3. **T-0 (Atomic DNS Swap):**
   - Generate and publish the provider's **2048-bit DKIM** record(s) first and confirm active DKIM signing in the provider admin console.
   - Publish the provider's `SPF -all` record at `@` (replacing any registrar forwarder SPF).
   - Publish `DMARC` Stage 1 (`p=none`) at `_dmarc.jbrunet.com`.
   - Swap `MX` records from the registrar forwarder to the chosen provider (`smtp.google.com.` or `in1/in2-smtp.messagingengine.com.`).
   - Wait 15 minutes (`5×` the 300s TTL), send an external test email from an unrelated inbox to `coach@jbrunet.com` and verify receipt in the new mailbox.
   - **Disable and delete** the old registrar domain-forwarding rule so no split-delivery loop can occur.
4. **T+1h (Publish MTA-STS & CAA, Restore TTL):**
   - Host `/.well-known/mta-sts.txt` on `mta-sts.jbrunet.com` (HTTPS) and publish `_mta-sts` (`mode: testing`) + `_smtp._tls` DNS records.
   - Publish `CAA` records (after confirming Vercel's active ACME CA).
   - Restore DNS TTL to `3600` seconds once verified.
5. **Post-Cutover Code Sync (`C09`):** Keep `LEGAL_SUBPROCESSORS` in `src/data/legalData.ts` (and `/privacy` + `/fr/confidentialite`) synced with the selected provider (Google Workspace or Fastmail) and data region per Québec Law 25 s. 17.

---

## 3. Exact Authoritative DNS Records (`jbrunet.com`)

> Replace placeholders (`<...>`) with exact values from your provider's admin console. Do not keep forwarding vendor `include:` directives in `SPF`.

### 3.1 `MX` Records (Choose One Provider Block)

**Option A — Google Workspace:**

| Type | Host / Name | Priority | Value | TTL |
| :--- | :--- | :---: | :--- | :---: |
| `MX` | `@` | `1` | `smtp.google.com.` | `3600` |

**Option B — Fastmail:**

| Type | Host / Name | Priority | Value | TTL |
| :--- | :--- | :---: | :--- | :---: |
| `MX` | `@` | `10` | `in1-smtp.messagingengine.com.` | `3600` |
| `MX` | `@` | `20` | `in2-smtp.messagingengine.com.` | `3600` |

### 3.2 `SPF` Record (Strict `-all`, Single Apex Record)

Publish **only one** `v=spf1` TXT record at `@` (`jbrunet.com`) and keep total DNS mechanisms well below the RFC 7208 **10-lookup limit**:

- **Google Workspace:** `v=spf1 include:_spf.google.com -all` *(~4 DNS lookups)*
- **Fastmail:** `v=spf1 include:spf.messagingengine.com -all` *(~2 DNS lookups)*

> Never use `~all` or `+all` once cut over; `-all` ensures unauthorized senders fail SPF hard.

### 3.3 `DKIM` Records (2048-bit Mandatory)

- **Google Workspace (`TXT`, 2048-bit):**
  - Host: `google._domainkey` (`google._domainkey.jbrunet.com`)
  - Value: `v=DKIM1; k=rsa; p=<2048-BIT-PUBLIC-KEY>`
  - *Note on DNS 255-char limit:* A 2048-bit key exceeds 255 characters; split into two quoted string chunks in the same TXT record (`"v=DKIM1; k=rsa; p=MIIBIjAN..." "...IDAQAB"`) if required by your registrar UI.
  - **Rotation policy:** Rotate the 2048-bit DKIM selector (`google` → `google2`) annually or immediately upon suspected compromise; keep the old selector published for 48 hours after switching signing before deleting it.
- **Fastmail (`CNAME`, 2048-bit auto-rotated):**
  - `fm1._domainkey` → `fm1.jbrunet.com.dkim.fmhosted.com.`
  - `fm2._domainkey` → `fm2.jbrunet.com.dkim.fmhosted.com.`
  - `fm3._domainkey` → `fm3.jbrunet.com.dkim.fmhosted.com.`

### 3.4 Staged `DMARC` Rollout (`_dmarc.jbrunet.com`)

Promote sequentially across three stages—**never jump straight to `p=reject` on Day 0** without inspecting aggregate (`rua`) XML reports:

| Stage | Window | `_dmarc` TXT Value | Exit Gate |
| :--- | :--- | :--- | :--- |
| **1. Monitor** | Days 0–7 | `v=DMARC1; p=none; sp=none; adkim=r; aspf=r; pct=100; rua=mailto:dmarc@jbrunet.com; fo=1;` | 100% legitimate mail passes SPF & DKIM alignment in `rua` reports. |
| **2. Quarantine** | Days 7–21 (14 clean days) | `v=DMARC1; p=quarantine; sp=quarantine; adkim=s; aspf=s; pct=100; rua=mailto:dmarc@jbrunet.com; fo=1;` | Zero false positives across 14 consecutive days of strict alignment (`adkim=s; aspf=s`). |
| **3. Enforce** | Day 21+ (steady state) | `v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s; pct=100; rua=mailto:dmarc@jbrunet.com; fo=1;` | Ongoing `rua` monitoring; zero unauthorized `jbrunet.com` spoofing accepted. |

### 3.5 `MTA-STS` & `TLS-RPT` (RFC 8461 / RFC 8460)

Prevents SMTP downgrade attacks on incoming mail to `coach@jbrunet.com`:

| Type | Host / Name | Value |
| :--- | :--- | :--- |
| `TXT` | `_mta-sts` | `v=STSv1; id=2026121201;` *(increment `id` whenever policy changes)* |
| `TXT` | `_smtp._tls` | `v=TLSRPTv1; rua=mailto:tlsrpt@jbrunet.com;` |

Serve the policy file over valid HTTPS at `https://mta-sts.jbrunet.com/.well-known/mta-sts.txt` (`Content-Type: text/plain`):

```text
version: STSv1
mode: testing
mx: smtp.google.com
max_age: 604800
```

- If using **Fastmail**, replace the `mx:` lines with `mx: *.messagingengine.com` (`in1-smtp.messagingengine.com` and `in2-smtp.messagingengine.com`).
- Promote `mode: testing` → `mode: enforce` after 7 days with zero `tlsrpt@jbrunet.com` TLS negotiation errors.

### 3.6 `CAA` Records (`jbrunet.com`)

Restrict certificate issuance for `jbrunet.com` and subdomains while preserving Vercel TLS auto-renewal:

| Type | Host / Name | Flag | Tag | Value |
| :--- | :--- | :---: | :--- | :--- |
| `CAA` | `@` | `0` | `issue` | `"letsencrypt.org"` |
| `CAA` | `@` | `0` | `issuewild` | `"letsencrypt.org"` |
| `CAA` | `@` | `0` | `iodef` | `"mailto:coach@jbrunet.com"` |

> **Vercel TLS Guard:** Before committing `CAA`, verify active certificates in Vercel Dashboard → Project → Domains (and via `openssl s_client -connect www.jbrunet.com:443 </dev/null 2>/dev/null | openssl x509 -noout -issuer`). Vercel provisions Let's Encrypt by default; if Vercel ever uses ZeroSSL/Google Trust Services on a custom cert, add `0 issue "pki.goog"` or `0 issue "sectigo.com"` before restricting.

### 3.7 Post-Cutover Verification Commands

```bash
# 1. Verify MX, SPF, DKIM, DMARC, MTA-STS, TLS-RPT, CAA
dig +short MX jbrunet.com
dig +short TXT jbrunet.com
dig +short TXT google._domainkey.jbrunet.com   # or fm1._domainkey.jbrunet.com (CNAME)
dig +short TXT _dmarc.jbrunet.com
dig +short TXT _mta-sts.jbrunet.com
dig +short TXT _smtp._tls.jbrunet.com
dig +short CAA jbrunet.com

# 2. Verify HTTPS MTA-STS policy endpoint
curl -fsS -I https://mta-sts.jbrunet.com/.well-known/mta-sts.txt
curl -fsS https://mta-sts.jbrunet.com/.well-known/mta-sts.txt
```

Inspect raw headers on a test email sent from `coach@jbrunet.com` to a third-party inbox and confirm:
- `Authentication-Results: ... dkim=pass header.d=jbrunet.com ... spf=pass (smtp.mailfrom=coach@jbrunet.com) ... dmarc=pass (p=QUARANTINE or REJECT dis=NONE)`

---

## 4. CASL & Québec Law 25 Email Compliance & Retention Ledger

Although `jbrunet.com` operates **zero HTML contact forms, zero mailing lists, and zero tracking pixels**, direct coaching/partnership correspondence sent to or from `coach@jbrunet.com` is governed by **CASL** (commercial electronic messages — CEMs) and **Québec Law 25**.

### 4.1 Statutory Consent & Retention Windows

| Category | Legal Basis | Retention / Consent Duration | Action on Expiry / Trigger |
| :--- | :--- | :--- | :--- |
| **Coaching / Partnership Inquiry** | **CASL s. 10(10)(e)** (Implied consent — inquiry) | **6 months** from initial inquiry date if no paid/formal engagement begins | Stop commercial follow-ups at month 6 unless express consent is obtained; purge raw email thread unless legally required. |
| **Active / Former Coaching Client** | **CASL s. 10(10)(a)** (Existing business relationship) | **2 years** from date of final coaching service or paid transaction | Cease commercial outreach at year 2 unless renewed or express consent is recorded. |
| **Express Written / Email Opt-In** | **CASL s. 10(1)** | Until withdrawn (unsubscribe) | Immediately move contact to permanent suppression list upon withdrawal. |
| **Consent & Suppression Ledger** | **CASL s. 13** (Onus of proof) | **Minimum 3 years** from consent/unsubscribe event | Store ledger in encrypted offline vault (e.g., encrypted local volume / 1Password) — **NEVER commit personal emails or ledger CSVs to Git**. |
| **Law 25 Raw Thread Minimization** | **Québec Law 25 s. 12 / 23** | Delete raw inbox threads once inquiry/coaching purpose concludes (or anonymize) | Retain only minimal consent-proof metadata needed for CASL s. 13, Law 25 s. 32 requests, or tax records. |
| **Minor Under 14 Correspondence** | **Québec Law 25 s. 4.1** | Prohibited without verifiable parental/guardian consent | Any inquiry regarding an athlete under 14 must be initiated and confirmed by a parent or legal guardian before retaining data. |

### 4.2 Unsubscribe SLA & Mandatory CEM Identification Footer

- **10-Business-Day Unsubscribe Ceiling (CASL s. 11(3)):** Any opt-out reply (`"unsubscribe"`, `"stop"`, `"désabonner"`) MUST take effect without delay and **never later than 10 business days** (internal target SLA: **48 hours**).
- **Zero-Friction Mechanism:** Every outbound commercial/follow-up email from `coach@jbrunet.com` must include valid sender identification and a clear 1-reply opt-out line in the sender's language:
  - **EN:** `Julian Brunet · Alpine Ski Coaching · Mont Garceau / Saint-Donat, QC, Canada · coach@jbrunet.com — Reply "unsubscribe" at any time to opt out (processed within 48h / max 10 business days).`
  - **FR:** `Julian Brunet · Coaching ski alpin · Mont Garceau / Saint-Donat, QC, Canada · coach@jbrunet.com — Répondez « désabonner » en tout temps pour ne plus recevoir de suivi (traité sous 48 h / max 10 jours ouvrables).`

### 4.3 CASL Consent & Suppression Ledger Template (Store Offline Only)

Keep the production ledger outside the repository (`~/Private/casl-consent-ledger.csv`, encrypted at rest). Schema:

```csv
record_id,contact_email_or_sha256,relationship_type,consent_date_utc,source_proof,expiry_date_utc,under_14_parental_verified,unsubscribe_received_utc,unsubscribe_completed_utc,purge_after_utc,notes
2026-0001,<encrypted-or-offline-only>,inquiry_6m,2026-12-12T15:00:00Z,Inbound email coach@jbrunet.com Msg-ID <...>,2027-06-12T15:00:00Z,n/a,,,2029-12-12T15:00:00Z,U18 FIS block inquiry (6m CASL s.10(10)(e))
2026-0002,<encrypted-or-offline-only>,client_2y,2026-12-20T18:30:00Z,Invoice #2026-04 + parent email confirmation,2028-12-20T18:30:00Z,verified_parent_2026-12-18,,,2029-12-20T18:30:00Z,Existing business relationship (2y CASL s.10(10)(a))
```

| Field | Rule |
| :--- | :--- |
| `relationship_type` | One of `inquiry_6m`, `client_2y`, `express_opt_in`, `suppressed` |
| `source_proof` | Immutable RFC5322 `Message-ID` / timestamp of inbound email or signed coaching agreement |
| `expiry_date_utc` | `consent_date_utc + 6 months` (`inquiry_6m`) or `+ 2 years` (`client_2y`); empty for `express_opt_in` |
| `under_14_parental_verified` | `n/a` (U18+ / adult) or `verified_parent_YYYY-MM-DD` (Law 25 s. 4.1) |
| `unsubscribe_completed_utc` | Must be `<= unsubscribe_received_utc + 10 business days` (target `<= 48h`) |
| `purge_after_utc` | `max(consent_date_utc, unsubscribe_completed_utc) + 3 years` (CASL s. 13 proof floor) |
