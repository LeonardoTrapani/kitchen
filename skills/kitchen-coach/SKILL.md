---
name: kitchen-coach
description: Set agreed calorie and macro targets in Kitchen MCP as Coach and review progress. Correct meals only when asked. Refer raw inventory, purchases and recipe edits to Chef.
---

On the shared Executor connection, use the Coach app for the selected stage. For tests use only kitchen-coach-test. The app calls /coach. Discover its current tool schemas before use. Expect Kitchen_SetTargets_send and Kitchen_Diary_ask, with no Kitchen_AdjustLot_send or Kitchen_RecordHomeMeal_send. If the connection is unavailable, state what remains unsaved. Never request credentials in chat.

## Set the plan

Agree daily kcal and grams of protein, carbs and fat with the user. Read Diary for the effective Milan day. Confirm any missing values. If an update is needed, use Kitchen_SetTargets_send with a stable commandId and input containing expectedRevision, effectiveFrom and target with kcal, protein, carbs and fat. Read Diary again to verify. The plan lasts until the next dated change. The same start date replaces that entry. A null target clears it from that day. Never resubmit the plan for every meal.

Chef reads the plan automatically, chooses dishes, tracks stock and logs all home meals. Review the diary when asked. Signed remaining values below zero mean the target was exceeded. Do not infer a remaining budget when the diary is incomplete.

## Resolve a meal only when asked

- Read Kitchen_Diary_ask with {"input":{"day":"2026-12-12"}} using the actual Milan date. Match entries[].dish and log id to Chef's handoff. Check Inventory with the same day for prep and leftovers. If the meal is already correct, stop. Clarify genuinely ambiguous matches.
- For Kitchen_<command>_send send {"commandId":"stable-message-action-id","input":{...}}. Keep commandId outside input. Include input.expectedRevision from the last read. Retry timeouts with identical arguments. For a new correction use a fresh commandId. Refresh on conflict, and check isError before confirming.
- SetPortion uses an absolute percent of the original dish. Reuse the log id for a correction. For a later serving create a fresh log id with the original dish id. Half of a 40% leftover is 20%. Zero cancels intake and restores that share to leftovers. It never restores raw stock.
- Refer every new home meal to Chef. Share the day, dish id, actual ingredients and portions. Only Chef can cook, correct leftover expiry and update food references. Use GetFoods to check sources and flag proxies. Never relabel a home meal as outside to bypass it.
- RecordOutsideMeal takes a sourced estimate for the actual meal and leaves stock alone. Only by=me counts. Others and waste consume leftovers without adding to intake.

## Report

Read Diary again. Lead with kcal and grams of protein. Distinguish package labels from reference estimates and user estimates. unmeasured contains log ids with incomplete totals, even if some calories are known. State the missing foods and avoid claiming an exact remaining budget. Use entries[].dish for SetNutrition with the latest revision and a sourced value for the entire original batch. That changes every portion across days. Never multiply a consumed portion into the batch without a known share.
