# Planning compatibility

This first release reads optional v2 planning fields and retains them through edits, undo and old outbox replay. No migration or rewrite runs. There is no new UI. Storage rejects new planning writes here. Existing edits, passcodes, payments, guide links and trip contents stay available. The proposal store is independent and absent from this build.

After the feature release, roll back using the verified deployment of **this compatibility commit**. Do not select a deployment older than this one once any new trip details have been saved. The older strict readers can reject enriched trips. The fallback temporarily removes proposal access without deleting separate records. Never reset Redis or restore a stale snapshot.

Before activation verify the protected-branch checks, production alias, asset responses, the new deployment ID and error counts. Both release branches exclude automatic previews because production shares credential records with Preview. Keep test traffic on isolated local services.
