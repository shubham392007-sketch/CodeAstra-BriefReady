import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { LandingPage } from "@/pages/LandingPage";
import { CustomCursorProvider } from "@/components/cursor/CustomCursorProvider";
import { GlobalDotGrid } from "@/components/effects/GlobalDotGrid";

const AboutPage = lazy(() =>
  import("@/pages/company/AboutPage").then((m) => ({ default: m.AboutPage }))
);
const MissionPage = lazy(() =>
  import("@/pages/company/MissionPage").then((m) => ({ default: m.MissionPage }))
);
const SecurityPage = lazy(() =>
  import("@/pages/trust/SecurityPage").then((m) => ({ default: m.SecurityPage }))
);
const PrivacyDataProtectionPage = lazy(() =>
  import("@/pages/trust/PrivacyDataProtectionPage").then((m) => ({
    default: m.PrivacyDataProtectionPage,
  }))
);
const DataHandlingPage = lazy(() =>
  import("@/pages/trust/DataHandlingPage").then((m) => ({
    default: m.DataHandlingPage,
  }))
);
const AiTransparencyPage = lazy(() =>
  import("@/pages/trust/AiTransparencyPage").then((m) => ({
    default: m.AiTransparencyPage,
  }))
);
const DataRetentionPage = lazy(() =>
  import("@/pages/trust/DataRetentionPage").then((m) => ({
    default: m.DataRetentionPage,
  }))
);
const StatusPage = lazy(() =>
  import("@/pages/trust/StatusPage").then((m) => ({ default: m.StatusPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import("@/pages/legal/PrivacyPolicyPage").then((m) => ({
    default: m.PrivacyPolicyPage,
  }))
);
const TermsPage = lazy(() =>
  import("@/pages/legal/TermsPage").then((m) => ({ default: m.TermsPage }))
);
const CookiePolicyPage = lazy(() =>
  import("@/pages/legal/CookiePolicyPage").then((m) => ({
    default: m.CookiePolicyPage,
  }))
);
const AcceptableUsePage = lazy(() =>
  import("@/pages/legal/AcceptableUsePage").then((m) => ({
    default: m.AcceptableUsePage,
  }))
);
const RefundPolicyPage = lazy(() =>
  import("@/pages/legal/RefundPolicyPage").then((m) => ({
    default: m.RefundPolicyPage,
  }))
);
const AiDisclaimerPage = lazy(() =>
  import("@/pages/legal/AiDisclaimerPage").then((m) => ({
    default: m.AiDisclaimerPage,
  }))
);

// Phase 1 Core Application Screens (Frontend Prototype)
const DashboardPage = lazy(() =>
  import("@/pages/app/DashboardPage").then((m) => ({ default: m.DashboardPage }))
);
const WorkspacePage = lazy(() =>
  import("@/pages/app/WorkspacePage").then((m) => ({ default: m.WorkspacePage }))
);
const ClarificationsPage = lazy(() =>
  import("@/pages/app/ClarificationsPage").then((m) => ({
    default: m.ClarificationsPage,
  }))
);
const BriefStudioPage = lazy(() =>
  import("@/pages/app/BriefStudioPage").then((m) => ({
    default: m.BriefStudioPage,
  }))
);

// Phase 2 Project Management & Workspace Control Screens (Frontend Prototype)
const AllProjectsPage = lazy(() =>
  import("@/pages/app/AllProjectsPage").then((m) => ({
    default: m.AllProjectsPage,
  }))
);
const ProjectOverviewPage = lazy(() =>
  import("@/pages/app/ProjectOverviewPage").then((m) => ({
    default: m.ProjectOverviewPage,
  }))
);
const AnalysisHistoryPage = lazy(() =>
  import("@/pages/app/AnalysisHistoryPage").then((m) => ({
    default: m.AnalysisHistoryPage,
  }))
);
const ExportCentrePage = lazy(() =>
  import("@/pages/app/ExportCentrePage").then((m) => ({
    default: m.ExportCentrePage,
  }))
);
const SettingsPage = lazy(() =>
  import("@/pages/app/SettingsPage").then((m) => ({
    default: m.SettingsPage,
  }))
);

// Phase 3 Advanced Document Studio & Collaboration (Frontend Prototype)
const DocumentStudioPage = lazy(() =>
  import("@/pages/app/DocumentStudioPage").then((m) => ({
    default: m.DocumentStudioPage,
  }))
);
const TemplateGalleryPage = lazy(() =>
  import("@/pages/app/TemplateGalleryPage").then((m) => ({
    default: m.TemplateGalleryPage,
  }))
);
const PdfEditorPage = lazy(() =>
  import("@/pages/app/PdfEditorPage").then((m) => ({
    default: m.PdfEditorPage,
  }))
);
const DocumentVersionHistoryPage = lazy(() =>
  import("@/pages/app/DocumentVersionHistoryPage").then((m) => ({
    default: m.DocumentVersionHistoryPage,
  }))
);
const TeamMembersPage = lazy(() =>
  import("@/pages/app/TeamMembersPage").then((m) => ({
    default: m.TeamMembersPage,
  }))
);

const RouteFallback: React.FC = () => (
  <div className="flex min-h-screen items-center justify-center bg-cream font-display text-2xl uppercase text-ink">
    LOADING BRIEFREADY...
  </div>
);

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <GlobalDotGrid />
        <CustomCursorProvider>
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />

            {/* Company */}
            <Route path="/about" element={<AboutPage />} />
            <Route path="/mission" element={<MissionPage />} />

            {/* Trust & Security */}
            <Route path="/security" element={<SecurityPage />} />
            <Route
              path="/privacy-data-protection"
              element={<PrivacyDataProtectionPage />}
            />
            <Route path="/data-handling" element={<DataHandlingPage />} />
            <Route path="/ai-transparency" element={<AiTransparencyPage />} />
            <Route path="/data-retention" element={<DataRetentionPage />} />
            <Route path="/status" element={<StatusPage />} />

            {/* Legal & Policies */}
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/cookies" element={<CookiePolicyPage />} />
            <Route path="/acceptable-use" element={<AcceptableUsePage />} />
            <Route path="/refund-policy" element={<RefundPolicyPage />} />
            <Route path="/ai-disclaimer" element={<AiDisclaimerPage />} />

            {/* Phase 1 Core Application */}
            <Route path="/app" element={<Navigate to="/app/dashboard" replace />} />
            <Route path="/app/dashboard" element={<DashboardPage />} />
            <Route path="/app/workspace/:id" element={<WorkspacePage />} />
            <Route path="/app/clarifications/:id" element={<ClarificationsPage />} />
            <Route path="/app/brief/:id" element={<BriefStudioPage />} />

            {/* Phase 2 Project Management & Workspace Control */}
            <Route path="/app/projects" element={<AllProjectsPage />} />
            <Route path="/app/projects/:id" element={<ProjectOverviewPage />} />
            <Route path="/app/history" element={<AnalysisHistoryPage />} />
            <Route path="/app/exports" element={<ExportCentrePage />} />
            <Route path="/app/settings" element={<SettingsPage />} />

            {/* Phase 3 Document Studio & Collaboration */}
            <Route path="/app/documents/:id" element={<DocumentStudioPage />} />
            <Route path="/app/templates" element={<TemplateGalleryPage />} />
            <Route path="/app/pdf-editor/:id" element={<PdfEditorPage />} />
            <Route
              path="/app/documents/:id/versions"
              element={<DocumentVersionHistoryPage />}
            />
            <Route path="/app/team" element={<TeamMembersPage />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        </CustomCursorProvider>
      </BrowserRouter>
    </MotionConfig>
  );
};

export default App;
