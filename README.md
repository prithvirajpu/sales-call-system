# Sales Call System — Real-Time Screen-Pop Console

A multi-app, layered **Django REST + Django Channels (Redis) + PostgreSQL + React (Vite + Tailwind CSS)** sales call console that receives incoming call webhooks, normalizes Indian/E.164 phone numbers, deduplicates rapid webhook retries via Redis `SET NX`, aggregates call metrics in PostgreSQL, and pushes non-blocking real-time screen-pop cards to connected agents over WebSockets.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React + Vite + Tailwind)"]
        UI["Console UI<br/>App.jsx + Recent Calls"]
        SIM["Mock Telephony /<br/>Webhook Simulator"]
        WSClient["useCallSocket Hook<br/>(auto-reconnect)"]
        Pop["CallPopupOverlay<br/>+ QuickCreateLeadModal"]
    end

    subgraph Backend["Backend (Django 5 + DRF + Channels / Daphne ASGI)"]
        subgraph API["Transport Layer (views / serializers / routing)"]
            LeadsAPI["apps.leads<br/>/api/leads/"]
            CallsAPI["apps.calls<br/>/api/webhooks/incoming-call/<br/>/api/calls/*"]
            Consumer["apps.realtime<br/>ws/calls/ (calls_console)"]
        end

        subgraph Services["Service Layer"]
            PhoneSvc["apps.common<br/>normalize_phone() +<br/>custom_exception_handler"]
            LeadSvc["lead_service.py<br/>lookup / create_or_get /<br/>list / search"]
            IngestSvc["call_ingest_service.py<br/>+ call_metrics_service.py"]
            Broadcaster["broadcaster.py<br/>group_send()"]
        end
    end

    subgraph Infra["Docker Services"]
        PG[("PostgreSQL 16<br/>Lead + CallLog")]
        Redis[("Redis 7<br/>SET NX Dedup +<br/>Channel Layer")]
    end

    SIM -->|POST webhook / outbound| CallsAPI
    UI -->|GET recent / POST lead| LeadsAPI
    UI -->|GET recent| CallsAPI
    WSClient <-->|WebSocket| Consumer
    WSClient --> Pop

    LeadsAPI --> LeadSvc
    CallsAPI --> IngestSvc
    LeadSvc --> PhoneSvc
    IngestSvc --> PhoneSvc
    IngestSvc --> LeadSvc
    IngestSvc -->|"SET NX EX 3s"| Redis
    IngestSvc -->|"atomic insert + aggregate"| PG
    LeadSvc --> PG
    IngestSvc -->|"new INBOUND only"| Broadcaster
    Broadcaster -->|"RedisChannelLayer"| Redis
    Redis --> Consumer
```

### Layered Backend Apps (`backend/apps/`)
| App | Responsibility |
| --- | --- |
| `common` | Shared `normalize_phone()` (Indian & E.164 normalization) and DRF `custom_exception_handler` (consistent `{"error": {code, message, details}}` envelope). No views/models. |
| `leads` | `Lead` model (`WEBINAR`, `SEMINAR`, `META_ADS`, `COLLEGE_ADMISSION` pipelines, unique indexed normalized `phone`), `lead_service.py`, DRF lookup/list/quick-create endpoints, idempotent `seed_leads` command. |
| `calls` | `CallLog` model (composite index on `(phone, created_at)`), `call_metrics_service.py` (PostgreSQL aggregation), `call_ingest_service.py` (Redis `SET NX` dedup + atomic DB write + broadcast trigger), REST endpoints. |
| `realtime` | `CallsConsoleConsumer` (`AsyncJsonWebsocketConsumer` on group `calls_console`), `ws/calls/` route, and `broadcast_incoming_call()` using `async_to_sync(channel_layer.group_send)`. |

---

## Local Setup (4 Commands)

Copy `.env.example` to `.env` first (adjust `POSTGRES_PORT` / `REDIS_PORT` if `5432` or `6379` are already bound locally — update `REDIS_URL` to match `REDIS_PORT`).

```bash
# 1. Start PostgreSQL 16 and Redis 7
docker compose up -d

# 2. Apply migrations (from backend/ with virtualenv activated)
cd backend && python manage.py migrate

