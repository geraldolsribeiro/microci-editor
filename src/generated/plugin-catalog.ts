// Generated file — do not edit by hand.
// Regenerate with: npm run compile-schema
// Source schema: schema/microci-pipeline.schema.json
export type PluginFieldKind =
  | 'text'
  | 'multiline'
  | 'boolean'
  | 'number'
  | 'string-list'
  | 'freeform';

export interface PluginFieldDescriptor {
  readonly key: string;
  readonly label: string;
  readonly kind: PluginFieldKind;
  readonly description?: string;
}

export interface PluginCatalogEntry {
  readonly name: string;
  readonly fields: readonly PluginFieldDescriptor[];
}

/** Every plugin the schema knows about, with its editable fields. */
export const PLUGIN_CATALOG: readonly PluginCatalogEntry[] = [
  {
    name: "asciidoc",
    fields: [
      { key: "destination_dir", label: "Destination Dir", kind: "text", description: "Directory receiving the generated files." },
      { key: "input", label: "Input", kind: "string-list", description: "Input .adoc files." },
      { key: "output", label: "Output", kind: "text", description: "Output file name." },
      { key: "output_format", label: "Output Format", kind: "text", description: "Asciidoctor backend/format, e.g. html or pdf." },
    ],
  },
  {
    name: "bash",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Bash script; one command per line, lines starting with # are ignored." },
      { key: "options", label: "Options", kind: "string-list", description: "Extra options passed to the shell, e.g. [\"-x\"]." },
      { key: "sh", label: "Sh", kind: "multiline", description: "POSIX sh script; one command per line, lines starting with # are ignored." },
    ],
  },
  {
    name: "beamer",
    fields: [
      { key: "aspectratio", label: "Aspectratio", kind: "number", description: "Beamer aspect ratio (e.g. 169 for 16:9)." },
      { key: "author", label: "Author", kind: "string-list", description: "Author(s) of the presentation." },
      { key: "colortheme", label: "Colortheme", kind: "text" },
      { key: "date", label: "Date", kind: "text", description: "Date shown on the title slide." },
      { key: "fonttheme", label: "Fonttheme", kind: "text" },
      { key: "header-includes", label: "Header Includes", kind: "freeform", description: "LaTeX lines prepended to the Beamer header." },
      { key: "institute", label: "Institute", kind: "text", description: "Institution shown on the title slide." },
      { key: "keywords", label: "Keywords", kind: "freeform", description: "Pandoc keywords." },
      { key: "lang", label: "Lang", kind: "text", description: "Document language (default: pt-BR)." },
      { key: "natbib", label: "Natbib", kind: "boolean", description: "Use natbib for citations." },
      { key: "output", label: "Output", kind: "text", description: "Output PDF file (default: output.pdf)." },
      { key: "slide-level", label: "Slide Level", kind: "text", description: "Pandoc slide level (default: 2)." },
      { key: "source", label: "Source", kind: "string-list", description: "Input Markdown files (required by microCI)." },
      { key: "subject", label: "Subject", kind: "text", description: "PDF subject metadata." },
      { key: "subtitle", label: "Subtitle", kind: "text", description: "Presentation subtitle." },
      { key: "theme", label: "Theme", kind: "text", description: "Beamer theme; STR enables the stripped header includes (default: default)." },
      { key: "title", label: "Title", kind: "text", description: "Presentation title." },
    ],
  },
  {
    name: "clang-format",
    fields: [
      { key: "source", label: "Source", kind: "string-list", description: "Source files or directories to format." },
    ],
  },
  {
    name: "clang-tidy",
    fields: [
      { key: "checks", label: "Checks", kind: "string-list", description: "Checks to enable, e.g. [\"-*\", \"modernize-*\"]." },
      { key: "fix", label: "Fix", kind: "boolean", description: "Apply fixes in place (default: false)." },
      { key: "include", label: "Include", kind: "string-list", description: "Include paths." },
      { key: "options", label: "Options", kind: "string-list", description: "Extra clang-tidy options." },
      { key: "source", label: "Source", kind: "string-list", description: "Source files to check." },
      { key: "system_include", label: "System Include", kind: "string-list", description: "System include paths." },
    ],
  },
  {
    name: "cpp",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Bash build script." },
      { key: "sh", label: "Sh", kind: "multiline", description: "POSIX sh build script." },
    ],
  },
  {
    name: "cppcheck",
    fields: [
      { key: "include", label: "Include", kind: "string-list", description: "Include paths (-I)." },
      { key: "options", label: "Options", kind: "string-list", description: "Extra cppcheck options." },
      { key: "platform", label: "Platform", kind: "text", description: "cppcheck platform, e.g. native or unix64-bit." },
      { key: "source", label: "Source", kind: "string-list", description: "Source files or directories to check." },
      { key: "std", label: "Std", kind: "text", description: "C/C++ standard, e.g. c++17." },
    ],
  },
  {
    name: "docker_build",
    fields: [
      { key: "dockerfile", label: "Dockerfile", kind: "text", description: "Dockerfile name (default: Dockerfile)." },
      { key: "folder", label: "Folder", kind: "text", description: "Build context folder (default: dockerfiles)." },
      { key: "is_latest", label: "Is Latest", kind: "boolean", description: "Also tag the image as latest (default: false)." },
      { key: "push", label: "Push", kind: "boolean", description: "Push the image after building (default: false)." },
      { key: "target", label: "Target", kind: "text", description: "Image name (default: my_image)." },
      { key: "version", label: "Version", kind: "number", description: "Image version tag." },
    ],
  },
  {
    name: "docmd",
    fields: [
      { key: "details", label: "Details", kind: "boolean", description: "Emit <details> blocks." },
      { key: "items", label: "Items", kind: "freeform", description: "Triples of [language, input file, output file], e.g. [['yaml', 'src/api.yml', 'docs/api.md']]." },
      { key: "show_banner", label: "Show Banner", kind: "boolean", description: "Show the banner in the output." },
      { key: "show_details", label: "Show Details", kind: "boolean", description: "Show the details section (legacy alias of details)." },
      { key: "show_source", label: "Show Source", kind: "boolean", description: "Show the source code in the output." },
      { key: "toc", label: "Toc", kind: "boolean", description: "Emit a table of contents." },
    ],
  },
  {
    name: "doxygen",
    fields: [
      { key: "doxyfile", label: "Doxyfile", kind: "text", description: "Doxygen configuration file (default: ./Doxyfile; generated when missing)." },
      { key: "html", label: "Html", kind: "freeform", description: "HTML output customization." },
      { key: "output_dir", label: "Output Dir", kind: "text", description: "Output directory (default: doxygen)." },
    ],
  },
  {
    name: "fetch",
    fields: [
      { key: "items", label: "Items", kind: "freeform", description: "Fetch items; each item uses exactly one of github, git_archive or url." },
      { key: "target", label: "Target", kind: "text", description: "Default target directory (default: external/include)." },
    ],
  },
  {
    name: "flawfinder",
    fields: [
      { key: "source", label: "Source", kind: "string-list", description: "Source files or directories to scan." },
    ],
  },
  {
    name: "git_deploy",
    fields: [
      { key: "clean", label: "Clean", kind: "boolean", description: "Clean the work tree before pushing." },
      { key: "git_dir", label: "Git Dir", kind: "text", description: "Git directory to use (required)." },
      { key: "repo", label: "Repo", kind: "text", description: "Repository URL to deploy to (required)." },
      { key: "work_tree", label: "Work Tree", kind: "text", description: "Work tree to push (required)." },
    ],
  },
  {
    name: "git_publish",
    fields: [
      { key: "branch", label: "Branch", kind: "text", description: "Branch to publish (default: main)." },
      { key: "clean_before", label: "Clean Before", kind: "boolean", description: "Clean the temporary directory before copying (default: true)." },
      { key: "copy_from", label: "Copy From", kind: "text", description: "Directory to publish (default: site)." },
      { key: "copy_to", label: "Copy To", kind: "text", description: "Temporary deployment directory (default: /tmp/microci_deploy)." },
      { key: "git_url", label: "Git Url", kind: "text", description: "Repository URL to publish to (required)." },
    ],
  },
  {
    name: "golang",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Bash build/test script." },
      { key: "sh", label: "Sh", kind: "multiline", description: "POSIX sh build/test script." },
    ],
  },
  {
    name: "jfrog",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Bash script using the JFrog CLI." },
      { key: "sh", label: "Sh", kind: "multiline", description: "POSIX sh script using the JFrog CLI." },
    ],
  },
  {
    name: "mermaid",
    fields: [
      { key: "inputs", label: "Inputs", kind: "string-list", description: "Input .mmd files." },
      { key: "options", label: "Options", kind: "string-list", description: "Extra mmdc options." },
      { key: "output_folder", label: "Output Folder", kind: "text", description: "Folder receiving the rendered images." },
      { key: "output_format", label: "Output Format", kind: "text", description: "Output image format, e.g. png or svg." },
    ],
  },
  {
    name: "minio",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Bash script using the mc client." },
      { key: "sh", label: "Sh", kind: "multiline", description: "POSIX sh script using the mc client." },
    ],
  },
  {
    name: "mkdocs_material",
    fields: [
      { key: "action", label: "Action", kind: "text", description: "MkDocs action, e.g. serve or build." },
      { key: "port", label: "Port", kind: "number", description: "Local port used by the mkdocs server action." },
    ],
  },
  {
    name: "npm",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Shell commands executed inside the npm container." },
    ],
  },
  {
    name: "pandoc",
    fields: [
      { key: "base_path", label: "Base Path", kind: "text", description: "Base path for relative resources." },
      { key: "inputs", label: "Inputs", kind: "string-list", description: "Input files." },
      { key: "options", label: "Options", kind: "string-list", description: "Extra pandoc options." },
      { key: "output", label: "Output", kind: "text", description: "Output file." },
    ],
  },
  {
    name: "pikchr",
    fields: [
      { key: "output_folder", label: "Output Folder", kind: "text", description: "Folder receiving the rendered images." },
      { key: "source", label: "Source", kind: "string-list", description: "Input .pkp/.pikchr files." },
      { key: "type", label: "Type", kind: "text", description: "Output image type (default: svg)." },
    ],
  },
  {
    name: "plantuml",
    fields: [
      { key: "config", label: "Config", kind: "text", description: "PlantUML configuration file." },
      { key: "options", label: "Options", kind: "string-list", description: "Extra PlantUML options." },
      { key: "output_folder", label: "Output Folder", kind: "text", description: "Folder receiving the rendered images." },
      { key: "source", label: "Source", kind: "string-list", description: "Input .uml/.puml/.plantuml files." },
      { key: "type", label: "Type", kind: "text", description: "Output image type (default: png)." },
    ],
  },
  {
    name: "raspberry_pico",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Bash script running on the host tools." },
      { key: "board", label: "Board", kind: "text", description: "Board identifier, e.g. pico or pico_w." },
      { key: "sh", label: "Sh", kind: "multiline", description: "POSIX sh script running on the host tools." },
    ],
  },
  {
    name: "skip",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Optional shell commands (the skip plugin records them but does not execute them)." },
    ],
  },
  {
    name: "template",
    fields: [
      { key: "items", label: "Items", kind: "freeform", description: "Triples of [data file, input template, output file]." },
    ],
  },
  {
    name: "unsafe",
    fields: [
      { key: "bash", label: "Bash", kind: "multiline", description: "Bash script." },
      { key: "required", label: "Required", kind: "freeform", description: "Preconditions checked before the step runs." },
      { key: "sh", label: "Sh", kind: "multiline", description: "POSIX sh script." },
    ],
  },
  {
    name: "vhdl-format",
    fields: [
      { key: "source", label: "Source", kind: "string-list", description: "VHDL files or directories to format." },
      { key: "uppercase", label: "Uppercase", kind: "boolean", description: "Uppercase keywords (default: false)." },
    ],
  },
];

/** Plugin names in catalog order. */
export const PLUGIN_NAMES: readonly string[] = PLUGIN_CATALOG.map((entry) => entry.name);
