import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { LandingPage } from "@/pages/LandingPage";
import { CustomCursorProvider } from "@/components/cursor/CustomCursorProvider";
import { GlobalDotGrid } from "@/components/effects/GlobalDotGrid";
import { AuthProvider } from "@/context/AuthContext";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { ProjectProvider } from "@/context/ProjectContext";
import { AppLayout } from "@/components/app/AppLayout";
import { installEarlyPopStateGuard } from "@/lib/navigationGuardBridge";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

installEarlyPopStateGuard();

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-cream flex items-center justify-center p-6">
          <div className="max-w-md rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card text-center">
            <h2 className="font-display text-2xl uppercase text-ink">
              Application Load Error
            </h2>
            <p className="mt-2 font-ui text-xs text-ink/80">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="br-btn br-btn-haldi mt-4 px-4 py-2 text-xs"
            >
              Reload BriefReady
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AuthPage = lazy(() =>
  import("@/pages/auth/AuthPage").then((m) => ({ default: m.AuthPage }))
);
const AuthCallbackPage = lazy(() =>
  import("@/pages/auth/AuthCallbackPage").then((m) => ({
    default: m.AuthCallbackPage,
  }))
);
const AcceptInvitationPage = lazy(() =>
  import("@/pages/auth/AcceptInvitationPage").then((m) => ({
    default: m.AcceptInvitationPage,
  }))
);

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
const DocumentStudioPage = lazyWithRetry(
  () => import("@/pages/app/DocumentStudioPage").then((m) => ({ default: m.DocumentStudioPage })),
  "DocumentStudioPage"
);
const TemplateGalleryPage = lazyWithRetry(
  () => import("@/pages/app/TemplateGalleryPage").then((m) => ({ default: m.TemplateGalleryPage })),
  "TemplateGalleryPage"
);
const TemplateDesignerPage = lazyWithRetry(
  () => import("@/pages/app/TemplateDesignerPage").then((m) => ({ default: m.TemplateDesignerPage })),
  "TemplateDesignerPage"
);
const PdfEditorPage = lazyWithRetry(
  () => import("@/pages/app/PdfEditorPage").then((m) => ({ default: m.PdfEditorPage })),
  "PdfEditorPage"
);
const DocumentVersionHistoryPage = lazyWithRetry(
  () => import("@/pages/app/DocumentVersionHistoryPage").then((m) => ({ default: m.DocumentVersionHistoryPage })),
  "DocumentVersionHistoryPage"
);
const TeamMembersPage = lazyWithRetry(
  () => import("@/pages/app/TeamMembersPage").then((m) => ({ default: m.TeamMembersPage })),
  "TeamMembersPage"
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
const MessagesPage = lazy(() =>
  import("@/pages/app/MessagesPage").then((m) => ({ default: m.MessagesPage }))
);

// Client Workspace Screens
const ClientDashboardPage = lazy(() =>
  import("@/pages/client/ClientDashboardPage").then((m) => ({ default: m.ClientDashboardPage }))
);
const ClientOpportunitiesPage = lazy(() =>
  import("@/pages/client/ClientOpportunitiesPage").then((m) => ({ default: m.ClientOpportunitiesPage }))
);
const ClientCreateOpportunityPage = lazy(() =>
  import("@/pages/client/ClientCreateOpportunityPage").then((m) => ({ default: m.ClientCreateOpportunityPage }))
);
const ClientOpportunityDetailPage = lazy(() =>
  import("@/pages/client/ClientOpportunityDetailPage").then((m) => ({ default: m.ClientOpportunityDetailPage }))
);
const ClientFreelancerMarketplacePage = lazy(() =>
  import("@/pages/client/ClientFreelancerMarketplacePage").then((m) => ({ default: m.ClientFreelancerMarketplacePage }))
);
const ClientFreelancerProfilePage = lazy(() =>
  import("@/pages/client/ClientFreelancerProfilePage").then((m) => ({ default: m.ClientFreelancerProfilePage }))
);
const ClientApplicationsPage = lazy(() =>
  import("@/pages/client/ClientApplicationsPage").then((m) => ({ default: m.ClientApplicationsPage }))
);
const ClientApplicationDetailPage = lazy(() =>
  import("@/pages/client/ClientApplicationDetailPage").then((m) => ({ default: m.ClientApplicationDetailPage }))
);
const ClientShortlistedPage = lazy(() =>
  import("@/pages/client/ClientShortlistedPage").then((m) => ({ default: m.ClientShortlistedPage }))
);
const ClientConversationsPage = lazy(() =>
  import("@/pages/client/ClientConversationsPage").then((m) => ({ default: m.ClientConversationsPage }))
);
const ClientProjectsPage = lazy(() =>
  import("@/pages/client/ClientProjectsPage").then((m) => ({ default: m.ClientProjectsPage }))
);
const ClientProjectDetailPage = lazy(() =>
  import("@/pages/client/ClientProjectDetailPage").then((m) => ({ default: m.ClientProjectDetailPage }))
);
const ClientProfilePage = lazy(() =>
  import("@/pages/client/ClientProfilePage").then((m) => ({ default: m.ClientProfilePage }))
);
const ClientSettingsPage = lazy(() =>
  import("@/pages/client/ClientSettingsPage").then((m) => ({ default: m.ClientSettingsPage }))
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
      <ProjectProvider>
      <BrowserRouter>
        <GlobalDotGrid />
        <CustomCursorProvider>
          <RootErrorBoundary>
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

            {/* Authentication */}
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/signup" element={<AuthPage mode="signup" />} />
            <Route path="/client/signup" element={<Navigate to="/signup?type=client" replace />} />
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
            <Route path="/reset-password" element={<AuthPage mode="reset" />} />
            <Route path="/verify-email" element={<AuthPage mode="verify" />} />
            <Route path="/invite/:token" element={<AcceptInvitationPage />} />
            <Route path="/invitations/accept" element={<AcceptInvitationPage />} />

            {/* Freelancer Workspace (persistent sidebar & header, role-protected) */}
            <Route
              path="/app"
              element={
                <RequireAuth allowedRoles={["freelancer"]}>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="/app/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="workspace/:id" element={<WorkspacePage />} />
              <Route path="clarifications/:id" element={<ClarificationsPage />} />
              <Route path="brief/:id" element={<BriefStudioPage />} />

              <Route path="projects" element={<AllProjectsPage />} />
              <Route path="projects/:id" element={<ProjectOverviewPage />} />
              <Route path="projects/:projectId/documents" element={<DocumentStudioPage />} />
              <Route path="history" element={<AnalysisHistoryPage />} />
              <Route path="exports" element={<ExportCentrePage />} />
              <Route path="settings" element={<SettingsPage />} />

              <Route path="documents" element={<DocumentStudioPage />} />
              <Route path="documents/:id" element={<DocumentStudioPage />} />
              <Route path="documents/:id/versions" element={<DocumentVersionHistoryPage />} />
              <Route path="versions" element={<DocumentVersionHistoryPage />} />

              <Route path="templates" element={<TemplateGalleryPage />} />
              <Route path="templates/new" element={<TemplateDesignerPage />} />
              <Route path="templates/:templateId/edit" element={<TemplateDesignerPage />} />
              <Route path="templates/:templateId/preview" element={<TemplateDesignerPage />} />

              <Route path="pdf-editor" element={<PdfEditorPage />} />
              <Route path="pdf-editor/:id" element={<PdfEditorPage />} />
              <Route path="team" element={<TeamMembersPage />} />

              <Route path="profile" element={<MarketplaceProfilePage />} />
              <Route path="messages" element={<MessagesPage />} />
              <Route path="messages/:conversationId" element={<MessagesPage />} />
              <Route path="marketplace" element={<MarketplacePage />} />
              <Route path="marketplace/profile" element={<Navigate to="/app/profile" replace />} />
              <Route path="marketplace/chat/:id" element={<MarketplaceChatPage />} />
              <Route path="marketplace/:id" element={<MarketplaceListingPage />} />
            </Route>

            {/* Client Workspace (Role-Protected) */}
            <Route path="/client" element={<RequireAuth allowedRoles={["client"]}><Navigate to="/client/dashboard" replace /></RequireAuth>} />
            <Route path="/client/dashboard" element={<RequireAuth allowedRoles={["client"]}><ClientDashboardPage /></RequireAuth>} />
            <Route path="/client/marketplace" element={<RequireAuth allowedRoles={["client"]}><ClientFreelancerMarketplacePage /></RequireAuth>} />
            <Route path="/client/freelancers/:id" element={<RequireAuth allowedRoles={["client"]}><ClientFreelancerProfilePage /></RequireAuth>} />
            <Route path="/client/opportunities" element={<RequireAuth allowedRoles={["client"]}><ClientOpportunitiesPage /></RequireAuth>} />
            <Route path="/client/opportunities/new" element={<RequireAuth allowedRoles={["client"]}><ClientCreateOpportunityPage /></RequireAuth>} />
            <Route path="/client/opportunities/:id/edit" element={<RequireAuth allowedRoles={["client"]}><ClientCreateOpportunityPage /></RequireAuth>} />
            <Route path="/client/opportunities/:id" element={<RequireAuth allowedRoles={["client"]}><ClientOpportunityDetailPage /></RequireAuth>} />
            <Route path="/client/applications" element={<RequireAuth allowedRoles={["client"]}><ClientApplicationsPage /></RequireAuth>} />
            <Route path="/client/applications/:id" element={<RequireAuth allowedRoles={["client"]}><ClientApplicationDetailPage /></RequireAuth>} />
            <Route path="/client/shortlisted" element={<RequireAuth allowedRoles={["client"]}><ClientShortlistedPage /></RequireAuth>} />
            <Route path="/client/conversations" element={<RequireAuth allowedRoles={["client"]}><ClientConversationsPage /></RequireAuth>} />
            <Route path="/client/conversations/:id" element={<RequireAuth allowedRoles={["client"]}><ClientConversationsPage /></RequireAuth>} />
            <Route path="/client/projects" element={<RequireAuth allowedRoles={["client"]}><ClientProjectsPage /></RequireAuth>} />
            <Route path="/client/projects/:id" element={<RequireAuth allowedRoles={["client"]}><ClientProjectDetailPage /></RequireAuth>} />
            <Route path="/client/profile" element={<RequireAuth allowedRoles={["client"]}><ClientProfilePage /></RequireAuth>} />
            <Route path="/client/settings" element={<RequireAuth allowedRoles={["client"]}><ClientSettingsPage /></RequireAuth>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        </RootErrorBoundary>
        </CustomCursorProvider>
      </BrowserRouter>
      </ProjectProvider>
      </AuthProvider>
    </MotionConfig>
  );
};

export default App;