# 3. Seed sample leads across all 4 pipelines (idempotent)
python manage.py seed_leads

# 4. Run ASGI backend (Daphne) and React frontend (Vite) in separate terminals
daphne -b 127.0.0.1 -p 8000 config.asgi:application
cd frontend && npm run dev
```

Open `http://localhost:5173`. The top-bar status pill turns **Live** once connected to `ws://localhost:8000/ws/calls/`.

> **Note:** On Windows PowerShell, use `.\venv\Scripts\python.exe` and `.\venv\Scripts\daphne.exe` if the virtualenv is not activated in the current shell.

---

## Mock Telephony / Webhook Simulator

> **Mock Telephony Notice:** Live PBX/carrier telephony is **not** connected in this repository. Instead, the React console includes a built-in **Mock Telephony / Webhook Simulator** bar (`frontend/src/features/simulator/CallSimulatorBar.jsx`) clearly labeled as `LOCAL TEST`.

Use it during local testing or screen recording to:
- Fire preset incoming call webhooks against seeded leads (**Webinar Lead**, **Meta Ads Repeat Caller**, **Seminar Lead**) or an **Unknown Number (NEW)**.
- Click the same preset twice within **3 seconds** to observe Redis `SET NX` deduplication suppressing duplicate DB inserts and duplicate WebSocket pop-ups.
- Click **Create Lead** on a `NEW` pop-up card to test the prefilled quick-create modal and live card upgrade.
- Click **Log Outbound** (on the simulator bar, pop-up card, or table row) to watch `outbound_count` increment live.

---

## Mapping Real PBX / Exotel / Twilio Webhooks

Because ingestion is centralized behind `POST /api/webhooks/incoming-call/` and `apps.calls.services.ingest_call()`, integrating a real telephony provider requires only a thin adapter view that:

1. **Verifies the provider signature / shared secret** (e.g., Twilio `X-Twilio-Signature`, Exotel HMAC/basic auth, or PBX IP allowlist + token).
2. **Maps provider fields** into the internal contract:

| Internal Field | Twilio Voice (`POST` form) | Exotel Passthru / Webhook | Asterisk / FreePBX / Custom PBX |
| --- | --- | --- | --- |
| `phone` | `From` | `From` / `CallFrom` | `caller_id` / `CallerIDNum` |
| `handled_by` | `To` / agent leg identity | `DialWhomNumber` / agent email | `extension` / `agent_name` |
| `duration_sec` | `CallDuration` (optional, default `0`) | `DialCallDuration` (optional) | `duration` (optional) |

3. **Delegates directly to `ingest_call(direction=CallDirection.INBOUND, ...)`** so phone normalization, Redis `SET NX` retry deduplication, atomic PostgreSQL writes, lead matching, metrics aggregation, and WebSocket screen-pop broadcasting all work identically without changing the core domain or frontend.

---

## API & WebSocket Endpoints

| Protocol / Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/leads/lookup/?phone=...` | Look up a single lead by any valid phone format (`200` / `400` / `404`). |
| `GET` | `/api/leads/?pipeline=&assigned_rep=&q=` | List or search leads (name, location, rep, normalized/partial phone). |
| `POST` | `/api/leads/` | Idempotent quick-create (`201` created, `200` existing lead returned). |
| `POST` | `/api/webhooks/incoming-call/` | Ingest incoming call with Redis `SET NX` dedup; broadcasts new inbound calls to WS. |
| `POST` | `/api/calls/outbound/` | Log outbound call and return updated `lead` + `metrics`. |
| `GET` | `/api/calls/recent/?limit=&direction=&phone=` | List recent call logs with preloaded lead names. |
| `WS` | `/ws/calls/` | Joins `calls_console` group; sends `connection_ack` and `incoming_call` events. |

---

## Running Tests & Build Checks

```bash
# Backend checks & full test suite (common, leads, calls, realtime)
cd backend
python manage.py check
python manage.py test apps.common apps.leads apps.calls apps.realtime

# Frontend production build check
cd frontend
npm run build
```

Backend tests exercise live PostgreSQL (test database) and live Redis (`SET NX` deduplication, TTL verification, and `RedisChannelLayer` pub/sub round-trips).

## 👨‍💻 Author

**Prithviraj P U**