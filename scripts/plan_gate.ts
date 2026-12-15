#!/usr/bin/env node
// PreToolUse hook for file edits: block edits outside the planning area until
// a plan is approved. A plan counts as active when docs/plans/<id>/PLAN.md says
// "status: APPROVED" and its TASKS.md is missing or not "status: DONE".
// Exit 0 = allow, exit 2 = block (stderr goes back to the agent).
import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import { text } from "node:stream/consumers";
import { z } from "zod";

const projectDir = process.env.CLAUDE_PROJECT_DIR ?? ".";

// Paths an agent may always edit: plans, reports, harness config, rule files.
const ALWAYS_ALLOWED = ["docs/", ".claude/", "AGENTS.md", "CLAUDE.md", "README.md", ".gitignore"];

const EditPayload = z.object({
  tool_input: z
    .object({ file_path: z.string(), notebook_path: z.string() })
    .partial()
    .optional(),
});

let target = "";
try {
  const parsed = EditPayload.safeParse(JSON.parse(await text(process.stdin)));
  const input = parsed.success ? parsed.data.tool_input : undefined;
  target = input?.file_path ?? input?.notebook_path ?? "";
} catch {
  process.exit(0);
}
if (!target) process.exit(0);

const rel = (isAbsolute(target) ? relative(projectDir, target) : target).replaceAll("\\", "/");
if (rel.startsWith("..") || ALWAYS_ALLOWED.some((p) => rel === p || rel.startsWith(p))) {
  process.exit(0);
}

const activePlan = globSync("docs/plans/*/PLAN.md", { cwd: projectDir }).find((planFile) => {
  const plan = readFileSync(join(projectDir, planFile), "utf8");
  if (!/^- status:\s*APPROVED\b/m.test(plan)) return false;
  const tasksFile = join(projectDir, dirname(planFile), "TASKS.md");
  return !existsSync(tasksFile) || !/^- status:\s*DONE\b/m.test(readFileSync(tasksFile, "utf8"));
});

if (!activePlan) {
  console.error(
    `Blocked by plan gate: no approved plan for editing ${rel}. ` +
      "Run /plan, present the options, and set 'status: APPROVED' only after the user picks one.",
  );
  process.exit(2);
}
