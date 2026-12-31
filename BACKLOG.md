# Backlog

Append one line when an idea shows up. Delete a line when it is done or no longer true.

Move a line up when you would pick it up sooner. A prefix is optional: `design:`, `bug:`, `idea:`.

- bug: Write-through still drops failed profile, template, and session updates until the next full sync
- idea: Drop leftover Insights tables after the archive is enough
- idea: Delete the suspended Render worker and unused Redis Key Value instance
- idea: Retry transient API failures instead of only logging them
- design: Replace `alert()` template errors with inline dialog messages
- design: Keyboard shortcuts for start, pause, skip, and stop
- idea: Cap or page session history beyond the 500-row local limit
- idea: Show a signed-in sync error instead of silently keeping local-only data
- idea: Archive capture scripts still import the removed Insights app
