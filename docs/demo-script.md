# Demonstration

1. Register a private account. Instantiate **Equipment purchase** and inspect inputs, roles, decision and all task outcome connections.
2. Create snapshot **Revision 1**. Run **Small purchase**: start → amount-check → finance → approved, 20 configured processing minutes.
3. Run **Above limit approved** (50 minutes) and **Above limit rejected** (completed/rejected, 30 minutes). Step, play, pause and restart replay; the history count stays unchanged.
4. Return to Design. In the accessible connection list select **Rejected · Manager review → Rejected** and delete that edge. Save and create the next revision snapshot. The original snapshot remains immutable.
5. Run the rejected scenario in strict mode: `WORKFLOW_BLOCKED` and a visible missing outcome route. Switch to diagnostic mode: a saved stopped run ends at Manager review with `MISSING_OUTCOME_ROUTE`. Compare this run with the earlier rejection completion.
6. In Scenarios select approved and rejected examples for a diagnostic suite. Read coverage and unused paths, then repair the rejection connection, save/snapshot and rerun the suite.
7. Export a snapshot, import it as a new workflow and execute equivalent inputs. Print or export a run report; the report contains sample scenario data. Archive the original and reopen its history.

The discovered defect is a missing business rule, not a simulated rejection being mislabeled as a software failure.
