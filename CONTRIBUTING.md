# Contributing

This is a finished test of 25 December 2026. The saved answers in `raw/` and `raw-follow-up/` never change, and neither do the copied files in `vendor/`. Mistakes in the scoring, the text or the page are worth an issue or a pull request.

## Before you open a pull request

You need Node.js 22 or later. Then run:

```sh
npm ci
npm test           # scores the saved answers again and compares them with results.json
```

Say in the pull request what was wrong and how you checked the change. One change per pull request is easiest to review.

Please follow the [code of conduct](CODE_OF_CONDUCT.md). For security problems see [SECURITY.md](SECURITY.md).
