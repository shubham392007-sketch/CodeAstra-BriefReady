import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { LandingPage } from "@/pages/LandingPage";
import { CustomCursorProvider } from "@/components/cursor/CustomCursorProvider";
import { GlobalDotGrid } from "@/components/effects/GlobalDotGrid";
import { AuthProvider, useAuth } from "@/context/AuthContext";

const AuthPage = lazy(() =>
  import("@/pages/auth/AuthPage").then((m) => ({ default: m.AuthPage }))
);

const RequireAuth: React.FC<{ children: React.ReactElement }> = ({
  children,
}) => {
  const { user, loading, configured } = useAuth();
  if (!configured) return children;
  if (loading) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center font-mono text-xs font-bold uppercase text-ink">
        Restoring BriefReady session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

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
const MarketplacePage = lazy(() =>
  import("@/pages/app/MarketplacePage").then((m) => ({ default: m.MarketplacePage }))
);
const MarketplaceListingPage = lazy(() =>
  import("@/pages/app/MarketplaceListingPage").then((m) => ({ default: m.MarketplaceListingPage }))
);
const MarketplaceProfilePage = lazy(() =>
  import("@/pages/app/MarketplaceProfilePage").then((m) => ({ default: m.MarketplaceProfilePage }))
);
const MarketplaceChatPage = lazy(() =>
  import("@/pages/app/MarketplaceChatPage").then((m) => ({ default: m.MarketplaceChatPage }))
);

const RouteFallback: React.FC = () => (
  <div className="flex min-h-screen items-center justify-center bg-cream font-display text-2xl uppercase text-ink">
    LOADING BRIEFREADY...
  </div>
);

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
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

            {/* Freelancer Authentication */}
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/signup" element={<AuthPage mode="signup" />} />
            <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
            <Route path="/reset-password" element={<AuthPage mode="reset" />} />
            <Route path="/verify-email" element={<AuthPage mode="verify" />} />

            {/* Phase 1 Core Application */}
            <Route path="/app" element={<Navigate to="/app/dashboard" replace />} />
            <Route path="/app/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
            <Route path="/app/workspace/:id" element={<RequireAuth><WorkspacePage /></RequireAuth>} />
            <Route path="/app/clarifications/:id" element={<RequireAuth><ClarificationsPage /></RequireAuth>} />
            <Route path="/app/brief/:id" element={<RequireAuth><BriefStudioPage /></RequireAuth>} />

            {/* Phase 2 Project Management & Workspace Control */}
            <Route path="/app/projects" element={<RequireAuth><AllProjectsPage /></RequireAuth>} />
            <Route path="/app/projects/:id" element={<RequireAuth><ProjectOverviewPage /></RequireAuth>} />
            <Route path="/app/history" element={<RequireAuth><AnalysisHistoryPage /></RequireAuth>} />
            <Route path="/app/exports" element={<RequireAuth><ExportCentrePage /></RequireAuth>} />
            <Route path="/app/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />

            {/* Phase 3 Document Studio & Collaboration */}
            <Route path="/app/documents/:id" element={<RequireAuth><DocumentStudioPage /></RequireAuth>} />
            <Route path="/app/templates" element={<RequireAuth><TemplateGalleryPage /></RequireAuth>} />
            <Route path="/app/pdf-editor/:id" element={<RequireAuth><PdfEditorPage /></RequireAuth>} />
            <Route
              path="/app/documents/:id/versions"
              element={<RequireAuth><DocumentVersionHistoryPage /></RequireAuth>}
            />
            <Route path="/app/team" element={<RequireAuth><TeamMembersPage /></RequireAuth>} />
            <Route path="/app/marketplace" element={<RequireAuth><MarketplacePage /></RequireAuth>} />
            <Route path="/app/marketplace/profile" element={<RequireAuth><MarketplaceProfilePage /></RequireAuth>} />
            <Route path="/app/marketplace/chat/:id" element={<RequireAuth><MarketplaceChatPage /></RequireAuth>} />
            <Route path="/app/marketplace/:id" element={<RequireAuth><MarketplaceListingPage /></RequireAuth>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        </CustomCursorProvider>
      </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  );
};

export default App;
