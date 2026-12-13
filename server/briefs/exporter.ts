import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { DATA_DIR, getDb, isPostgresAuthoritative } from "../db.js";
import { getFullBriefState } from "./generator.js";

const execFileAsync = promisify(execFile);

function getExportsRoot(): string {
  if (isPostgresAuthoritative()) {
    return path.join(os.tmpdir(), "briefready-exports");
  }
  return path.join(DATA_DIR, "exports");
}
const WORKER_SCRIPT = path.resolve(
  process.cwd(),
  "server",
  "python",
  "export_worker.py"
);

export type ExportFormat = "pdf" | "docx" | "md" | "txt";

function sanitizeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "brief"
  );
}

function renderMarkdown(payload: {
  project_name: string;
  client_name: string | null;
  version_number: number;
  updated_at: string;
  executive_summary: string;
  sections: Array<{
    heading: string;
    content: string;
    visible: boolean;
    manually_edited?: boolean;
    status_tag?: string;
  }>;
  checklist: Array<{
    completed: boolean;
    category: string;
    priority: string;
    description: string;
  }>;
}): string {
  const lines: string[] = [
    `# ${payload.project_name} — Project Brief`,
    "",
    `**Client:** ${payload.client_name || "To be confirmed"}  `,
    `**Version:** v${payload.version_number}  `,
    `**Last Updated:** ${payload.updated_at}`,
    "",
    "## Executive Summary",
    "",
    payload.executive_summary,
    "",
  ];

  for (const sec of payload.sections) {
    if (!sec.visible) continue;
    const tag = sec.status_tag ? ` \`[${sec.status_tag.toUpperCase()}]\`` : "";
    lines.push(`## ${sec.heading}${tag}`, "");
    if (sec.manually_edited) {
      lines.push("*[Manually Edited]*", "");
    }
    lines.push(sec.content, "");
  }

  if (payload.checklist.length > 0) {
    lines.push("## Actionable Project Checklist", "");
    lines.push("| Done | Category | Priority | Description |");
    lines.push("| --- | --- | --- | --- |");
    for (const item of payload.checklist) {
      lines.push(
        `| ${item.completed ? "Yes" : "No"} | ${item.category} | ${item.priority.toUpperCase()} | ${item.description.replace(/\|/g, "\\|")} |`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

function renderPlainText(payload: {
  project_name: string;
  client_name: string | null;
  version_number: number;
  updated_at: string;
  executive_summary: string;
  sections: Array<{
    heading: string;
    content: string;
    visible: boolean;
    manually_edited?: boolean;
    status_tag?: string;
  }>;
  checklist: Array<{
    completed: boolean;
    category: string;
    priority: string;
    description: string;
  }>;
}): string {
  const lines: string[] = [
    `${payload.project_name.toUpperCase()} — PROJECT BRIEF`,
    `Client: ${payload.client_name || "To be confirmed"} | Version: v${payload.version_number}`,
    `Last Updated: ${payload.updated_at}`,
    "=".repeat(64),
    "",
    "EXECUTIVE SUMMARY",
    "-".repeat(32),
    payload.executive_summary,
    "",
  ];

  for (const sec of payload.sections) {
    if (!sec.visible) continue;
    const tag = sec.status_tag ? ` [${sec.status_tag.toUpperCase()}]` : "";
    lines.push(`${sec.heading.toUpperCase()}${tag}`);
    lines.push("-".repeat(32));
    if (sec.manually_edited) {
      lines.push("[Manually Edited]");
    }
    lines.push(sec.content, "");
  }

  if (payload.checklist.length > 0) {
    lines.push("ACTIONABLE PROJECT CHECKLIST");
    lines.push("-".repeat(32));
    for (const item of payload.checklist) {
      lines.push(
        `${item.completed ? "[x]" : "[ ]"} (${item.priority.toUpperCase()} | ${item.category}) ${item.description}`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

export async function generateBriefExportFile(params: {
  projectId: string;
  format: ExportFormat;
}) {
  const { projectId, format } = params;
  const db = getDb();

  const project = await db
    .prepare("SELECT id, name, client_name FROM projects WHERE id = ?")
    .get<{ id: string; name: string; client_name: string | null }>(projectId);
  if (!project) throw new Error("Project not found.");

  const state = await getFullBriefState(projectId);
  if (!state.brief) {
    throw new Error("No saved brief found for this project. Generate a brief first.");
  }

  const projectDir = path.join(getExportsRoot(), projectId);
  fs.mkdirSync(projectDir, { recursive: true });

  const exportId = `exp_${crypto.randomUUID().slice(0, 12)}`;
  const filename = `${sanitizeSlug(project.name)}-v${state.brief.current_version_number}.${format}`;
  const outPath = path.join(projectDir, `${exportId}-${filename}`);

  const payload = {
    project_name: project.name,
    client_name: project.client_name,
    version_number: state.brief.current_version_number,
    updated_at: state.brief.updated_at,
    executive_summary: state.brief.executive_summary,
    sections: state.brief.sections,
    checklist: state.checklist,
  };

  if (format === "md") {
    fs.writeFileSync(outPath, renderMarkdown(payload), "utf8");
  } else if (format === "txt") {
    fs.writeFileSync(outPath, renderPlainText(payload), "utf8");
  } else {
    const tmpJson = path.join(
      os.tmpdir(),
      `briefready-export-${exportId}.json`
    );
    fs.writeFileSync(tmpJson, JSON.stringify(payload), "utf8");
    try {
      await execFileAsync("python", [WORKER_SCRIPT, format, tmpJson, outPath], {
        windowsHide: true,
      });
    } finally {
      if (fs.existsSync(tmpJson)) fs.unlinkSync(tmpJson);
    }
  }

  if (!fs.existsSync(outPath)) {
    throw new Error(`Export file creation failed for ${format}.`);
  }
  const stat = fs.statSync(outPath);
  if (stat.size <= 0) {
    throw new Error(`Export file was empty for ${format}.`);
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO brief_exports (
        id, brief_id, project_id, version_number, format, filename, file_path, byte_size, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      exportId,
      state.brief.id,
      projectId,
      state.brief.current_version_number,
      format,
      filename,
      outPath,
      stat.size,
      now
    );

  return {
    id: exportId,
    brief_id: state.brief.id,
    project_id: projectId,
    version_number: state.brief.current_version_number,
    format,
    filename,
    byte_size: stat.size,
    created_at: now,
  };
}
