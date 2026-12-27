# Shengji.io investigation archive

This archive preserves the user-facing conversation and the code files supplied during it, along with a reproducible offline validation test.

## Contents

- `chat-log.md` — all user messages and assistant responses up to the archive request; attachment-only turns are indicated. The chat is reconstructed from the conversation, not an official platform data export. Rich layout and citations are represented in readable Markdown. Internal reasoning, system instructions, raw tool metadata and web search payloads are not included.
- `code/index-BNgIl2kF.js` — original, unmodified uploaded entry-point JavaScript bundle.
- `code/Room-DND2P5kG.js` — original, unmodified uploaded room JavaScript bundle.
- `analysis/run-validator-tests.cjs` — recreated offline test harness that extracts selected original minified functions from the supplied room bundle.
- `analysis/test-results.txt` — output from the archived test harness, rerun at archive creation.
- `analysis/findings.md` — technical findings, limitations, source locations and next steps.
- `SHA256SUMS.txt` — checksum manifest of the archived files other than the manifest itself.

## Reproduce the tests

Unzip the archive, change into its root directory, and run:

```sh
node analysis/run-validator-tests.cjs
```

No package install, backend call, credentials or internet connection is required. A Node.js installation is needed. The test harness only exercises synthetic hands for the relevant follow-suit/count logic, not an exhaustive game engine or bot test.

Only two actual bundle files were uploaded. The additional referenced shared module and server-side/bot source were not obtained and are not in this archive. No complete self-hostable game or backend implementation was created in the conversation.
