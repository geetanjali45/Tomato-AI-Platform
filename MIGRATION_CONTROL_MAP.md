# Legacy dashboard control and event inventory

Baseline: `ae118a0914953dc0e7331181cf3129fbd5c86758538ddbad6ba35f534836b159`. This is a mechanical source inventory generated from `tomato_ai/templates/dashboard.html` and `tomato_ai/static/dashboard.js`. It records source controls and event registrations; it is **not** evidence that every Angular interaction has verified parity.

- HTML IDs inventoried: **234**
- Inline event-handler attributes: **26**
- Named JavaScript function declarations: **127**
- JavaScript source lines containing `addEventListener(`: **96**
- Route sections: Overview (`/`), Traces (`/traces`), Prompts & evaluations (`/prompts`), Refund sandbox (`/sandbox`), Teams & budgets (`/teams`), Providers & routing (`/providers`), MCP workspace (`/mcp`), Audit (`/audit`).

## Element-by-element map

Angular target names the owning page component/shell. IDs with no inline/direct listener may still be state targets, labels, modal anchors, or dynamically populated containers.

| Legacy element ID | Legacy view | Inline handlers | Direct JS listeners | Angular target | Parity |
|---|---|---|---|---|---|
| `sidebar` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `sidebarClose` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `navToggle` | Global shell | — | keydown (dashboard.js:1944) | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `usageGuideOpen` | Global shell | — | click (dashboard.js:1738) | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `sidebarBackdrop` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `mobileNavToggle` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `routeTitle` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `routeDescription` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `themeToggle` | Global shell | — | click (dashboard.js:1707) | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `diagnosticsExport` | Global shell | — | click (dashboard.js:1863) | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `adminAccess` | Global shell | — | click (dashboard.js:1723) | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `commandPaletteOpen` | Global shell | — | click (dashboard.js:1709) | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `appMain` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `status` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `publicAccessModeNote` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `overview-view` | Global shell | — | — | `AppShell / shared services` | MAPPED — UNVERIFIED |
| `rangePresetGroup` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `customRangeToggle` | Overview | — | click (dashboard.js:1717) | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `customRangeFields` | Overview | — | keydown (dashboard.js:1945) | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `rangeStart` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `rangeEnd` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `applyTimeRange` | Overview | — | click (dashboard.js:1722) | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `rangeBadge` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `overview` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `requestMetricLabel` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `requests` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `p50` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `p95` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `spendMetricLabel` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `spend` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `errorRate` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `cacheRate` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `traceDrops` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `refreshOverviewProviderHealth` | Overview | — | click (dashboard.js:1858) | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `overviewProviderHealth` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `requestInsight` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `spendInsight` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `teamSpendInsight` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `systemControlsTitle` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `gatewayState` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `activeKeyCount` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `gatewayControlHelp` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `gatewayToggle` | Overview | — | click (dashboard.js:1864) | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `disableAllKeys` | Overview | — | click (dashboard.js:1865) | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `enableKeyIssuance` | Overview | — | click (dashboard.js:1866) | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `systemControlStatus` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `teams-section` | Overview | — | — | `frontend/src/app/pages/overview/overview.component.ts` | MAPPED — UNVERIFIED |
| `teamProvisionDialog` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamProvision` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamProvisionTitle` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamName` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `rpm` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `budget` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `tokenBudget` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `routing` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `createAbProvider` | Teams & budgets | — | change (dashboard.js:1714) | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `createAbPercent` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `createAbPercentHelp` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `cacheThreshold` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `cacheTtl` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `blockedTopics` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `createTeamButton` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `newKey` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamSearch` | Teams & budgets | — | input (dashboard.js:1754) | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teams` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamPagination` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `abRangeLabel` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `abMetrics` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamManager` | Teams & budgets | — | cancel (dashboard.js:1917), close (dashboard.js:1920) | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamManagerTitle` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamSettingsFields` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editTeamName` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editRpm` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editBudget` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editTokenBudget` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editRouting` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editAbProvider` | Teams & budgets | — | change (dashboard.js:1715) | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editAbPercent` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editAbPercentHelp` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editCacheThreshold` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editCacheTtl` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `editBlockedTopics` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamManagementAccessNote` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamManagementKey` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `connectTeamManagementKey` | Teams & budgets | — | click (dashboard.js:1885) | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamStatus` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `keyLabel` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `keyList` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamUnsavedBar` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamUnsavedSummary` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamDiscardChanges` | Teams & budgets | — | click (dashboard.js:1909) | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `teamSaveChanges` | Teams & budgets | — | click (dashboard.js:1910) | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `prompts-section` | Teams & budgets | — | — | `frontend/src/app/pages/teams/teams.component.ts` | MAPPED — UNVERIFIED |
| `promptStepTab1` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStepTab2` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStepTab3` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStepTab4` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStep1` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptSelector` | Prompts & evaluations | — | change (dashboard.js:1710) | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `newPromptButton` | Prompts & evaluations | — | click (dashboard.js:1900) | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `newPromptForm` | Prompts & evaluations | — | submit (dashboard.js:1904) | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `newPromptName` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `cancelNewPrompt` | Prompts & evaluations | — | click (dashboard.js:1905) | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptEditor` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptEditorTitle` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `template` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStatus` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `savePromptVersionButton` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStep2` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `lastPromoted` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptVersionsTitle` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `prompts` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStep2Hint` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStep3` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptComparisonPanel` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptComparison` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStep3Hint` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStep4` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalEditor` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalVersionA` | Prompts & evaluations | — | change (dashboard.js:1765) | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalVersionB` | Prompts & evaluations | — | change (dashboard.js:1765) | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalProviderCount` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalProviderChoices` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalModels` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalDatasetName` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalCaseRows` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalPromptPreviews` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `runEvalButton` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `cancelEvalButton` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalStatus` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `evalResult` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `promptStep4Hint` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `traces-section` | Prompts & evaluations | — | — | `frontend/src/app/pages/prompts/prompts.component.ts` | MAPPED — UNVERIFIED |
| `traceSearch` | Traces | — | input (dashboard.js:1758) | `frontend/src/app/pages/traces/traces.component.ts` | MAPPED — UNVERIFIED |
| `tracePageSize` | Traces | — | change (dashboard.js:1759) | `frontend/src/app/pages/traces/traces.component.ts` | MAPPED — UNVERIFIED |
| `traceRows` | Traces | — | — | `frontend/src/app/pages/traces/traces.component.ts` | MAPPED — UNVERIFIED |
| `tracePagination` | Traces | — | — | `frontend/src/app/pages/traces/traces.component.ts` | MAPPED — UNVERIFIED |
| `agent-section` | Traces | — | — | `frontend/src/app/pages/traces/traces.component.ts` | MAPPED — UNVERIFIED |
| `agentKeyState` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentAccessHelp` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentKeySelect` | Refund sandbox | — | change (dashboard.js:1881) | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `connectAgentKeyButton` | Refund sandbox | — | click (dashboard.js:1882) | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `defaultAgentKeyButton` | Refund sandbox | — | click (dashboard.js:1899) | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentModel` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `modelCatalogStatus` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `orderDataTitle` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `orderDataStatus` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `orderImportJson` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `importOrdersButton` | Refund sandbox | — | click (dashboard.js:1744) | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentConversation` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentComposer` | Refund sandbox | — | submit (dashboard.js:1743) | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentMessage` | Refund sandbox | — | keydown (dashboard.js:1748) | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentSendHelpWrap` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentSendKeyHint` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `runAgentButton` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentStatus` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentBadges` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `agentInspector` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `providers-section` | Refund sandbox | — | — | `frontend/src/app/pages/sandbox/sandbox.component.ts` | MAPPED — UNVERIFIED |
| `checkProviderHealth` | Providers & routing | — | click (dashboard.js:1764) | `frontend/src/app/pages/providers/providers.component.ts` | MAPPED — UNVERIFIED |
| `providers` | Providers & routing | — | — | `frontend/src/app/pages/providers/providers.component.ts` | MAPPED — UNVERIFIED |
| `providerHealthNote` | Providers & routing | — | — | `frontend/src/app/pages/providers/providers.component.ts` | MAPPED — UNVERIFIED |
| `shadowReportTitle` | Providers & routing | — | — | `frontend/src/app/pages/providers/providers.component.ts` | MAPPED — UNVERIFIED |
| `refreshShadowReport` | Providers & routing | — | — | `frontend/src/app/pages/providers/providers.component.ts` | MAPPED — UNVERIFIED |
| `shadowReport` | Providers & routing | — | — | `frontend/src/app/pages/providers/providers.component.ts` | MAPPED — UNVERIFIED |
| `audit-section` | Providers & routing | — | — | `frontend/src/app/pages/providers/providers.component.ts` | MAPPED — UNVERIFIED |
| `refreshAudit` | Audit | — | click (dashboard.js:1859) | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditSummary` | Audit | — | — | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditSearch` | Audit | — | input (dashboard.js:1861) | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditActionFilter` | Audit | — | change (dashboard.js:1862) | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditRows` | Audit | — | — | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditPagination` | Audit | — | — | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditDetailDialog` | Audit | — | — | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditDetailTitle` | Audit | — | — | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditDetailClose` | Audit | — | click (dashboard.js:1860) | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `auditDetailContent` | Audit | — | — | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `mcp-section` | Audit | — | — | `frontend/src/app/pages/audit/audit.component.ts` | MAPPED — UNVERIFIED |
| `mcpConversation` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpQueryForm` | MCP workspace | — | submit (dashboard.js:1728) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpQuery` | MCP workspace | — | keydown (dashboard.js:1729) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpSendButton` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpAccessHelp` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpRangeLabel` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpToolStatus` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpResult` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpRawRequest` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `mcpRawResponse` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `keyRevealDialog` | MCP workspace | — | cancel (dashboard.js:1938) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `keyRevealTitle` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `keyRevealDescription` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `revealKeyValue` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `toggleRevealButton` | MCP workspace | — | click (dashboard.js:1933) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `copyRevealButton` | MCP workspace | — | click (dashboard.js:1937) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `keySavedCheckbox` | MCP workspace | — | change (dashboard.js:1928) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `keyRevealConnectionStatus` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `connectRevealKeyButton` | MCP workspace | — | click (dashboard.js:1930) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `keyDoneButton` | MCP workspace | — | click (dashboard.js:1929) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `revokeDialog` | MCP workspace | — | close (dashboard.js:1942) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `revokeTitle` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `revokeKeyName` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `revokeConfirmInput` | MCP workspace | — | input (dashboard.js:1939) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `confirmRevokeButton` | MCP workspace | — | click (dashboard.js:1940) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `cancelRevokeButton` | MCP workspace | — | click (dashboard.js:1941) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `systemActionDialog` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `systemActionTitle` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `systemActionDescription` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `systemActionPhrase` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `systemActionInput` | MCP workspace | — | input (dashboard.js:1867) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `confirmSystemAction` | MCP workspace | — | click (dashboard.js:1871) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `cancelSystemAction` | MCP workspace | — | click (dashboard.js:1872) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `adminLoginDialog` | MCP workspace | — | cancel (dashboard.js:1761) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `adminLoginForm` | MCP workspace | — | submit (dashboard.js:1727) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `adminLoginTitle` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `adminTokenInput` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `adminLoginStatus` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `adminLoginCancel` | MCP workspace | — | click (dashboard.js:1760) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `traceDrawer` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `traceDrawerTitle` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `closeTraceDrawer` | MCP workspace | — | click (dashboard.js:1943) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `traceDrawerContent` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `commandPalette` | MCP workspace | — | close (dashboard.js:1874) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `commandPaletteTitle` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `commandPaletteClose` | MCP workspace | — | click (dashboard.js:1873) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `commandSearch` | MCP workspace | — | input (dashboard.js:1875), keydown (dashboard.js:1876) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `commandResults` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `densityToggle` | MCP workspace | — | click (dashboard.js:1906) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `usageGuideDialog` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `usageGuideTitle` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `usageGuideClose` | MCP workspace | — | click (dashboard.js:1739) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `unsavedBar` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `unsavedSummary` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `discardChanges` | MCP workspace | — | click (dashboard.js:1907) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `saveChanges` | MCP workspace | — | click (dashboard.js:1908) | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |
| `toastRegion` | MCP workspace | — | — | `frontend/src/app/pages/mcp/mcp.component.ts` | MAPPED — UNVERIFIED |

## Named JavaScript functions

Function declarations are listed with baseline line numbers. Use this list together with the element map and the API inventory in `MIGRATION_SOURCE_INVENTORY.md` when reviewing state transitions.

| Function | Baseline line |
|---|---:|
| `api` | 6 |
| `teamApi` | 11 |
| `hasTeamManagementAccess` | 19 |
| `updateTeamManagementControls` | 22 |
| `timeRangeUrl` | 63 |
| `setTimeRange` | 69 |
| `rangePresetForDuration` | 84 |
| `toLocalDateTimeInput` | 92 |
| `initializeTimeRangeControls` | 96 |
| `applyPresetTimeRange` | 107 |
| `applyCustomTimeRange` | 117 |
| `ensureEvalProviderChoices` | 126 |
| `renderEvalProviderOptions` | 140 |
| `formatInr` | 167 |
| `formatTraceCost` | 176 |
| `formatLatency` | 181 |
| `setTheme` | 187 |
| `responseData` | 195 |
| `setMessage` | 201 |
| `showToast` | 205 |
| `formValue` | 218 |
| `setFormSnapshot` | 224 |
| `updateFormDirtyState` | 227 |
| `markDirtyFromTarget` | 233 |
| `renderUnsavedBar` | 238 |
| `restoreFormSnapshot` | 247 |
| `discardDirtyChanges` | 254 |
| `saveDirtyChanges` | 257 |
| `clearMetricLoading` | 263 |
| `updateAgentKeyControls` | 266 |
| `registerAgentKey` | 287 |
| `setAgentSendEnabled` | 295 |
| `connectAgentKey` | 302 |
| `clearAgentKeys` | 314 |
| `setPublicAppAccess` | 323 |
| `renderProviders` | 342 |
| `syncAbTrafficControl` | 356 |
| `renderModels` | 361 |
| `renderSystemStatus` | 387 |
| `requestSystemAction` | 403 |
| `confirmSystemAction` | 421 |
| `restoreProviderHealth` | 445 |
| `checkProviderHealth` | 460 |
| `renderTeams` | 492 |
| `renderPagination` | 517 |
| `renderAbMetrics` | 527 |
| `renderShadowReport` | 531 |
| `refreshShadowReport` | 539 |
| `renderLineInsight` | 554 |
| `renderInsightCharts` | 570 |
| `appendMcpMessage` | 593 |
| `mcpNumber` | 601 |
| `mcpRangeLabel` | 605 |
| `renderMcpTable` | 612 |
| `renderMcpResult` | 616 |
| `callMcpTool` | 659 |
| `parseMcpQuestion` | 686 |
| `submitMcpQuestion` | 723 |
| `parseRouteAttempts` | 738 |
| `traceOutcome` | 756 |
| `renderTraces` | 801 |
| `openTraceDetails` | 830 |
| `loadOverviewMetrics` | 850 |
| `loadTeamsDashboard` | 868 |
| `loadProviderCatalog` | 880 |
| `refresh` | 897 |
| `parseTopics` | 914 |
| `openTeamProvision` | 915 |
| `closeTeamProvision` | 919 |
| `showKeyReveal` | 920 |
| `finishKeyReveal` | 929 |
| `copyRevealKey` | 933 |
| `createTeam` | 938 |
| `connectDefaultAgentTeam` | 956 |
| `closeTeamManager` | 974 |
| `openTeamManager` | 978 |
| `saveTeamSettings` | 994 |
| `loadTeamKeys` | 1003 |
| `createTeamKey` | 1010 |
| `requestRevoke` | 1022 |
| `updateRevokeConfirmation` | 1026 |
| `revokeTeamKey` | 1029 |
| `createPrompt` | 1049 |
| `renderPromptComparison` | 1056 |
| `renderEvalVersionSelectors` | 1095 |
| `renderEvalPromptPreviews` | 1118 |
| `loadPrompts` | 1123 |
| `startNewPrompt` | 1161 |
| `promote` | 1175 |
| `generateEvalDatasetName` | 1179 |
| `saveEvalDataset` | 1184 |
| `addEvalCase` | 1193 |
| `readEvalCases` | 1205 |
| `collectEvalCases` | 1211 |
| `runEval` | 1221 |
| `cancelEval` | 1273 |
| `pollEval` | 1281 |
| `renderEvalResults` | 1308 |
| `renderRoute` | 1315 |
| `navigateTo` | 1344 |
| `jumpToSection` | 1348 |
| `getCommandCatalog` | 1356 |
| `selectCommand` | 1383 |
| `executeCommand` | 1391 |
| `renderCommandResults` | 1395 |
| `openCommandPalette` | 1411 |
| `toggleDensity` | 1416 |
| `setSidebarCollapsed` | 1420 |
| `toggleNavigation` | 1430 |
| `closeNavigation` | 1440 |
| `loadAudit` | 1448 |
| `exportDiagnostics` | 1498 |
| `loadTraces` | 1511 |
| `refreshOrderDataStatus` | 1515 |
| `importTeamOrders` | 1537 |
| `askAgent` | 1553 |
| `renderAgentConversation` | 1628 |
| `renderAgentBadges` | 1643 |
| `renderAgentInspector` | 1659 |
| `openAgentTrace` | 1668 |
| `signInAdmin` | 1674 |
| `signOutAdmin` | 1691 |
| `promptComparisonReadiness` | 1768 |
| `promptEvaluationReadiness` | 1772 |
| `promptStepAvailable` | 1785 |
| `refreshPromptWorkflow` | 1792 |
| `setPromptStep` | 1820 |

## Event-listener registration source lines

These are source lines containing event registration calls, including delegated/dynamic handlers that are not attributable to a single static element ID.

| dashboard.js line | Registration source |
|---:|---|
| 153 | `input.addEventListener('change',()=>{` |
| 214 | `dismiss.addEventListener('click',()=>toast.remove());` |
| 522 | `container.querySelectorAll('[data-page-step]').forEach(button=>button.addEventListener('click',()=>{` |
| 825 | `row.addEventListener('click',open);` |
| 826 | `row.addEventListener('keydown',event=>{if(event.key==='Enter'\|\|event.key===' '){event.preventDefault();open()}})` |
| 1007 | `document.querySelectorAll('.revoke-key').forEach(button=>button.addEventListener('click',()=>requestRevoke(Number(button.dataset.keyId),button.dataset.keyLabel\|\|'')))` |
| 1091 | `leftSelect.addEventListener('change',()=>{promptComparisonChosen=true;evalCompleted=false;renderDiff();refreshPromptWorkflow()});` |
| 1092 | `rightSelect.addEventListener('change',()=>{promptComparisonChosen=true;evalCompleted=false;renderDiff();refreshPromptWorkflow()});` |
| 1200 | `removeButton.addEventListener('click',()=>{evalCompleted=false;row.remove();updateFormDirtyState('dataset');refreshPromptWorkflow()});` |
| 1201 | `[promptInput,expectedInput].forEach(field=>field.addEventListener('input',()=>{evalCompleted=false;updateFormDirtyState('dataset');refreshPromptWorkflow()}));` |
| 1407 | `button.append(label,detail);button.addEventListener('mouseenter',()=>selectCommand(index));button.addEventListener('click',()=>executeCommand(index));results.append(button)` |
| 1470 | `body.querySelectorAll('[data-audit-detail]').forEach(button=>button.addEventListener('click',()=>{` |
| 1491 | `$('auditPagination').querySelectorAll('[data-audit-page]').forEach(button=>button.addEventListener('click',()=>loadAudit(auditOffset+(button.dataset.auditPage==='next'?AUDIT_PAGE_S` |
| 1654 | `button.addEventListener('click',()=>openAgentTrace(String(id)));badges.append(button)` |
| 1700 | `document.querySelectorAll('.primary-nav [data-route]').forEach(link=>link.addEventListener('click',event=>{` |
| 1707 | `$('themeToggle').addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));` |
| 1709 | `$('commandPaletteOpen').addEventListener('click',openCommandPalette);` |
| 1710 | `$('promptSelector').addEventListener('change',()=>{` |
| 1714 | `$('createAbProvider').addEventListener('change',()=>syncAbTrafficControl('createAbProvider','createAbPercent','createAbPercentHelp'));` |
| 1715 | `$('editAbProvider').addEventListener('change',()=>syncAbTrafficControl('editAbProvider','editAbPercent','editAbPercentHelp'));` |
| 1716 | `$('rangePresetGroup').querySelectorAll('[data-range-preset]').forEach(button=>button.addEventListener('click',()=>applyPresetTimeRange(button.dataset.rangePreset)));` |
| 1717 | `$('customRangeToggle').addEventListener('click',()=>{` |
| 1722 | `$('applyTimeRange').addEventListener('click',applyCustomTimeRange);` |
| 1723 | `$('adminAccess').addEventListener('click',()=>{` |
| 1727 | `$('adminLoginForm').addEventListener('submit',signInAdmin);` |
| 1728 | `$('mcpQueryForm').addEventListener('submit',submitMcpQuestion);` |
| 1729 | `$('mcpQuery').addEventListener('keydown',event=>{` |
| 1732 | `document.querySelectorAll('[data-mcp-tool]').forEach(button=>button.addEventListener('click',()=>{` |
| 1738 | `$('usageGuideOpen').addEventListener('click',()=>$('usageGuideDialog').showModal());` |
| 1739 | `$('usageGuideClose').addEventListener('click',()=>$('usageGuideDialog').close());` |
| 1740 | `document.querySelectorAll('[data-guide-route]').forEach(button=>button.addEventListener('click',()=>{` |
| 1743 | `$('agentComposer').addEventListener('submit',event=>{event.preventDefault();askAgent()});` |
| 1744 | `$('importOrdersButton').addEventListener('click',importTeamOrders);` |
| 1745 | `document.querySelectorAll('[data-agent-prompt]').forEach(button=>button.addEventListener('click',()=>{` |
| 1748 | `$('agentMessage').addEventListener('keydown',event=>{` |
| 1751 | `document.querySelectorAll('[data-team-sort]').forEach(button=>button.addEventListener('click',()=>{` |
| 1754 | `$('teamSearch').addEventListener('input',()=>{teamPage=1;renderTeams(teamsData)});` |
| 1755 | `document.querySelectorAll('[data-trace-sort]').forEach(button=>button.addEventListener('click',()=>{` |
| 1758 | `$('traceSearch').addEventListener('input',()=>{tracePage=1;renderTraces(allTraces)});` |
| 1759 | `$('tracePageSize').addEventListener('change',()=>{tracePageSize=Number($('tracePageSize').value);tracePage=1;renderTraces(allTraces)});` |
| 1760 | `$('adminLoginCancel').addEventListener('click',()=>$('adminLoginDialog').close());` |
| 1761 | `$('adminLoginDialog').addEventListener('cancel',event=>{` |
| 1764 | `$('checkProviderHealth').addEventListener('click',checkProviderHealth);` |
| 1765 | `$('evalVersionA').addEventListener('change',()=>{evalCompleted=false;renderEvalPromptPreviews();refreshPromptWorkflow()});$('evalVersionB').addEventListener('change',()=>{evalCompl` |
| 1844 | `document.querySelectorAll('[data-prompt-step]').forEach(tab=>tab.addEventListener('click',()=>setPromptStep(Number(tab.dataset.promptStep),true)));` |
| 1845 | `document.querySelectorAll('[data-step-next]').forEach(button=>button.addEventListener('click',()=>setPromptStep(Number(button.dataset.stepNext),true)));` |
| 1846 | `document.querySelectorAll('[data-step-back]').forEach(button=>button.addEventListener('click',()=>setPromptStep(Number(button.dataset.stepBack),true)));` |
| 1847 | `document.querySelector('.prompt-stepper')?.addEventListener('keydown',event=>{` |
| 1858 | `$('refreshOverviewProviderHealth').addEventListener('click',checkProviderHealth);` |
| 1859 | `$('refreshAudit').addEventListener('click',()=>loadAudit(auditOffset));` |
| 1860 | `$('auditDetailClose').addEventListener('click',()=>$('auditDetailDialog').close());` |
| 1861 | `$('auditSearch').addEventListener('input',()=>loadAudit(0));` |
| 1862 | `$('auditActionFilter').addEventListener('change',()=>loadAudit(0));` |
| 1863 | `$('diagnosticsExport').addEventListener('click',exportDiagnostics);` |
| 1864 | `$('gatewayToggle').addEventListener('click',()=>requestSystemAction($('gatewayToggle').dataset.enabled==='true'?'pause':'resume'));` |
| 1865 | `$('disableAllKeys').addEventListener('click',()=>requestSystemAction('disable_keys'));` |
| 1866 | `$('enableKeyIssuance').addEventListener('click',()=>requestSystemAction('enable_issuance'));` |
| 1867 | `$('systemActionInput').addEventListener('input',()=>{` |
| 1871 | `$('confirmSystemAction').addEventListener('click',confirmSystemAction);` |
| 1872 | `$('cancelSystemAction').addEventListener('click',()=>{$('systemActionDialog').close();pendingSystemAction=null});` |
| 1873 | `$('commandPaletteClose').addEventListener('click',()=>$('commandPalette').close());` |
| 1874 | `$('commandPalette').addEventListener('close',()=>$('commandPaletteOpen').focus());` |
| 1875 | `$('commandSearch').addEventListener('input',renderCommandResults);` |
| 1876 | `$('commandSearch').addEventListener('keydown',event=>{` |
| 1881 | `$('agentKeySelect').addEventListener('change',()=>updateAgentKeyControls($('agentKeySelect').value));` |
| 1882 | `$('connectAgentKeyButton').addEventListener('click',()=>{` |
| 1885 | `$('connectTeamManagementKey').addEventListener('click',async()=>{` |
| 1899 | `$('defaultAgentKeyButton').addEventListener('click',connectDefaultAgentTeam);` |
| 1900 | `$('newPromptButton').addEventListener('click',()=>{` |
| 1904 | `$('newPromptForm').addEventListener('submit',startNewPrompt);` |
| 1905 | `$('cancelNewPrompt').addEventListener('click',()=>$('newPromptForm').classList.add('hidden'));` |
| 1906 | `$('densityToggle').addEventListener('click',toggleDensity);` |
| 1907 | `$('discardChanges').addEventListener('click',discardDirtyChanges);` |
| 1908 | `$('saveChanges').addEventListener('click',saveDirtyChanges);` |
| 1909 | `$('teamDiscardChanges').addEventListener('click',discardDirtyChanges);` |
| 1910 | `$('teamSaveChanges').addEventListener('click',saveDirtyChanges);` |
| 1911 | `document.addEventListener('input',event=>markDirtyFromTarget(event.target));` |
| 1912 | `document.addEventListener('change',event=>markDirtyFromTarget(event.target));` |
| 1913 | `window.addEventListener('beforeunload',event=>{` |
| 1917 | `$('teamManager').addEventListener('cancel',event=>{` |
| 1920 | `$('teamManager').addEventListener('close',()=>{selectedTeamId=null});` |
| 1921 | `document.addEventListener('keydown',event=>{` |
| 1928 | `$('keySavedCheckbox').addEventListener('change',()=>{$('keyDoneButton').disabled=!$('keySavedCheckbox').checked});` |
| 1929 | `$('keyDoneButton').addEventListener('click',finishKeyReveal);` |
| 1930 | `$('connectRevealKeyButton').addEventListener('click',()=>{` |
| 1933 | `$('toggleRevealButton').addEventListener('click',()=>{` |
| 1937 | `$('copyRevealButton').addEventListener('click',copyRevealKey);` |
| 1938 | `$('keyRevealDialog').addEventListener('cancel',event=>event.preventDefault());` |
| 1939 | `$('revokeConfirmInput').addEventListener('input',updateRevokeConfirmation);` |
| 1940 | `$('confirmRevokeButton').addEventListener('click',revokeTeamKey);` |
| 1941 | `$('cancelRevokeButton').addEventListener('click',()=>{pendingRevocation=null;$('revokeDialog').close()});` |
| 1942 | `$('revokeDialog').addEventListener('close',()=>{pendingRevocation=null;$('revokeConfirmInput').value=''});` |
| 1943 | `$('closeTraceDrawer').addEventListener('click',()=>$('traceDrawer').close());` |
| 1944 | `$('navToggle').addEventListener('keydown',event=>{if(event.key==='Escape')closeNavigation()});` |
| 1945 | `$('customRangeFields').addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('input'))applyCustomTimeRange()});` |
| 1946 | `window.addEventListener('popstate',()=>{renderRoute(location.pathname,true);if(location.pathname==='/')refresh()});` |

## Review rules

1. Confirm each static element maps to the Angular template or an explicitly documented removal approved by the owner.
2. Confirm every direct and delegated handler has an Angular equivalent, including keyboard, cancellation, modal close, before-unload, and browser-history behavior.
3. Confirm state transitions and exact API/auth behavior against `MIGRATION_SOURCE_INVENTORY.md`.
4. Record visual, responsive, accessibility, validation, empty, loading, failure, and confirmation evidence before changing a row from `MAPPED — UNVERIFIED`.
5. Do not remove legacy dashboard files or switch the production entry point until all applicable rows and release gates are verified.
