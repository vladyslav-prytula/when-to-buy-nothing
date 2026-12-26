# Changelog

## Unreleased

The saved answers and the results stay the same.

- The page tells its results without JavaScript too, and `index.md` holds the same text
- The page is smaller: the font and the script are files of their own. The build now needs esbuild
- Links to my website, contact and privacy pages, and a description of the data for search engines
- The results stay on the first screen under "Read the results", also with JavaScript. Before, the script took them away, so search engines that run it could lose the text
- Names for both tables, a link to skip the menu, different names for the two GitHub links
- [SECURITY.md](SECURITY.md) says how long a report stays private

## 1.0.0 (26 December 2026)

First tagged version. The saved answers and the results are the same as on 25 December.

- Tests: the saved answers give the saved results, the page is built from them, and random answers never get points by accident
- `parse-answer.mjs`: the part that finds the answer in a reply now has its own file, so that the tests can call it
- Checks on every push, CodeQL and weekly update requests
- More docs: [how the test works](docs/method.md) and [one question with its answer](examples/README.md)

## 25 December 2026

- Main round: seven models, ten cases, three runs each
- Follow-up round with one model at a higher effort, reported apart
- The page where you can answer the ten cases yourself
