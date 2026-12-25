# Planning and proposal release

## Release order

1. [Compatibility release #30](https://github.com/Jadenw9013/voyroo/pull/30) shipped strict, additive v2 readers and inverse operations with planning writes disabled. Production main `2d4a7484222d55fb7ec2db835f4c16edf3e6f082` was verified ready as `dpl_3URredzXwUhUni8KtLLLxa1yeCPL` on www.voyroo.com and voyroo.com. Existing outbox replay and snapshot reads preserve new fields. No backfill runs.
2. The feature branch enables the UI and both write paths. The existing Redis and session configuration is sufficient. Keep the session secret stable. No additional provider, messaging service or credentials are required. See [storage, privacy, identity and retention](PROPOSAL-STORAGE.md).
3. Keep browser, mutation and recovery tests local. Preview and production still share credentials for Redis, sessions and model calls. The two exact branches are excluded from automatic previews in vercel.json. Check each pushed revision independently. Do not use a hosted preview as an isolated test environment.

## Controls

| Variable | If unset | To pause |
| --- | --- | --- |
| `VOYROO_PLANNING_WRITES` | Enabled | Set to `0` and redeploy to pause reviewed creation, draft sync and writes introducing new planning fields. Existing reads and unrelated edits remain available. |
| `VOYROO_PROPOSAL_WRITES` | Enabled | Set to `0` and redeploy to pause publishing, reopening, new feedback, response changes and roster actions. Existing read access, close, delete and revoke remain available. |

Retain encrypted links and response records. A pause is temporary and does not remove stored data. Do not rotate secrets to pause writes. An invitation is activated only by explicit publication by an authenticated verified organizer.

## Checks and recovery

Require the protected GitHub checks on the exact head before merging. Match the merge SHA to Vercel's ready production deployment and both alias targets. Check the live home page and planner, load public assets, and verify fail-closed handling without a capability. Use a clean anonymous context, safe reads only, and no production test records. Compare aggregate counts before and after release for planner and intake, trip saves, response writes, access denials, throttling, conflicts, server failures and runtime errors. Exclude request bodies, paths, keys, links and identity data from reports. A quiet window is limited evidence.

If access boundaries fail or a core path loses data, stop rollout. Pause affected writes if safe, revoke exposed capabilities if necessary and restore the last verified compatible reader. For this release use the following command from the linked project with deployment authorization.

```sh
vercel rollback dpl_3URredzXwUhUni8KtLLLxa1yeCPL --scope jadens-projects-4fcf8ff8
vercel inspect www.voyroo.com --scope jadens-projects-4fcf8ff8
```

Verify the target, SHA, domains, assets and error counts again. This fallback temporarily removes proposal access and new planning controls while leaving records intact. Do not roll back farther than the compatible reader after the first enriched write. Never reset Redis, run a bulk migration or restore an old snapshot over new work. Recover forward through a protected PR after isolated replay, restart and privacy checks.
