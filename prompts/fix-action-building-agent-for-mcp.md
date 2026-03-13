# Fix: Action Building Agent for MCP `create-action` Flow

## Problem

When `create-action` is called from the `/mcp/integrate-anything` endpoint, it creates an action instance linked to a connection, then spawns an inner agent session to build the action definition. The inner agent fails because:

1. **The prompt doesn't include connection context.** The agent receives only: `Create this action following the user prompt. User prompt: "list my tasks"` — no connection ID, no connector info, no app name. The agent doesn't know which API to build for.

2. **The agent tries to CREATE a new action instead of EDITING the existing one.** The action instance already exists (pre-created with `connectionId` and `integrationId` set). The agent's workflow instructions say "Create the action — Call `membrane-create-action`", so it tries to create a second action instead of configuring the existing one with `membrane-replace-action` or `membrane-patch-action`.

3. **Element context doesn't include the linked connection.** `fetchElementContext()` in `agent/src/services/remote-workspace.ts` fetches the action instance and integration, but only looks for **test connections** (`isTest=true`). In the MCP flow, the connection is a real customer connection, so the agent never sees it.

## Root Cause Trace

### 1. `engine/api/src/actions/action-instances.service.ts` — lines 412-446

```typescript
async create(data: Partial<ActionInstanceInDb> & { intent?: string }): Promise<ActionInstanceDoc> {
  const { intent, ...createData } = data
  const connection = await this.connectionsService.getConnection(createData.connectionId!)
  // connection is loaded here ✅

  const instance = await super.create({
    ...createData,
    integrationId: connection.integrationId,
    universalParentId: parent?.parentId,
  })
  // instance is created with connectionId ✅

  if (intent) {
    // BUG: only passes intent text, not connection context
    return this.startBuildSession(instance, `Create this action following the user prompt. User prompt: "${intent}"`)
  }
  return instance
}
```

### 2. `engine/api/src/actions/action-instances.service.ts` — lines 558-576

```typescript
public async startBuildSession(instance: ActionInstanceDoc, intent: string): Promise<ActionInstanceDoc> {
  const spec = WorkspaceElementSpecs[WorkspaceElementType.Action]
  return this.handleElementUpdate(instance.id, async (element) => {
    if (element.agentSessionId) {
      await this.sessionsService.sendMessage(element.agentSessionId, { input: intent })
    } else {
      const session = await this.sessionsService.create({
        workspaceElementType: WorkspaceElementType.Action,
        workspaceElementId: instance.id,
        prompt: intent,  // BUG: only intent, no connection context
        agentName: spec.agentName,
        useInlineAgent: true,
      })
      element.agentSessionId = session.id
    }
    element.state = WorkspaceElementState.BUILDING
  })
}
```

### 3. `agent/src/services/remote-workspace.ts` — lines 83-180

`fetchElementContext()` fetches the action instance and integration, then looks for test connections:

```typescript
// Line 160 — only fetches TEST connections, not the actual linked connection
const data = await client.get(`/connections?userId=${customerId}&integrationKey=${integration.key}&isTest=true`)
```

The action instance export DOES contain `connectionId`, but the agent prompt (`ACTION_BUILDING_AGENT.md`) never tells the agent to look at it or use it.

### 4. `agent/src/workspace-template/ACTION_BUILDING_AGENT.md` — lines 21-25

```markdown
## How to Build an Action

1. **Get connector info + Look up the API** — Call `membrane-get-connector` and `membrane-websearch` in parallel
2. **Create the action** — Call `membrane-create-action` with the full action definition.
3. **Report the result** — Call `save-session-output` with the action ID.
```

Step 2 says "Create the action" — but when the session is linked to an existing action instance, the agent should EDIT it, not create a new one.

## What Needs to Change

### Change 1: Include connection context in the prompt

**File**: `engine/api/src/actions/action-instances.service.ts`

In the `create()` method (line 442), change the prompt passed to `startBuildSession()` to include the connection details. The `connection` variable is already loaded at line 423 and available in scope.

The prompt should include:
- The action instance ID (so the agent knows which action to edit)
- The connection ID
- The connection name (so the agent knows the app, e.g. "Linear")
- The connector ID (so the agent can call `membrane-get-connector` with the correct ID)

Example:
```typescript
const prompt = [
  `Configure action instance "${instance.id}" for the "${connection.name}" connection.`,
  `Connection ID: ${connection.id}`,
  connection.connectorId ? `Connector ID: ${connection.connectorId}` : '',
  `User intent: "${intent}"`,
].filter(Boolean).join('\n')
return this.startBuildSession(instance, prompt)
```

### Change 2: Update ACTION_BUILDING_AGENT.md to handle pre-existing action instances

**File**: `agent/src/workspace-template/ACTION_BUILDING_AGENT.md`

The "How to Build an Action" section (lines 21-29) needs to handle two modes:

**Mode A — Session linked to an existing action instance** (the MCP `create-action` flow):
When the session's element context shows an existing action instance with a `connectionId`, the agent should:
1. Get connector info using the connector ID from the element context or prompt
2. Look up the API via `membrane-websearch`
3. Use `membrane-replace-action` (or `membrane-patch-action`) to configure the **existing** action instance — NOT `membrane-create-action`
4. Report result via `save-session-output`

**Mode B — Standalone session** (the original flow):
When there's no pre-existing action instance, use the current workflow: create a new action with `membrane-create-action`.

The key instruction to add:
```markdown
**IMPORTANT**: If your session is linked to an existing action instance (shown in the "Current Interfaces" context),
you MUST use `membrane-replace-action` with that action's ID to configure it. Do NOT call `membrane-create-action` —
the action instance already exists and is linked to a connection. Use the connector ID from the context to call
`membrane-get-connector`.
```

### Change 3: Fetch the linked connection in element context

**File**: `agent/src/services/remote-workspace.ts`

In `fetchElementContext()`, after fetching the action instance element (line 112), if the element has a `connectionId`, fetch the actual connection (not just test connections) and include it in the context:

```typescript
// After line 119: formatted += this.markdownTitleAndJson('Element', element)

if (element.connectionId) {
  try {
    const connection = await client.get(`/connections/${element.connectionId}`)
    formatted += this.markdownTitleAndJson('Connection', {
      id: connection.id,
      name: connection.name,
      connectorId: connection.connectorId,
      integrationId: connection.integrationId,
      state: connection.state,
    })
  } catch (error) {
    logger.warn(`Failed to fetch connection ${element.connectionId}:`, error)
  }
}
```

This ensures the agent sees the full connection context in its system prompt, regardless of what's in the user prompt.

## Observed Failure (Real Session)

Session `69ad832cf4b13dbbad674be3` received prompt: `Create this action following the user prompt. User prompt: "list my tasks"`

The agent:
1. Called `membrane-get-connector({ id: "list-my-tasks" })` — used intent text as connector ID → 404
2. Called `membrane-websearch("list tasks API endpoint documentation")` — got generic results for many APIs
3. Asked "Which service/integration are you connecting to?" — nobody answered, session completed with a question

The action instance `69ad832bf4b13dbbad674bc4` was linked to a Linear connection the whole time, but the agent had no way to know.

## Files to Modify

1. `engine/api/src/actions/action-instances.service.ts` — line 442: include connection context in prompt
2. `agent/src/workspace-template/ACTION_BUILDING_AGENT.md` — lines 21-29: add logic for pre-existing action instances
3. `agent/src/services/remote-workspace.ts` — after line 119: fetch linked connection in element context
