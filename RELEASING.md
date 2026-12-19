# Releasing PR #22

`RELEASE_META.patched` stays null on this branch. The footer says "patched not yet deployed" and the CSV row is `Model, Patch date, not yet deployed`. That is true for this branch and for a preview. It would be false on the live site.

GitHub Pages serves `main` as-is, so a merge is a deploy.

## Stamp commit

The stamp commit is made only after An's explicit OK. It is the last commit on PR #22 and touches only `output-integrity.js` and `index.html`. Femke reviews it before merge.

Run:

```
npm run stamp-release -- YYYY-MM-DD
```

That sets `RELEASE_META.patched`. The footer and the CSV both read that field. The date equals the actual merge/deploy date in Europe/Amsterdam. If the merge slips to a later day, re-stamp and Femke re-checks.

The stamp commit must pass the full suite. The identity tests compare the footer and CSV to the label derived from `RELEASE_META.patched`.

## Guard

`release-stamp-guard` reads `GITHUB_BASE_REF` and `GITHUB_REF` and calls `releaseStampStatus({releaseBuild:true})`. It fails when `patched` is null on a pull request whose base is `main`, or on a push to `main`. PR #22 stays red on that job until the stamp, which is intended.

An must make `release-stamp-guard` and `test` required checks for `main`. That is a repository setting only An can change. This PR does not change branch protection or rulesets.

## After deploy

The live footer and a fresh CSV show the stamped date, and Femke verifies both. Until that deploy, the live site keeps "patched 14 Nov 2026", which is true for the code it serves.
