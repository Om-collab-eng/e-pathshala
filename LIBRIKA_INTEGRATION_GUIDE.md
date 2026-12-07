# LIBRIKA — UNIFIED AI WORKSPACE INTEGRATION GUIDE
**Multi-Platform Product Engineering Ecosystem: Antigravity ⟷ ChatGPT ⟷ Figma ⟷ Notion**

*Last Verified: November 14, 2026*  
*Environment: macOS · Node.js v24.17.0 · Express 5 · SQLite WAL Mode · Figma API / MCP · Notion API / MCP · ChatGPT Project Librika*

---

## 1. Executive Overview & System Topology

The **Librika Multi-School SaaS Platform** is coordinated across four specialized platforms operating as a unified product-development lifecycle. Each platform owns a distinct responsibility with zero architectural overlap, explicit cross-boundary handoffs, and bidirectional synchronization.

```
       ┌────────────────────────────────────────────────────────┐
       │                       CHATGPT                          │
       │     (Product Architect, Reviewer, Technical Lead)      │
       └───────────────────▲────────────────┬───────────────────┘
                           │                │
            Handoff Report │                │ Requirements &
            & Review Request│                │ Architectural Directives
                           │                │
       ┌───────────────────┴────────────────▼───────────────────┐
       │                     ANTIGRAVITY                        │
       │    (Lead Developer: Code, Migrations, CDP Tests, E2E)  │
       └──────────────┬──────────────────────────▲──────────────┘
                      │                          │
        Code Connect  │ Live Code                │ Master PRDs
        & Token Sync  │ Inspection               │ & Specs
                      ▼                          ▼
       ┌────────────────────────┐      ┌────────────────────────┐
       │         FIGMA          │      │         NOTION         │
       │  (UI/UX Source of Truth│      │  (Product & Task Source│
       │   Design System & Prot)│      │   of Truth, Test Logs) │
       └────────────────────────┘      └────────────────────────┘
```

---

## 2. Connected Platforms & Verified Capabilities

### Platform 1: Antigravity (Implementation & Quality Assurance)
- **Role:** Primary developer. Implements features, authors migrations, refines responsive CSS, fixes security vulnerabilities, and validates test suites.
- **Local Workspace:** `/Users/omgupta/Desktop/librARY`
- **Application Engine:** Node.js v24.17.0, Express v5.2.1, EJS templating with reusable partials (`views/partials/`), SQLite3 `library_v3.db` with WAL mode & foreign keys enabled.
- **Live Local Server:** `http://localhost:5001`
- **Headless Chrome Automation (CDP):** Integrated Chrome DevTools Protocol test engine (`scripts/validate_final_remediation_cdp.js`) executing precise mobile viewport emulation (`Emulation.setDeviceMetricsOverride`) across 320px, 375px, 390px, 430px, 768px, 1024px, and 1440px.
- **Verified Capabilities:**
  - Automated test execution (Security RBAC, JaaS meeting sockets, frontend layouts, E2E student/librarian workflows).
  - Headless multi-viewport Retina 2x screenshot capture (`evidence/final-remediation/`).
  - Hot database backups via `VACUUM INTO` and point-in-time recovery scripts.
  - Browser subagent communication bridge with ChatGPT.

### Platform 2: ChatGPT (Product Architecture & Independent Review)
- **Role:** Independent reviewer, product architect, planning consultant, and release gatekeeper.
- **Project Space:** Librika Project (`librika`) on OpenAI ChatGPT.
- **Active Thread:** `"Coordinate Antigravity Conversation"`  
  `https://chatgpt.com/g/g-p-6ac642cfb9c08191b5f42647b744e4ec-librika/c/6af72819-1be8-83e8-a539-69283b004502`
- **Connected Integrations:** Supports direct plugin invocations (`@Figma`, `@Notion`) for autonomous file, comment, and database inspection.
- **Verified Capabilities:**
  - Independent code and UX audits based on rendered evidence.
  - Conditional approval gates and release block mandates.
  - Verification of design conformity against requirements before production sign-off.

