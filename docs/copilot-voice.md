# FlowPilot Copilot Voice Architecture

## Speech Recognition (`apps/web/src/hooks/useSpeechRecognition.js`)

- Uses browser-native `window.SpeechRecognition || window.webkitSpeechRecognition` behind a clean hook abstraction.
- Explicit voice states: `idle`, `requesting_permission`, `listening`, `transcribing`, `processing`, `speaking`, `interrupted`, `error`.
- **Microphone Safety**:
  - Activates only upon explicit button click.
  - Verifies `navigator.mediaDevices.getUserMedia({ audio: true })` and handles permission denial (`NotAllowedError`) with actionable guidance.
  - Streams interim/final transcription into the editable input field so users can inspect or correct text before submitting.
  - Includes a 45-second timeout and aborts cleanly on unmount.
  - Never stores raw audio.
- **Languages**: Supports `en-IN` (default), `en-US`, `en-GB`, and extendable `te-IN` (browser-dependent).
- **Fallback**: Unsupported browsers display a clear fallback notice while keeping full text functionality available.

## Speech Synthesis (`apps/web/src/hooks/useSpeechSynthesis.js`)

- Uses `window.speechSynthesis` with voice selection, configurable speech rate (`0.7x–1.6x`), pause/resume, stop, and automatic interruption whenever voice recording starts.
- Long technical replies are never read aloud automatically unless the user clicks **Listen**.
