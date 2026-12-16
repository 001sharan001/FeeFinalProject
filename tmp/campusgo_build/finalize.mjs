import path from 'node:path';
import { pathToFileURL } from 'node:url';
const SKILL_DIR = 'C:/Users/LENOVO/.codex/plugins/cache/openai-primary-runtime/presentations/26.1025.11240/skills/presentations';
const workspaceDir = 'D:/SKSK-main';
const candidatePath = 'D:/SKSK-main/tmp/campusgo_build/CampusGo_In_Progress_draft.pptx';
const finalPath = 'D:/SKSK-main/output/presentations/CampusGo_In_Progress.pptx';
const stagingDir = 'D:/SKSK-main/.codex-finalizer';
const { finalizePresentation } = await import(pathToFileURL(path.join(SKILL_DIR, 'container_tools/artifact_tool_utils.mjs')).href);
const result = await finalizePresentation({
  explicitTotalSlideCount: 12,
  workspaceDir,
  candidatePath,
  finalPath,
  pythonExecutable: 'C:/Users/LENOVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe',
  integrityValidatorPath: path.join(SKILL_DIR, 'container_tools/inspect_presentation_package_integrity.py'),
  layoutValidatorPath: path.join(SKILL_DIR, 'container_tools/inspect_presentation_layout_geometry.py'),
  layoutArgs: ['--expected-slide-size-emu', '9144000,6858000', '--validate-bullet-geometry', '--validate-heading-fit'],
  requiredNativeTableOwnerSlides: [],
  verifyArtifactToolImport: true,
  receiptPath: path.join(stagingDir, 'CampusGo_In_Progress.validation.json'),
});
console.log(JSON.stringify(result));
