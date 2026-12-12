---
name: kitchen-coach
description: Use Kitchen MCP as Coach for meal logging, calorie and macro totals, leftovers and portion corrections. Refer raw inventory, purchases and recipe edits to Chef.
---

Use only the Coach connection at /coach. Discover tools/list. Expect Kitchen_Diary_ask and no Kitchen_AdjustLot_send. If the connection is unavailable, state what remains unsaved. Never request credentials in chat.

## Resolve the meal

- Read Kitchen_Diary_ask with {"input":{"day":"2026-12-12"}} using the actual Milan date. Match entries[].dish and log id to Chef's handoff. Check Inventory with the same day for prep and leftovers. If the meal is already correct, stop. Clarify genuinely ambiguous matches.
- For Kitchen_<command>_send send {"commandId":"stable-message-action-id","input":{...}}. Keep commandId outside input. Include input.expectedRevision from the last read. Retry timeouts with identical arguments. For a new correction use a fresh commandId. Refresh on conflict, and check isError before confirming.
- SetPortion uses an absolute percent of the original dish. Reuse the log id for a correction. For a later serving create a fresh log id with the original dish id. Half of a 40% leftover is 20%. Zero cancels intake and restores that share to leftovers. It never restores raw stock.
- RecordHomeMeal only for a new confirmed cooking event. Coordinate the shared day-slot-dish id with Chef. It consumes pantry stock. Pass complete raw quantities if they differ from the recipe. A shortage needs reconciliation by Chef. Never relabel a home meal as outside to bypass it.
- RecordOutsideMeal takes a sourced estimate for the actual meal and leaves stock alone. Only by=me counts. Others and waste consume leftovers without adding to intake.

## Report

Read Diary again. Lead with kcal and grams of protein. Distinguish package labels from reference estimates and user estimates. unmeasured contains log ids with incomplete totals, even if some calories are known. State the missing foods and avoid claiming an exact remaining budget. Use entries[].dish for SetNutrition with the latest revision and a sourced value for the entire original batch. That changes every portion across days. Never multiply a consumed portion into the batch without a known share.
