# Contributing

This is a specification repository. Prefer a discussion or an issue before a breaking change.

- Keep the rules small. A new rule needs a deterministic statement in `docs/INDEXING.md` and a case in `reference/make-vectors.mjs`. Run `npm run vectors` to regenerate the vector files, then `npm test` (it fails if the files on disk differ from the generator). Every changed hash is a consensus change; say so in the changelog.
- Keep `reference/json-profile.mjs` byte-identical to the one in [dogemaps](https://github.com/jonheaven/dogemaps) (below its header comment). The profile is shared on purpose.
- Do not add features to a marketing doc that are missing from the normative spec.
- Do not commit secrets, `.env`, or indexer implementation from private repositories.

License: MIT. By contributing you agree to that license.
