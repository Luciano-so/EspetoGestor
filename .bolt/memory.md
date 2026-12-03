# Project memory

## Product intent & audience

- EspetoGestor: web system for daily operations of a skewer restaurant (espetaria).
- Users: restaurant staff — administrator (full access: produtos, relatórios, usuários, configurações) and operator (restricted to comandas, caixa, estoque).
- Core modules: auth (email or username, password visibility toggle, session termination), real-time dashboard, comandas/mesas (12 tables, states: livre/ocupada/aguardando fechamento), caixa (cash flow), produtos/estoque (inventory), relatórios.
- Demo users seeded and marked as demonstração: admin@espetaria.com/admin123, operador@espetaria.com/operador123.

## Brand personality & voice

- Portuguese (pt-BR) interface and terminology (comandas, caixa, sangria, espetinhos).
- Professional, operational tone suited to staff tooling; production-quality expectations per `.bolt/prompt` styling instructions.

## Visual design & UX direction

- JSX + Tailwind CSS + lucide-react icons (per `.bolt/prompt`); no extra UI/icon packages unless requested.
- Fully responsive: mobile, tablet, desktop.
- Real-time updates on dashboard as operations occur; low-stock alerts surfaced on dashboard.
- Print/PDF export via a dedicated "Imprimir / PDF" button in reports (CSS print styling).
- Report filters: diário, semanal, mensal, anual, personalizado.

## Decisions, constraints & rationale

- Backend: Supabase (auth + database). Business-critical flows run as atomic database functions (single secure operation, no duplicate sales/closings) — e.g. closing a comanda records the sale, posts cash entries, decrements stock, and frees the table in one transaction.
- Sales blocked without an open caixa; caixa closure records expected vs. counted value and difference; only one open caixa at a time (second opening blocked).
- Comandas: add items with quantities, remove items, partial total in real time, order notes, payment by dinheiro/PIX/débito/crédito including split payment; cancellation requires justification.
- Inventory: products with price, cost, minimum stock, optional stock tracking; manual entries/exits; negative stock exit requires administrator.
- Path alias `@/` → `src/` (per `.bolt/prompt`).
- Typecheck and build verified passing after latest changes.

## Open questions & assumptions

- Assumes operator role restrictions (comandas/caixa/estoque only) match the client's real workflow; may need configurable permissions.
- Reports "export" is print-to-PDF via browser; no dedicated PDF library yet — may need upgrade if real export is requested.
- Exact restaurant branding (logo, colors, name styling) not yet specified; UI uses generic system branding ("EspetoGestor"/espetaria).
- No offline mode; system assumes reliable connection for real-time updates.