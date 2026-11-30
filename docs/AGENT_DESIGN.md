# Woicly Assistant Design & Kit Spec

Woicly enforces one consistent, voice-first UI across all assistants so users never have to re-learn navigation, microphone state, or confirmation safety.

## 1. Locked `/app/agents/:id` Screen (`apps/web/src/agent-kit/`)

Every assistant renders through `LockedAgentScreen` (`AgentChatView`):

1. **Mesh Header**: Assistant `<Orb />` synced with voice state (`idle`, `listening`, `thinking`, `speaking`), `manifest.name`, `manifest.tagline`, language pills, and shared `Memory` / `Chats` / `+ New chat` controls.
2. **Conversation Area** (or fixed **Data** tab slot when registered via `AgentDataSlot`):
   - **Empty conversation greeting**:
     - Line 1 (large display text): `Hi {first name}, how are you?` (falls back to `Hi there, how are you?`).
     - Line 2: `manifest.greeting` paired with the **Hear it** speaker button.
     - Line 3: Up to 3 `manifest.suggestions` quick-tap chips.
   - **Speech autoplay policy**: Greeting audio never autoplays before the user taps in the app (`hasUserTapped()`). Tapping **Hear it**, the mic, a chip, or entering from the Hub unlocks speech cleanly.
   - **Confirm cards**: Any write/save/send tool emits a tap-only `ConfirmActionCard`.
3. **Customizable Mic Dock (`<VoiceMic />` + `registerAgentMic` + `registerAgentVoiceService`)**:
   - By default renders `<VoiceMic />` with theme variables (`--accent`, `--accent-2`, `--orb`), supporting built-in animated `micVariant` presets (`"default"`, `"waveform"`, `"halo"`).
   - Teammates can completely replace an assistant's mic UI and animations by registering a component accepting `VoiceMicProps` in `apps/web/src/agent-customizations/index.ts`, and customize voice cadence/engine via `manifest.json` `"voice"` (`rate`, `pitch`, `preferredVoice`) or `registerAgentVoiceService(agentId, factory)`.
   - Language picker, **Voice on / Muted** toggle, **Auto-listen**, speed selector, and secondary **Type** toggle tucked below.

## 2. Manifest Fields & Colour Rules

Allowed fields in `agents/<id>/manifest.json`:

- Identity & copy: `id`, `name`, `tagline`, `greeting`, `suggestions` (max 3), `languages`, `tools`, `systemPrompt`, `mode` (`chat` or `custom`).
- Theme colours: `accent` (`#RRGGBB`), `gradient` (2 `#RRGGBB` values), `orb` (`radial-gradient(...)` or hex), optional `orbColors`.
- Optional `"voice"` object: `rate` (`0.5`..`2.0`), `pitch` (`0.5`..`2.0`), `preferredVoice` (voice name substring), `micVariant` (`"default"`, `"waveform"`, `"halo"`, or custom).
- Forbidden: layout/CSS/HTML/font/size overrides and `.css` files in `agents/<id>/`.

Colour validation (`apps/api/registry.py`):

- White text contrast on `accent` must be **>= 4.5:1**.
- Theme hex colours must stay readable against `#05050a` dark surfaces (luminance `0.05`..`0.72`, dark background contrast `>= 2.2:1`).
- Registry logs similarity warnings if a specialized assistant closely matches another assistant or Hub `#6230E0` -> `#36D69E`.

## 3. Shared Voice-First System Preamble

`core/llm_client.py` automatically prepends `SHARED_VOICE_PREAMBLE` before every assistant's `prompt.md`:

- Keep replies short (`1-3` sentences) and plain spoken text (no markdown, lists, emojis, or URLs).
- Ask one question at a time.
- Respond warmly to greeting answers (`I'm fine`, `good`, `tired`), then ask how to help.
- Confirm key details before mutating data and never claim completion before the confirmation card is tapped.
- Match the user's language (`en`, `hi`, `mr`, `hinglish`).
