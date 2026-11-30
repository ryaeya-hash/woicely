# Contributing to Woicly

Woicly is a voice-first multi-assistant hub. Every assistant shares the exact same locked conversation screen (`apps/web/src/agent-kit/`) so users get a consistent voice experience regardless of which assistant they open.

## Adding a New Assistant

1. Run the scaffold script from the repository root:
   ```bash
   python new_agent.py
   ```
   Or pass flags non-interactively:
   ```bash
   python new_agent.py --id tutor --name "Study Tutor" --tagline "Practise concepts out loud" --accent "#be185d" --gradient "#be185d" "#ec4899" --languages en,hi
   ```
2. Edit `agents/<id>/prompt.md` with role-specific guidance. Do **not** repeat voice-length or confirm-before-action boilerplate — `core/llm_client.py` automatically prepends the shared voice-first rules before every assistant prompt.
3. **Customize Mic UI, Animations, & Voice Behaviour (Optional)**:
   - **Quick config in `manifest.json`**: Add a `"voice"` block (`rate`, `pitch`, `preferredVoice`, and `micVariant`: `"default"`, `"waveform"`, or `"halo"`).
   - **Full custom React Mic**: Build a custom component implementing `VoiceMicProps` under `apps/web/src/agent-customizations/` and register it with `registerAgentMic("<id>", YourCustomMic)` in `apps/web/src/agent-customizations/index.ts` (use CSS variables `--accent` / `--accent-2`, never hard-coded `#hex` colours).
   - **Custom Voice Service (Sarvam / Whisper / Bhashini / custom TTS)**: Register a `VoiceService` implementation per agent via `registerAgentVoiceService("<id>", () => new CustomVoiceService())` in `apps/web/src/voice/index.ts`.
4. Optional backend capabilities inside `agents/<id>/`:
   - `tools.py`: Pydantic-validated tools (`ToolSpec`). Write tools must keep `requires_confirmation=True`.
   - `models.py`: SQLAlchemy tables prefixed with `<id>_` and including a `user_id` column.
   - `routes.py`: FastAPI `router` mounted at `/agents/<id>/` with every query scoped to `user_id`.

## Rules for Contributors

- **Do not add CSS files** inside `agents/<id>/`.
- **Do not hard-code hex colours** inside Python or TypeScript assistant code — put colours in `agents/<id>/manifest.json` (`accent`, `gradient`, `orb`).
- **Respect colour rules**:
  - `accent` must pass **WCAG 4.5:1 contrast with white text**.
  - All theme colours must work clearly against Woicly's `#05050a` dark background (never near-black or near-white).
  - Avoid copying another assistant's palette or the Hub indigo-to-mint gradient (`#6230E0` -> `#36D69E`).
- **Keep `/app/agents/:id` page frame consistent**: teammates customize copy, colours, `voice` presets, custom mic components (`apps/web/src/agent-customizations/`), and custom `VoiceService` adapters (`registerAgentVoiceService`), while the shared screen header, greeting, and confirmation safety remain consistent.

## Running Checks Before a PR

```bash
# Backend + agent rules tests
python -m unittest discover -s apps/api/tests -v

# Frontend tests (including voice & locked agent screen structure)
npm --prefix apps/web test

# Production build check
npm --prefix apps/web run build
```

See [docs/AGENT_DESIGN.md](docs/AGENT_DESIGN.md) for full architecture details.
