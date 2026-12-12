# Kitchen

Private personal repository. Keep code and documentation in English. Use only synthetic fixtures. Never commit tokens, live purchases or health data.

- Keep domain operations deterministic. AI, external lookups and checkout live in the calling agents.
- Use Effect 4, Schema at boundaries and one Alchemy domain model. Put wire schemas in packages/contracts, behavior in packages/domain and the host in apps/server.
- Expose operations intentionally via DomainAi.toMcp. Keep Chef and Coach registries isolated. Preserve idempotency and event replay.
- Put tests under test, outside src. Run pnpm ready. Keep workspace catalog pins and lint rules intact. Preserve licenses in tools/oxlint.
- Keep production deployments separate from local evaluation stages.