### Platform 3: Figma (Central UI/UX Workspace & Design System)
- **Role:** Design source of truth. Design systems, reusable component libraries, variables/tokens, role-based screen mockups, and interactive prototypes.
- **Authenticated Account:** `Ayushman Gupta` (`ayushmangupta003@gmail.com`)
- **Team Workspace:** `Ayushman Gupta's team` (Team ID: `1664574217394166355`)
- **Master Design File:** [Librika Design System](https://www.figma.com/design/c6wQ9zprTYWcmkSElW2c7s) (File Key: `c6wQ9zprTYWcmkSElW2c7s`)
- **Antigravity Figma MCP Server (`figma_figma`):** Verified active (`whoami` status: admin, code_layers_enabled: true, specs_enabled: true).
- **Verified Capabilities:**
  - `get_screenshot`: Capture visual frames directly from Figma documents.
  - `get_design_context`: Extract node structures, layout geometries, colors, and typography.
  - `get_variable_defs`: Extract design tokens, color variables, and spacing scales.
  - `create_new_file`: Programmatically initialize Figma design or FigJam files.
  - `send_code_to_figma`: Push HTML/code layer previews directly into Figma.
  - `get_code_connect_map`: Synchronize code components with Figma design variants.

### Platform 4: Notion (Central Knowledge Base & Technical Documentation)
- **Role:** Documentation source of truth. Master PRDs, technical specifications, database schema dictionaries, sprint backlogs, bug tracking, and test manifests.
- **Rule:** Every new major document or sprint deliverable MUST be authored as a new dedicated page using `notion-create-pages`.
- **Authenticated Account:** `Ayushman Gupta` (`ayushmangupta003@gmail.com`)
- **Workspace Name:** `Ayushman Gupta’s Space`
- **Workspace ID:** `7e1d1ab7-d8c8-81e2-9235-0003fcb258d3`
- **Master Documentation Page:** [Librika PRD & Engineering Manifest](https://app.notion.com/p/418d1ab7d8c88049b3a6e0f7f000d2c9?pvs=204) (Page ID: `418d1ab7-d8c8-8049-b3a6-e0f7f000d2c9`)
- **Phase 6 Final Remediation Manifest:** [Phase 6 Manifest](https://app.notion.com/p/418d1ab7d8c8817e9e30c2d00f182dc5?pvs=204) (Page ID: `418d1ab7-d8c8-817e-9e30-c2d00f182dc5`)
- **Antigravity Notion MCP Server (`notion_notion`):** Verified active (`notion-get-self` returns workspace 7e1d1ab7-d8c8-81e2-9235-0003fcb258d3).

### Platform 5: Miro (System Architecture Diagrams & Visual Workflows)
- **Role:** Central workspace for system architecture diagrams, user journeys, operational workflows, and state machines.
- **Rule:** For each engineering document authored in Notion, instruct ChatGPT to design the complete visual workflow in Miro.
- **Invocations:** Mention plain `@Miro` with specific document links and journey stages.

---

## 3. Communication Protocols & Explicit Handoffs

### A. Antigravity ⟷ ChatGPT Communication
Antigravity does not assume ChatGPT has access to the local terminal or file paths. All communication is conducted through explicit handoff packets via the dedicated browser subagent:

1. **Staging Artifacts:** Antigravity generates Markdown completion reports and high-resolution screenshots in `evidence/`.
2. **Uploading Evidence:** The browser subagent stages screenshot files into `browser_sandbox/uploads/` and uploads them directly to ChatGPT's prompt input.
3. **Structured Prompt Packaging:** Antigravity pastes the completion report into ChatGPT, including:
   - Deliverable summary and root cause analysis.
   - Files modified and lines changed.
   - Programmatic test results (pass counts, execution timings).
   - Multi-viewport layout verification matrix.
   - Exact `@Figma` or `@Notion` invocation directives for ChatGPT to review.

### B. Invoking Figma through ChatGPT (`@Figma`)
When requesting ChatGPT to review UI designs or verify design tokens against an implementation:

```markdown
ChatGPT, please review the updated Librika Student Portal mobile layout.
Use @Figma to inspect the mobile frame in our Librika Design System file:
- File URL: https://www.figma.com/file/<FILE_KEY>/Librika-Design-System?node-id=<NODE_ID>
- Viewport Target: 375px (iPhone standard)
- Key Components to Verify: Search bar padding, hero banner button wrapping, bottom navigation dock icons.
Compare the Figma frame layout with the uploaded screenshot `evidence/final-remediation/student_375px.png`.
```

### C. Invoking Notion through ChatGPT (`@Notion`)
When requesting ChatGPT to verify technical specs, acceptance criteria, or update roadmap tickets:

```markdown
ChatGPT, please review the acceptance criteria for the Phase 6 Final Remediation.
Use @Notion to inspect the Librika Master Tracker:
- Notion Page: "Librika — Release Blockers & Remediation Backlog"
- Workspace: "Ayushman Gupta’s Space"
- Task ID: #REM-001 (Mobile Horizontal Overflow & Librarian Circulation Sizing)
Verify that our CDP test results (0 overflowing elements across 320px–1440px) satisfy all release criteria.
```

---

## 4. The 9-Step Unified Development Workflow

For every major feature, bug remediation, or release cycle:

```
[1. Requirements (ChatGPT)] ──► [2. PRD & Spec (Notion)] ──► [3. Design / Prototype (Figma)]
                                                                           │
[6. Visual Verification (CDP)] ◄── [5. Quality Assurance (Tests)] ◄── [4. Code Implementation (Antigravity)]
            │
            ▼
[7. Documentation Sync (Notion)] ──► [8. Handoff & Upload (Subagent)] ──► [9. Final Review & Sign-Off (ChatGPT)]
```

1. **Requirements Definition (ChatGPT):** Discuss user stories, edge cases, data models, and acceptance criteria with ChatGPT in project `librika`.
2. **Specification & Backlog Authoring (Notion):** Record the approved PRD, acceptance criteria, and task tickets in Notion workspace (`Ayushman Gupta’s Space`).
3. **Interface Design & Prototyping (Figma):** Build responsive frames, tokens, and interactive components in Figma (`Ayushman Gupta's team`).
4. **Code Implementation (Antigravity):** Author routes, controllers, EJS views, database queries, and CSS rules in `/Users/omgupta/Desktop/librARY`.
5. **Quality Assurance Testing (Antigravity):** Run unit, integration, socket, and security regression test suites (`tests/`).
6. **CDP Visual & Responsive Verification (Antigravity):** Run Chrome DevTools Protocol automation to capture multi-viewport screenshots (`320px` to `1440px`) and assert zero horizontal overflow (`validate_final_remediation_cdp.js`).
7. **Documentation Synchronization (Notion):** Update Notion task records with implementation commits, test outputs, and evidence links.
8. **Subagent Handoff Packet (Antigravity):** Package the completion report, attach screenshots, and transmit to ChatGPT.
9. **Final Review & Production Gate (ChatGPT):** ChatGPT inspects the submission, calls `@Figma` and `@Notion` if needed, and issues approval or remediation directives.

---

## 5. Integration Boundaries, Rules & Limitations

### Crucial Boundaries
1. **Zero Unverified Claims:** Never claim a platform is connected or an operation succeeded without executing a live API/tool verification check.
2. **Explicit Cross-Platform Handoffs:** Antigravity cannot push files directly into ChatGPT's memory; files must be uploaded via the browser subagent. ChatGPT cannot execute shell commands directly on the host machine; technical instructions are executed by Antigravity.
3. **No Automatic Git Pushes:** Code modifications must remain local until ChatGPT issues Phase 7 staging go-live authorization.
4. **Single Source of Truth Preservation:**
   - Visual styling, color scales, and typography styles originate in **Figma** and are transcribed into `static/librika-design-system.css`.
   - Architectural specs, database dictionaries, and backlog statuses live in **Notion**.
   - Code, migrations, and test assertions live in **Antigravity**.
   - Strategic direction, feature approval, and technical oversight live in **ChatGPT**.

### Known Platform Constraints & Recommended Optimizations
| Platform | Current Limitation | Recommended Practice |
| :--- | :--- | :--- |
| **Figma API** | Starter tier restricts team library publishing across separate files. | Keep all Librika role frames and master components inside a single comprehensive `Librika Design System` file. |
| **Notion MCP** | Rate limit on bulk block writes during rapid documentation generation. | Batch page content updates into single `notion-update-page` payloads. |
| **Chrome Headless** | macOS native window minimum width is 500px on basic CLI `--window-size`. | Always use CDP `Emulation.setDeviceMetricsOverride` for accurate mobile viewports (320px–430px). |
| **ChatGPT Plugins** | Plugin invocations require explicit URLs or exact page names in prompt text. | Antigravity handoffs must always include canonical Figma node URLs and Notion page titles. |

---

## 6. Directory Map & Evidence Artifacts

- **Design System CSS:** `static/librika-design-system.css`
- **Librarian Pro Styles:** `static/librarian-pro.css`
- **Student Portal View:** `views/student.ejs`
- **Admin / Librarian View:** `views/admin.ejs`
- **CDP Automation Engine:** `scripts/validate_final_remediation_cdp.js`
- **Automated Mobile Test Suite:** `tests/test_final_remediation_mobile.js`
- **Visual Evidence Directory:** `evidence/final-remediation/`
  - `student_320px.png` (iPhone SE / Compact Android)
  - `student_375px.png` (iPhone standard viewport)
  - `student_390px.png` (iPhone 13/14 standard viewport)
  - `student_430px.png` (iPhone Pro Max viewport)
  - `student_768px.png` (iPad / Tablet portrait)
  - `student_1024px.png` (Tablet landscape / Small laptop)
  - `student_1440px.png` (Desktop widescreen)
  - `librarian_circulation_desktop.png` (Desktop circulation station)
  - `librarian_circulation_mobile.png` (Mobile circulation desk)
  - `login_gateway.png` (Multi-role login gateway)
- **Integration Guide:** `LIBRIKA_INTEGRATION_GUIDE.md` (this document)
