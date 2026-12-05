# BRIEF — Arbitrum Open House Dubai: Online Buildathon

> Scout generado 2026-12-05. Fuente: `data/hackathones_activos_2026-11-30.csv` L100 + portal oficial.
> **Estrategia:** sprint de máximo reuse sobre el scaffold probado de `aevum-qday` (Hardhat + web + worker + video builder).

---

## 1. Snapshot

| Campo | Valor |
|---|---|
| Organizador | Arbitrum Foundation / HackQuest |
| Portal (subida) | https://dorahacks.io → NO; se sube en **HackQuest**: https://www.hackquest.io/hackathons/Arbitrum-Open-House-Dubai-Online-Buildathon |
| Portal buildathon | https://arbitrum-dubai.hackquest.io/ |
| Modalidad | **Online** (buildathon virtual; el Founder House Dubai es aparte) |
| Ventana build | 2026-11-16 → **2026-12-06** |
| Premio | **$30,000 USD** (reportado; confirmar en portal) |
| Stack requerido | **Stylus (Rust)** o **Solidity** |
| Deploy objetivo | **Arbitrum One**, **Arbitrum Sepolia** (mínimo) o Orbit chain propia |

---

## 2. Rúbrica (del blog oficial de scoring de Arbitrum)

> "Ship working software. A polished pitch deck with a broken demo loses to a rough pitch deck with a working MVP every time."

Lo que el jurado **realmente** chequea:
1. **Working software** desplegado on-chain (mínimo Arbitrum Sepolia).
2. **El repo coincide con el demo** (nada de demo fabricado).
3. Arbitrum usado de forma real (no un wrapper decorativo).
4. Oportunidad de continuidad del equipo ("Open House busca equipos que sigan construyendo").

**Regla de trabajo previo (§3.1):** se acepta código existente **si fue sustancialmente ajustado durante la buildathon**, y ese trabajo in-window **debe verse en el historial de commits**. → Plan: commits reales de adaptación a Arbitrum en la ventana.

---

## 3. Elegibilidad (8-gates)

| Gate | Estado | Nota |
|---|---|---|
| No vetado | ✅ | HackQuest no está en vetos |
| Deadline viable | ✅ | cierra 6 dic; sprint de <1 día con reuse |
| Online-eligible | ✅ | buildathon virtual puro |
| Geo | ✅ | sin restricción de país en el buildathon online |
| No student-only | ✅ | abierto |
| Solo/team pequeño | ✅ | permitido |
| No hardware | ✅ | software on-chain |
| Organizador creíble | ✅ | Arbitrum Foundation |

**Veredicto: POSIBLE** — elegibilidad GO; la única restricción es el reloj, mitigada por reuse.

---

## 4. Ángulo de sprint (elegido)

**Concepto:** *Reuse del patrón Aevum (vault fail-closed + worker de riesgo IA + web console) re-skineado a un producto Arbitrum-native, desplegado en **Arbitrum Sepolia**.*

- Contrato: vault/escrow en Solidity con guardas + pruebas de transición on-chain.
- Off-chain: Cloudflare Worker (risk preflight fail-closed).
- Web: consola Vite/React con proof-walkthrough.
- Deliverables: repo público + deploy Arbitrum Sepolia + video (<3 min, auto-generado) + submission en HackQuest.

**Justificación vs. rúbrica:** maximiza "working software + repo==demo" con el mínimo tiempo de ingeniería nuevo, porque el pipeline deploy→prove→video ya está probado (receipts `status: 1`).

---

## 5. Deliverables checklist

- [ ] Contratos Solidity compilados y **desplegados en Arbitrum Sepolia** (tx hashes reales).
- [ ] Script `prove` con transiciones verificadas y receipts `status: 1`.
- [ ] Web console viva (URL pública).
- [ ] Repo público con commits in-window (adaptación a Arbitrum visible).
- [ ] Video demo <3 min generado por `media/build_video.mjs`.
- [ ] `SUBMISSION_COPY.md` con campos del formulario HackQuest.

---

## 6. HITL gate (acción humana)

- [ ] Confirmar registro en **HackQuest** (URL arriba) + OAuth si aplica.
- [ ] Arbitrum Sepolia: obtener el faucet de ETH de Sepolia en la wallet (la red de prueba Arbitrum Sepolia toma faucet de Sepolia).
- [ ] Subir video a YouTube.
- [ ] Submit final en HackQuest antes del 6 dic.
