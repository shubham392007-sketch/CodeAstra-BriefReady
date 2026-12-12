import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { resolveConversationApi } from "@/lib/api";

export const MarketplaceChatPage: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!id) {
      navigate("/app/messages", { replace: true });
      return;
    }
    if (id.startsWith("conv_")) {
      navigate(`/app/messages/${encodeURIComponent(id)}`, { replace: true });
      return;
    }
    resolveConversationApi({ contextType: "application", applicationId: id })
      .then((res) => {
        if (!active) return;
        navigate(`/app/messages/${encodeURIComponent(res.conversationId)}`, { replace: true });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not open conversation.");
      });
    return () => {
      active = false;
    };
  }, [id, navigate]);

  return (
    <AppShell
      activeSection="messages"
      pageTitle="Messages"
      pageDescription="Opening conversation..."
      breadcrumbLabel="Messages"
    >
      <div className="mx-auto max-w-lg py-16 text-center">
        {error ? (
          <div className="rounded-xl border-2 border-ink bg-white p-6 shadow-[4px_4px_0_0_#1A1A1A]">
            <p className="text-sm font-bold text-red-700">{error}</p>
            <Link
              to="/app/messages"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border-[1.5px] border-ink bg-haldi px-4 py-2 text-xs font-bold text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Go to Messages</span>
            </Link>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-ink/70">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Opening conversation...</span>
          </div>
        )}
      </div>
    </AppShell>
  );
};
