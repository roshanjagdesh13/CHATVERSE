# Release candidate

## ChatVerse 1.0 RC

- Unified the local launcher, full-stack source, screenshots and isolated browser tests.
- Added Roo practice, football and Beacon Dash alongside opt-in friend matchmaking and 15 interactive scenes.
- Added session management, authenticator support, moderation review and a separate public deployment profile.
- Migration 0006 supports authenticated storage encryption. Migration 0007 adds member consent, public identity keys and a separate protection flag for new encrypted messages. Neither migration changes earlier messages into end-to-end ciphertext.
- New browser checks cover key restoration, membership changes, ciphertext modification and restart persistence. See [verification](docs/VERIFICATION.md) for scope.
